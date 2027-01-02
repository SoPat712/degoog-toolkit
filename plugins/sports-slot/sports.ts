import { handleBalldontlieTeamOrLeagueQuery } from "./balldontlie.ts";
import { handleEspnQuery, handleEspnRosterQuery } from "./espn.ts";
import { handleSoccerQuery } from "./football-data.ts";
import { handleLogoRoute, loadLogos } from "./logos.ts";
import {
  BALLDONTLIE_FREE_REFRESH_MS,
  ESPN_LIVE_REFRESH_MS,
  loadRequests,
  providerTrace,
  remainingProviderRefreshMs,
} from "./requests.ts";
import { loadPhrases, parseQuery, parseRosterQuery, readQuery } from "./searches.ts";
import { balldontlieApiKey, debugMode, footballDataApiKey, useEspnApi } from "./settings.ts";
import { isBalldontlieSport } from "./teams.ts";
import { inLanguage, loadWords, normalizeRequestLocale } from "./words.ts";

// Finds the card for a search. Both versions draw what this returns.

export function load(ctx, routes) {
  loadLogos(ctx, routes);
  loadRequests(ctx);
  return typeof ctx?.readFile === "function" ? Promise.all([loadPhrases(ctx), loadWords(ctx)]) : undefined;
}

/** What a search opens, as `show` draws it, and when a fresh answer is there. */
function executeSportsQuery(query, context, show) {
  return inLanguage(context, () => providerTrace.run({ expiresAt: Infinity }, async () => {
    const model = await findModel(query, context);
    const retryAfterMs = remainingProviderRefreshMs();
    return { shown: show(model && { ...model, refreshAfterMs: retryAfterMs }), retryAfterMs };
  }));
}

async function findModel(query, context) {
  const parsed = parseQuery(query);
  const roster = useEspnApi ? parseRosterQuery(query) : null;
  if (roster) {
    try {
      const model = await handleEspnRosterQuery(roster);
      if (model) return model;
    } catch (error) {
      if (!parsed) throw error;
    }
  }
  if (!parsed) return null;

  if (useEspnApi) {
    try {
      const model = await handleEspnQuery(parsed, context);
      if (model) return model;
    } catch (err) {
      if (debugMode) {
        console.warn("ESPN API request failed, trying fallback APIs:", err);
      }
      const hasFallback = parsed.sport === "soccer"
        ? Boolean(footballDataApiKey)
        : isBalldontlieSport(parsed.sport) && Boolean(balldontlieApiKey);
      if (!hasFallback) throw err;
    }
  }

  if (parsed.sport === "soccer") return handleSoccerQuery(parsed);
  return isBalldontlieSport(parsed.sport) ? handleBalldontlieTeamOrLeagueQuery(parsed, parsed.sport) : null;
}

/** The card for a search, or null. */
export const findSports = (query, context, show) => inLanguage(context, async () => {
  try {
    const asked = readQuery(query);
    return asked ? (await executeSportsQuery(asked.search, context, show)).shown : null;
  } catch (error) {
    // A failed provider is not something a searcher can act on, so the card stays out of the way
    // unless debug mode asks for the reason.
    if (!debugMode) return null;
    return show({ kind: "notice", message: error instanceof Error ? error.message : "Unknown provider error" });
  }
});

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

const handleRefreshRoute = (show) => async (request) => {
  const url = new URL(request.url);
  const query = String(url.searchParams.get("query") ?? "").trim();
  if (!query) {
    return jsonResponse({ error: "Missing query" }, 400);
  }

  const focusEventId = String(url.searchParams.get("eventId") ?? "").trim();
  const defaultEventId = String(url.searchParams.get("defaultEventId") ?? "").trim();
  const refreshContext = {
    ...(request.context || {}),
    locale: normalizeRequestLocale(url.searchParams.get("lang") || request.context?.locale || request.context?.lang || "en"),
    sportsFocusEventId: focusEventId || undefined,
    sportsDefaultEventId: defaultEventId || undefined,
  };

  const parsed = parseQuery(query);
  const minIntervalMs =
    useEspnApi || (parsed && isBalldontlieSport(parsed.sport))
      ? useEspnApi
        ? ESPN_LIVE_REFRESH_MS
        : BALLDONTLIE_FREE_REFRESH_MS
      : 0;
  try {
    const result = await executeSportsQuery(query, refreshContext, show);
    const fetchedAt = Date.now();
    return jsonResponse({
      ...result.shown,
      cached: false,
      retryAfterMs: result.retryAfterMs ? Math.min(minIntervalMs || Infinity, result.retryAfterMs) : minIntervalMs,
      fetchedAt,
    });
  } catch (error) {
    return jsonResponse(
      {
        error:
          error instanceof Error ? error.message : "Unknown provider error",
      },
      500,
    );
  }
};

// No rate limit on either: a page of logos and a live match both ask often. Answers are cached.
export const routesFor = (show) => [
  { path: "logo", method: "get", rateLimit: false, handler: handleLogoRoute },
  { path: "refresh", method: "get", rateLimit: false, handler: handleRefreshRoute(show) },
];

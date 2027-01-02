import { pickEspnAutoFocusGame } from "./espn.ts";
import { formatMaybeTimestamp } from "./times.ts";
import { t } from "./words.ts";

// The plain cards, and the game a card opens with.

export const UPCOMING_ONLY_WINDOW_MS = 12 * 60 * 60 * 1000;

export const RECENT_FINAL_FOCUS_MS = 24 * 60 * 60 * 1000;

const SETUP_LINKS = {
  soccer: "https://www.football-data.org/client/register",
  balldontlie: "https://app.balldontlie.io",
};

export function toStatusTone(state) {
  if (state === "live") return "live";
  if (state === "final") return "final";
  if (state === "setup") return "setup";
  if (state === "warning") return "warning";
  return "scheduled";
}

export function setupCard(provider, message, details, sport) {
  const isSoccer = provider === "soccer";
  return simpleCard({
    sport,
    eyebrow: "Sports",
    badge: "Setup required",
    badgeTone: "setup",
    title: isSoccer ? "football-data.org" : "BALLDONTLIE",
    subtitle: message,
    facts: [{ label: "Next step", value: details }],
    footer: { link: isSoccer ? SETUP_LINKS.soccer : SETUP_LINKS.balldontlie, text: t("label_get_an_api_key") },
  });
}

export const limitCard = (sport, title, message) =>
  simpleCard({ sport, eyebrow: "Sports", badge: "Free-tier limit", badgeTone: "warning", title, subtitle: message });

export const emptyCard = (sport, title, message, note = "") =>
  simpleCard({ sport, eyebrow: "Sports", title, subtitle: message, footer: note ? { note } : null });

// One game with its tables, as the two providers with a key give it.
export const simpleCard = (model) => ({ kind: "simple", ...model });

export function getLiveBadgeLabel(game) {
  if (!game || game.state !== "live") return "";
  const status = formatMaybeTimestamp(game.status || "");
  return status && !/^live$/i.test(status) ? status : game.status || "Live";
}

export function pickFocusAndExtras(normalizedGames, { intent = "", now = Date.now() } = {}) {
  const sorted = [...normalizedGames].sort(
    (left, right) => left.sortDate - right.sortDate,
  );
  const live = sorted.filter((game) => game.state === "live");
  const upcoming = sorted.filter((game) => game.state === "scheduled");
  const recent = [...sorted]
    .filter((game) => game.state === "final")
    .sort((left, right) => right.sortDate - left.sortDate);
  const nextUpcoming = upcoming[0] ?? null;
  const showRecent =
    !nextUpcoming ||
    nextUpcoming.sortDate - now > UPCOMING_ONLY_WINDOW_MS;

  // Live first, then a recent final for score queries, then the next game.
  const focus = pickEspnAutoFocusGame(sorted, { intent, now });
  const extras = [];
  const extraCandidates = [
    ...live.slice(1),
    ...upcoming.slice(0, 2),
    ...(showRecent ? recent.slice(0, 2) : []),
  ];

  for (const game of extraCandidates) {
    if (
      focus &&
      game.sortDate === focus.sortDate &&
      game.homeTeam === focus.homeTeam
    ) {
      continue;
    }

    extras.push({
      label:
        game.state === "live"
          ? "Live"
          : game.state === "scheduled"
            ? "Next"
            : "Recent",
      matchup: `${game.homeTeam} vs ${game.awayTeam}`,
      awayTeam: game.awayTeam,
      homeTeam: game.homeTeam,
      awayAbbr: game.awayAbbr,
      homeAbbr: game.homeAbbr,
      awayBrand: game.awayBrand,
      homeBrand: game.homeBrand,
      score:
        game.state === "scheduled"
          ? ""
          : `${game.homeScore} - ${game.awayScore}`,
      status:
        game.state === "scheduled" ? game.status : game.competitionLabel,
      state: game.state,
      meta: game.meta,
    });
  }

  const hasLiveExtras = extras.some((game) => game.state === "live");
  const gamesTitle = showRecent
    ? "Recent + next"
    : hasLiveExtras
      ? "Live + upcoming"
      : "Upcoming";

  return { focus, extras: extras.slice(0, 4), gamesTitle };
}

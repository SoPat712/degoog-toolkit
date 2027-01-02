/** @jsxImportSource degoog */
import { Facts, Forms, Games, Meetings, Scoreboard } from "./game.client.jsx";
import { Lineup } from "./lineup.client.jsx";
import { keepLive, refresh, showGame } from "./live.client.js";
import { Mark, Status } from "./parts.client.jsx";
import { Bracket, Groups, PlainTable, Stats, Table } from "./tables.client.jsx";
import { Timeline } from "./timeline.client.jsx";

/** A theme puts its "more" row in here. Anywhere else, each new answer would move what comes after it. */
const MoreRow = () => <div key="row" data-compact-row static style="display: contents" />;

const ShortTeam = ({ team, isScheduled }) => (
  <div class="sports-short__team">
    <Mark mark={team.mark} />
    <span>{team.name}</span>
    {!isScheduled && <strong>{team.score}</strong>}
  </div>
);

const ShortGame = ({ game: { isScheduled, home, away, status }, onRefresh }) => (
  <div class="sports-short__game">
    <div class="sports-short__teams">
      <ShortTeam team={home} isScheduled={isScheduled} />
      <ShortTeam team={away} isScheduled={isScheduled} />
    </div>
    <div class="sports-short__status"><Status status={status} onRefresh={onRefresh} /></div>
  </div>
);

/** What a phone shows first: the game that matters, the top of the table, or a few players. */
const Short = ({ short: { mark, title, note, table, game, players }, onRefresh }) => (
  <div class="sports-short" data-compact-only hidden>
    <div class="sports-short__head">
      {mark && <Mark mark={mark} />}
      <strong>{title}</strong>
      {note && <span>{note}</span>}
    </div>
    {players && <Roster players={players} />}
    {table && <Table table={table} />}
    {game && <ShortGame game={game} onRefresh={onRefresh} />}
  </div>
);

const Toolbar = ({ toolbar: { mark, kicker, title, subtitle, badge }, onRefresh }) => (
  <header class="sports-slot__toolbar" data-compact-more>
    <div class="sports-slot__toolbar-copy">
      {mark && <Mark mark={mark} />}
      {kicker && <span class="sports-slot__kicker">{kicker}</span>}
      {title && <span class="sports-slot__headline">{title}</span>}
      {subtitle && <span class="sports-slot__meta">{subtitle}</span>}
    </div>
    <div class="sports-slot__toolbar-actions">
      {badge && (
        <span class={`sports-slot__badge sports-slot__badge--${badge.live ? "live" : badge.tone}`}><Status status={badge} onRefresh={onRefresh} /></span>
      )}
    </div>
  </header>
);

const Link = ({ href, children }) => <a class="glance-link sports-slot__link" href={href} target="_blank" rel="noreferrer">{children}</a>;

function Source({ footer: { note, link, text, url, source }, version }, { t }) {
  if (note) return <div class="sports-slot__footer-note">{note}</div>;
  if (link) return <Link href={link}>{text}</Link>;
  return (
    <div class="sports-slot__footer-meta">
      <Link href={url}>{t("plugin-sports-slot.dataBy", { source })}</Link>
      {version && <>{" "}<span class="sports-slot__footer-debug">{`• v${version} debug`}</span></>}
    </div>
  );
}

/** What every card has around its own part. */
const Frame = ({ card, onRefresh, isFooterFolded, children }) => (
  <div class={`sports-slot sports-slot--${card.sport} sports-slot--full-width`} data-theme-panel-title={card.panelTitle} data-compact-label={card.compactLabel || undefined}
    style={`--sports-away-color:${card.awayColor};--sports-home-color:${card.homeColor};`}>
    {card.short && <Short short={card.short} onRefresh={onRefresh} />}
    {card.short && <MoreRow />}
    <Toolbar toolbar={card.toolbar} onRefresh={onRefresh} />
    {children}
    {card.footer && <div class="sports-slot__footer" data-compact-more={isFooterFolded}><Source footer={card.footer} version={card.version} /></div>}
  </div>
);

const Notice = ({ card }) => (
  <div class="sports-slot sports-slot--notice" data-theme-panel-title={card.panelTitle}><p class="sports-slot__notice">{card.text}</p></div>
);

const Roster = ({ players }) => (
  <ul class="sports-slot__roster-list">
    {players.map(({ number, name, position, positionName }) => (
      <li class="sports-slot__roster-player">
        <span class="sports-slot__roster-num">{number}</span>
        <span class="sports-slot__roster-name">{name}</span>
        <span class="sports-slot__roster-pos" title={positionName}>{position}</span>
      </li>
    ))}
  </ul>
);

const RosterCard = ({ card }) => (
  <Frame card={card} isFooterFolded>
    <div class="sports-slot__roster" data-compact-more>
      {card.groups.map(({ name, isOpen, players }) => (
        <details class="sports-slot__roster-group" open={isOpen}>
          <summary>{`${name} `}<span>{players.length}</span></summary>
          <Roster players={players} />
        </details>
      ))}
    </div>
  </Frame>
);

const Split = ({ isSplit, children }) => <div class={`sports-slot__split${isSplit ? " sports-slot__split--active" : ""}`}>{children}</div>;

/** One game with its tables, as the two providers with a key give it. */
function SimpleCard({ card, onRefresh }) {
  const { game, facts, games, gamesTitle, standings } = card;
  const hasMain = Boolean(game || facts.length);
  const hasMore = Boolean(games.length || standings);
  return (
    <Frame card={card} onRefresh={onRefresh}>
      {(hasMain || hasMore) && (
        <div class="sports-slot__body" data-compact-more>
          <Split isSplit={game && hasMore}>
            {hasMain && (
              <div class="sports-slot__split-pane sports-slot__split-pane--primary">
                {game && <Scoreboard game={game} onRefresh={onRefresh} />}
                {facts.length > 0 && <Facts facts={facts} of="fact" />}
              </div>
            )}
            {hasMore && (
              <div class="sports-slot__split-pane sports-slot__split-pane--secondary">
                {games.length > 0 && (
                  <section class="sports-slot__pane sports-slot__pane--games">
                    <h4 class="sports-slot__section-label">{gamesTitle}</h4>
                    <Games games={games} />
                  </section>
                )}
                {standings && (
                  <section class="sports-slot__pane sports-slot__pane--standings">
                    <h4 class="sports-slot__section-label">{standings.title}</h4>
                    <PlainTable rows={standings.rows} />
                  </section>
                )}
              </div>
            )}
          </Split>
        </div>
      )}
    </Frame>
  );
}

function Matches({ card, onRefresh, onOpen }, { t }) {
  const { game, facts, forms, meetings, games, gamesTitle, hasLatest } = card;
  return (
    <>
      <Split isSplit={game && games.length}>
        {(game || facts.length > 0 || forms.length > 0 || meetings.length > 0) && (
          <div class="sports-slot__split-pane sports-slot__split-pane--primary">
            {game && <Scoreboard game={game} onRefresh={onRefresh} />}
            {facts.length > 0 && <Facts facts={facts} of="match-fact" label={t("plugin-sports-slot.matchInfo")} />}
            {forms.length > 0 && <Forms forms={forms} />}
            {meetings.length > 0 && <Meetings meetings={meetings} />}
          </div>
        )}
        {games.length > 0 && (
          <div class="sports-slot__split-pane sports-slot__split-pane--games">
            <div class="sports-slot__games-head">
              <h4 class="sports-slot__section-label">{gamesTitle}</h4>
              {hasLatest && <button type="button" class="sports-slot__latest-btn" onClick={() => onOpen("")}>{t("plugin-sports-slot.label_latest")}</button>}
            </div>
            <Games games={games} onOpen={onOpen} />
          </div>
        )}
      </Split>
      {!game && !games.length && <div class="sports-slot__empty-stage">{t("plugin-sports-slot.noFixtures")}</div>}
    </>
  );
}

const Standings = ({ tables }) => (
  <div class="sports-slot__standings-grid">
    {tables.map((table) => (
      <section class="sports-slot__pane sports-slot__pane--standings">
        <h4 class="sports-slot__section-label">{table.title}</h4>
        <Table table={table} />
      </section>
    ))}
  </div>
);

function MatchCard({ card, onRefresh, onOpen }, { state }) {
  const { tabs } = card;
  const open = tabs.some(({ id }) => id === state.tab) ? state.tab : "matches";
  const panels = [
    ["matches", <Matches card={card} onRefresh={onRefresh} onOpen={onOpen} />],
    ["timeline", card.timeline && <Timeline events={card.timeline} game={card.game} />],
    ["stats", card.stats && <Stats stats={card.stats} />],
    ["lineup", card.lineup && <Lineup lineup={card.lineup} />],
    ["standings", card.standings && <Standings tables={card.standings} />],
    ["groups", card.groups && <Groups groups={card.groups} />],
    ["bracket", card.rounds && <Bracket rounds={card.rounds} />],
  ];
  return (
    <Frame card={card} onRefresh={onRefresh} isFooterFolded>
      {tabs.length > 0 && (
        <nav class="sports-slot__tabs" data-compact-more>
          {tabs.map(({ id, label }) => (
            <button type="button" class={`sports-slot__tab${id === open ? " sports-slot__tab--active" : ""}`} onClick={() => { state.tab = id; }}>{label}</button>
          ))}
        </nav>
      )}
      <div class="sports-slot__body sports-slot__tab-panels" data-compact-more>
        {panels.map(([id, panel]) => panel && <div key={id} class={`sports-slot__tab-panel${id === open ? " sports-slot__tab-panel--active" : ""}`} hidden={id !== open}>{panel}</div>)}
      </div>
    </Frame>
  );
}

const CARDS = { notice: Notice, roster: RosterCard, simple: SimpleCard, match: MatchCard };

export default function Sports(props, ctx) {
  const card = ctx.state.card ?? props.card;
  const Card = CARDS[card.kind];
  const onRefresh = card.isRefreshable ? () => refresh(ctx, card) : undefined;
  const onOpen = (gameId) => gameId === card.gameId || showGame(ctx, card, gameId);
  return <Card card={card} onRefresh={onRefresh} onOpen={onOpen} />;
}

export function mount(props, ctx) {
  const { el, state } = ctx;
  const { card } = props;
  state.nextAt = Date.now() + (card.refreshAfterMs || card.refreshMs || 0);
  const stop = keepLive(ctx, () => state.card ?? card);

  // The short version shows the top of the table, so its details start there too.
  const root = el.querySelector(".sports-slot");
  const opened = new MutationObserver(() => {
    if (root.getAttribute("data-compact-state") !== "open") return;
    opened.disconnect();
    state.tab = "standings";
  });
  if (card.short?.table) opened.observe(root, { attributes: true, attributeFilter: ["data-compact-state"] });

  return () => {
    stop();
    opened.disconnect();
  };
}

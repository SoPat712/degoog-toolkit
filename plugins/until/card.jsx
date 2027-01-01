const EXAMPLES = "years until 3000, days since Christmas, weeks until July 6th, 2033, hours until 5pm";

/** What the command says without a date. */
export function Usage(props, { t }) {
  const say = (key) => t(`plugin-until.${key}`);
  return (
    <div class="until-card until-card--usage" data-compact="answer">
      <div class="until-card__panel">
        <div class="until-card__header">
          <span class="until-card__kicker">{say("countdownBoard")}</span>
          <span class="until-card__status">{say("ready")}</span>
        </div>
        <div class="until-card__main">
          <div class="until-card__eyebrow">{say("until")}</div>
          <div class="until-card__answer until-card__answer--small">{say("tryQuery")}</div>
          <div class="until-card__caption">{`${say("examples")}: ${EXAMPLES}`}</div>
        </div>
      </div>
    </div>
  );
}

/** A holiday the calendars have no date for. */
export const Unknown = ({ holiday }, { t }) => (
  <div class="until-card until-card--usage">
    <div class="until-card__panel">
      <div class="until-card__eyebrow">{holiday}</div>
      <p class="until-card__caption">{t("plugin-until.dateUnavailable")}</p>
    </div>
  </div>
);

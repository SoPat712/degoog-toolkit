import { extension } from "degoog";
import { basePath, checkSearch, configure, findFix, keepAsTyped, load, searchUrl, settingsSchema, wasChecked } from "./speller.ts";

// Themes move the notice beside the number of results, some on one line, and handle its link themselves: they read the
// attributes.
const Notice = ({ original, corrected, isSearched, skipUrl }, { t }) => {
  if (!isSearched) {
    return (
      <div class="spell-check-notice spell-check-notice--suggestion">
        {`${t("plugin-spell-check.didYouMean")} `}
        <a data-spell-link href={searchUrl(corrected)} data-original={original}><strong><em>{corrected}</em></strong></a>
      </div>
    );
  }
  return (
    <div class="spell-check-notice">
      {`${t("plugin-spell-check.showingResultsFor")} `}<strong>{corrected}</strong><br />{" "}
      <a data-spell-link href={searchUrl(original)} data-original={original} data-skip={skipUrl}>
        {`${t("plugin-spell-check.searchInsteadFor")} `}<em>{original}</em>
      </a>
    </div>
  );
};

export default extension({
  id: "spell-check",
  name: "Spell Check",
  description: "Suggests spelling fixes for searches with Yandex Speller, without holding searches up.",
  isClientExposed: false,
  settingsSchema,
  init: load,
  configure,
  interceptor: { intercept: checkSearch },
  slot: {
    position: "at-a-glance",
    // A fix is checked against the result titles.
    waitForResults: true,
    supportsNojs: false,
    trigger: wasChecked,
    async execute(query, ctx) {
      const fix = await findFix(query, ctx.results);
      return fix && <Notice {...fix} skipUrl={`${basePath()}${ctx.routeUrl("skip")}`} />;
    },
  },
  routes: [{ method: "post", path: "skip", rateLimit: false, handler: keepAsTyped }],
});

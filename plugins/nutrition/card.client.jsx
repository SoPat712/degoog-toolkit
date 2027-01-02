/** @jsxImportSource degoog */
import { amountText, dvText } from "./amounts.client.js";

const inServing = (per100, grams) => (per100 * grams) / 100;
const Dv = ({ row, grams }) => (row.dv ? dvText(inServing(row.per100, grams), row.dv) : null);
const Amount = ({ row, grams }) => amountText(inServing(row.per100, grams), row.unit);

/** `calories`, `macros`, `micros` and `short` are rows of { key, unit, dv, sub, focus, per100 }. */
export default function NutritionCard({ id, name, source, sourceUrl, servings, start, calories, macros, micros, short }, { state, t }) {
  const say = (key) => t(`plugin-nutrition.${key}`);
  const grams = state.grams ?? start;
  return (
    <div class="nutr-card" data-compact-label={say("compactMore")}>
      <div class="nutr-head">
        <div class="nutr-heading">
          <div class="nutr-kicker">{say("kicker")}</div>
          <h2 class="nutr-title">{name}</h2>
        </div>
        <div class="nutr-serving">
          <label class="nutr-serving-label" for={id}>{say("amountPer")}</label>
          <select class="nutr-serving-select" id={id} onChange={({ target }) => { state.grams = Number(target.value); }}>
            {servings.map((serving) => <option value={serving.grams} selected={serving.grams === grams}>{serving.label}</option>)}
          </select>
        </div>
      </div>
      <div class="nutr-short" data-compact-only hidden>
        {short.map((row) => (
          <div class={row.focus ? "nutr-short-focus" : null}><strong><Amount row={row} grams={grams} /></strong><span>{say(row.key)}</span></div>
        ))}
      </div>
      <div class="nutr-body" data-compact-more>
        <div class="nutr-main">
          <div class={`nutr-calories${calories.focus ? " nutr-row-focus" : ""}`}>
            <span class="nutr-calories-label">{say("calories")}</span>
            <span class="nutr-calories-value"><Amount row={calories} grams={grams} /></span>
          </div>
          <table class="nutr-table">
            <thead>
              <tr>
                <th scope="col"><span class="nutr-visually-hidden">{say("nutrient")}</span></th>
                <th scope="col" class="nutr-dv">{say("dailyValue")}</th>
              </tr>
            </thead>
            <tbody>
              {macros.map((row) => (
                <tr class={`nutr-row${row.sub ? " nutr-row-sub" : ""}${row.focus ? " nutr-row-focus" : ""}`}>
                  <th scope="row">
                    <span class="nutr-name">{say(row.key)}</span> <span class="nutr-amount"><Amount row={row} grams={grams} /></span>
                  </th>
                  <td class="nutr-dv"><Dv row={row} grams={grams} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {micros.length > 0 && (
          <section class="nutr-side">
            <h3 class="nutr-side-title">{say("vitaminsMinerals")}</h3>
            <ul class="nutr-micros">
              {micros.map((row) => (
                <li class={`nutr-micro${row.focus ? " nutr-row-focus" : ""}`}>
                  <span class="nutr-micro-name">{say(row.key)}</span>
                  <span class="nutr-micro-amount"><Amount row={row} grams={grams} /></span>
                  <span class="nutr-micro-dv"><Dv row={row} grams={grams} /></span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      <div class="nutr-foot" data-compact-more>
        <span>{say("dvNote")}</span>
        <span>{`${say("source")} `}<a href={sourceUrl} target="_blank" rel="noopener">USDA FoodData Central</a>{` · ${source}`}</span>
      </div>
    </div>
  );
}

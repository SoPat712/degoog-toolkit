import { extension } from "degoog";
import CopyButton from "./copy.client.jsx";
import { countryName, formatTrackingNumber, isTrackingNumber, parseTrackingQuery, trackersOf } from "./tracking-numbers.ts";

const Icon = ({ path }) => <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={path} /></svg>;
const BOX = "M12 2.5 3.5 7v10l8.5 4.5 8.5-4.5V7L12 2.5Zm0 2.26L18.06 8 12 11.24 5.94 8 12 4.76ZM5.5 9.68l5.5 2.94v6.5l-5.5-2.92V9.68Zm7.5 9.44v-6.5l5.5-2.94v6.52L13 19.12Z";
const OPEN = "M14 3h7v7h-2V6.41l-9.29 9.3-1.42-1.42L17.59 5H14V3ZM5 5h6v2H5v12h12v-6h2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z";

const Pill = ({ name, url, isMain, say }) => (
  <a class={`pkgtrack-pill${isMain ? " pkgtrack-pill-primary" : ""}`} href={url} target="_blank" rel="noopener noreferrer">
    <Icon path={OPEN} />
    <span>{`${say("trackOn")} ${name}`}</span>
  </a>
);

/** Only the first pill is filled. */
function TrackingCard({ parsed, locale, t }) {
  const say = (key) => t(`plugin-package-tracking.${key}`);
  const [first, ...others] = parsed.carriers;
  return (
    <div class="pkgtrack-card" data-compact="answer">
      <div class="pkgtrack-head">
        <div class="pkgtrack-icon"><Icon path={BOX} /></div>
        <div class="pkgtrack-heading">
          <div class="pkgtrack-kicker">{say("kicker")}</div>
          <h2 class="pkgtrack-carrier">{first.name || `${say("postalService")} · ${countryName(first.country, locale)}`}</h2>
          <div class="pkgtrack-number-row">
            <span class="pkgtrack-number" translate="no">{formatTrackingNumber(parsed.number)}</span>
            <CopyButton number={parsed.number} />
          </div>
        </div>
      </div>
      <div class="pkgtrack-actions">{trackersOf(parsed).map((tracker, at) => <Pill {...tracker} isMain={at === 0} say={say} />)}</div>
      {others.length > 0 && (
        <div class="pkgtrack-alternatives">
          <div class="pkgtrack-note">{say("ambiguous")}</div>
          <div class="pkgtrack-actions">{others.map((carrier) => <Pill name={carrier.name} url={carrier.url} say={say} />)}</div>
        </div>
      )}
      <div class="pkgtrack-foot">{say("note")}</div>
    </div>
  );
}

export default extension({
  name: "Package Tracking",
  description: "Recognizes UPS, USPS, FedEx, DHL Express, Amazon and international postal tracking numbers offline.",
  isClientExposed: false,
  slot: {
    position: "full-width-above-results",
    slotPositions: ["full-width-above-results", "knowledge-panel"],
    trigger: isTrackingNumber,
    supportsNojs: false,
    execute: (query, { locale, t }) => {
      const parsed = parseTrackingQuery(query);
      return parsed && <TrackingCard parsed={parsed} locale={locale} t={t} />;
    },
  },
});

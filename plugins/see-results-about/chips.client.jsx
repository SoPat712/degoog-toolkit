/** @jsxImportSource degoog */
// A picture that fails to load becomes the letter a chip without one has.
const Thumb = ({ chip, hasPicture, onError }) => (hasPicture
  ? <img class="sra-thumb" src={chip.picture} alt="" width="32" height="32" loading="lazy" decoding="async" onError={onError} />
  : <span class="sra-thumb sra-thumb--empty" aria-hidden="true">{Array.from(chip.name)[0]}</span>);

export default function Chips({ chips }, { state, t }) {
  const say = (key) => t(`plugin-see-results-about.${key}`);
  const broken = state.broken ?? [];
  return (
    <nav class="sra-card" aria-label={say("heading")}>
      <h2 class="sra-heading">{say("heading")}<span class="sra-hidden">{` ${say("fromWikipedia")}`}</span></h2>
      <ul class="sra-chips">
        {chips.map((chip, at) => (
          <li class="sra-item">
            <a class="sra-chip" href={chip.url} title={chip.description || null}>
              <Thumb chip={chip} hasPicture={chip.picture && !broken.includes(at)} onError={() => { state.broken = [...(state.broken ?? []), at]; }} />
              <span class="sra-text">
                <span class="sra-name">{chip.name}</span>
                <span class="sra-type">{chip.type}</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

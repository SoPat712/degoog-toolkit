/** @jsxImportSource degoog */
const Icon = () => (
  <svg
    width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
  >
    <path d="M12 19h8" />
    <path d="m4 17 6-6-6-6" />
  </svg>
);

export default ({ bangs, onPick }) => (
  <div role="listbox">
    {bangs.map(({ trigger, name, description }) => (
      <div
        class="ac-item ac-item--bang"
        role="option"
        tabindex="-1"
        data-text={`!${trigger}`}
        onMouseDown={(event) => {
          // The box keeps the focus.
          event.preventDefault();
          onPick(`!${trigger}`);
        }}
      >
        <span class="ac-item-icon" aria-hidden="true"><Icon /></span>
        <span class="ac-item-copy">
          <span class="ac-item-bang-trigger">{`!${trigger}`}</span>
          <span class="ac-item-bang-name">{name}</span>
          <span class="ac-item-bang-desc">{description}</span>
        </span>
      </div>
    ))}
  </div>
);

/** @jsxImportSource degoog */
export const Chevron = ({ size }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="m6 9 6 6 6-6" />
  </svg>
);

export const Select = ({ label, value, options, onPick }) => {
  const pick = ({ target }) => {
    onPick(target.value);
    // A choice that isn't accepted goes back to what it was.
    target.value = value;
  };
  return (
    <label class="eq-dashboard__field">
      <span>{label}</span>
      <span class="eq-dashboard__select">
        <select value={value} onChange={pick}>
          {options.map(([id, name]) => <option value={id}>{name}</option>)}
        </select>
        <Chevron />
      </span>
    </label>
  );
};

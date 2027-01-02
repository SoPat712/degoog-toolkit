/** @jsxImportSource degoog */
const Icon = ({ size, children }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true">
    {children}
  </svg>
);

export const Clock = () => (
  <Icon size="18">
    <circle cx="12" cy="12" r="10" />
    <path d="M12 6v6l4 2" />
  </Icon>
);

export const Trash = () => (
  <Icon size="16">
    <path d="M3 6h18v2l-2 14H5L3 8V6z" />
    <path d="M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2" />
    <path d="M10 11v6" />
    <path d="M14 11v6" />
  </Icon>
);

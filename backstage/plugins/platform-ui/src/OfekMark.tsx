/** The 324 Ofek owl. It draws in currentColor, so it follows the theme. */
export function OfekMark({ label }: { label: string }) {
  return (
    <svg
      className="sc-ofek-mark"
      viewBox="0 0 200 116"
      role="img"
      aria-label={label}
    >
      <title>{label}</title>
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M63.3 32.3 A46 46 0 0 1 136.7 32.3" />
        <path d="M54 61.6 A46 46 0 0 0 146 61.6" />
        <path d="M63 61.3 A37 37 0 0 0 137 61.3" />
        <path d="M72 61 A28 28 0 0 0 128 61" />
        <path d="M85 34 A30 30 0 0 1 115 34" />
        <line x1="100" y1="12" x2="100" y2="32" />
        <line x1="100" y1="78" x2="100" y2="105" />
        <path d="M78 30 L100 70 L122 30" />
        <path d="M94.5 54.2 A9 9 0 1 0 94.5 69.8" />
        <path d="M92 58.5 A4 4 0 1 0 92 65.5" />
        <path d="M105.5 54.2 A9 9 0 1 1 105.5 69.8" />
        <path d="M108 58.5 A4 4 0 1 1 108 65.5" />
        <path d="M78 38 L8 18" />
        <path d="M122 38 L192 18" />
        <path d="M84 49 L43 37 L43 46 L22 40" />
        <path d="M116 49 L157 37 L157 46 L178 40" />
        <path d="M82 58 L52 50" />
        <path d="M118 58 L148 50" />
        <path d="M18 30 L34 35" />
        <path d="M182 30 L166 35" />
      </g>
      <g fill="currentColor">
        <circle cx="52" cy="50" r="4.5" />
        <circle cx="148" cy="50" r="4.5" />
        <circle cx="34" cy="35" r="4.5" />
        <circle cx="166" cy="35" r="4.5" />
      </g>
    </svg>
  );
}

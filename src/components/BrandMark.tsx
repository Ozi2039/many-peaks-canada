export function BrandMark({ size = 34 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className="brand-mark"
    >
      <circle cx="18" cy="18" r="16.4" stroke="currentColor" strokeWidth="1.25" />
      <path
        d="M5.6 24.2 13.3 12.4l4.6 6.2 3.5-4.6 9 10.2"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="m13.3 12.4 1.9 4.4-2.4-.4-1.5 1.6-1.2 2.1-4.5 4.1Z" fill="currentColor" />
      <path d="m21.4 14 2.1 3.7-2.2-.5-1.5 1.4Z" fill="currentColor" opacity="0.55" />
      <circle cx="26.4" cy="9.4" r="1.7" fill="var(--accent)" />
    </svg>
  );
}

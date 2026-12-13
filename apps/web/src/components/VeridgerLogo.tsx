export function VeridgerLogo({ size = 24 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect x="2" y="2" width="28" height="28" rx="7" fill="var(--v-accent)" />
      <path
        d="M9.5 10.5L15.2 22.5L22.5 9.5"
        stroke="var(--v-accent-ink)"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <line
        x1="18.5"
        y1="21.5"
        x2="23.5"
        y2="21.5"
        stroke="var(--v-accent-ink)"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

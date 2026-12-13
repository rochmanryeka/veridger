export function VeridgerLogo({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="veridgerLogoBg" x1="12" y1="8" x2="108" y2="112" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1E9651" />
          <stop offset="55%" stopColor="#2EB267" />
          <stop offset="100%" stopColor="#52C984" />
        </linearGradient>
      </defs>

      {/* Rounded Emerald Botanical App Icon Frame */}
      <rect x="4" y="4" width="112" height="112" rx="30" fill="url(#veridgerLogoBg)" />
      <rect x="5.5" y="5.5" width="109" height="109" rx="28.5" stroke="rgba(255,255,255,0.22)" strokeWidth="2" />

      {/* Left & Right Cat Ears */}
      <path
        d="M33 49L29 29C28.6 26.5 31.4 24.8 33.6 26.2L49 36"
        fill="#FFFFFF"
        stroke="#1E4630"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M35.5 43.5L33.5 32.5L43 38Z" fill="#D5F2DF" />

      <path
        d="M87 49L91 29C91.4 26.5 88.6 24.8 86.4 26.2L71 36"
        fill="#FFFFFF"
        stroke="#1E4630"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M84.5 43.5L86.5 32.5L77 38Z" fill="#D5F2DF" />

      {/* Plump Chibi Mascot Head */}
      <path
        d="M28 63C28 44 42 33 60 33C78 33 92 44 92 63C92 83 78 96 60 96C42 96 28 83 28 63Z"
        fill="#FFFFFF"
        stroke="#1E4630"
        strokeWidth="3.5"
        strokeLinejoin="round"
      />

      {/* Twin Sprout Leaves */}
      <path d="M60 33C60 25 60.5 21 61 17.5" stroke="#186A3B" strokeWidth="3.5" strokeLinecap="round" />
      <path
        d="M60 22C53 14 43 15 44.5 22C46 27.5 54.5 27.5 60 22Z"
        fill="#6EE7A0"
        stroke="#186A3B"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      <path
        d="M61 20C68 11.5 78 13.5 76 20.5C74 26 65.5 26 61 20Z"
        fill="#34C771"
        stroke="#186A3B"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />

      {/* Glossy Chibi Eyes */}
      <ellipse cx="45.5" cy="61" rx="6" ry="7" fill="#1C3827" />
      <circle cx="43.5" cy="58.2" r="2.4" fill="#FFFFFF" />
      <ellipse cx="74.5" cy="61" rx="6" ry="7" fill="#1C3827" />
      <circle cx="72.5" cy="58.2" r="2.4" fill="#FFFFFF" />

      {/* Rosy Blush */}
      <ellipse cx="35.5" cy="69" rx="5.5" ry="3.2" fill="#F8AEAE" opacity="0.72" />
      <ellipse cx="84.5" cy="69" rx="5.5" ry="3.2" fill="#F8AEAE" opacity="0.72" />

      {/* Cute Cat Smile */}
      <path
        d="M54.5 68.5C55.9 71.4 58.5 71.4 60 69C61.5 71.4 64.1 71.4 65.5 68.5"
        stroke="#1E4630"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Collar & Coin Charm */}
      <path d="M41 82.5C48.5 87.5 71.5 87.5 79 82.5" stroke="#1F9D55" strokeWidth="5.4" strokeLinecap="round" />
      <circle cx="60" cy="87.5" r="6.2" fill="#FDE68A" stroke="#B7791F" strokeWidth="2.4" />
    </svg>
  );
}

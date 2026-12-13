interface VeridgerMascotProps {
  size?: number;
  mood?: 'happy' | 'cheer' | 'listen';
  className?: string;
}

/**
 * Veridger Chibi Sprout-Cat Mascot ("Mochi")
 * Pure vector SVG inspired by cozy Japanese chibi companion apps,
 * calibrated to Veridger's botanical emerald-sage design system.
 */
export function VeridgerMascot({ size = 84, mood = 'happy', className = '' }: VeridgerMascotProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role="img"
      aria-label="Maskot chibi Veridger"
    >
      {/* Subtle ground shadow */}
      <ellipse cx="60" cy="106" rx="31" ry="6" fill="rgba(16, 56, 32, 0.14)" />

      {/* Cute little tail */}
      <path
        d="M87 86C98 85 104 77 101 70C99 65 93 66 93 71C93 75 90 79 84 80"
        fill="#FFFFFF"
        stroke="#274734"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Plump chibi mochi body + head silhouette */}
      <path
        d="M32 52C32 37 44 28 60 28C76 28 88 37 88 52C92 61 93 75 88 86C83 96 73 100 60 100C47 100 37 96 32 86C27 75 28 61 32 52Z"
        fill="#FFFFFF"
        stroke="#274734"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />

      {/* Soft mint-cream belly shade */}
      <ellipse cx="60" cy="84" rx="20" ry="12" fill="#EEF8F1" />

      {/* Left cat ear */}
      <path
        d="M35 42L31 23C30.6 20.8 33 19.3 34.9 20.5L49 29.5"
        fill="#FFFFFF"
        stroke="#274734"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M36 37L34.5 26.5L43.5 31.5Z" fill="#D5F2DF" />

      {/* Right cat ear */}
      <path
        d="M85 42L89 23C89.4 20.8 87 19.3 85.1 20.5L71 29.5"
        fill="#FFFFFF"
        stroke="#274734"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M84 37L85.5 26.5L76.5 31.5Z" fill="#D5F2DF" />

      {/* Botanical sprout on top of head */}
      <path
        d="M60 28C60 21 60.5 17 61 14"
        stroke="#1F9D55"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <path
        d="M60 18C54 11 45 12 46 18C47 23 55 23 60 18Z"
        fill="#4AD081"
        stroke="#1B6E3E"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path
        d="M61 16C67 8 76 10 74 16C72 21 65 21 61 16Z"
        fill="#28B364"
        stroke="#1B6E3E"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />

      {/* Chibi headphones when in 'listen' mode */}
      {mood === 'listen' && (
        <g>
          <path
            d="M27 59C27 36 41 24 60 24C79 24 93 36 93 59"
            stroke="#1F9D55"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          <rect x="21" y="52" width="10" height="19" rx="5" fill="#2EB267" stroke="#1B5E37" strokeWidth="2.2" />
          <rect x="89" y="52" width="10" height="19" rx="5" fill="#2EB267" stroke="#1B5E37" strokeWidth="2.2" />
        </g>
      )}

      {/* Anime Chibi Eyes */}
      {mood === 'cheer' ? (
        <g>
          {/* Joyful curved anime eyes */}
          <path
            d="M41 56C43 51 49 51 51 56"
            stroke="#223B2B"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <path
            d="M69 56C71 51 77 51 79 56"
            stroke="#223B2B"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </g>
      ) : (
        <g>
          {/* Glossy anime oval eyes with dual highlights */}
          <ellipse cx="46" cy="56" rx="5.2" ry="6.2" fill="#1F3628" />
          <circle cx="44.2" cy="53.5" r="2" fill="#FFFFFF" />
          <circle cx="47.8" cy="58.2" r="1.1" fill="#A7F3C5" />

          <ellipse cx="74" cy="56" rx="5.2" ry="6.2" fill="#1F3628" />
          <circle cx="72.2" cy="53.5" r="2" fill="#FFFFFF" />
          <circle cx="75.8" cy="58.2" r="1.1" fill="#A7F3C5" />
        </g>
      )}

      {/* Soft rosy anime blush */}
      <ellipse cx="37.5" cy="63" rx="5" ry="2.8" fill="#F9B4B4" opacity="0.65" />
      <ellipse cx="82.5" cy="63" rx="5" ry="2.8" fill="#F9B4B4" opacity="0.65" />

      {/* Tiny cute 'w' cat smile */}
      <path
        d="M55 62.5C56.2 65 58.6 65 60 63C61.4 65 63.8 65 65 62.5"
        stroke="#274734"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Emerald scarf / collar with tiny coin charm */}
      <path
        d="M42 74C49 79 71 79 78 74"
        stroke="#22A85C"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <circle cx="60" cy="79" r="5.5" fill="#FDE68A" stroke="#B7791F" strokeWidth="2" />
      <path d="M60 76.5V81.5" stroke="#B7791F" strokeWidth="1.6" strokeLinecap="round" />

      {/* Cute stubby paws */}
      {mood === 'cheer' ? (
        <g>
          <path
            d="M36 74C30 70 28 65 32 62C35 60 39 64 41 69"
            fill="#FFFFFF"
            stroke="#274734"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M84 74C90 70 92 65 88 62C85 60 81 64 79 69"
            fill="#FFFFFF"
            stroke="#274734"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      ) : (
        <g>
          <ellipse cx="44" cy="83" rx="5.5" ry="4.2" fill="#FFFFFF" stroke="#274734" strokeWidth="2.5" />
          <ellipse cx="76" cy="83" rx="5.5" ry="4.2" fill="#FFFFFF" stroke="#274734" strokeWidth="2.5" />
        </g>
      )}

      {/* Subtle tiny botanical four-point glints */}
      <path
        d="M20 35L21.5 39.5L26 41L21.5 42.5L20 47L18.5 42.5L14 41L18.5 39.5Z"
        fill="#7CE4A5"
        opacity="0.9"
      />
      <path
        d="M99 30L100.2 33.4L103.5 34.5L100.2 35.6L99 39L97.8 35.6L94.5 34.5L97.8 33.4Z"
        fill="#A7F3C5"
        opacity="0.9"
      />
    </svg>
  );
}

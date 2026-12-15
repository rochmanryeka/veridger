import React from 'react';

const INK = '#244230';
const CREAM = '#FFFFFF';
const MINT_LIGHT = '#E6F7EC';
const MINT = '#BCEBD0';
const EMERALD = '#2EB267';
const EMERALD_BRIGHT = '#4AD081';
const GOLD_LIGHT = '#FEF0B8';
const GOLD = '#F2C14E';
const GOLD_DARK = '#B87B1B';
const CORAL_LIGHT = '#FCD8D4';
const CORAL = '#E5746E';
const SAND = '#EFE1C6';
const SAND_DARK = '#C6A46E';
const MIST = '#D4EEE8';
const TEAL = '#4EA89A';

type IllustrationRenderer = () => React.ReactNode;

/**
 * Handcrafted Cozy Botanical Vector Illustration Icons (32x32 grid)
 * Calibrated to Veridger's emerald-sage palette & VeridgerMascot's soft chibi linework.
 */
const ILLUSTRATIONS: Record<string, IllustrationRenderer> = {
  // === EXPENSE CATEGORIES ===
  utensils: () => (
    <>
      {/* Warm steam wisps */}
      <path d="M12.5 8.5C12.5 7 13.8 6.8 13.8 5.2" stroke={EMERALD} strokeWidth="1.6" strokeLinecap="round" />
      <path d="M16.5 8C16.5 6.5 17.8 6.3 17.8 4.8" stroke={EMERALD_BRIGHT} strokeWidth="1.6" strokeLinecap="round" />
      {/* Chopsticks resting on bowl */}
      <path d="M18.5 13L26.5 7.5" stroke={SAND_DARK} strokeWidth="1.9" strokeLinecap="round" />
      <path d="M19.8 14.4L27.5 10.2" stroke={INK} strokeWidth="1.5" strokeLinecap="round" />
      {/* Cozy rice/noodle mound + green leaf garnish */}
      <path d="M8.5 15.5C9.5 11.5 21.5 11.5 22.5 15.5" fill={CREAM} stroke={INK} strokeWidth="1.7" />
      <path d="M13 13.5C13.5 11 16.5 10.5 17.2 12.6C15.8 13.7 14 14 13 13.5Z" fill={EMERALD_BRIGHT} stroke={INK} strokeWidth="1.3" />
      {/* Ceramic bowl */}
      <path d="M5.5 15.5H25.5C25.2 21.5 21.4 25 15.5 25C9.6 25 5.8 21.5 5.5 15.5Z" fill={MINT} stroke={INK} strokeWidth="1.75" strokeLinejoin="round" />
      <path d="M7.8 18.5H23.2" stroke={EMERALD} strokeWidth="1.7" strokeLinecap="round" />
      <path d="M11.5 25H19.5V26.8C19.5 27.3 19.1 27.7 18.5 27.7H12.5C11.9 27.7 11.5 27.3 11.5 26.8V25Z" fill={CREAM} stroke={INK} strokeWidth="1.65" />
    </>
  ),

  car: () => (
    <>
      {/* Cozy rounded compact car cabin */}
      <path
        d="M8.5 16L11 10.2C11.6 8.9 12.8 8.2 14.2 8.2H18.8C20.2 8.2 21.4 8.9 22 10.2L24.5 16"
        fill={MIST}
        stroke={INK}
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path d="M16.2 8.5V15.8" stroke={INK} strokeWidth="1.5" />
      {/* Plump emerald body */}
      <rect x="4.5" y="15.2" width="23" height="8" rx="3.8" fill={EMERALD_BRIGHT} stroke={INK} strokeWidth="1.75" />
      <path d="M6.5 19.2H25.5" stroke={MINT_LIGHT} strokeWidth="1.5" opacity="0.65" />
      {/* Warm headlights */}
      <circle cx="8" cy="19.2" r="1.5" fill={GOLD_LIGHT} stroke={INK} strokeWidth="1.3" />
      <circle cx="24" cy="19.2" r="1.5" fill={CORAL_LIGHT} stroke={INK} strokeWidth="1.3" />
      {/* Wheels */}
      <circle cx="10" cy="23.5" r="3" fill={CREAM} stroke={INK} strokeWidth="1.8" />
      <circle cx="10" cy="23.5" r="1" fill={INK} />
      <circle cx="22" cy="23.5" r="3" fill={CREAM} stroke={INK} strokeWidth="1.8" />
      <circle cx="22" cy="23.5" r="1" fill={INK} />
    </>
  ),

  'shopping-bag': () => (
    <>
      {/* Curved handle */}
      <path d="M11.5 11.5V9C11.5 6.5 13.5 5 16 5C18.5 5 20.5 6.5 20.5 9V11.5" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
      {/* Tote body */}
      <path
        d="M7.2 11.5H24.8L26.2 24.8C26.4 26.2 25.3 27.5 23.8 27.5H8.2C6.7 27.5 5.6 26.2 5.8 24.8L7.2 11.5Z"
        fill={MINT}
        stroke={INK}
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      {/* Top fold cuff */}
      <path d="M7.1 11.5H24.9L25.2 14.8H6.8L7.1 11.5Z" fill={EMERALD_BRIGHT} stroke={INK} strokeWidth="1.6" strokeLinejoin="round" />
      {/* Cute botanical sprout emblem on bag */}
      <path d="M16 23.2V18.6" stroke={INK} strokeWidth="1.5" strokeLinecap="round" />
      <path d="M16 20C13.6 18 11.8 18.6 12.2 20.5C12.6 22 14.6 21.8 16 20Z" fill={EMERALD} stroke={INK} strokeWidth="1.3" />
      <path d="M16 19.6C18.4 17.6 20.2 18.2 19.8 20.1C19.4 21.6 17.4 21.4 16 19.6Z" fill={GOLD_LIGHT} stroke={INK} strokeWidth="1.3" />
    </>
  ),

  receipt: () => (
    <>
      {/* Paper receipt with scalloped edge */}
      <path
        d="M8 5.5C8 4.9 8.5 4.5 9.1 4.5H22.9C23.5 4.5 24 4.9 24 5.5V26.5L21.3 24.7L18.7 26.5L16 24.7L13.3 26.5L10.7 24.7L8 26.5V5.5Z"
        fill={CREAM}
        stroke={INK}
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      {/* Emerald header strip */}
      <rect x="10.5" y="7.5" width="11" height="3" rx="1.2" fill={MINT} stroke={INK} strokeWidth="1.2" />
      {/* Line items */}
      <path d="M11 13.8H18.5" stroke={INK} strokeWidth="1.6" strokeLinecap="round" />
      <path d="M11 17.4H16.5" stroke={INK} strokeWidth="1.6" strokeLinecap="round" opacity="0.65" />
      <path d="M11 21H15" stroke={INK} strokeWidth="1.6" strokeLinecap="round" opacity="0.65" />
      {/* Tiny gold coin seal */}
      <circle cx="21.5" cy="20" r="3.6" fill={GOLD_LIGHT} stroke={INK} strokeWidth="1.5" />
      <path d="M21.5 18.5V21.5" stroke={GOLD_DARK} strokeWidth="1.4" strokeLinecap="round" />
    </>
  ),

  'heart-pulse': () => (
    <>
      {/* Cozy pastel coral heart */}
      <path
        d="M16 26.5C16 26.5 5.5 20.4 5.5 12.6C5.5 8.8 8.4 6 11.8 6C13.9 6 15.3 7.1 16 8.5C16.7 7.1 18.1 6 20.2 6C23.6 6 26.5 8.8 26.5 12.6C26.5 20.4 16 26.5 16 26.5Z"
        fill={CORAL_LIGHT}
        stroke={INK}
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      {/* Soft inner glow */}
      <path d="M9 11.2C9.4 9.5 10.6 8.8 12 8.8" stroke={CREAM} strokeWidth="1.8" strokeLinecap="round" />
      {/* Crisp pulse line */}
      <path
        d="M8.5 16H12.2L14 12.6L16.8 19.2L18.8 15.2L20 16H23.5"
        stroke={CORAL}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Tiny wellness leaf */}
      <path d="M22.5 7.5C24.5 5 27.5 5.5 26.8 8C26.2 9.8 23.8 9.2 22.5 7.5Z" fill={EMERALD_BRIGHT} stroke={INK} strokeWidth="1.35" />
    </>
  ),

  film: () => (
    <>
      {/* Cozy cinema clapperboard */}
      <rect x="5.5" y="12" width="21" height="14.5" rx="3" fill={MIST} stroke={INK} strokeWidth="1.75" />
      {/* Clapper top bar */}
      <path d="M5.5 12L7 7.4C7.3 6.5 8.2 6 9.1 6.2L25.5 9.2L24.5 12.8L5.5 12Z" fill={EMERALD} stroke={INK} strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M11 7.2L9.5 11.8M16.5 8.2L15 12.2M22 9.2L20.5 12.5" stroke={CREAM} strokeWidth="1.7" strokeLinecap="round" />
      {/* Golden star in center */}
      <path
        d="M16 15.4L17.3 18L20.2 18.4L18.1 20.4L18.6 23.2L16 21.8L13.4 23.2L13.9 20.4L11.8 18.4L14.7 18L16 15.4Z"
        fill={GOLD_LIGHT}
        stroke={INK}
        strokeWidth="1.45"
        strokeLinejoin="round"
      />
    </>
  ),

  'graduation-cap': () => (
    <>
      {/* Cap base */}
      <path d="M9.5 15.5V21.2C9.5 23 12.4 24.5 16 24.5C19.6 24.5 22.5 23 22.5 21.2V15.5" fill={MINT} stroke={INK} strokeWidth="1.75" strokeLinejoin="round" />
      {/* Mortarboard */}
      <path d="M4.5 13L16 7.8L27.5 13L16 18.2L4.5 13Z" fill={EMERALD_BRIGHT} stroke={INK} strokeWidth="1.75" strokeLinejoin="round" />
      {/* Gold tassel */}
      <path d="M16 13H24.5V19.5" stroke={GOLD_DARK} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="24.5" cy="21" r="2.2" fill={GOLD} stroke={INK} strokeWidth="1.4" />
    </>
  ),

  users: () => (
    <>
      {/* Back cozy person */}
      <circle cx="20.8" cy="11.8" r="3.4" fill={GOLD_LIGHT} stroke={INK} strokeWidth="1.65" />
      <path d="M16.2 24.5C16.4 20.4 18.4 18.2 21.2 18.2C24 18.2 26 20.4 26.2 24.5H16.2Z" fill={MINT} stroke={INK} strokeWidth="1.65" strokeLinejoin="round" />
      {/* Front cozy person */}
      <circle cx="12.5" cy="11.2" r="4" fill={CREAM} stroke={INK} strokeWidth="1.75" />
      <path d="M5.8 25.5C6.1 20.4 8.8 17.8 12.5 17.8C16.2 17.8 18.9 20.4 19.2 25.5H5.8Z" fill={EMERALD_BRIGHT} stroke={INK} strokeWidth="1.75" strokeLinejoin="round" />
      {/* Tiny heart above */}
      <path d="M17.2 7.2C17.2 6.2 18.6 5.8 19.2 6.7C19.8 5.8 21.2 6.2 21.2 7.2C21.2 8.4 19.2 9.4 19.2 9.4C19.2 9.4 17.2 8.4 17.2 7.2Z" fill={CORAL} />
    </>
  ),

  home: () => (
    <>
      {/* Cozy cottage walls */}
      <path d="M7.5 14.8V25.2C7.5 26 8.1 26.5 8.9 26.5H23.1C23.9 26.5 24.5 26 24.5 25.2V14.8" fill={CREAM} stroke={INK} strokeWidth="1.75" strokeLinejoin="round" />
      {/* Chimney */}
      <rect x="20.2" y="7" width="3.2" height="5.5" rx="1" fill={SAND} stroke={INK} strokeWidth="1.5" />
      {/* Botanical pitched roof */}
      <path d="M4.8 15.8L16 6.5L27.2 15.8" fill={EMERALD_BRIGHT} stroke={INK} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4.8 15.8L16 6.5L27.2 15.8H4.8Z" fill={EMERALD_BRIGHT} stroke={INK} strokeWidth="1.75" strokeLinejoin="round" />
      {/* Warm arched door */}
      <path d="M13.5 26.5V20.5C13.5 19.1 14.6 18 16 18C17.4 18 18.5 19.1 18.5 20.5V26.5" fill={GOLD_LIGHT} stroke={INK} strokeWidth="1.65" />
      {/* Tiny round attic window */}
      <circle cx="16" cy="13" r="1.8" fill={MINT_LIGHT} stroke={INK} strokeWidth="1.4" />
    </>
  ),

  'circle-ellipsis': () => (
    <>
      {/* Rounded botanical parcel */}
      <rect x="6" y="7" width="20" height="19" rx="5.5" fill={MINT_LIGHT} stroke={INK} strokeWidth="1.75" />
      <circle cx="11.2" cy="16.5" r="1.7" fill={EMERALD} />
      <circle cx="16" cy="16.5" r="1.7" fill={EMERALD} />
      <circle cx="20.8" cy="16.5" r="1.7" fill={EMERALD} />
      {/* Tiny sprout on top */}
      <path d="M16 7C16 4.8 18.8 3.8 19.2 5.6C19.5 6.9 17.4 7.3 16 7Z" fill={EMERALD_BRIGHT} stroke={INK} strokeWidth="1.3" />
    </>
  ),

  // === INCOME CATEGORIES ===
  briefcase: () => (
    <>
      {/* Handle */}
      <path d="M12.2 10.5V8.4C12.2 7.3 13.1 6.5 14.2 6.5H17.8C18.9 6.5 19.8 7.3 19.8 8.4V10.5" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
      {/* Structured briefcase body */}
      <rect x="5" y="10.5" width="22" height="15.5" rx="3.4" fill={SAND} stroke={INK} strokeWidth="1.75" />
      {/* Top flap */}
      <path d="M5 14.5C5 12.3 6.5 10.5 8.4 10.5H23.6C25.5 10.5 27 12.3 27 14.5V16.2C27 17.4 26 18.2 24.8 18.2H7.2C6 18.2 5 17.4 5 16.2V14.5Z" fill={EMERALD_BRIGHT} stroke={INK} strokeWidth="1.7" />
      {/* Golden clasp */}
      <rect x="13.8" y="16.2" width="4.4" height="3.6" rx="1.2" fill={GOLD_LIGHT} stroke={INK} strokeWidth="1.5" />
    </>
  ),

  award: () => (
    <>
      {/* Emerald ribbon tails */}
      <path d="M12 18.5L9.5 27L13.5 25L15.5 27.2L16 20" fill={EMERALD} stroke={INK} strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M20 18.5L22.5 27L18.5 25L16.5 27.2L16 20" fill={EMERALD_BRIGHT} stroke={INK} strokeWidth="1.6" strokeLinejoin="round" />
      {/* Golden medal */}
      <circle cx="16" cy="13" r="7.2" fill={GOLD_LIGHT} stroke={INK} strokeWidth="1.75" />
      <circle cx="16" cy="13" r="4.6" fill={GOLD} stroke={GOLD_DARK} strokeWidth="1.2" />
      {/* Center glint */}
      <path d="M16 9.8L16.9 12.1L19.2 13L16.9 13.9L16 16.2L15.1 13.9L12.8 13L15.1 12.1L16 9.8Z" fill={CREAM} />
    </>
  ),

  store: () => (
    <>
      {/* Shop base */}
      <rect x="6.5" y="14" width="19" height="12.5" rx="2" fill={CREAM} stroke={INK} strokeWidth="1.75" />
      {/* Door & window */}
      <rect x="10" y="18.5" width="5" height="8" rx="1.2" fill={GOLD_LIGHT} stroke={INK} strokeWidth="1.5" />
      <rect x="17.2" y="18.5" width="5.2" height="4.5" rx="1.2" fill={MINT} stroke={INK} strokeWidth="1.5" />
      {/* Awning */}
      <path d="M4.8 12.8L6.8 7H25.2L27.2 12.8C27.2 14.5 25.8 15.6 24.2 15.6C22.8 15.6 21.8 14.7 21.5 13.6C21.2 14.7 20.1 15.6 18.8 15.6C17.4 15.6 16.3 14.7 16 13.6C15.7 14.7 14.6 15.6 13.2 15.6C11.9 15.6 10.8 14.7 10.5 13.6C10.2 14.7 9.2 15.6 7.8 15.6C6.2 15.6 4.8 14.5 4.8 12.8Z" fill={EMERALD_BRIGHT} stroke={INK} strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M11.2 7L10.5 13.6M16 7V13.6M20.8 7L21.5 13.6" stroke={CREAM} strokeWidth="1.5" />
    </>
  ),

  'trending-up': () => (
    <>
      {/* Soft botanical card backdrop */}
      <rect x="5" y="6" width="22" height="20" rx="4.5" fill={MINT_LIGHT} stroke={INK} strokeWidth="1.7" />
      {/* Bars */}
      <rect x="8.5" y="18.5" width="3.2" height="4.5" rx="1.2" fill={MINT} stroke={INK} strokeWidth="1.3" />
      <rect x="14.2" y="15.2" width="3.2" height="7.8" rx="1.2" fill={EMERALD_BRIGHT} stroke={INK} strokeWidth="1.3" />
      <rect x="19.9" y="11.5" width="3.2" height="11.5" rx="1.2" fill={EMERALD} stroke={INK} strokeWidth="1.3" />
      {/* Golden rising spark arrow */}
      <path d="M8.5 15.2L14 11.2L17.5 12.6L23 8.2" stroke={GOLD_DARK} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M20.2 8.2H23V11" stroke={GOLD_DARK} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),

  gift: () => (
    <>
      {/* Ribbon bows */}
      <path d="M16 10.5C13 6.5 9 6.8 9.8 9.6C10.3 11.2 13.5 11.2 16 10.5Z" fill={CORAL_LIGHT} stroke={INK} strokeWidth="1.5" />
      <path d="M16 10.5C19 6.5 23 6.8 22.2 9.6C21.7 11.2 18.5 11.2 16 10.5Z" fill={CORAL_LIGHT} stroke={INK} strokeWidth="1.5" />
      {/* Box body */}
      <rect x="7" y="14.5" width="18" height="12" rx="2.5" fill={CREAM} stroke={INK} strokeWidth="1.75" />
      {/* Box lid */}
      <rect x="5.5" y="10.5" width="21" height="4.5" rx="1.8" fill={MINT} stroke={INK} strokeWidth="1.75" />
      {/* Vertical ribbon */}
      <rect x="14.2" y="10.5" width="3.6" height="16" fill={EMERALD_BRIGHT} stroke={INK} strokeWidth="1.5" />
    </>
  ),

  'plus-circle': () => (
    <>
      {/* Glowing coin circle */}
      <circle cx="16" cy="16" r="10.2" fill={MINT} stroke={INK} strokeWidth="1.75" />
      <circle cx="16" cy="16" r="7.2" fill={EMERALD_BRIGHT} />
      <path d="M16 11.8V20.2M11.8 16H20.2" stroke={CREAM} strokeWidth="2.3" strokeLinecap="round" />
      {/* Tiny gold sparkle */}
      <circle cx="24.2" cy="8.2" r="1.8" fill={GOLD} stroke={INK} strokeWidth="1.1" />
    </>
  ),

  // === WALLETS & ACCOUNTS ===
  banknote: () => (
    <>
      {/* Back bill peek */}
      <rect x="5.5" y="8" width="21" height="13.5" rx="3" fill={MINT} stroke={INK} strokeWidth="1.6" transform="rotate(-5 16 14.5)" />
      {/* Front emerald banknote */}
      <rect x="5" y="10.5" width="22" height="14" rx="3" fill={EMERALD_BRIGHT} stroke={INK} strokeWidth="1.75" />
      <rect x="7.8" y="13" width="16.4" height="9" rx="1.6" fill={MINT_LIGHT} stroke={INK} strokeWidth="1.2" opacity="0.92" />
      {/* Golden coin center */}
      <circle cx="16" cy="17.5" r="3" fill={GOLD_LIGHT} stroke={INK} strokeWidth="1.45" />
      <path d="M16 16.2V18.8" stroke={GOLD_DARK} strokeWidth="1.3" strokeLinecap="round" />
    </>
  ),

  landmark: () => (
    <>
      {/* Classical pediment roof */}
      <path d="M5 12L16 5.8L27 12H5Z" fill={EMERALD_BRIGHT} stroke={INK} strokeWidth="1.75" strokeLinejoin="round" />
      {/* Columns */}
      <rect x="7.5" y="12" width="3.2" height="11" fill={CREAM} stroke={INK} strokeWidth="1.55" />
      <rect x="14.4" y="12" width="3.2" height="11" fill={CREAM} stroke={INK} strokeWidth="1.55" />
      <rect x="21.3" y="12" width="3.2" height="11" fill={CREAM} stroke={INK} strokeWidth="1.55" />
      {/* Steps base */}
      <rect x="5" y="23" width="22" height="3.5" rx="1.4" fill={MINT} stroke={INK} strokeWidth="1.75" />
      {/* Gold emblem on roof */}
      <circle cx="16" cy="9.6" r="1.4" fill={GOLD_LIGHT} />
    </>
  ),

  smartphone: () => (
    <>
      {/* Phone body */}
      <rect x="8.5" y="4.8" width="15" height="22.4" rx="3.4" fill={CREAM} stroke={INK} strokeWidth="1.75" />
      {/* Mint screen */}
      <rect x="10.8" y="8" width="10.4" height="14.8" rx="1.6" fill={MINT_LIGHT} stroke={INK} strokeWidth="1.2" />
      {/* Speaker pill */}
      <path d="M14.2 6.4H17.8" stroke={INK} strokeWidth="1.4" strokeLinecap="round" />
      {/* Home indicator */}
      <circle cx="16" cy="25" r="1" fill={INK} />
      {/* E-wallet coin badge on screen */}
      <circle cx="16" cy="15.2" r="3.6" fill={EMERALD_BRIGHT} stroke={INK} strokeWidth="1.4" />
      <circle cx="16" cy="15.2" r="1.4" fill={GOLD_LIGHT} />
    </>
  ),

  'credit-card': () => (
    <>
      {/* Emerald card */}
      <rect x="4.5" y="8" width="23" height="16" rx="3.5" fill={EMERALD_BRIGHT} stroke={INK} strokeWidth="1.75" />
      {/* Dark botanical magnetic band */}
      <rect x="4.5" y="11.5" width="23" height="3.4" fill={INK} opacity="0.85" />
      {/* Golden EMV chip */}
      <rect x="7.5" y="17.2" width="4.8" height="3.6" rx="1" fill={GOLD_LIGHT} stroke={INK} strokeWidth="1.35" />
      {/* Card number lines */}
      <path d="M15 19H18.5M20.8 19H23.5" stroke={CREAM} strokeWidth="1.7" strokeLinecap="round" />
    </>
  ),

  'piggy-bank': () => (
    <>
      {/* Dropping gold coin */}
      <circle cx="16" cy="6.8" r="2.6" fill={GOLD_LIGHT} stroke={INK} strokeWidth="1.45" />
      {/* Little ear */}
      <path d="M10 12L8.8 9.2L12.5 10.6" fill={MINT} stroke={INK} strokeWidth="1.5" strokeLinejoin="round" />
      {/* Plump chibi piggy body */}
      <ellipse cx="16.2" cy="18.2" rx="9" ry="6.8" fill={MINT} stroke={INK} strokeWidth="1.75" />
      {/* Snout */}
      <ellipse cx="25" cy="18.6" rx="2.4" ry="2.2" fill={CORAL_LIGHT} stroke={INK} strokeWidth="1.6" />
      {/* Coin slot */}
      <path d="M14 13.6H18" stroke={INK} strokeWidth="1.6" strokeLinecap="round" />
      {/* Cute eye & blush */}
      <circle cx="20.4" cy="16.8" r="1.15" fill={INK} />
      <ellipse cx="18.6" cy="19.2" rx="1.6" ry="0.9" fill={CORAL} opacity="0.55" />
      {/* Stubby legs */}
      <path d="M11.5 24.4V26.6M20.2 24.4V26.6" stroke={INK} strokeWidth="2.1" strokeLinecap="round" />
    </>
  ),

  wallet: () => (
    <>
      {/* Main stitched wallet body */}
      <rect x="5" y="8.5" width="21" height="16.5" rx="3.8" fill={EMERALD_BRIGHT} stroke={INK} strokeWidth="1.75" />
      <path d="M7 11.2H24" stroke={MINT_LIGHT} strokeWidth="1.3" strokeDasharray="2 2" strokeLinecap="round" />
      {/* Clasp flap */}
      <rect x="17.5" y="13.8" width="9.5" height="6.2" rx="2.4" fill={MINT_LIGHT} stroke={INK} strokeWidth="1.7" />
      {/* Golden button */}
      <circle cx="21" cy="16.9" r="1.6" fill={GOLD} stroke={INK} strokeWidth="1.25" />
    </>
  ),

  // === PLANNING, TRANSFER, DEBT & DEFAULT ===
  target: () => (
    <>
      <circle cx="15.5" cy="16.5" r="9.8" fill={MINT_LIGHT} stroke={INK} strokeWidth="1.75" />
      <circle cx="15.5" cy="16.5" r="6.2" fill={MINT} stroke={EMERALD} strokeWidth="1.5" />
      <circle cx="15.5" cy="16.5" r="2.7" fill={EMERALD_BRIGHT} stroke={INK} strokeWidth="1.4" />
      {/* Arrow */}
      <path d="M15.5 16.5L25.2 6.8" stroke={GOLD_DARK} strokeWidth="1.8" strokeLinecap="round" />
      <path d="M22.5 6.5L25.5 6.5L25.5 9.5L23.5 11.2L21 8.7L22.5 6.5Z" fill={GOLD_LIGHT} stroke={INK} strokeWidth="1.35" strokeLinejoin="round" />
    </>
  ),

  tag: () => (
    <>
      <path
        d="M6.5 15.8V8.5C6.5 7.4 7.4 6.5 8.5 6.5H15.8L25.8 16.5C26.6 17.3 26.6 18.6 25.8 19.4L19.4 25.8C18.6 26.6 17.3 26.6 16.5 25.8L6.5 15.8Z"
        fill={MINT}
        stroke={INK}
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <circle cx="11.4" cy="11.4" r="2" fill={GOLD_LIGHT} stroke={INK} strokeWidth="1.45" />
      <path d="M14.8 18.2L18.2 14.8" stroke={EMERALD} strokeWidth="1.8" strokeLinecap="round" />
    </>
  ),

  transfer: () => (
    <>
      {/* Soft circle backdrop */}
      <circle cx="16" cy="16" r="10.5" fill={MINT_LIGHT} stroke={INK} strokeWidth="1.65" />
      {/* Top arrow right */}
      <path d="M10 13.2H21.2M18.4 10.4L21.5 13.2L18.4 16" stroke={EMERALD} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      {/* Bottom arrow left */}
      <path d="M22 19H10.8M13.6 16.2L10.5 19L13.6 21.8" stroke={TEAL} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),

  'hand-coins': () => (
    <>
      {/* Stacked coins */}
      <circle cx="12.5" cy="11.5" r="4.6" fill={GOLD_LIGHT} stroke={INK} strokeWidth="1.65" />
      <path d="M12.5 9.8V13.2" stroke={GOLD_DARK} strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="20.2" cy="13.8" r="4.2" fill={GOLD} stroke={INK} strokeWidth="1.65" />
      {/* Cozy hand / leaf tray */}
      <path
        d="M5.5 21.8C6.5 19.8 8.8 19.4 11.2 20.2L16.5 21.4H23.5C25.2 21.4 26.2 22.8 25.4 24.2C24.6 25.6 22.8 26.2 20.5 26.2H11.5C8.2 26.2 6.2 24.8 5.5 21.8Z"
        fill={MINT}
        stroke={INK}
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
    </>
  ),
};

export const DOMAIN_ICON_OPTIONS: Array<{ name: string; label: string }> = [
  { name: 'utensils', label: 'Makan' },
  { name: 'car', label: 'Transport' },
  { name: 'shopping-bag', label: 'Belanja' },
  { name: 'receipt', label: 'Tagihan' },
  { name: 'heart-pulse', label: 'Kesehatan' },
  { name: 'film', label: 'Hiburan' },
  { name: 'graduation-cap', label: 'Pendidikan' },
  { name: 'users', label: 'Sosial' },
  { name: 'home', label: 'Rumah' },
  { name: 'briefcase', label: 'Gaji' },
  { name: 'award', label: 'Bonus' },
  { name: 'store', label: 'Usaha' },
  { name: 'trending-up', label: 'Investasi' },
  { name: 'gift', label: 'Hadiah' },
  { name: 'piggy-bank', label: 'Tabungan' },
  { name: 'hand-coins', label: 'Utang' },
  { name: 'target', label: 'Target' },
  { name: 'tag', label: 'Lainnya' },
];

export function DomainIcon({
  name,
  size = 20,
  className = '',
}: {
  name?: string | null;
  size?: number;
  className?: string;
}) {
  const render = (name && ILLUSTRATIONS[name]) || ILLUSTRATIONS.tag;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`.trim()}
      aria-hidden="true"
    >
      {render()}
    </svg>
  );
}

export function walletTypeIconName(type: string): string {
  switch (type) {
    case 'cash':
      return 'banknote';
    case 'bank':
      return 'landmark';
    case 'ewallet':
      return 'smartphone';
    case 'credit':
      return 'credit-card';
    case 'savings':
      return 'piggy-bank';
    default:
      return 'wallet';
  }
}

export function walletTypeLabel(type: string): string {
  switch (type) {
    case 'cash':
      return 'Tunai';
    case 'bank':
      return 'Bank';
    case 'ewallet':
      return 'E-Wallet';
    case 'credit':
      return 'Kredit';
    case 'savings':
      return 'Tabungan';
    default:
      return 'Dompet';
  }
}

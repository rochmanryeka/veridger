/**
 * High-resolution PNG icon generator for Veridger PWA icons (180x180, 192x192, 512x512, maskable 512x512).
 * Renders the Veridger Chibi Sprout-Cat Mascot vector icon via @resvg/resvg-js.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDir = path.resolve(__dirname, '..', 'public');

function buildMascotIconSvg({ maskable = false } = {}) {
  // Maskable & Apple Touch icons require a full-bleed background and inner safe-zone padding (~76%)
  const mascotTransform = maskable ? 'translate(60 60) scale(0.76) translate(-60 -58)' : '';

  const bgRects = maskable
    ? `
      <rect x="0" y="0" width="120" height="120" fill="url(#vIconBg)" />
      <rect x="0" y="0" width="120" height="120" fill="url(#vIconGlow)" />
    `
    : `
      <rect x="4" y="4" width="112" height="112" rx="28" fill="url(#vIconBg)" />
      <rect x="4" y="4" width="112" height="112" rx="28" fill="url(#vIconGlow)" />
      <rect x="5.5" y="5.5" width="109" height="109" rx="26.5" stroke="rgba(255,255,255,0.24)" stroke-width="2" />
    `;

  return `<svg width="512" height="512" viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="vIconBg" x1="12" y1="8" x2="108" y2="112" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#1E9651" />
      <stop offset="55%" stop-color="#2EB267" />
      <stop offset="100%" stop-color="#52C984" />
    </linearGradient>
    <radialGradient id="vIconGlow" cx="60" cy="54" r="46" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.22" />
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0" />
    </radialGradient>
  </defs>

  ${bgRects}

  <g transform="${mascotTransform}">
    <!-- Subtle botanical glints -->
    <path d="M22 30L23.5 34.2L27.8 35.6L23.5 37L22 41.2L20.5 37L16.2 35.6L20.5 34.2Z" fill="#B7F7CE" opacity="0.92" />
    <path d="M98 28L99.2 31.3L102.5 32.5L99.2 33.7L98 37L96.8 33.7L93.5 32.5L96.8 31.3Z" fill="#D4FCE2" opacity="0.92" />

    <!-- Soft shadow beneath chibi mascot -->
    <ellipse cx="60" cy="99" rx="27" ry="5.5" fill="rgba(12, 62, 33, 0.22)" />

    <!-- Left Cat Ear -->
    <path d="M33 49L29 29C28.6 26.5 31.4 24.8 33.6 26.2L49 36" fill="#FFFFFF" stroke="#1E4630" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" />
    <path d="M35.5 43.5L33.5 32.5L43 38Z" fill="#D5F2DF" />

    <!-- Right Cat Ear -->
    <path d="M87 49L91 29C91.4 26.5 88.6 24.8 86.4 26.2L71 36" fill="#FFFFFF" stroke="#1E4630" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" />
    <path d="M84.5 43.5L86.5 32.5L77 38Z" fill="#D5F2DF" />

    <!-- Plump Chibi Head/Body Silhouette -->
    <path d="M28 63C28 44 42 33 60 33C78 33 92 44 92 63C92 83 78 96 60 96C42 96 28 83 28 63Z" fill="#FFFFFF" stroke="#1E4630" stroke-width="3.2" stroke-linejoin="round" />
    <ellipse cx="60" cy="84" rx="20" ry="8.5" fill="#EFF9F2" />

    <!-- Twin Botanical Sprout on Head -->
    <path d="M60 33C60 25 60.5 21 61 17.5" stroke="#186A3B" stroke-width="3.2" stroke-linecap="round" />
    <path d="M60 22C53 14 43 15 44.5 22C46 27.5 54.5 27.5 60 22Z" fill="#6EE7A0" stroke="#186A3B" stroke-width="2.6" stroke-linejoin="round" />
    <path d="M61 20C68 11.5 78 13.5 76 20.5C74 26 65.5 26 61 20Z" fill="#34C771" stroke="#186A3B" stroke-width="2.6" stroke-linejoin="round" />

    <!-- Glossy Anime Chibi Eyes -->
    <ellipse cx="45.5" cy="61" rx="5.8" ry="6.8" fill="#1C3827" />
    <circle cx="43.5" cy="58.2" r="2.3" fill="#FFFFFF" />
    <circle cx="47.6" cy="63.5" r="1.2" fill="#A7F3C5" />

    <ellipse cx="74.5" cy="61" rx="5.8" ry="6.8" fill="#1C3827" />
    <circle cx="72.5" cy="58.2" r="2.3" fill="#FFFFFF" />
    <circle cx="76.6" cy="63.5" r="1.2" fill="#A7F3C5" />

    <!-- Soft Rosy Blush -->
    <ellipse cx="36" cy="69" rx="5.5" ry="3.1" fill="#F8AEAE" opacity="0.72" />
    <ellipse cx="84" cy="69" rx="5.5" ry="3.1" fill="#F8AEAE" opacity="0.72" />

    <!-- Cute 'w' Cat Smile -->
    <path d="M54.5 68.5C55.9 71.4 58.5 71.4 60 69C61.5 71.4 64.1 71.4 65.5 68.5" stroke="#1E4630" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round" />

    <!-- Emerald Collar & Gold Coin Charm -->
    <path d="M41 82.5C48.5 87.5 71.5 87.5 79 82.5" stroke="#1F9D55" stroke-width="5.2" stroke-linecap="round" />
    <circle cx="60" cy="87.5" r="6.2" fill="#FDE68A" stroke="#B7791F" stroke-width="2.2" />
    <path d="M60 84.6V90.4" stroke="#B7791F" stroke-width="1.8" stroke-linecap="round" />
  </g>
</svg>`;
}

function renderPng(size, maskable = false) {
  const svg = buildMascotIconSvg({ maskable });
  const resvg = new Resvg(svg, {
    fitTo: {
      mode: 'width',
      value: size,
    },
  });
  return resvg.render().asPng();
}

fs.mkdirSync(publicDir, { recursive: true });
fs.writeFileSync(path.join(publicDir, 'apple-touch-icon.png'), renderPng(180, true));
fs.writeFileSync(path.join(publicDir, 'pwa-192x192.png'), renderPng(192, false));
fs.writeFileSync(path.join(publicDir, 'pwa-512x512.png'), renderPng(512, false));
fs.writeFileSync(path.join(publicDir, 'pwa-maskable-512x512.png'), renderPng(512, true));
console.log('[veridger-web] Generated chibi mascot PWA PNG icons in public/');

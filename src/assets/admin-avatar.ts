// Default admin avatar — inline SVG data URL so no external fetch needed
export const ADMIN_AVATAR_URL =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <!-- head -->
  <circle cx="50" cy="28" r="16" fill="#1a1a1a"/>
  <!-- body / suit -->
  <path d="M18 95 Q20 60 50 58 Q80 60 82 95Z" fill="#1a1a1a"/>
  <!-- collar white -->
  <path d="M44 58 L50 70 L56 58 L52 58 L50 64 L48 58Z" fill="white"/>
  <!-- tie -->
  <path d="M48 60 L50 73 L52 60 L51 59 L49 59Z" fill="#1a1a1a"/>
  <path d="M47.5 62 L52.5 62 L51 72 L50 74 L49 72Z" fill="#333"/>
  <!-- laptop -->
  <rect x="28" y="72" width="44" height="26" rx="3" fill="#f0f0f0" stroke="#1a1a1a" stroke-width="1.5"/>
  <rect x="22" y="96" width="56" height="3" rx="1.5" fill="#1a1a1a"/>
  <!-- gear on laptop -->
  <circle cx="50" cy="84" r="6" fill="none" stroke="#1a1a1a" stroke-width="2.5"/>
  <circle cx="50" cy="84" r="2.5" fill="#1a1a1a"/>
  <path d="M50 76v3M50 89v3M42 84h3M55 84h3M44.5 78.5l2 2M53.5 87.5l2 2M44.5 89.5l2-2M53.5 80.5l2-2" stroke="#1a1a1a" stroke-width="2" stroke-linecap="round"/>
</svg>`);

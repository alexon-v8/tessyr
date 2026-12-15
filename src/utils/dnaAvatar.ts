export interface DnaParts {
  bg: number;
  sh: number;
  ey: number;
  ac: number;
  rm: number;
}

const DEFAULT_DNA: DnaParts = { bg: 4, sh: 2, ey: 5, ac: 1, rm: 3 };

function clampPart(n: number): number {
  return Number.isFinite(n) ? Math.max(0, Math.min(7, Math.floor(n))) : 0;
}

export function parseDna(dna: string): DnaParts {
  const parts: DnaParts = { ...DEFAULT_DNA };
  if (!dna || typeof dna !== 'string') return parts;
  const bg = /bg(\d{2})/i.exec(dna);
  const sh = /sh(\d{2})/i.exec(dna);
  const ey = /ey(\d{2})/i.exec(dna);
  const ac = /ac(\d{2})/i.exec(dna);
  const rm = /rm(\d{2})/i.exec(dna);
  if (bg) parts.bg = clampPart(Number(bg[1]));
  if (sh) parts.sh = clampPart(Number(sh[1]));
  if (ey) parts.ey = clampPart(Number(ey[1]));
  if (ac) parts.ac = clampPart(Number(ac[1]));
  if (rm) parts.rm = clampPart(Number(rm[1]));
  return parts;
}

export function formatDna(parts: DnaParts): string {
  const p = (n: number) => String(clampPart(n)).padStart(2, '0');
  return `v1:bg${p(parts.bg)}:sh${p(parts.sh)}:ey${p(parts.ey)}:ac${p(parts.ac)}:rm${p(parts.rm)}`;
}

const BG_PALETTE = [
  ['#020617', '#0f172a'],
  ['#061428', '#0e2a47'],
  ['#111827', '#1e293b'],
  ['#0c1220', '#1b2845'],
  ['#030b17', '#0c223b'],
  ['#120f24', '#1e1b4b'],
  ['#081c1e', '#113035'],
  ['#1a1408', '#2c210b'],
];

const ACCENT_COLORS = [
  '#38bdf8',
  '#f59e0b',
  '#10b981',
  '#22d3ee',
  '#fbbf24',
  '#60a5fa',
  '#34d399',
  '#f472b6',
];

export function renderDnaAvatar(dna: string, size = 96): string {
  const { bg, sh, ey, ac, rm } = parseDna(dna);
  const [bgA, bgB] = BG_PALETTE[bg];
  const primary = ACCENT_COLORS[ac];
  const secondary = ACCENT_COLORS[(ac + 3) % 8];

  const shapes = [
    '<polygon points="50,14 82,32 82,68 50,86 18,68 18,32" />',
    '<rect x="20" y="20" width="60" height="60" rx="14" />',
    '<circle cx="50" cy="50" r="32" />',
    '<polygon points="50,12 86,50 50,88 14,50" />',
    '<polygon points="50,14 84,38 72,82 28,82 16,38" />',
    '<polygon points="50,14 86,78 14,78" />',
    '<polygon points="30,18 70,18 84,50 70,82 30,82 16,50" />',
    '<rect x="18" y="24" width="64" height="52" rx="22" />',
  ];

  const eyes = [
    `<circle cx="38" cy="46" r="4.5" fill="${primary}"/><circle cx="62" cy="46" r="4.5" fill="${primary}"/>`,
    `<rect x="31" y="43" width="14" height="5" rx="2.5" fill="${primary}"/><rect x="55" y="43" width="14" height="5" rx="2.5" fill="${primary}"/>`,
    `<polygon points="33,46 39,41 45,46 39,51" fill="${primary}"/><polygon points="55,46 61,41 67,46 61,51" fill="${primary}"/>`,
    `<rect x="29" y="42" width="42" height="8" rx="4" fill="${primary}" opacity="0.9"/>`,
    `<circle cx="38" cy="46" r="5" fill="none" stroke="${primary}" stroke-width="2.5"/><circle cx="62" cy="46" r="5" fill="none" stroke="${primary}" stroke-width="2.5"/>`,
    `<path d="M32 48 L38 41 L44 48 M56 48 L62 41 L68 48" stroke="${primary}" stroke-width="2.8" fill="none" stroke-linecap="round"/>`,
    `<rect x="34" y="40" width="6" height="12" rx="3" fill="${primary}"/><rect x="60" y="40" width="6" height="12" rx="3" fill="${primary}"/>`,
    `<circle cx="38" cy="46" r="3" fill="${secondary}"/><circle cx="62" cy="46" r="3" fill="${secondary}"/><circle cx="50" cy="36" r="2.5" fill="${primary}"/>`,
  ];

  const rims = [
    '',
    `<circle cx="50" cy="50" r="44" fill="none" stroke="${secondary}" stroke-width="1.5" stroke-dasharray="6 4"/>`,
    `<polygon points="50,6 90,28 90,72 50,94 10,72 10,28" fill="none" stroke="${primary}" stroke-width="1.4" opacity="0.55"/>`,
    `<circle cx="50" cy="50" r="42" fill="none" stroke="${primary}" stroke-width="1.5"/>`,
    `<path d="M12 30 L12 12 L30 12 M70 12 L88 12 L88 30 M12 70 L12 88 L30 88 M70 88 L88 88 L88 70" fill="none" stroke="${secondary}" stroke-width="2"/>`,
    `<line x1="12" y1="50" x2="20" y2="50" stroke="${primary}" stroke-width="2"/><line x1="80" y1="50" x2="88" y2="50" stroke="${primary}" stroke-width="2"/>`,
    `<circle cx="50" cy="10" r="2.5" fill="${secondary}"/><circle cx="50" cy="90" r="2.5" fill="${secondary}"/>`,
    `<rect x="8" y="8" width="84" height="84" rx="18" fill="none" stroke="${primary}" stroke-width="1.2" stroke-dasharray="3 5"/>`,
  ];

  const mouth = `<path d="M38 62 Q50 ${62 + (ey % 3) * 3} 62 62" fill="none" stroke="${secondary}" stroke-width="2.4" stroke-linecap="round"/>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${size}" height="${size}" role="img" aria-label="DNA Avatar ${dna}">
  <defs>
    <linearGradient id="dnaBg_${bg}_${ac}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${bgA}"/>
      <stop offset="100%" stop-color="${bgB}"/>
    </linearGradient>
  </defs>
  <rect width="100" height="100" rx="18" fill="url(#dnaBg_${bg}_${ac})"/>
  ${rims[rm]}
  <g fill="#0f172a" stroke="${primary}" stroke-width="2.4">${shapes[sh]}</g>
  ${eyes[ey]}
  ${mouth}
</svg>`;
}

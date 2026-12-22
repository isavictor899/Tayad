// Tayad's own pictures: one per rotation, used on Home, the shelves and each unit's header.
import type { ReactNode } from 'react';
import type { LibFile } from '../lib/library';

type Palette = { bg: string; accent: string; fill: string; ink: string };

/** One strong flat colour per rotation. styles.css has the same colours as --rot / --rot-ink. */
const PALETTES: Record<string, Palette> = {
  imed: { bg: '#f26d5b', accent: '#ffb9a6', fill: '#ffdcd2', ink: '#2b0d08' },
  surg: { bg: '#139fd8', accent: '#139fd8', fill: '#139fd8', ink: '#ffffff' },
  paeds: { bg: '#f7bd3c', accent: '#ffd97f', fill: '#fff3cf', ink: '#33230a' },
  rh: { bg: '#f094b4', accent: '#ffc4d6', fill: '#ffe4ec', ink: '#3b0f21' },
  special: { bg: '#2dab91', accent: '#8fdcc8', fill: '#ffe2a8', ink: '#06251f' },
  pharm: { bg: '#9785e8', accent: '#c9bfff', fill: '#e9e4ff', ink: '#1b1340' },
  comh: { bg: '#93bf4b', accent: '#d3eb9f', fill: '#f1f9dc', ink: '#1d2a0a' },
  general: { bg: '#b9c0c9', accent: '#dfe4ea', fill: '#ffffff', ink: '#1a1f26' },
};

/** Thick outlined tube (vessels, airways, ureters): ink outline with a coloured core. */
const Tube = ({ d, p, w = 9 }: { d: string; p: Palette; w?: number }) => (
  <>
    <path d={d} stroke={p.ink} strokeWidth={w + 5} fill="none" />
    <path d={d} stroke={p.fill} strokeWidth={w} fill="none" />
  </>
);

const ART: Record<string, (p: Palette) => ReactNode> = {
  books: (p) => (
    <g>
      {[
        [150, 58, 112, 21, -3],
        [144, 82, 122, 23, 1],
        [154, 108, 108, 22, -2],
        [146, 133, 124, 25, 1.5],
      ].map(([x, y, w, h, r], i) => (
        <g key={i} transform={`rotate(${r} ${x + w / 2} ${y + h / 2})`}>
          <rect x={x} y={y} width={w} height={h} rx={4} fill={i % 2 ? p.accent : p.fill} />
          <path d={`M${x + 14} ${y + h - 6} H${x + w - 6} M${x + 14} ${y + 6} H${x + w - 6}`} strokeWidth={1.6} />
          <path d={`M${x + 8} ${y} V${y + h}`} strokeWidth={2} />
        </g>
      ))}
    </g>
  ),
  heart: (p) => (
    <g>
      <Tube p={p} d="M206 80 C204 52 232 38 248 52" />
      <Tube p={p} w={6} d="M218 46 L216 30 M232 41 L233 27 M244 49 L249 37" />
      <Tube p={p} d="M192 84 C188 64 172 56 158 64" />
      <path d="M201 74 C172 62 140 82 146 118 C151 147 186 166 205 182 C226 162 257 141 256 110 C258 80 230 66 211 80 Z" fill={p.fill} />
      <path d="M206 98 C201 122 191 140 182 152 M206 98 C220 114 231 128 238 134" strokeWidth={2.2} />
      <path d="M170 92 C164 100 162 110 164 120" strokeWidth={1.6} opacity={0.6} />
    </g>
  ),
  tray: (p) => (
    <g stroke={p.ink}>
      <rect x={118} y={36} width={176} height={132} rx={16} strokeWidth={4} />
      <rect x={130} y={48} width={152} height={108} rx={8} strokeWidth={2.5} />
      {/* scalpel */}
      <path d="M150 140 V92 M146 140 H154 M150 92 C143 82 143 68 150 60 C153 70 153 82 150 92" strokeWidth={3} />
      {/* scissors */}
      <path d="M178 62 L186 118 M196 62 L188 118" strokeWidth={3} />
      <circle cx={182} cy={130} r={8} strokeWidth={3} />
      <circle cx={196} cy={130} r={8} strokeWidth={3} />
      {/* forceps */}
      <path d="M218 60 L222 140 M230 60 L224 140 M216 78 H222 M226 78 H232" strokeWidth={3} />
      {/* syringe */}
      <rect x={244} y={80} width={14} height={50} rx={3} strokeWidth={3} />
      <path d="M251 80 V60 M244 60 H258 M251 130 V146 M247 92 H253 M247 104 H253 M247 116 H253" strokeWidth={3} />
      {/* needle holder */}
      <path d="M270 64 V128 M266 132 a5 5 0 1 0 8 0" strokeWidth={3} />
    </g>
  ),
  onesie: (p) => (
    <g>
      <path d="M176 58 L158 68 L138 94 L154 108 L170 94 L172 150 C172 162 180 170 190 170 L200 162 L210 170 C220 170 228 162 228 150 L230 94 L246 108 L262 94 L242 68 L224 58 C220 72 208 80 200 80 C192 80 180 72 176 58 Z" fill={p.fill} />
      <path d="M180 62 C186 76 214 76 220 62" strokeWidth={2} />
      <circle cx={192} cy={160} r={2.6} fill={p.ink} />
      <circle cx={208} cy={160} r={2.6} fill={p.ink} />
      <path d="M200 116 C194 108 184 112 188 122 C191 128 200 134 200 134 C200 134 209 128 212 122 C216 112 206 108 200 116 Z" fill={p.accent} strokeWidth={2} />
    </g>
  ),
  uterus: (p) => (
    <g>
      <path d="M182 84 C166 76 150 78 140 90 C134 98 130 106 130 114 M218 84 C234 76 250 78 260 90 C266 98 270 106 270 114" strokeWidth={8} stroke={p.ink} />
      <path d="M182 84 C166 76 150 78 140 90 C134 98 130 106 130 114 M218 84 C234 76 250 78 260 90 C266 98 270 106 270 114" strokeWidth={4} stroke={p.fill} />
      <path d="M124 112 l-6 6 M130 116 l-3 9 M136 114 l3 8 M276 112 l6 6 M270 116 l3 9 M264 114 l-3 8" strokeWidth={2} />
      <ellipse cx={156} cy={112} rx={13} ry={8} fill={p.accent} />
      <ellipse cx={244} cy={112} rx={13} ry={8} fill={p.accent} />
      <path d="M178 80 C178 66 222 66 222 80 C224 112 213 130 206 142 L206 170 L194 170 L194 142 C187 130 176 112 178 80 Z" fill={p.fill} />
      <path d="M190 82 C190 76 210 76 210 82 C211 104 205 116 200 124 C195 116 189 104 190 82 Z" fill={p.bg} strokeWidth={2} />
    </g>
  ),
  eye: (p) => (
    <g>
      <path d="M128 112 C164 70 236 70 272 112 C236 154 164 154 128 112 Z" fill="#ffffff" />
      <circle cx={200} cy={112} r={29} fill={p.fill} />
      <circle cx={200} cy={112} r={12} fill={p.ink} />
      <circle cx={208} cy={104} r={4} fill="#ffffff" stroke="none" />
      <path d="M150 90 l-8 -10 M172 79 l-4 -12 M200 74 V61 M228 79 l4 -12 M250 90 l8 -10" strokeWidth={2.4} />
    </g>
  ),
  pills: (p) => (
    <g>
      <rect x={228} y={66} width={48} height={92} rx={8} fill="#ffffff" />
      <rect x={224} y={52} width={56} height={18} rx={4} fill={p.fill} />
      <rect x={236} y={92} width={32} height={34} rx={3} fill={p.accent} strokeWidth={2} />
      <g transform="rotate(-35 170 100)">
        <path d="M150 88 H170 V112 H150 A12 12 0 0 1 150 88 Z" fill={p.fill} />
        <path d="M170 88 H190 A12 12 0 0 1 190 112 H170 Z" fill="#ffffff" />
      </g>
      <circle cx={168} cy={150} r={16} fill="#ffffff" />
      <path d="M156 150 H180" strokeWidth={2} />
      <circle cx={204} cy={160} r={11} fill={p.fill} />
    </g>
  ),
  people: (p) => (
    <g>
      {[
        [160, 0.9, p.accent],
        [240, 0.9, p.accent],
        [200, 1.1, p.fill],
      ].map(([x, s, c], i) => (
        <g key={i} transform={`translate(${x} ${i === 2 ? 70 : 84}) scale(${s})`}>
          <circle cx={0} cy={0} r={18} fill={c as string} />
          <path d="M-36 86 C-36 46 -20 30 0 30 C20 30 36 46 36 86 Z" fill={c as string} />
        </g>
      ))}
    </g>
  ),
};

/** One picture per rotation, the same for every file in it (notes, clinicals and past papers alike). */
const BY_ROTATION: Record<string, string> = { imed: 'heart', surg: 'tray', paeds: 'onesie', rh: 'uterus', special: 'eye', pharm: 'pills', comh: 'people' };

export function artFor(f: Pick<LibFile, 'unit'>): { art: string; palette: Palette } {
  const rot = (f.unit ?? '').split('.')[0];
  return BY_ROTATION[rot] ? { art: BY_ROTATION[rot], palette: PALETTES[rot] } : { art: 'books', palette: PALETTES.general };
}

/** The picture on its flat colour. `bare` leaves the colour to whatever is behind it. */
export function CoverArt({ unit, bare }: { unit: string | null; bare?: boolean }) {
  const { art, palette: p } = artFor({ unit });
  return (
    <svg className="cover-art" viewBox={bare ? '104 18 196 168' : '0 0 400 216'} preserveAspectRatio={bare ? 'xMidYMid meet' : 'xMidYMid slice'} aria-hidden>
      {!bare && <rect width={400} height={216} fill={p.bg} />}
      <g fill="none" stroke={p.ink} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
        {ART[art](p)}
      </g>
    </svg>
  );
}

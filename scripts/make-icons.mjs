// Copies the outlines of the Phosphor icons Tayad uses into src/components/icons.ts (only the shapes, no library).
import { readFileSync, writeFileSync } from 'node:fs';
const use = {
  home: 'house', notes: 'books', clinicals: 'stethoscope', papers: 'exam', schedule: 'calendar-blank', search: 'magnifying-glass',
  folder: 'folder', settings: 'gear-six', back: 'caret-left', chevron: 'caret-right', close: 'x', play: 'play', plus: 'plus', minus: 'minus',
  check: 'check', refresh: 'arrows-clockwise', phone: 'device-mobile', laptop: 'laptop', bell: 'bell', move: 'folder-open', edit: 'pencil-simple',
  night: 'moon', sort: 'tray', open: 'arrow-square-out', more: 'dots-three', next: 'queue', unnext: 'minus-circle', done: 'check-circle',
  undo: 'arrow-u-up-left', trash: 'trash', zoomin: 'magnifying-glass-plus', zoomout: 'magnifying-glass-minus', warning: 'warning-circle',
};
const d = (dir, n) => [...readFileSync(`node_modules/@phosphor-icons/core/assets/${dir}/${n}.svg`, 'utf8').matchAll(/ d="([^"]+)"/g)].map((m) => m[1]).join('');
const out = Object.entries(use).map(([k, n]) => `  ${k}: ['${d('regular', n)}', '${d('fill', `${n}-fill`)}'],`);
writeFileSync('src/components/icons.ts', `// Made by scripts/make-icons.mjs from Phosphor icons (MIT). [outline, filled]\nexport const ICONS = {\n${out.join('\n')}\n} satisfies Record<string, [string, string]>;\nexport type IconName = keyof typeof ICONS;\n`);

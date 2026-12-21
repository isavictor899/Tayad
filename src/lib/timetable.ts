// Reads a class timetable from a Word or PDF file into weekly classes you can check and edit.
// Handles the two common layouts: days down the side with times across the top, or the other way round,
// plus simple lists ("Monday | 8:00–10:00 | Surgery | LT2").

export interface ClassEntry {
  day: number; // 0 = Sunday … 6 = Saturday
  starts: string; // "08:00"
  ends: string | null;
  title: string;
  venue: string | null;
  lecturer: string | null;
}

const DAYS: [RegExp, number][] = [
  [/^\s*sun/i, 0], [/^\s*mon/i, 1], [/^\s*tue/i, 2], [/^\s*wed/i, 3], [/^\s*thu/i, 4], [/^\s*fri/i, 5], [/^\s*sat/i, 6],
];
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function dayOf(s: string): number | null {
  const t = s.trim();
  if (t.length > 12) return null;
  for (const [re, d] of DAYS) if (re.test(t)) return d;
  return null;
}

/** "8:00-10:00", "0800 - 1000", "8.00am – 10.00am", "2-4pm", "8:00" → ["08:00", "10:00"]. */
export function timeRange(s: string): [string, string | null] | null {
  const m = s.replace(/\s+/g, ' ').match(/(\d{1,2})(?:[:.](\d{2})|(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?\s*(?:-|–|—|to)\s*(\d{1,2})(?:[:.](\d{2})|(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?/i);
  if (m) {
    const endMer = m[8]?.[0]?.toLowerCase();
    const startMer = m[4]?.[0]?.toLowerCase() ?? (endMer === 'p' && Number(m[1]) < Number(m[5]) && Number(m[1]) < 12 ? 'p' : undefined);
    const a = to24(Number(m[1]), Number(m[2] ?? m[3] ?? 0), startMer);
    const b = to24(Number(m[5]), Number(m[6] ?? m[7] ?? 0), endMer);
    if (a && b) return [a, b];
  }
  const one = s.match(/^\s*(\d{1,2})[:.](\d{2})\s*(am|pm)?\s*$/i);
  if (one) {
    const a = to24(Number(one[1]), Number(one[2]), one[3]?.[0]?.toLowerCase());
    if (a) return [a, null];
  }
  return null;
}

function to24(h: number, m: number, mer?: string): string | null {
  if (h > 24 || m > 59) return null;
  if (mer === 'p' && h < 12) h += 12;
  if (mer === 'a' && h === 12) h = 0;
  // No am/pm: classes run 7am–7pm, so "2" means 2pm.
  if (!mer && h >= 1 && h <= 6) h += 12;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

const NOT_A_CLASS = /^(break|tea break|lunch|lunch break|free|-|—|–|n\/a|none|x|\.|games|chapel|private study)$/i;

const VENUE_LINE = /^(venue:?\s*)?((lt|lh|rm|room|hall|lab|ward|theatre|clinic|block|skills lab|lecture (theatre|hall)|opd|mch|ccc)\b|(lt|lh|rm)\s?\d+\b)/i;
const VENUE_WORD = /\b(lt|lh|hall|room|lab|ward|theatre|clinic)\b|\b(lt|lh|rm)\s?\d+/i;

/** Splits a cell like "Surgery\nLT 2\nDr. Kamau" into a class title, venue and lecturer. */
export function splitCell(text: string): { title: string; venue: string | null; lecturer: string | null } {
  const lines = text.split(/\n|\s{3,}|\s\|\s/).map((l) => l.trim()).filter(Boolean);
  let venue: string | null = null;
  let lecturer: string | null = null;
  const rest: string[] = [];
  for (let l of lines) {
    // "Surgery (LT2)" or "Surgery - Dr. Otieno"
    const br = l.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
    if (!venue && br && VENUE_WORD.test(br[2])) (venue = br[2].trim()), (l = br[1].trim());
    const dash = l.match(/^(.+?)\s+[-–]\s+((dr|mr|mrs|ms|prof)\b.*)$/i);
    if (!lecturer && dash) (lecturer = dash[2].trim()), (l = dash[1].trim());
    if (!lecturer && /^(dr|mr|mrs|ms|prof|madam|sir)\b\.?/i.test(l)) lecturer = l;
    else if (!venue && VENUE_LINE.test(l) && l.split(/\s+/).length <= 4) venue = l.replace(/^venue:?\s*/i, '');
    else rest.push(l);
  }
  const title = rest.join(' ').trim();
  return { title: title || text.trim(), venue, lecturer };
}

/** Turns a table (rows of cell texts) into classes. */
export function parseGrid(rows: string[][]): ClassEntry[] {
  const out: ClassEntry[] = [];
  const clean = rows.map((r) => r.map((c) => (c ?? '').trim())).filter((r) => r.some(Boolean));
  if (!clean.length) return out;

  // Layout A: days down the first column(s), times along a header row.
  const headerIdx = clean.findIndex((r) => r.filter((c) => timeRange(c)).length >= 2);
  const dayCol = (() => {
    for (let c = 0; c < 2; c++) if (clean.filter((r) => r[c] && dayOf(r[c]) !== null).length >= 2) return c;
    return -1;
  })();
  if (headerIdx >= 0 && dayCol >= 0) {
    const header = clean[headerIdx];
    let day: number | null = null;
    for (const r of clean.slice(headerIdx + 1)) {
      const d = r[dayCol] ? dayOf(r[dayCol]) : null;
      if (d !== null) day = d;
      if (day === null) continue;
      r.forEach((cell, c) => {
        if (c === dayCol || !cell || NOT_A_CLASS.test(cell)) return;
        const t = timeRange(header[c] ?? '');
        if (!t) return;
        out.push({ day: day!, starts: t[0], ends: t[1], ...splitCell(cell) });
      });
    }
    return merge(out);
  }

  // Layout B: days along the header row, times down the first column.
  const dayHeaderIdx = clean.findIndex((r) => r.filter((c) => dayOf(c) !== null).length >= 2);
  if (dayHeaderIdx >= 0) {
    const header = clean[dayHeaderIdx];
    for (const r of clean.slice(dayHeaderIdx + 1)) {
      const tc = r.findIndex((c) => timeRange(c));
      if (tc < 0) continue;
      const t = timeRange(r[tc])!;
      r.forEach((cell, c) => {
        if (c === tc || !cell || NOT_A_CLASS.test(cell)) return;
        const d = dayOf(header[c] ?? '');
        if (d === null) return;
        out.push({ day: d, starts: t[0], ends: t[1], ...splitCell(cell) });
      });
    }
    return merge(out);
  }

  // Layout C: a list, one class per row with a day and a time somewhere in it.
  let day: number | null = null;
  for (const r of clean) {
    const dc = r.findIndex((c) => dayOf(c) !== null);
    if (dc >= 0) day = dayOf(r[dc]);
    const tc = r.findIndex((c) => timeRange(c));
    if (day === null || tc < 0) continue;
    const t = timeRange(r[tc])!;
    const rest = r.filter((_, i) => i !== dc && i !== tc && r[i]).join('\n');
    if (!rest || NOT_A_CLASS.test(rest)) continue;
    out.push({ day, starts: t[0], ends: t[1], ...splitCell(rest) });
  }
  return merge(out);
}

/** A class spanning two adjacent slots shows up twice: join them. */
function merge(list: ClassEntry[]): ClassEntry[] {
  const sorted = [...list].sort((a, b) => a.day - b.day || a.starts.localeCompare(b.starts));
  const out: ClassEntry[] = [];
  for (const c of sorted) {
    const prev = out[out.length - 1];
    if (prev && prev.day === c.day && prev.title === c.title && prev.ends && prev.ends === c.starts) prev.ends = c.ends;
    else out.push({ ...c });
  }
  return out;
}

/** Word timetable: every table in the file. */
export async function gridsFromDocx(buf: ArrayBuffer): Promise<string[][][]> {
  const mammoth = (await import('mammoth')).default;
  const { value } = await mammoth.convertToHtml({ arrayBuffer: buf });
  const dom = new DOMParser().parseFromString(value, 'text/html');
  return Array.from(dom.querySelectorAll('table')).map((t) => tableToGrid(t));
}

function tableToGrid(table: HTMLTableElement): string[][] {
  const grid: string[][] = [];
  const rows = Array.from(table.rows);
  rows.forEach((tr, r) => {
    grid[r] ??= [];
    let c = 0;
    for (const td of Array.from(tr.cells)) {
      while (grid[r][c] !== undefined) c++;
      const text = Array.from(td.querySelectorAll('p')).map((p) => p.textContent ?? '').join('\n') || td.textContent || '';
      const rs = td.rowSpan || 1;
      const cs = td.colSpan || 1;
      for (let i = 0; i < rs; i++) for (let j = 0; j < cs; j++) ((grid[r + i] ??= [])[c + j] = text.trim());
      c += cs;
    }
  });
  return grid.map((r) => Array.from(r, (x) => x ?? ''));
}

/** PDF timetable: rebuild the table from where words sit on the page. */
export async function gridsFromPdf(buf: ArrayBuffer): Promise<string[][][]> {
  const { pdfjs } = await import('./pdf');
  const m = await pdfjs();
  const task = m.getDocument({ data: new Uint8Array(buf) });
  const doc = await task.promise;
  const grids: string[][][] = [];
  for (let p = 1; p <= Math.min(doc.numPages, 4); p++) {
    const content = await (await doc.getPage(p)).getTextContent();
    const items = content.items
      .filter((it): it is typeof it & { str: string; transform: number[]; width: number; height: number } => 'str' in it && !!it.str.trim())
      .map((it) => ({ s: it.str.trim(), x: it.transform[4], y: it.transform[5], w: it.width, h: Math.abs(it.transform[3]) || it.height || 8 }));
    if (!items.length) continue;
    // Rows: words at nearly the same height.
    const rows: (typeof items)[] = [];
    for (const it of [...items].sort((a, b) => b.y - a.y)) {
      const row = rows.find((r) => Math.abs(r[0].y - it.y) < Math.max(3, it.h * 0.6));
      if (row) row.push(it);
      else rows.push([it]);
    }
    // Columns: the x positions where a time or a day label starts.
    const anchors = items.filter((it) => timeRange(it.s) || dayOf(it.s) !== null).map((it) => it.x).sort((a, b) => a - b);
    const cols: number[] = [];
    for (const x of anchors) if (!cols.length || x - cols[cols.length - 1] > 25) cols.push(x);
    if (cols.length < 2) continue;
    const colOf = (x: number) => {
      let best = 0;
      for (let i = 0; i < cols.length; i++) if (x >= cols[i] - 12) best = i;
      return best;
    };
    grids.push(
      rows.map((r) => {
        const cells: string[] = Array(cols.length).fill('');
        for (const it of r.sort((a, b) => a.x - b.x)) cells[colOf(it.x)] = (cells[colOf(it.x)] + ' ' + it.s).trim();
        return cells;
      }),
    );
  }
  await task.destroy();
  return grids;
}

export async function readTimetable(file: File): Promise<ClassEntry[]> {
  const buf = await file.arrayBuffer();
  const grids = /\.pdf$/i.test(file.name) ? await gridsFromPdf(buf) : await gridsFromDocx(buf);
  // Use the table that yields the most classes.
  let best: ClassEntry[] = [];
  for (const g of grids) {
    const c = parseGrid(g);
    if (c.length > best.length) best = c;
  }
  return best;
}

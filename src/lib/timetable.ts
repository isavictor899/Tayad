// Reads a class timetable from a Word or PDF file into weekly classes you can check and edit.
// Handles the two common layouts: days down the side with times across the top, or the other way round,
// plus simple lists ("Monday | 8:00–10:00 | Surgery | LT2") and lecture schedules with a date per row.
import { linesOf, pageRules, tablesFromRules, type Table, type Word } from './pdfTable';

export interface ClassEntry {
  day: number; // 0 = Sunday … 6 = Saturday
  starts: string; // "08:00"
  ends: string | null;
  title: string;
  venue: string | null;
  lecturer: string | null;
  /** Set for a one-off lecture ("2026-01-14"); empty for a class that repeats every week. */
  on_date?: string | null;
  /** The course a dated lecture belongs to, e.g. "SURG 400". */
  course?: string | null;
  /** Whose class it is, when one timetable covers several, e.g. "BSc Year 4". Not saved. */
  cohort?: string | null;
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
  // "Effective date: 07-04-2026–19-06-2026" is not a time.
  if (/\d{1,2}[-./]\d{1,2}[-./]\d{4}/.test(s)) return null;
  const m = s
    .replace(/\s+/g, ' ')
    .replace(/(\d{1,2}[.:]\d{2})[.:]\d{2}/g, '$1') // "7.30.00-9AM"
    .replace(/(\d{1,2})-(00|15|30|45)(?=\s*[ap]\.?m)/gi, '$1:$2') // "9-00AM - 1PM"
    .match(/(\d{1,2})(?:[:.](\d{2})|(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?\s*(?:-|–|—|to)\s*(\d{1,2})(?:[:.](\d{2})|(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?/i);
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

const NOT_A_CLASS = /^(break|tea ?break|lunch|lunch ?break|free|-|—|–|n\/a|none|x|\.|games|chapel|private study)$/i;

/** Breaks and blanks, including LUNCH written down the column one letter per day. */
function notAClass(cell: string): boolean {
  if (/^\p{L}$/u.test(cell) || NOT_A_CLASS.test(cell)) return true;
  return NOT_A_CLASS.test(cell.replace(/\s+/g, ''));
}

const VENUE_LINE = /^(venue:?\s*)?((lt|lh|rm|room|hall|lab|ward|theatre|clinic|block|skills lab|lecture (theatre|hall)|opd|mch|ccc)\b|(lt|lh|rm)\s?\d+\b)/i;
const VENUE_WORD = /\b(lt|lh|hall|room|lab|ward|theatre|clinic)\b|\b(lt|lh|rm)\s?\d+/i;

/** Splits a cell like "Surgery\nLT 2\nDr. Kamau" into a class title, venue and lecturer. */
export function splitCell(text: string): { title: string; venue: string | null; lecturer: string | null } {
  const lines = text
    .replace(/([A-Za-z])(Dr\.)/g, '$1\n$2')
    .replace(/(\([^()\n]*)\n(?!Dr)([^()\n]*\))/g, '$1 $2') // a bracket that wraps onto the next line
    .split(/\n|\s{3,}|\s\|\s/).map((l) => l.trim()).filter(Boolean);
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
  // "Ward Work" on its own is the class, not where it is.
  return title ? { title, venue, lecturer } : { title: venue ?? text.trim(), venue: null, lecturer };
}

const COHORT = /\b(BSc|MBChB|Diploma|Dip|MMed)\b\.?\s*(?:YEAR|YR|Y)\.?\s*(\d)/gi;
const PROGRAMMES: Record<string, string> = { bsc: 'BSc', mbchb: 'MBChB', diploma: 'Diploma', dip: 'Diploma', mmed: 'MMed' };

/** A master timetable puts several classes in one cell, each starting with who it is for: "BSc YR 4 REPH 400 …". */
export function splitCohorts(cell: string): Pick<ClassEntry, 'title' | 'venue' | 'lecturer' | 'cohort'>[] {
  const marks = [...cell.matchAll(COHORT)];
  if (!marks.length) return [splitCell(cell)];
  return marks.map((m, i) => ({
    ...splitCell(cell.slice(m.index! + m[0].length, marks[i + 1]?.index).trim()),
    cohort: `${PROGRAMMES[m[1].toLowerCase()]} Year ${m[2]}`,
  }));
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
        if (c === dayCol || !cell || notAClass(cell)) return;
        const t = timeRange(header[c] ?? '');
        if (!t) return;
        for (const e of splitCohorts(cell)) out.push({ day: day!, starts: t[0], ends: t[1], ...e });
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
        if (c === tc || !cell || notAClass(cell)) return;
        const d = dayOf(header[c] ?? '');
        if (d === null) return;
        for (const e of splitCohorts(cell)) out.push({ day: d, starts: t[0], ends: t[1], ...e });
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
    if (!rest || notAClass(rest)) continue;
    out.push({ day, starts: t[0], ends: t[1], ...splitCell(rest) });
  }
  return merge(out);
}

export interface Course {
  title: string;
  lecturer: string | null;
}

const COURSE_CODE = /^([A-Z]{3,5})\s?(\d{3})\b[\s:–-]*/;

/** Reads the course list some timetables print above the week: number, code, title, credits, lecturer. */
export function courseList(grids: string[][][]): Map<string, Course> {
  const out = new Map<string, Course>();
  for (const row of grids.flat()) {
    const line = row.join(' ').replace(/\s+/g, ' ').trim();
    const m = line.match(/^(?:\d{1,2}\.?\s+)?([A-Z]{3,5})\s?(\d{3})\s+(.+?)\s+\d\.\d\b\s*(.*)$/);
    if (m) out.set(`${m[1]} ${m[2]}`, { title: m[3], lecturer: m[4] || null });
  }
  return out;
}

/** "MEDS 420 Dermatology" → "Dermatology (MEDS 420)", with gaps filled from the course list; "GRAND ROUND" → "Grand round". */
export function nameClass(c: ClassEntry, courses: Map<string, Course>): ClassEntry {
  const m = c.title.match(COURSE_CODE);
  if (m) {
    const code = `${m[1]} ${m[2]}`;
    const course = courses.get(code);
    const name = c.title.slice(m[0].length).trim() || course?.title;
    return { ...c, title: name ? `${soften(name)} (${code})` : code, lecturer: c.lecturer ?? course?.lecturer ?? null };
  }
  return { ...c, title: soften(c.title) };
}

/** "GRAND ROUND" → "Grand round". Short words may be abbreviations (ENT, RH), so anything with one is left alone. */
const soften = (s: string) => (/^[A-Z]{4,}( [A-Z]{4,})+$|^[A-Z]{6,}$/.test(s) ? s[0] + s.slice(1).toLowerCase() : s);

/** The classes in a file's tables: the week comes from whichever table yields the most. */
export function classesFrom(grids: string[][][]): ClassEntry[] {
  let best: ClassEntry[] = [];
  for (const g of grids) {
    const c = parseGrid(g);
    if (c.length > best.length) best = c;
  }
  const courses = courseList(grids);
  return best.map((c) => nameClass(c, courses));
}

/** Joins a class over two adjacent slots, and drops repeats left by merged cells. */
function merge(list: ClassEntry[]): ClassEntry[] {
  const sorted = [...list].sort((a, b) => a.day - b.day || a.starts.localeCompare(b.starts));
  const same = (a: ClassEntry, b: ClassEntry) =>
    a.day === b.day && (a.cohort ?? null) === (b.cohort ?? null) && a.lecturer === b.lecturer && a.title.toLowerCase().replace(/s$/, '') === b.title.toLowerCase().replace(/s$/, '');
  const out: ClassEntry[] = [];
  for (const c of sorted) {
    if (out.some((p) => same(p, c) && p.starts === c.starts)) continue;
    const prev = out.find((p) => same(p, c) && p.ends && p.ends === c.starts);
    if (prev) prev.ends = c.ends;
    else out.push({ ...c });
  }
  return out;
}

interface Read {
  grids: string[][][];
  /** Everything outside the tables. */
  text: string;
}

/** Word timetable: every table in the file. */
export async function gridsFromDocx(buf: ArrayBuffer): Promise<Read> {
  const mammoth = (await import('mammoth')).default;
  const { value } = await mammoth.convertToHtml({ arrayBuffer: buf });
  const dom = new DOMParser().parseFromString(value, 'text/html');
  const tables = Array.from(dom.querySelectorAll('table'));
  const grids = tables.map((t) => tableToGrid(t));
  tables.forEach((t) => t.remove());
  return { grids, text: Array.from(dom.body.children, (e) => e.textContent ?? '').join('\n') };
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

/** Rebuilds a table with no lines around its cells from where its words sit. Null when the page has no timetable columns. */
export function gridFromWords(words: Word[]): string[][] | null {
  const lines = linesOf(words);
  // Columns: the x positions where a time or a day label starts.
  const anchors = lines.flat().filter((it) => timeRange(it.s) || dayOf(it.s) !== null).map((it) => it.x).sort((a, b) => a - b);
  const cols: number[] = [];
  for (const x of anchors) if (!cols.length || x - cols[cols.length - 1] > 25) cols.push(x);
  if (cols.length < 2) return null;
  const colOf = (x: number) => {
    let best = 0;
    for (let i = 0; i < cols.length; i++) if (x >= cols[i] - 12) best = i;
    return best;
  };
  const toCells = (line: Word[]) => {
    const cells: string[] = Array(cols.length).fill('');
    for (const it of line) cells[colOf(it.x)] = (cells[colOf(it.x)] + ' ' + it.s).trim();
    return cells;
  };

  // Days down the side: gather every line of a day into one row.
  const head = lines.findIndex((l) => l.filter((it) => timeRange(it.s)).length >= 2);
  const body = head >= 0 ? lines.slice(head + 1) : [];
  const names = body.map((l) => l[0]).filter((it) => dayOf(it.s) !== null);
  const labels = names.map((it) => it.y);
  if (labels.length < 2) return lines.map(toCells);
  // Text above the first day's label means labels sit mid-row, so days meet halfway between labels.
  const centred = body[0][0].y > labels[0];
  const tops = labels.map((y, i) => (i === 0 ? Infinity : centred ? (labels[i - 1] + y) / 2 : y + 3));
  const days = labels.map(() => Array<string>(cols.length).fill(''));
  // Notes under the table don't belong to the last day.
  const n = labels.length;
  const floor = centred ? labels[n - 1] - (labels[n - 2] - labels[n - 1]) / 2 : -Infinity;
  for (const l of body) {
    if (l[0].y < floor) continue;
    const d = tops.filter((t) => l[0].y <= t).length - 1;
    toCells(l).forEach((c, i) => c && (days[d][i] += (days[d][i] ? '\n' : '') + c));
  }
  names.forEach((l, i) => (days[i][colOf(l.x)] = l.s));
  return [...lines.slice(0, head + 1).map(toCells), ...days];
}

/** PDF timetable: from the lines around its cells, or failing that from where words sit on the page. */
export async function gridsFromPdf(buf: ArrayBuffer, useRules = true): Promise<Read> {
  const { pdfjs } = await import('./pdf');
  const m = await pdfjs();
  const task = m.getDocument({ data: new Uint8Array(buf) });
  const doc = await task.promise;
  const tables: Table[] = [];
  const loose: string[][][] = [];
  let text = '';
  for (let p = 1; p <= Math.min(doc.numPages, 6); p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const words = content.items
      .filter((it): it is typeof it & { str: string; transform: number[]; width: number; height: number } => 'str' in it && !!it.str.trim())
      .map((it) => ({ s: it.str.trim(), x: it.transform[4], y: it.transform[5], w: it.width, h: Math.abs(it.transform[3]) || it.height || 8 }));
    if (!words.length) continue;
    text += linesOf(words).map((l) => l.map((w) => w.s).join(' ')).join('\n') + '\n';
    const { h, v } = useRules ? await pageRules(page, m.OPS as unknown as Record<string, number>) : { h: [], v: [] };
    const found = tablesFromRules(words, h, v);
    for (const t of found) {
      // A table that runs over the page carries on with the same columns and no heading.
      const prev = tables[tables.length - 1];
      const goesOn = p > 1 && t === found[0] && prev?.xs.length === t.xs.length && prev.xs.every((x, i) => Math.abs(x - t.xs[i]) < 5);
      if (goesOn) prev.rows.push(...t.rows);
      else tables.push(t);
    }
    if (!found.length) {
      const grid = gridFromWords(words);
      if (grid) loose.push(grid);
    }
  }
  await task.destroy();
  return { grids: [...tables.map((t) => t.rows), ...loose], text };
}

export interface Timetable {
  /** Weekly classes, or a list of lectures with a date each. */
  kind: 'weekly' | 'dated';
  classes: ClassEntry[];
  /** For a dated schedule: the course it is for. */
  course: string | null;
  /** Mistakes in the file that were corrected or need a look. */
  notes: string[];
}

export async function readTimetable(file: File): Promise<Timetable> {
  const buf = await file.arrayBuffer();
  if (/\.pdf$/i.test(file.name)) return understand(await gridsFromPdf(buf));
  if (/\.doc$/i.test(file.name)) {
    const { docTables, docText } = await import('./oldWord');
    return understand(docTables(await docText(buf)));
  }
  return understand(await gridsFromDocx(buf));
}

export function understand({ grids, text }: Read): Timetable {
  const dated = datedLectures(grids, text);
  if (dated.classes.length >= 2) return dated;
  return { kind: 'weekly', classes: classesFrom(grids), course: null, notes: [] };
}

const DATE = /(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/;
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** Day, month (1–12) and year as a real date, or null for one like 31 February. */
const real = (d: number, m: number, y: number) => {
  const t = new Date(y, m - 1, d);
  return t.getMonth() === m - 1 && t.getDate() === d ? t : null;
};
const nice = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** A lecture schedule: a row per lecture with its date, time, topic and lecturer. */
export function datedLectures(grids: string[][][], text: string): Timetable {
  const notes: string[] = [];
  const rows: { date: Date; says: number | null; entry: ClassEntry }[] = [];
  for (const grid of grids) {
    const head = grid.find((r) => r.some((c) => /^\s*date\s*$/i.test(c)));
    const col = (re: RegExp) => head?.findIndex((c) => re.test(c)) ?? -1;
    const [topicCol, lecturerCol, venueCol] = [col(/topic|title|content|subject/i), col(/lecturer|facilitator|tutor/i), col(/venue|room|place/i)];
    for (const r of grid) {
      const dc = r.findIndex((c) => DATE.test(c));
      if (dc < 0) continue;
      const tc = r.findIndex((c, i) => i !== dc && timeRange(c));
      if (tc < 0) continue;
      const m = r[dc].match(DATE)!;
      const date = real(+m[1], +m[2], +m[3] < 100 ? 2000 + +m[3] : +m[3]);
      if (!date) {
        notes.push(`Left out "${r[dc].replace(/\s+/g, ' ').trim()}": there is no such date.`);
        continue;
      }
      const dayCell = r.findIndex((c, i) => i !== tc && dayOf(c.trim().split(/\s+/)[0] ?? '') !== null);
      const spare = r.map((_, i) => i).filter((i) => ![dc, tc, dayCell, lecturerCol, venueCol].includes(i));
      const pick = topicCol >= 0 ? topicCol : spare.sort((a, b) => r[b].length - r[a].length)[0];
      const topic = (r[pick] ?? '').replace(/\s+/g, ' ').trim();
      if (!topic) continue;
      const t = timeRange(r[tc])!;
      const cell = (i: number) => (i >= 0 ? (r[i] ?? '').replace(/\s+/g, ' ').trim() : '') || null;
      rows.push({
        date,
        says: dayCell >= 0 ? dayOf(r[dayCell].trim().split(/\s+/)[0]) : null,
        entry: { day: 0, starts: t[0], ends: t[1], title: topic, venue: cell(venueCol), lecturer: cell(lecturerCol) },
      });
    }
  }

  // Schedules get copied from last year: check each date against the weekday the file gives for it.
  const heading = [...text.matchAll(/\b(sun|mon|tues|wednes|thurs|fri|satur)days?\s+(?:at\s+)?\d{1,2}[^\n]*/gi)].map((m) => dayOf(m[1])!);
  if (rows.every((r) => r.says === null) && new Set(heading).size === 1) rows.forEach((r) => (r.says = heading[0]));
  const wrong = rows.filter((r) => r.says !== null && r.date.getDay() !== r.says);
  if (rows.length > 1 && wrong.length > rows.length / 2) {
    for (const by of [1, -1]) {
      const moved = rows.map((r) => real(r.date.getDate(), r.date.getMonth() + 1, r.date.getFullYear() + by));
      if (moved.every((d, i) => d && (rows[i].says === null || d.getDay() === rows[i].says))) {
        const was = rows[0].date.getFullYear();
        const days = new Set(rows.map((r) => r.says));
        notes.push(`The file says ${was}, but its dates only fall on the right weekday${days.size === 1 && rows[0].says !== null ? ` (${DAY_NAMES[rows[0].says]})` : ''} in ${was + by}, so ${was + by} is used.`);
        moved.forEach((d, i) => (rows[i].date = d!));
        break;
      }
    }
  }
  rows.forEach((r, i) => {
    if (r.says === null || r.date.getDay() === r.says) return;
    const [d, m, y] = [r.date.getDate(), r.date.getMonth() + 1, r.date.getFullYear()];
    const before = rows[i - 1]?.date ?? new Date(0);
    const after = rows[i + 1]?.date ?? new Date(8.64e15);
    const fits = [real(d, m - 1, y), real(d, m + 1, y), real(d, m, y - 1), real(d, m, y + 1)].filter(
      (c): c is Date => !!c && c.getDay() === r.says && c >= before && c <= after,
    );
    if (fits.length === 1) {
      notes.push(`"${r.entry.title}" is dated ${nice(r.date)}, which isn't a ${DAY_NAMES[r.says]}. ${nice(fits[0])} fits the order, so that is used.`);
      r.date = fits[0];
    } else notes.push(`"${r.entry.title}" says ${DAY_NAMES[r.says]}, but ${nice(r.date)} is a ${DAY_NAMES[r.date.getDay()]}. Please check it.`);
  });

  const code = text.match(/\b([A-Z]{3,5})\s?(\d{3})\b/);
  const course = code ? `${code[1]} ${code[2]}` : null;
  const classes = rows
    .map((r) => nameClass({ ...r.entry, day: r.date.getDay(), on_date: iso(r.date), course }, new Map()))
    .sort((a, b) => a.on_date!.localeCompare(b.on_date!) || a.starts.localeCompare(b.starts));
  return { kind: 'dated', classes, course, notes };
}

/** What's on that day: weekly classes plus that date's lectures. A lecture takes the place of the weekly slot it fills. */
export function classesOn<T extends ClassEntry>(list: T[], date: Date): T[] {
  const key = iso(date);
  const dated = list.filter((c) => c.on_date === key);
  const weekly = list.filter((c) => !c.on_date && c.day === date.getDay());
  const filled = (w: T) => dated.some((d) => d.starts === w.starts || (d.course && w.title.includes(d.course) && w.starts < (d.ends ?? '24:00') && d.starts < (w.ends ?? '24:00')));
  return [...weekly.filter((w) => !filled(w)), ...dated].sort((a, b) => a.starts.localeCompare(b.starts));
}

export const todayIso = () => iso(new Date());
export { iso as isoDay };

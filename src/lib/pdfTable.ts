// Rebuilds tables in a PDF from the lines drawn around their cells, so tall rows, merged cells and
// several classes in one box end up where they belong.
import type { PDFPageProxy } from 'pdfjs-dist';

export interface Word {
  s: string;
  x: number;
  y: number; // baseline; grows upwards, as in PDF
  w: number;
  h: number;
}
/** A drawn line: at a fixed position, from one end to the other. */
export interface Rule {
  at: number;
  from: number;
  to: number;
}
export interface Table {
  xs: number[];
  rows: string[][];
}

/** Groups words into lines from top to bottom, joining pieces only a space apart ("9.00", "–", "1.00 PM"). */
export function linesOf(words: Word[]): Word[][] {
  const rows: Word[][] = [];
  for (const it of [...words].sort((a, b) => b.y - a.y)) {
    const row = rows.find((r) => Math.abs(r[0].y - it.y) < Math.max(3, it.h * 0.6));
    if (row) row.push(it);
    else rows.push([it]);
  }
  return rows.map((r) => {
    const out: Word[] = [];
    for (const it of [...r].sort((a, b) => a.x - b.x)) {
      const prev = out[out.length - 1];
      const gap = prev ? it.x - (prev.x + prev.w) : Infinity;
      if (prev && gap < it.h * 0.45) {
        prev.s += (gap > it.h * 0.1 ? ' ' : '') + it.s;
        prev.w = it.x + it.w - prev.x;
      } else out.push({ ...it });
    }
    return out;
  });
}

type M = number[];
const mul = (a: M, b: M): M => [
  a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
];

/** The straight lines drawn on a page: strokes, thin filled boxes, and the edges of outlined boxes. */
export async function pageRules(page: PDFPageProxy, OPS: Record<string, number>): Promise<{ h: Rule[]; v: Rule[] }> {
  const ops = await page.getOperatorList();
  const h: Rule[] = [];
  const v: Rule[] = [];
  let m: M = [1, 0, 0, 1, 0, 0];
  const stack: M[] = [];
  const box = (pts: number[][], fill: boolean) => {
    const x = pts.map((p) => p[0]);
    const y = pts.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)];
    const thinX = x1 - x0 < 3;
    const thinY = y1 - y0 < 3;
    if (thinX && thinY) return;
    if (thinY) h.push({ at: (y0 + y1) / 2, from: x0, to: x1 });
    else if (thinX) v.push({ at: (x0 + x1) / 2, from: y0, to: y1 });
    else if (!fill) {
      h.push({ at: y0, from: x0, to: x1 }, { at: y1, from: x0, to: x1 });
      v.push({ at: x0, from: y0, to: y1 }, { at: x1, from: y0, to: y1 });
    }
  };
  const strokes = new Set([OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
  const paints = new Set([...strokes, OPS.fill, OPS.eoFill]);
  ops.fnArray.forEach((fn, i) => {
    const args = ops.argsArray[i];
    if (fn === OPS.save) stack.push(m);
    else if (fn === OPS.restore) m = stack.pop() ?? m;
    else if (fn === OPS.transform) m = mul(m, args as M);
    else if (fn === OPS.paintFormXObjectBegin) {
      stack.push(m);
      if (args?.[0]) m = mul(m, args[0] as M);
    } else if (fn === OPS.paintFormXObjectEnd) m = stack.pop() ?? m;
    else if (fn === OPS.constructPath && paints.has(args[0])) {
      const data = args[1]?.[0] as ArrayLike<number> | null;
      if (!data) return;
      const fill = !strokes.has(args[0]);
      let pts: number[][] = [];
      let curved = false;
      const flush = () => {
        if (pts.length > 1 && !curved) {
          // An open stroke is separate segments; anything closed or filled is a box.
          if (fill || pts.length >= 4) box(pts, fill);
          else for (let k = 1; k < pts.length; k++) box([pts[k - 1], pts[k]], false);
        }
        pts = [];
        curved = false;
      };
      const pt = (k: number) => [m[0] * data[k] + m[2] * data[k + 1] + m[4], m[1] * data[k] + m[3] * data[k + 1] + m[5]];
      for (let k = 0; k < data.length; ) {
        const op = data[k++];
        if (op === 0) (flush(), pts.push(pt(k)), (k += 2));
        else if (op === 1) (pts.push(pt(k)), (k += 2));
        else if (op === 2) ((curved = true), (k += 6));
        else if (op === 3) ((curved = true), (k += 4));
      }
      flush();
    }
  });
  return { h, v };
}

const cluster = (ns: number[], tol = 3): number[] => {
  const out: number[] = [];
  for (const n of [...ns].sort((a, b) => a - b)) if (!out.length || n - out[out.length - 1] > tol) out.push(n);
  return out;
};
/** Do the lines at this position cover the point? */
const drawn = (rules: Rule[], at: number, p: number) => rules.some((r) => Math.abs(r.at - at) <= 3 && r.from - 1 <= p && r.to + 1 >= p);

/** Every ruled table on the page, top to bottom. A merged cell's text is repeated in each place it covers. */
export function tablesFromRules(words: Word[], h: Rule[], v: Rule[]): Table[] {
  // Vertical lines that touch or overlap in height belong to the same table.
  const spans: { lo: number; hi: number }[] = [];
  for (const r of [...v].sort((a, b) => a.from - b.from)) {
    const last = spans[spans.length - 1];
    if (last && r.from <= last.hi + 3) last.hi = Math.max(last.hi, r.to);
    else spans.push({ lo: r.from, hi: r.to });
  }
  const out: Table[] = [];
  for (const { lo, hi } of spans.reverse()) {
    const vs = v.filter((r) => r.from >= lo - 1 && r.to <= hi + 1);
    const hs = h.filter((r) => r.at >= lo - 3 && r.at <= hi + 3);
    const xs = cluster(vs.map((r) => r.at));
    const ys = cluster(hs.map((r) => r.at)).reverse();
    const nc = xs.length - 1;
    const nr = ys.length - 1;
    if (nc < 2 || nr < 2) continue;
    const parent = Array.from({ length: nr * nc }, (_, i) => i);
    const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])));
    for (let r = 0; r < nr; r++)
      for (let c = 0; c < nc; c++) {
        if (c + 1 < nc && !drawn(vs, xs[c + 1], (ys[r] + ys[r + 1]) / 2)) parent[root(r * nc + c + 1)] = root(r * nc + c);
        if (r + 1 < nr && !drawn(hs, ys[r + 1], (xs[c] + xs[c + 1]) / 2)) parent[root((r + 1) * nc + c)] = root(r * nc + c);
      }
    const cells = new Map<number, Word[]>();
    for (const w of words) {
      const x = w.x + Math.min(w.w / 2, 6);
      const y = w.y + w.h * 0.3;
      const c = xs.findIndex((a, i) => i < nc && x >= a && x < xs[i + 1]);
      const r = ys.findIndex((a, i) => i < nr && y <= a && y > ys[i + 1]);
      if (c < 0 || r < 0) continue;
      const k = root(r * nc + c);
      cells.set(k, [...(cells.get(k) ?? []), w]);
    }
    const text = new Map([...cells].map(([k, ws]) => [k, linesOf(ws).map((l) => l.map((w) => w.s).join(' ')).join('\n')]));
    out.push({ xs, rows: Array.from({ length: nr }, (_, r) => Array.from({ length: nc }, (_, c) => text.get(root(r * nc + c)) ?? '')) });
  }
  return out;
}

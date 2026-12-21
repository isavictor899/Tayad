import { linesToHtml } from '../html';
import type { Extracted, ExtractedSection } from '../types';
import { splitLong } from './sections';

/** The slice of pdf.js we use, so tests can pass the Node build and the app the browser build. */
export interface PdfjsLike {
  getDocument(src: { data: Uint8Array; isEvalSupported?: boolean; useSystemFonts?: boolean }): {
    promise: Promise<PdfDoc>;
    destroy(): Promise<void>;
  };
}
interface PdfDoc {
  numPages: number;
  getPage(n: number): Promise<{ getTextContent(): Promise<{ items: unknown[] }>; cleanup?: () => void }>;
  getOutline(): Promise<OutlineItem[] | null>;
  getDestination(id: string): Promise<unknown[] | null>;
  getPageIndex(ref: unknown): Promise<number>;
}
interface OutlineItem {
  title: string;
  dest: string | unknown[] | null;
}
interface TextItem {
  str: string;
  transform: number[];
  height?: number;
  hasEOL?: boolean;
}

interface Line {
  text: string;
  size: number;
}

/** Below this many characters per page we assume a scan with no text layer. */
const SCAN_CHARS_PER_PAGE = 40;
const PAGES_PER_CHUNK = 4;
const CHAPTER_CHUNK_PAGES = 6;

async function pageLines(doc: PdfDoc, n: number): Promise<Line[]> {
  const page = await doc.getPage(n);
  const tc = await page.getTextContent();
  const lines: { y: number; parts: { x: number; s: string }[]; size: number }[] = [];
  for (const raw of tc.items) {
    const it = raw as TextItem;
    if (typeof it.str !== 'string' || !it.transform) continue;
    const size = Math.hypot(it.transform[0], it.transform[1]) || it.height || 0;
    const y = Math.round(it.transform[5]);
    let line = lines.find((l) => Math.abs(l.y - y) <= Math.max(2, size * 0.3));
    if (!line) {
      line = { y, parts: [], size };
      lines.push(line);
    }
    line.parts.push({ x: it.transform[4], s: it.str });
    line.size = Math.max(line.size, size);
  }
  page.cleanup?.();
  return lines
    .sort((a, b) => b.y - a.y)
    .map((l) => ({
      text: l.parts.sort((a, b) => a.x - b.x).map((p) => p.s).join('').replace(/\s+/g, ' ').trim(),
      size: l.size,
    }))
    .filter((l) => l.text);
}

function median(nums: number[]): number {
  if (!nums.length) return 0;
  const s = [...nums].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

async function outlineStarts(doc: PdfDoc): Promise<{ title: string; page: number }[]> {
  try {
    const outline = await doc.getOutline();
    if (!outline || outline.length < 2) return [];
    const out: { title: string; page: number }[] = [];
    for (const item of outline) {
      const dest = typeof item.dest === 'string' ? await doc.getDestination(item.dest) : item.dest;
      if (!dest || !dest[0]) continue;
      out.push({ title: item.title.trim(), page: (await doc.getPageIndex(dest[0])) + 1 });
    }
    return out.sort((a, b) => a.page - b.page);
  } catch {
    return [];
  }
}

export async function extractPdf(
  data: ArrayBuffer | Uint8Array,
  pdfjs: PdfjsLike,
  title: string,
  onProgress?: (done: number, total: number) => void,
): Promise<Extracted> {
  const task = pdfjs.getDocument({ data: new Uint8Array(data.slice(0)), isEvalSupported: false });
  const doc = await task.promise;
  try {
    const pages: Line[][] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      pages.push(await pageLines(doc, n));
      onProgress?.(n, doc.numPages);
    }
    const chars = pages.reduce((s, p) => s + p.reduce((t, l) => t + l.text.length, 0), 0);
    const base = { title, fileType: 'pdf' as const, pages: doc.numPages };
    if (chars / doc.numPages < SCAN_CHARS_PER_PAGE) return { ...base, needsOcr: true, sections: [] };

    const body = median(pages.flat().map((l) => l.size));
    const isHeading = (l: Line) => l.size >= body * 1.3 && l.text.length <= 120 && /[a-z]/i.test(l.text);
    const pageRange = (from: number, to: number) => pages.slice(from - 1, to);
    const sectionFromPages = (heading: string | null, from: number, to: number): ExtractedSection => {
      const lines = pageRange(from, to).flatMap((p) => p.map((l) => l.text).concat(['']));
      const html = linesToHtml(lines);
      return { heading, html, text: lines.join('\n').trim(), pageFrom: from, pageTo: to };
    };

    let sections: ExtractedSection[] = [];
    const chapters = await outlineStarts(doc);
    if (chapters.length) {
      // Books: one section per bookmark (chapter), chunked so long chapters stay readable.
      if (chapters[0].page > 1) chapters.unshift({ title: 'Front matter', page: 1 });
      chapters.forEach((ch, i) => {
        const end = (chapters[i + 1]?.page ?? doc.numPages + 1) - 1;
        for (let from = ch.page, part = 1; from <= Math.max(ch.page, end); from += CHAPTER_CHUNK_PAGES, part++) {
          const to = Math.min(end, from + CHAPTER_CHUNK_PAGES - 1);
          sections.push(sectionFromPages(part === 1 ? ch.title : `${ch.title} (cont., p. ${from})`, from, Math.max(from, to)));
        }
      });
    } else if (pages.flat().some(isHeading)) {
      // Notes: split at visually larger heading lines.
      let cur: { heading: string | null; lines: string[]; from: number; to: number } | null = null;
      pages.forEach((p, idx) => {
        const pageNo = idx + 1;
        for (const l of p) {
          if (isHeading(l)) {
            if (cur) sections.push(...finish(cur));
            cur = { heading: l.text, lines: [], from: pageNo, to: pageNo };
          } else {
            cur ??= { heading: null, lines: [], from: pageNo, to: pageNo };
            cur.lines.push(l.text);
            cur.to = pageNo;
          }
        }
        cur?.lines.push('');
      });
      if (cur) sections.push(...finish(cur));
    } else {
      for (let from = 1; from <= doc.numPages; from += PAGES_PER_CHUNK) {
        const to = Math.min(doc.numPages, from + PAGES_PER_CHUNK - 1);
        sections.push(sectionFromPages(from === to ? `Page ${from}` : `Pages ${from}–${to}`, from, to));
      }
    }
    sections = sections.filter((s) => s.text.trim() || s.heading).flatMap((s) => splitLong(s));
    return { ...base, needsOcr: false, sections };
  } finally {
    await task.destroy();
  }
}

function finish(cur: { heading: string | null; lines: string[]; from: number; to: number }): ExtractedSection[] {
  const html = linesToHtml(cur.lines);
  return [{ heading: cur.heading, html, text: cur.lines.join('\n').trim(), pageFrom: cur.from, pageTo: cur.to }];
}

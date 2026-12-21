import { htmlToText } from '../html';
import type { ExtractedSection } from '../types';

export const MAX_SECTION_CHARS = 12000;

/** Splits HTML into sections at h1–h3, so each topic in a document becomes its own readable note. */
export function splitHtmlByHeadings(html: string, fallbackHeading: string | null = null): ExtractedSection[] {
  const re = /<h([1-3])[^>]*>([\s\S]*?)<\/h\1>/gi;
  const marks: { index: number; end: number; heading: string }[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) marks.push({ index: m.index, end: re.lastIndex, heading: htmlToText(m[2]) });

  const out: ExtractedSection[] = [];
  const push = (heading: string | null, body: string, headingHtml = '') => {
    const text = htmlToText(body);
    if (!text && !heading) return;
    out.push(...splitLong({ heading, html: headingHtml + body.trim(), text }));
  };

  if (!marks.length) {
    push(fallbackHeading, html);
    return out;
  }
  if (marks[0].index > 0) push(fallbackHeading, html.slice(0, marks[0].index));
  marks.forEach((mk, i) => {
    const next = marks[i + 1]?.index ?? html.length;
    const body = html.slice(mk.end, next);
    // A heading immediately followed by a sub-heading still gets its own (short) section.
    push(mk.heading || fallbackHeading, body);
  });
  return out.filter((s) => s.text.length > 0 || s.heading);
}

/** Keeps sections readable on a phone: long ones are split at paragraph boundaries. */
export function splitLong(s: ExtractedSection, max = MAX_SECTION_CHARS): ExtractedSection[] {
  if (s.text.length <= max) return [s];
  const blocks = s.html.split(/(?<=<\/(?:p|table|ul|ol|h[1-6])>)/i);
  const parts: ExtractedSection[] = [];
  let cur = '';
  const flush = () => {
    if (!cur.trim()) return;
    const n = parts.length + 1;
    parts.push({ ...s, heading: n === 1 ? s.heading : `${s.heading ?? 'Continued'} (part ${n})`, html: cur, text: htmlToText(cur) });
    cur = '';
  };
  for (const b of blocks) {
    if (htmlToText(cur + b).length > max && cur) flush();
    cur += b;
  }
  flush();
  return parts;
}

import type { Extracted } from '../types';
import { htmlToText } from '../html';
import { splitHtmlByHeadings } from './sections';

export interface MammothLike {
  convertToHtml(input: { arrayBuffer: ArrayBuffer } | { buffer: Uint8Array }): Promise<{ value: string }>;
}

export async function extractDocx(
  input: { arrayBuffer: ArrayBuffer } | { buffer: Uint8Array },
  mammoth: MammothLike,
  fallbackTitle: string,
): Promise<Extracted> {
  let { value: html } = await mammoth.convertToHtml(input);
  // Word's "Title" style arrives as a plain paragraph before the first heading: use it as the title.
  let title = fallbackTitle;
  const lead = /^\s*<p>([^<]{2,90})<\/p>/.exec(html);
  const firstHeading = html.search(/<h[1-3][\s>]/i);
  if (lead && firstHeading > 0 && lead.index + lead[0].length <= firstHeading) {
    title = htmlToText(lead[1]);
    html = html.slice(lead[0].length);
  }
  return { title, fileType: 'docx', needsOcr: false, sections: splitHtmlByHeadings(html, title) };
}

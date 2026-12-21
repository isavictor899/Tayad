import type { Extracted } from '../types';
import { escapeHtml, linesToHtml } from '../html';
import { splitHtmlByHeadings } from './sections';

/** Plain text or Markdown notes. Markdown headings (#, ##, ###) start new sections. */
export function extractText(content: string, title: string): Extracted {
  const html = content
    .split(/\n(?=#{1,3}\s)/)
    .map((block) => {
      const h = /^(#{1,3})\s+(.+)\n?/.exec(block);
      const rest = h ? block.slice(h[0].length) : block;
      return (h ? `<h${h[1].length}>${escapeHtml(h[2].trim())}</h${h[1].length}>` : '') + linesToHtml(rest.split('\n'));
    })
    .join('\n');
  return { title, fileType: 'text', needsOcr: false, sections: splitHtmlByHeadings(html, title) };
}

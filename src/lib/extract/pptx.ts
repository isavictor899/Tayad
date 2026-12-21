import type { Extracted, ExtractedSection } from '../types';
import { decodeEntities, escapeHtml } from '../html';
import { splitLong } from './sections';

export interface JSZipLike {
  loadAsync(data: ArrayBuffer | Uint8Array): Promise<{
    files: Record<string, unknown>;
    file(name: string): { async(type: 'string'): Promise<string> } | null;
  }>;
}

const SLIDES_PER_SECTION = 8;

interface Shape {
  ph: string | null;
  paras: string[];
}

function shapes(xml: string): Shape[] {
  const out: Shape[] = [];
  for (const sp of xml.match(/<p:sp\b[\s\S]*?<\/p:sp>/g) ?? []) {
    const ph = /<p:ph\b[^>]*?(?:type="([^"]+)")?[^>]*\/?>/.exec(sp);
    const paras = (sp.match(/<a:p\b[\s\S]*?<\/a:p>/g) ?? [])
      .map((p) => decodeEntities((p.match(/<a:t>([\s\S]*?)<\/a:t>/g) ?? []).map((t) => t.replace(/<\/?a:t>/g, '')).join('')).trim())
      .filter(Boolean);
    out.push({ ph: ph ? (ph[1] ?? 'body') : null, paras });
  }
  return out;
}

export async function extractPptx(data: ArrayBuffer | Uint8Array, JSZip: JSZipLike, fallbackTitle: string): Promise<Extracted> {
  const zip = await JSZip.loadAsync(data);
  const slideNames = Object.keys(zip.files)
    .map((n) => /^ppt\/slides\/slide(\d+)\.xml$/.exec(n))
    .filter((m): m is RegExpExecArray => !!m)
    .sort((a, b) => Number(a[1]) - Number(b[1]));

  const slides: { title: string; bullets: string[]; notes: string[] }[] = [];
  for (const m of slideNames) {
    const xml = (await zip.file(m[0])?.async('string')) ?? '';
    const sh = shapes(xml);
    const titleShape = sh.find((s) => s.ph === 'title' || s.ph === 'ctrTitle');
    const title = titleShape?.paras.join(' ') ?? sh.find((s) => s.paras.length)?.paras[0] ?? `Slide ${m[1]}`;
    const bullets = sh.filter((s) => s !== titleShape).flatMap((s) => s.paras).filter((p) => p !== title);

    // Speaker notes live in a separate file linked from the slide's relationships.
    const rels = (await zip.file(`ppt/slides/_rels/slide${m[1]}.xml.rels`)?.async('string')) ?? '';
    const notesTarget = /Target="\.\.\/notesSlides\/(notesSlide\d+\.xml)"/.exec(rels)?.[1];
    let notes: string[] = [];
    if (notesTarget) {
      const nx = (await zip.file(`ppt/notesSlides/${notesTarget}`)?.async('string')) ?? '';
      notes = shapes(nx).filter((s) => s.ph === 'body').flatMap((s) => s.paras);
    }
    slides.push({ title, bullets, notes });
  }

  const sections: ExtractedSection[] = [];
  for (let i = 0; i < slides.length; i += SLIDES_PER_SECTION) {
    const group = slides.slice(i, i + SLIDES_PER_SECTION);
    const html = group
      .map(
        (s) =>
          `<h3>${escapeHtml(s.title)}</h3>` +
          (s.bullets.length ? `<ul>${s.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>` : '') +
          (s.notes.length ? `<p><em>Notes:</em> ${escapeHtml(s.notes.join(' '))}</p>` : ''),
      )
      .join('\n');
    const text = group.map((s) => [s.title, ...s.bullets, ...s.notes].join('\n')).join('\n\n');
    sections.push(...splitLong({ heading: group[0].title, html, text, pageFrom: i + 1, pageTo: i + group.length }));
  }
  return { title: slides[0]?.title || fallbackTitle, fileType: 'pptx', pages: slides.length, needsOcr: false, sections };
}

// The start of a file's text: used to sort files whose names say nothing ("kk.pdf", "group 11.pptx").
import type { FileReader } from './files';
import { openPdf, pdfText } from './pdf';

export async function firstText(ext: string, reader: FileReader): Promise<{ text: string; pages?: number }> {
  try {
    if (ext === 'pdf') {
      const { doc, close } = await openPdf(reader);
      try {
        return { text: (await pdfText(doc, 2)).slice(0, 4000), pages: doc.numPages };
      } finally {
        close();
      }
    }
    if (ext === 'docx' && reader.size < 15e6) {
      const mammoth = (await import('mammoth')).default;
      const r = await mammoth.extractRawText({ arrayBuffer: await (await reader.blob()).arrayBuffer() });
      return { text: r.value.slice(0, 4000) };
    }
    if (ext === 'pptx' && reader.size < 40e6) {
      const JSZip = (await import('jszip')).default;
      const zip = await JSZip.loadAsync(await (await reader.blob()).arrayBuffer());
      const slides = Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n));
      let text = '';
      for (const n of slides.sort((a, b) => parseInt(a.match(/\d+/)![0]) - parseInt(b.match(/\d+/)![0])).slice(0, 4)) {
        text += ((await zip.file(n)?.async('string')) ?? '').replace(/<a:br\/>|<\/a:p>/g, ' \n').replace(/<[^>]+>/g, '') + '\n';
      }
      return { text: text.replace(/&amp;/g, '&').slice(0, 4000), pages: slides.length };
    }
  } catch {
    /* unreadable: sorted by name alone */
  }
  return { text: '' };
}

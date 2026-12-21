// Opens PDFs piece by piece, so a 250 MB textbook opens in seconds and never sits whole in memory.
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { FileReader } from './files';

type PdfJs = typeof import('pdfjs-dist/legacy/build/pdf.mjs');
let lib: Promise<PdfJs> | null = null;
export function pdfjs(): Promise<PdfJs> {
  lib ??= Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')]).then(([m, w]) => {
    m.GlobalWorkerOptions.workerSrc = w.default;
    return m;
  });
  return lib;
}

const CHUNK = 1 << 20;

export async function openPdf(reader: FileReader): Promise<{ doc: PDFDocumentProxy; close: () => void }> {
  const m = await pdfjs();
  // Small files: just read them. Big ones: let pdf.js ask for the parts it needs.
  if (reader.size <= 8 * CHUNK) {
    const task = m.getDocument({ data: await reader.read(0, reader.size) });
    const doc = await task.promise;
    return { doc, close: () => void task.destroy() };
  }
  const first = await reader.read(0, CHUNK);
  class Ranges extends m.PDFDataRangeTransport {
    requestDataRange(begin: number, end: number) {
      reader.read(begin, end).then(
        (bytes) => this.onDataRange(begin, bytes),
        () => this.onDataRange(begin, new Uint8Array(0)),
      );
    }
  }
  const range = new Ranges(reader.size, first);
  const task = m.getDocument({ range, rangeChunkSize: CHUNK, disableAutoFetch: true, disableStream: true });
  const doc = await task.promise;
  return { doc, close: () => void task.destroy() };
}

export async function pdfText(doc: PDFDocumentProxy, pages = 2): Promise<string> {
  let out = '';
  for (let i = 1; i <= Math.min(pages, doc.numPages); i++) {
    const content = await (await doc.getPage(i)).getTextContent();
    out += content.items.map((it) => ('str' in it ? it.str : '')).join(' ') + '\n';
  }
  return out;
}

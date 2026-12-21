import { deleteSectionsOf, findDocumentByHash, insertDocument, insertSections, updateDocument, type NewSection } from './api';
import { aiAvailable, AiNotSetUp, ocrImage } from './ai';
import { guessKind, guessRotation, guessTopic } from './classify';
import { detectType, sha256, titleFromFileName, unsupportedReason } from './extract/index';
import { extractText } from './extract/text';
import type { Extracted, ExtractedSection, FileType, Rotation, Topic } from './types';

export type ImportStatus = 'queued' | 'reading' | 'saving' | 'done' | 'skipped' | 'needs_ocr' | 'error';

export interface ImportItem {
  key: string;
  file: File;
  path: string;
  status: ImportStatus;
  message?: string;
  progress?: number;
  docId?: string;
  sections?: number;
}

export const itemsFromFiles = (files: FileList | File[]): ImportItem[] =>
  [...files]
    .filter((f) => !f.name.startsWith('.') && !f.name.startsWith('~$'))
    .map((f) => {
      const path = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
      return { key: `${path}:${f.size}:${f.lastModified}`, file: f, path, status: 'queued' as const };
    });

// Heavy readers load only when needed, keeping the app quick to open.
async function readPdf(buf: ArrayBuffer, title: string, onProgress: (p: number) => void): Promise<Extracted> {
  const [{ extractPdf }, pdfjs, worker] = await Promise.all([
    import('./extract/pdf'),
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  return extractPdf(buf, pdfjs as never, title, (d, t) => onProgress(d / t));
}
async function readDocx(buf: ArrayBuffer, title: string): Promise<Extracted> {
  const [{ extractDocx }, mammoth] = await Promise.all([import('./extract/docx'), import('mammoth')]);
  return extractDocx({ arrayBuffer: buf }, (mammoth.default ?? mammoth) as never, title);
}
async function readPptx(buf: ArrayBuffer, title: string): Promise<Extracted> {
  const [{ extractPptx }, JSZip] = await Promise.all([import('./extract/pptx'), import('jszip')]);
  return extractPptx(buf, (JSZip.default ?? JSZip) as never, title);
}

const toBase64 = (buf: ArrayBuffer) => {
  let s = '';
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

/** Renders scanned PDF pages to JPEG for OCR. */
async function pdfPagesAsImages(buf: ArrayBuffer, onPage: (n: number, total: number) => void): Promise<string[]> {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({ data: new Uint8Array(buf.slice(0)) });
  const doc = await task.promise;
  const out: string[] = [];
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const viewport = page.getViewport({ scale: 1.6 });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      await page.render({ canvas, viewport } as never).promise;
      out.push(canvas.toDataURL('image/jpeg', 0.8).split(',')[1]);
      onPage(n, doc.numPages);
    }
  } finally {
    await task.destroy();
  }
  return out;
}

/** OCR every page with the free AI; each page becomes text, split at headings. */
async function ocrToSections(images: { base64: string; mime: string }[], onPage: (n: number) => void): Promise<ExtractedSection[]> {
  const sections: ExtractedSection[] = [];
  for (let i = 0; i < images.length; i++) {
    const text = await ocrImage(images[i].base64, images[i].mime);
    const ex = extractText(text, `Page ${i + 1}`);
    ex.sections.forEach((s) => sections.push({ ...s, heading: s.heading ?? `Page ${i + 1}`, pageFrom: i + 1, pageTo: i + 1 }));
    onPage(i + 1);
  }
  return sections;
}

/** Turns a file's bytes into readable sections, on this device. */
export async function readFile(type: FileType, buf: ArrayBuffer, title: string, onProgress: (p: number) => void = () => {}): Promise<Extracted> {
  if (type === 'pdf') return readPdf(buf, title, onProgress);
  if (type === 'docx') return readDocx(buf, title);
  if (type === 'pptx') return readPptx(buf, title);
  if (type === 'text') return extractText(new TextDecoder().decode(buf), title);
  return { title, fileType: 'image', needsOcr: true, sections: [] };
}

export interface ImportOptions {
  topics: Topic[];
  defaultRotation: Rotation | null;
  onUpdate: (patch: Partial<ImportItem>) => void;
}

export async function importOne(item: ImportItem, { topics, defaultRotation, onUpdate }: ImportOptions): Promise<void> {
  const { file, path } = item;
  const bad = unsupportedReason(file.name);
  const type = detectType(file.name);
  if (bad || !type) return onUpdate({ status: 'error', message: bad ?? 'Unsupported file' });

  onUpdate({ status: 'reading', progress: 0 });
  const buf = await file.arrayBuffer();
  const hash = await sha256(buf);
  const existing = await findDocumentByHash(hash);
  if (existing && existing.status !== 'needs_ocr') {
    return onUpdate({ status: 'skipped', message: 'Already imported', docId: existing.id });
  }

  const title = titleFromFileName(file.name);
  const folder = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
  const ex = await readFile(type, buf, title, (p: number) => onUpdate({ progress: p }));

  // Scans and photos need AI to read them. Without it, keep a placeholder you can re-import later.
  if (ex.needsOcr && (await aiAvailable())) {
    try {
      onUpdate({ message: 'Reading scanned pages with AI (slow on the free tier)…', progress: 0 });
      const images =
        type === 'image'
          ? [{ base64: toBase64(buf), mime: file.type || 'image/jpeg' }]
          : (await pdfPagesAsImages(buf, (n, t) => onUpdate({ progress: (n / t) * 0.2 }))).map((b) => ({ base64: b, mime: 'image/jpeg' }));
      ex.sections = await ocrToSections(images, (n) => onUpdate({ progress: 0.2 + (n / images.length) * 0.8 }));
      ex.needsOcr = false;
      ex.pages ??= images.length;
    } catch (e) {
      if (!(e instanceof AiNotSetUp)) throw e;
    }
  }

  onUpdate({ status: 'saving', message: undefined });
  const allText = ex.sections.map((s) => `${s.heading ?? ''}\n${s.text}`).join('\n').slice(0, 20000);
  const rotation = guessRotation(path, allText) ?? defaultRotation;
  const kind = guessKind(file.name, folder, ex.pages);
  const docTopic = ex.sections.length <= 3 ? guessTopic(topics, rotation, ex.title, allText) : null;

  const docRow = {
    title: ex.title || title,
    file_name: file.name,
    file_type: ex.fileType,
    kind,
    rotation,
    topic_id: docTopic,
    folder: folder || null,
    hash,
    pages: ex.pages ?? null,
    size_bytes: file.size,
    status: ex.needsOcr ? ('needs_ocr' as const) : ('ready' as const),
  };
  let docId: string;
  if (existing) {
    docId = existing.id;
    await updateDocument(docId, docRow);
    await deleteSectionsOf(docId);
  } else {
    docId = await insertDocument(docRow);
  }

  const rows: NewSection[] = ex.sections.map((s, i) => ({
    document_id: docId,
    topic_id: guessTopic(topics, rotation, s.heading, s.text) ?? docTopic,
    position: i,
    heading: s.heading,
    page_from: s.pageFrom ?? null,
    page_to: s.pageTo ?? null,
    content_html: s.html,
    content_text: s.text,
  }));
  await insertSections(rows);
  onUpdate({
    status: ex.needsOcr ? 'needs_ocr' : 'done',
    message: ex.needsOcr ? 'Scanned: needs the AI helper to read. Re-import after setting it up.' : undefined,
    docId,
    sections: rows.length,
    progress: 1,
  });
}

// Big PDFs are read in parts on the phone. These stand in for Android and check every part is the right one.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const plugin = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('@capacitor/core', () => ({ registerPlugin: () => plugin }));

const MB = 1 << 20;

/** A valid PDF with its index at the end, like most scans and exports. */
function makePdf(pages: number, pad: number): Uint8Array {
  const parts: Buffer[] = [];
  const at: number[] = [];
  let len = 0;
  const add = (s: string) => {
    const b = Buffer.from(s, 'latin1');
    parts.push(b);
    len += b.length;
  };
  const obj = (n: number, body: string) => {
    at[n] = len;
    add(`${n} 0 obj\n${body}\nendobj\n`);
  };
  add('%PDF-1.4\n');
  for (let p = 0; p < pages; p++) {
    obj(3 + p * 2, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 800]/Contents ${4 + p * 2} 0 R>>`);
    obj(4 + p * 2, `<</Length ${pad}>>\nstream\n${'0 0 10 10 re f\n%'.padEnd(pad, 'x')}\nendstream`);
  }
  obj(1, '<</Type/Catalog/Pages 2 0 R>>');
  obj(2, `<</Type/Pages/Count ${pages}/Kids[${Array.from({ length: pages }, (_, p) => `${3 + p * 2} 0 R`).join(' ')}]>>`);
  const xref = len;
  add(`xref\n0 ${at.length}\n0000000000 65535 f \n`);
  for (let n = 1; n < at.length; n++) add(`${String(at[n]).padStart(10, '0')} 00000 n \n`);
  add(`trailer\n<</Size ${at.length}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`);
  return new Uint8Array(Buffer.concat(parts));
}

/** FileRoute.java behind a WebView, which applies any Range header to the returned stream by itself. */
function phoneFetch(file: Uint8Array) {
  return async (url: string, init?: { headers?: Record<string, string> }) => {
    const q = new URL(url, 'https://localhost').searchParams;
    let body = file.subarray(Number(q.get('from') ?? 0), Number(q.get('to') ?? file.length));
    const range = /bytes=(\d+)-(\d+)/.exec(init?.headers?.Range ?? '');
    if (range) {
      if (Number(range[1]) >= body.length) throw new TypeError('Failed to fetch');
      body = body.subarray(Number(range[1]), Number(range[2]) + 1);
    }
    return new Response(body as BodyInit);
  };
}

const file = makePdf(100, 120_000);

beforeEach(() => {
  vi.resetModules();
  plugin.read.mockReset();
  plugin.read.mockImplementation(async ({ offset, length }: { offset: number; length: number }) => {
    const b = file.subarray(offset, offset + length);
    return { data: Buffer.from(b).toString('base64'), bytesRead: b.length, size: file.length };
  });
});
afterEach(() => vi.unstubAllGlobals());

const PARTS = [[0, MB], [MB, 4 * MB], [5 * MB, 6 * MB], [file.length - 5000, file.length]];
const same = (a: Uint8Array, b: Uint8Array) => Buffer.compare(a, b) === 0;

describe('reading a big file in parts on the phone', () => {
  it('streams exactly the bytes asked for', async () => {
    vi.stubGlobal('fetch', phoneFetch(file));
    const { androidReader } = await import('../src/lib/files/android');
    const r = await androidReader('content://x', file.length);
    for (const [a, b] of PARTS) expect(same(await r.read(a, b), file.subarray(a, b))).toBe(true);
    expect(plugin.read).not.toHaveBeenCalled();
  });

  it('reads through the plugin when the stream gives a wrong-sized part', async () => {
    vi.stubGlobal('fetch', async () => new Response('<!doctype html>'));
    const { androidReader } = await import('../src/lib/files/android');
    const r = await androidReader('content://x', file.length);
    for (const [a, b] of PARTS) expect(same(await r.read(a, b), file.subarray(a, b))).toBe(true);
    expect(plugin.read).toHaveBeenCalled();
  });

  it('opens a PDF over 8 MB', async () => {
    expect(file.length).toBeGreaterThan(8 * MB);
    vi.stubGlobal('fetch', phoneFetch(file));
    const { androidReader } = await import('../src/lib/files/android');
    const { openPdf, pdfjs } = await import('../src/lib/pdf');
    const lib = await pdfjs();
    lib.GlobalWorkerOptions.workerSrc = new URL('../node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url).href;
    const { doc, close } = await openPdf(await androidReader('content://x', file.length));
    expect(doc.numPages).toBe(100);
    await (await doc.getPage(60)).getOperatorList();
    close();
  });
});

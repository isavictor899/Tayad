import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { FileReader } from '../../lib/files';
import { openPdf } from '../../lib/pdf';
import { saveThumb } from './thumbs';

/** Zoomed-in pages are drawn sharper, but never so big that a phone runs out of memory. */
const MAX_PIXELS = 12_000_000;

interface Props {
  reader: FileReader;
  fileId: string;
  startPage: number;
  zoom: number;
  onPage: (page: number, total: number) => void;
  onError: (e: unknown) => void;
  jumpTo?: { page: number; n: number };
}

/** Renders pages as they scroll into view and drops ones far away, so huge books stay light. */
export function PdfView({ reader, fileId, startPage, zoom, onPage, onError, jumpTo }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [ratios, setRatios] = useState<number[]>([]);
  const current = useRef(startPage);

  useEffect(() => {
    let close = () => {};
    let alive = true;
    openPdf(reader)
      .then(async (r) => {
        close = r.close;
        if (!alive) return r.close();
        const first = (await r.doc.getPage(1)).getViewport({ scale: 1 });
        setRatios(Array(r.doc.numPages).fill(first.height / first.width));
        setDoc(r.doc);
      })
      .catch(onError);
    return () => {
      alive = false;
      close();
    };
  }, [reader]); // eslint-disable-line react-hooks/exhaustive-deps

  // Draw visible pages, forget far ones.
  useEffect(() => {
    if (!doc || !host.current) return;
    const rendered = new Map<number, { cancel: () => void }>();
    const visible = new Map<number, number>();
    const width = () => Math.min(host.current!.clientWidth, 1100) * zoom;

    const draw = async (n: number, slot: HTMLElement) => {
      if (rendered.has(n)) return;
      let cancelled = false;
      let task: { cancel(): void } | null = null;
      rendered.set(n, { cancel: () => ((cancelled = true), task?.cancel()) });
      try {
        const page = await doc.getPage(n);
        if (cancelled) return;
        const base = page.getViewport({ scale: 1 });
        const ratio = base.height / base.width;
        if (Math.abs(ratio - ratios[n - 1]) > 0.01) slot.style.aspectRatio = `${base.width} / ${base.height}`;
        const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
        const scale = Math.min((width() / base.width) * dpr, Math.sqrt(MAX_PIXELS / (base.width * base.height)));
        const vp = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.floor(vp.width);
        canvas.height = Math.floor(vp.height);
        const t = page.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport: vp });
        task = t;
        await t.promise;
        if (cancelled) return;
        slot.replaceChildren(canvas);
        if (n === current.current) void saveThumb(fileId, canvas);
      } catch (e) {
        if (!cancelled && !(e instanceof Error && e.name === 'RenderingCancelledException')) slot.textContent = `Page ${n} could not be shown`;
      }
    };

    const keep = zoom > 1.5 ? 2 : 6;
    const slots = Array.from(host.current.querySelectorAll<HTMLElement>('[data-page]'));
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const n = Number((e.target as HTMLElement).dataset.page);
          if (e.isIntersecting) {
            visible.set(n, e.intersectionRatio);
            void draw(n, e.target as HTMLElement);
          } else {
            visible.delete(n);
            // Drawn before the zoom changed, and out of view now.
            if (!rendered.has(n)) (e.target as HTMLElement).replaceChildren();
          }
        }
        const best = current.current;
        // Free pages far from the view.
        for (const [n, r] of rendered) {
          if (Math.abs(n - best) > keep && !visible.has(n)) {
            r.cancel();
            rendered.delete(n);
            const slot = slots[n - 1];
            if (slot) slot.replaceChildren();
          }
        }
      },
      { root: null, rootMargin: '150% 0px', threshold: [0, 0.25, 0.5, 0.75, 1] },
    );
    slots.forEach((s) => io.observe(s));
    // Current page = the one under the top third of the screen.
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const y = window.innerHeight * 0.33;
        let lo = 0;
        let hi = slots.length - 1;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (slots[mid].getBoundingClientRect().bottom < y) lo = mid + 1;
          else hi = mid;
        }
        // The last page can be too short to ever reach the top third.
        const atEnd = slots.length > 1 && slots[slots.length - 1].getBoundingClientRect().bottom <= window.innerHeight;
        const n = atEnd ? slots.length : lo + 1;
        if (n !== current.current) {
          current.current = n;
          onPage(n, doc.numPages);
        }
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(raf);
      io.disconnect();
      rendered.forEach((r) => r.cancel());
    };
  }, [doc, ratios, zoom, fileId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Open where you left off.
  useEffect(() => {
    if (!doc) return;
    current.current = Math.min(startPage, doc.numPages);
    onPage(current.current, doc.numPages);
    const el = host.current?.querySelector<HTMLElement>(`[data-page="${Math.min(startPage, doc.numPages)}"]`);
    if (el && startPage > 1) el.scrollIntoView({ block: 'start' });
  }, [doc]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!doc || !jumpTo) return;
    host.current?.querySelector<HTMLElement>(`[data-page="${Math.max(1, Math.min(jumpTo.page, doc.numPages))}"]`)?.scrollIntoView({ block: 'start' });
  }, [jumpTo, doc]);

  if (!doc) return <div className="viewer-loading">Opening…</div>;
  return (
    <div ref={host} className="pdf-pages">
      {ratios.map((r, i) => (
        <div key={i} className="pdf-page" data-page={i + 1} style={{ aspectRatio: `1 / ${r}` }} />
      ))}
    </div>
  );
}

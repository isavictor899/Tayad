import { useEffect, useRef, useState } from 'react';
import type { FileReader } from '../../lib/files';

/** Word files, laid out like the page (tables, images, headings), shrunk to fit a phone. */
export function DocxView({ reader, startPct = 0, onProgress, onError }: { reader: FileReader; startPct?: number; onProgress: (pct: number) => void; onError: (e: unknown) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const holding = useRef(false);
  useEffect(() => {
    let alive = true;
    const fit = () => {
      const el = host.current;
      const page = el?.querySelector<HTMLElement>('section.docx');
      if (!el || !page) return;
      const scale = Math.min(1, (el.clientWidth - 8) / page.offsetWidth);
      (el.querySelector('.docx-wrapper') as HTMLElement | null)?.style.setProperty('zoom', String(scale));
    };
    (async () => {
      const { renderAsync } = await import('docx-preview');
      const blob = await reader.blob();
      if (!alive || !host.current) return;
      await renderAsync(blob, host.current, undefined, { inWrapper: true, breakPages: true, ignoreLastRenderedPageBreak: true, experimental: true, renderHeaders: false, renderFooters: false });
      if (!alive || !host.current) return;
      fit();
      setReady(true);
      // Open where you left off, and stay there while pictures load and the page grows, until you touch it.
      const go = () => holding.current && host.current && window.scrollTo(0, (startPct / 100) * (host.current.scrollHeight - window.innerHeight));
      if (startPct > 2 && startPct < 98) {
        holding.current = true;
        const ro = new ResizeObserver(go);
        ro.observe(host.current);
        const stop = () => {
          holding.current = false;
          ro.disconnect();
        };
        for (const e of ['pointerdown', 'wheel', 'keydown'] as const) window.addEventListener(e, stop, { once: true, passive: true });
        window.setTimeout(stop, 4000);
        requestAnimationFrame(go);
      }
      onProgress(Math.max(1, startPct));
    })().catch(onError);
    window.addEventListener('resize', fit);
    return () => {
      alive = false;
      window.removeEventListener('resize', fit);
    };
  }, [reader]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!ready) return;
    const on = () => {
      if (holding.current) return;
      const pct = (window.scrollY / Math.max(1, (host.current?.scrollHeight ?? 0) - window.innerHeight)) * 100;
      onProgress(Math.max(1, Math.min(100, Math.round(pct))));
    };
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      {!ready && <div className="viewer-loading">Opening…</div>}
      <div ref={host} className="docx-host" />
    </>
  );
}

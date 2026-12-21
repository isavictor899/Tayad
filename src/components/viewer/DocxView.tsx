import { useEffect, useRef, useState } from 'react';
import type { FileReader } from '../../lib/files';

/** Word files, laid out like the page (tables, images, headings), shrunk to fit a phone. */
export function DocxView({ reader, onProgress, onError }: { reader: FileReader; onProgress: (pct: number) => void; onError: (e: unknown) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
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
    })().catch(onError);
    window.addEventListener('resize', fit);
    return () => {
      alive = false;
      window.removeEventListener('resize', fit);
    };
  }, [reader]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const on = () => {
      const h = document.documentElement;
      const pct = (h.scrollTop / Math.max(1, h.scrollHeight - h.clientHeight)) * 100;
      onProgress(Math.max(1, Math.round(pct)));
    };
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, [onProgress]);
  return (
    <>
      {!ready && <div className="viewer-loading">Opening…</div>}
      <div ref={host} className="docx-host" />
    </>
  );
}

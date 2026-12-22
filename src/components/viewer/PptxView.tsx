import { useEffect, useRef, useState } from 'react';
import type { FileReader } from '../../lib/files';

/** PowerPoint slides one under another; tracks which slide you're on. */
export function PptxView({ reader, startSlide, onSlide, onError }: { reader: FileReader; startSlide: number; onSlide: (n: number, total: number) => void; onError: (e: unknown) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    let destroy = () => {};
    let onScroll = () => {};
    (async () => {
      const { init } = await import('pptx-preview');
      const buf = await (await reader.blob()).arrayBuffer();
      if (!alive || !host.current) return;
      const width = Math.min(host.current.clientWidth, 1000);
      const p = init(host.current, { width, height: Math.round((width * 9) / 16), mode: 'list' });
      destroy = () => p.destroy();
      await p.preview(buf);
      if (!alive || !host.current) return;
      setReady(true);
      const slides = Array.from(host.current.querySelectorAll<HTMLElement>('.pptx-preview-slide-wrapper'));
      const total = slides.length || p.slideCount;
      slides.forEach((s, i) => (s.dataset.slide = String(i + 1)));
      let current = Math.min(startSlide, total);
      // The slide you're on is the first one still showing below the top third of the screen.
      onScroll = () => {
        const y = window.innerHeight * 0.33;
        const atEnd = slides.length > 1 && slides[slides.length - 1].getBoundingClientRect().bottom <= window.innerHeight;
        const i = slides.findIndex((s) => s.getBoundingClientRect().bottom >= y);
        const n = atEnd || i < 0 ? total : i + 1;
        if (n !== current) (current = n), onSlide(n, total);
      };
      window.addEventListener('scroll', onScroll, { passive: true });
      onSlide(Math.min(startSlide, total), total);
      if (startSlide > 1) slides[Math.min(startSlide, total) - 1]?.scrollIntoView({ block: 'start' });
    })().catch(onError);
    return () => {
      alive = false;
      window.removeEventListener('scroll', onScroll);
      destroy();
    };
  }, [reader]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      {!ready && <div className="viewer-loading">Opening slides…</div>}
      <div ref={host} className="pptx-host" />
    </>
  );
}

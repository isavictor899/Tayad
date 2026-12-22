import { useEffect, useImperativeHandle, useLayoutEffect, useRef, type ReactNode, type Ref } from 'react';

export const MIN_ZOOM = 0.6;
export const MAX_ZOOM = 4;
const DOUBLE_TAP_ZOOM = 2;

export interface ZoomHandle {
  zoomTo: (zoom: number) => void;
}

/** A spot in the file (part of a page, slide or picture) and where on the screen it should sit. */
interface Anchor {
  el: Element | Range;
  fx: number;
  fy: number;
  x: number;
  y: number;
}

const PARTS = '[data-page], .pptx-preview-slide-wrapper, section.docx, .image-view, .text-view';

function letterAt(text: Element, x: number, y: number): Element | Range {
  const range = document.caretRangeFromPoint?.(x, y);
  const node = range?.startContainer;
  if (!range || !(node instanceof Text) || !text.contains(node)) return text;
  const from = Math.max(0, Math.min(range.startOffset, node.length - 1));
  range.setStart(node, from);
  range.setEnd(node, Math.min(from + 1, node.length));
  return range.getBoundingClientRect().height ? range : text;
}

function anchorAt(inner: HTMLElement, x: number, y: number): Anchor {
  // Between two pages, or beside one: use the nearest page.
  let el: Element = inner;
  let best = Infinity;
  for (const part of inner.querySelectorAll(PARTS)) {
    const r = part.getBoundingClientRect();
    const away = Math.max(r.top - y, y - r.bottom, 0);
    if (away < best) (best = away), (el = part);
    if (r.top > y) break;
  }
  // Text wraps differently at each size, so hold on to the words themselves.
  const spot = el.matches('.text-view') ? letterAt(el, x, y) : el;
  const r = spot.getBoundingClientRect();
  return { el: spot, fx: (x - r.left) / (r.width || 1), fy: (y - r.top) / (r.height || 1), x, y };
}

const clamp = (z: number, min: number) => Math.min(MAX_ZOOM, Math.max(min, z));

/**
 * Zoom for every kind of file: pinch, double tap, or `zoomTo` from the buttons. The Android WebView's own
 * pinch is off (it would zoom the reader's bars too, and blur the text), so the gesture is handled here.
 * While you pinch the page is only stretched; when you let go `--zoom` lays it out again, sharp.
 */
export function ZoomPane({ zoom, onZoom, ref, children }: { zoom: number; onZoom: (zoom: number) => void; ref?: Ref<ZoomHandle>; children: ReactNode }) {
  const pane = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const zoomNow = useRef(zoom);
  zoomNow.current = zoom;
  const onZoomNow = useRef(onZoom);
  onZoomNow.current = onZoom;
  const anchor = useRef<Anchor | null>(null);

  const apply = (z: number, at: Anchor) => {
    const next = +z.toFixed(2);
    if (next === zoomNow.current) return;
    anchor.current = at;
    onZoomNow.current(next);
  };

  useImperativeHandle(ref, () => ({
    zoomTo: (z) => inner.current && apply(clamp(z, MIN_ZOOM), anchorAt(inner.current, window.innerWidth / 2, window.innerHeight / 2)),
  }));

  // Laid out at the new size: put the same spot back under your fingers.
  useLayoutEffect(() => {
    const a = anchor.current;
    anchor.current = null;
    if (!a || !pane.current) return;
    const r = a.el.getBoundingClientRect();
    pane.current.scrollLeft += r.left + a.fx * r.width - a.x;
    window.scrollBy(0, r.top + a.fy * r.height - a.y);
  }, [zoom]);

  useEffect(() => {
    const host = pane.current!;
    const body = inner.current!;
    let pinch: { dist: number; x: number; y: number; at: Anchor; scale: number; nowX: number; nowY: number } | null = null;
    let tap: { x: number; y: number; time: number } | null = null;
    let down: { x: number; y: number; time: number } | null = null;

    const middle = (t: TouchList) => ({
      x: (t[0].clientX + t[1].clientX) / 2,
      y: (t[0].clientY + t[1].clientY) / 2,
      dist: Math.max(1, Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)),
    });
    const start = (e: TouchEvent) => {
      if (e.touches.length === 1) {
        down = { x: e.touches[0].clientX, y: e.touches[0].clientY, time: e.timeStamp };
        return;
      }
      down = tap = null;
      if (e.touches.length !== 2 || pinch) return;
      if (e.cancelable) e.preventDefault();
      const m = middle(e.touches);
      const r = body.getBoundingClientRect();
      pinch = { ...m, at: anchorAt(body, m.x, m.y), scale: 1, nowX: m.x, nowY: m.y };
      body.style.transformOrigin = `${m.x - r.left}px ${m.y - r.top}px`;
      body.style.willChange = 'transform';
    };
    const move = (e: TouchEvent) => {
      if (!pinch || e.touches.length < 2) return;
      if (e.cancelable) e.preventDefault();
      const m = middle(e.touches);
      const min = Math.min(1, zoomNow.current);
      pinch.scale = clamp((zoomNow.current * m.dist) / pinch.dist, min) / zoomNow.current;
      pinch.nowX = m.x;
      pinch.nowY = m.y;
      body.style.transform = `translate(${m.x - pinch.x}px, ${m.y - pinch.y}px) scale(${pinch.scale})`;
    };
    const release = () => {
      if (!pinch) return;
      const p = pinch;
      pinch = null;
      body.style.transform = body.style.transformOrigin = body.style.willChange = '';
      apply(zoomNow.current * p.scale, { ...p.at, x: p.nowX, y: p.nowY });
    };
    const end = (e: TouchEvent) => {
      if (pinch) {
        if (e.touches.length < 2) release();
        return;
      }
      const t = e.changedTouches[0];
      const quick = down && e.timeStamp - down.time < 250 && Math.hypot(t.clientX - down.x, t.clientY - down.y) < 12;
      down = null;
      if (!quick || (e.target as Element).closest('a, button, input')) return void (tap = null);
      if (tap && e.timeStamp - tap.time < 320 && Math.hypot(t.clientX - tap.x, t.clientY - tap.y) < 40) {
        tap = null;
        apply(zoomNow.current > 1 ? 1 : DOUBLE_TAP_ZOOM, anchorAt(body, t.clientX, t.clientY));
      } else tap = { x: t.clientX, y: t.clientY, time: e.timeStamp };
    };
    const cancel = () => {
      down = tap = null;
      release();
    };
    host.addEventListener('touchstart', start, { passive: false });
    host.addEventListener('touchmove', move, { passive: false });
    host.addEventListener('touchend', end);
    host.addEventListener('touchcancel', cancel);
    return () => {
      host.removeEventListener('touchstart', start);
      host.removeEventListener('touchmove', move);
      host.removeEventListener('touchend', end);
      host.removeEventListener('touchcancel', cancel);
    };
  }, []);

  return (
    <div ref={pane} className="zoom-pane" style={{ ['--zoom' as string]: zoom }}>
      <div ref={inner}>{children}</div>
    </div>
  );
}

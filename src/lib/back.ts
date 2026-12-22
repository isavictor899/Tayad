// Android's back button: close the open sheet first, then go back a screen, then leave the app.
import { useEffect, useRef } from 'react';
import { App as CapApp } from '@capacitor/app';
import { isApp } from './native';

const open: (() => void)[] = [];

export function listenForBack() {
  if (isApp)
    void CapApp.addListener('backButton', ({ canGoBack }) => {
      const top = open[open.length - 1];
      if (top) top();
      else if (canGoBack && location.pathname !== '/') window.history.back();
      else void CapApp.minimizeApp();
    });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') open[open.length - 1]?.();
  });
}

/** While mounted, back (or Escape) calls `close` instead of leaving the screen. */
export function useBackCloses(close: () => void) {
  const ref = useRef(close);
  ref.current = close;
  useEffect(() => {
    const fn = () => ref.current();
    open.push(fn);
    return () => void open.splice(open.indexOf(fn), 1);
  }, []);
}

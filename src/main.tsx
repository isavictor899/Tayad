import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { applyTheme, initialTheme } from './lib/theme';
import { isApp } from './lib/native';
import { listenForAuthLinks } from './lib/authLinks';
import { listenForBack } from './lib/back';
import '@fontsource-variable/mona-sans/wdth.css';
import './styles.css';

if (!isApp && 'serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}

applyTheme(initialTheme());
listenForAuthLinks();
listenForBack();
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);

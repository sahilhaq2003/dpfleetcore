import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './app/App.tsx';

// Automatic Over-The-Air (OTA) PWA update check so installed iOS & Android apps
// always pick up new deployments automatically without re-installing.
if (import.meta.env.PROD) {
  let currentBundleSrc = '';
  const mainScript = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/"]');
  if (mainScript) currentBundleSrc = mainScript.getAttribute('src') || '';

  let lastCheckAt = 0;
  async function checkForNewBuild() {
    const now = Date.now();
    if (now - lastCheckAt < 30_000) return;
    lastCheckAt = now;
    try {
      const res = await fetch(`/index.html?_v=${now}`, { cache: 'no-store' });
      if (!res.ok) return;
      const html = await res.text();
      const match = html.match(/src="(\/assets\/[^"]+\.js)"/);
      const latestSrc = match?.[1] || '';
      if (currentBundleSrc && latestSrc && latestSrc !== currentBundleSrc) {
        window.location.reload();
      }
    } catch {
      /* ignore offline / transient network errors */
    }
  }

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      void navigator.serviceWorker
        .register('/sw.js', { updateViaCache: 'none' })
        .then((reg) => {
          document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
              void reg.update().catch(() => {});
              void checkForNewBuild();
            }
          });
        })
        .catch(() => {});
    });

    let reloadedOnSwChange = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloadedOnSwChange) return;
      reloadedOnSwChange = true;
      window.location.reload();
    });
  } else {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        void checkForNewBuild();
      }
    });
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

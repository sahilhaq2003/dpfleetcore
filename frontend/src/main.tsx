import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './app/App.tsx';
import { AppErrorBoundary } from './components/ui/AppErrorBoundary.tsx';
import { initInstallPromptCapture } from './utils/installPrompt.ts';

// Capture the one-shot "app can be installed" event before any page renders.
initInstallPromptCapture();

// Register resilient PWA service worker without forcing disruptive reloads.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .catch(() => {});
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>,
);

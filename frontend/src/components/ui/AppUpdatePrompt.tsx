import { useEffect, useState } from 'react';
import { RefreshCw, Sparkles, X } from 'lucide-react';
import { useAuthStore } from '../../stores/authStore.ts';

declare const __APP_BUILD_ID__: string | undefined;

const CURRENT_BUILD_ID = typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : 'dev';

export function AppUpdatePrompt() {
  const locale = useAuthStore((s) => s.locale);
  const isFr = locale === 'fr-CA';
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    if (!import.meta.env.PROD) return;

    let cancelled = false;

    async function checkForUpdate() {
      try {
        const res = await fetch(`/version.json?t=${Date.now()}`, {
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache' },
        });
        if (!res.ok) return;
        const data = (await res.json()) as { buildId?: string };
        if (!cancelled && data.buildId && data.buildId !== CURRENT_BUILD_ID) {
          setUpdateAvailable(true);
        }
      } catch {
        /* ignore offline or transient errors — keep current app working smoothly */
      }
    }

    void checkForUpdate();

    const interval = window.setInterval(() => {
      void checkForUpdate();
    }, 60_000);

    const onWake = () => {
      if (document.visibilityState === 'visible') {
        setDismissed(false);
        void checkForUpdate();
      }
    };

    const onPreloadError = (e: Event) => {
      e.preventDefault();
      setDismissed(false);
      setUpdateAvailable(true);
    };

    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
    window.addEventListener('vite:preloadError', onPreloadError);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
      window.removeEventListener('vite:preloadError', onPreloadError);
    };
  }, []);

  async function applyUpdate() {
    setUpdating(true);
    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        reg?.active?.postMessage('CLEAR_AND_UPDATE');
        reg?.waiting?.postMessage('CLEAR_AND_UPDATE');
        await reg?.update().catch(() => undefined);
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch {
      /* proceed to reload */
    }
    window.location.reload();
  }

  if (!updateAvailable || dismissed) return null;

  return (
    <div
      className="fixed inset-x-0 bottom-20 sm:bottom-6 z-[9999] px-4 flex justify-center pointer-events-none"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      <div className="pointer-events-auto w-full max-w-sm rounded-2xl bg-[#0F172A] text-white border border-white/15 shadow-[0_20px_50px_rgba(15,23,42,0.45)] p-4 space-y-3">
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-[#2563EB] text-white flex items-center justify-center shrink-0 shadow">
              <Sparkles className="h-4.5 w-4.5 text-[#F59E0B]" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-extrabold tracking-tight">
                {isFr ? 'Nouvelle mise à jour disponible' : 'New Update Available'}
              </div>
              <p className="text-[11px] text-slate-300 leading-relaxed mt-0.5">
                {isFr
                  ? 'Une version plus récente de DP FleetCore est prête. Touchez Mettre à jour pour recharger l’application.'
                  : 'A newer version of DP FleetCore is ready. Tap Update Now to reload with the latest improvements.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Close"
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={updating}
            onClick={() => setDismissed(true)}
            className="px-3 py-2 rounded-xl border border-white/15 text-xs font-semibold text-slate-300 hover:bg-white/10 cursor-pointer disabled:opacity-50"
          >
            {isFr ? 'Plus tard' : 'Later'}
          </button>
          <button
            type="button"
            disabled={updating}
            onClick={() => void applyUpdate()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold cursor-pointer shadow disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${updating ? 'animate-spin' : ''}`} />
            <span>{updating ? (isFr ? 'Mise à jour…' : 'Updating…') : isFr ? 'Mettre à jour' : 'Update Now'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

import { useState, type ReactNode } from 'react';
import { CheckCircle2, Smartphone, X } from 'lucide-react';
import { InstallAppSheet } from '../driver/InstallAppSheet.tsx';
import { promptInstall, useInstallPrompt } from '../../utils/installPrompt.ts';
import { APP_NAME, appKindFor } from '../../utils/appManifest.ts';
import { useAuthStore } from '../../stores/authStore.ts';

const BANNER_KEY = 'dpfc_app_banner_dismissed';

export function useInstallFlow() {
  const role = useAuthStore((s) => s.user?.role);
  const isFr = useAuthStore((s) => s.locale) === 'fr-CA';
  const { canInstall, installed } = useInstallPrompt();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const kind = appKindFor(role);
  const appName = APP_NAME[kind];
  const description = kind === 'fleet'
    ? (isFr ? 'Flotte, documents et entretien dans votre poche : ouvrez-la d’un geste depuis l’écran d’accueil, en plein écran.' : 'Fleet, documents and maintenance in your pocket: open it in one tap from your home screen, full-screen.')
    : (isFr ? 'Répartition, flotte, factures et rapports sur votre téléphone : ouvrez-la d’un geste depuis l’écran d’accueil.' : 'Dispatch, fleet, billing and reports on your phone: open it in one tap from your home screen.');

  async function install() {
    setBusy(true);
    try {
      const r = await promptInstall();
      if (r !== 'unavailable') setOpen(false);
    } finally {
      setBusy(false);
    }
  }

  const sheet = open ? (
    <InstallAppSheet
      isFr={isFr}
      canInstall={canInstall}
      busy={busy}
      appName={appName}
      description={description}
      onInstall={() => void install()}
      onLater={() => setOpen(false)}
      onAlreadyInstalled={() => {
        try { localStorage.setItem(BANNER_KEY, '1'); } catch { /* ignore */ }
        setOpen(false);
      }}
    />
  ) : null;

  return { isFr, installed, appName, open: () => setOpen(true), sheet };
}

/** "Install the mobile app" button, shown inside the dashboards only. Hidden once the app is installed. */
export function InstallMobileAppButton({ className, children }: { className: string; children?: ReactNode }) {
  const f = useInstallFlow();
  if (f.installed) return null;
  return (
    <>
      <button type="button" onClick={f.open} className={className}>
        {children ?? (<><Smartphone className="h-3.5 w-3.5" /><span>{f.isFr ? 'App mobile' : 'Mobile app'}</span></>)}
      </button>
      {f.sheet}
    </>
  );
}

/** Dismissible banner for phones (dashboards only): suggests installing the app once. */
export function InstallMobileAppBanner() {
  const f = useInstallFlow();
  const [hidden, setHidden] = useState(() => {
    try { return localStorage.getItem(BANNER_KEY) === '1'; } catch { return false; }
  });
  if (f.installed || hidden) return null;
  const dismiss = () => {
    try { localStorage.setItem(BANNER_KEY, '1'); } catch { /* ignore */ }
    setHidden(true);
  };
  return (
    <div className="lg:hidden rounded-2xl border border-blue-200 bg-gradient-to-r from-blue-50 to-indigo-50 dark:border-blue-900/50 dark:from-blue-950/30 dark:to-indigo-950/30 p-3 flex items-center gap-3">
      <span className="h-10 w-10 shrink-0 rounded-xl bg-[#0F172A] flex items-center justify-center"><Smartphone className="h-5 w-5 text-white" /></span>
      <div className="min-w-0 flex-1">
        <div className="text-xs font-bold text-[var(--text)]">{f.isFr ? `Installez ${f.appName}` : `Install ${f.appName}`}</div>
        <div className="text-[11px] text-[var(--text-muted)]">{f.isFr ? 'Plein écran, ouverture en un geste.' : 'Full-screen, opens in one tap.'}</div>
      </div>
      <button type="button" onClick={f.open} className="shrink-0 rounded-xl bg-[#2563EB] px-3 py-2 text-xs font-bold text-white cursor-pointer">{f.isFr ? 'Installer' : 'Install'}</button>
      <button type="button" onClick={dismiss} aria-label={f.isFr ? 'Fermer' : 'Dismiss'} className="shrink-0 p-1 text-[var(--text-muted)] cursor-pointer"><X className="h-4 w-4" /></button>
      {f.sheet}
    </div>
  );
}

/** Account-page card (supervisor app): install, or confirmation that it is installed. */
export function InstallMobileAppCard() {
  const f = useInstallFlow();
  return (
    <div className="rounded-2xl bg-white border border-zinc-200 p-4 space-y-2.5 dark:bg-[var(--surface)] dark:border-[var(--border)]">
      <div className="flex items-center gap-2.5">
        <span className="h-9 w-9 rounded-xl bg-[#0F172A] flex items-center justify-center"><Smartphone className="h-4.5 w-4.5 text-white" /></span>
        <div>
          <div className="text-sm font-bold text-zinc-900 dark:text-[var(--text)]">{f.appName}</div>
          <div className="text-[11px] text-zinc-500">{f.isFr ? 'Application mobile' : 'Mobile app'}</div>
        </div>
      </div>
      {f.installed ? (
        <p className="text-xs text-emerald-700 flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4" />{f.isFr ? 'L’app est installée sur cet appareil.' : 'The app is installed on this device.'}</p>
      ) : (
        <button type="button" onClick={f.open} className="w-full h-11 rounded-2xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-bold cursor-pointer flex items-center justify-center gap-2">
          <Smartphone className="h-4 w-4" /> {f.isFr ? 'Installer l’app' : 'Install the app'}
        </button>
      )}
      {f.sheet}
    </div>
  );
}

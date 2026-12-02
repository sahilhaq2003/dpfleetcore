import { Download, Smartphone } from 'lucide-react';

/**
 * Post-login "install the app" popup. Browsers never install a web app on their own: on Android
 * the driver taps Install here and confirms the native dialog; on iPhone, Safari has no install
 * API, so we show the Share → Add to Home Screen steps.
 */
export function InstallAppSheet({
  isFr,
  platform,
  canInstall,
  busy,
  onInstall,
  onLater,
  onAlreadyInstalled,
}: {
  isFr: boolean;
  platform: 'ios' | 'android';
  canInstall: boolean;
  busy: boolean;
  onInstall: () => void;
  onLater: () => void;
  onAlreadyInstalled: () => void;
}) {
  const steps =
    platform === 'ios'
      ? isFr
        ? [
            'Touchez le bouton Partager ⬆️ dans la barre de Safari.',
            'Faites défiler et touchez « Sur l’écran d’accueil ».',
            'Touchez « Ajouter », puis ouvrez DP FleetCore depuis l’écran d’accueil.',
          ]
        : [
            'Tap the Share button ⬆️ in the Safari toolbar.',
            'Scroll down and tap “Add to Home Screen”.',
            'Tap “Add”, then open DP FleetCore from your Home Screen.',
          ]
      : isFr
        ? [
            'Touchez le menu ⋮ du navigateur (en haut à droite).',
            'Touchez « Installer l’application » ou « Ajouter à l’écran d’accueil ».',
            'Confirmez, puis ouvrez DP FleetCore depuis l’écran d’accueil.',
          ]
        : [
            'Tap the browser menu ⋮ (top right).',
            'Tap “Install app” or “Add to Home screen”.',
            'Confirm, then open DP FleetCore from your home screen.',
          ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 p-3"
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-sheet-title"
    >
      <div className="w-full max-w-md max-h-[88vh] overflow-y-auto rounded-3xl bg-white p-5 shadow-xl space-y-4">
        <div className="flex items-start gap-3">
          <span className="h-10 w-10 shrink-0 rounded-xl bg-[#0F172A] flex items-center justify-center">
            <Smartphone className="h-5 w-5 text-white" />
          </span>
          <div className="space-y-1 min-w-0">
            <h2 id="install-sheet-title" className="text-base font-bold text-zinc-900">
              {isFr ? 'Installez l’app DP FleetCore' : 'Install the DP FleetCore app'}
            </h2>
            <p className="text-xs text-zinc-600 leading-relaxed">
              {isFr
                ? 'Ouvrez l’app d’un seul geste depuis votre écran d’accueil, en plein écran, et recevez les nouveaux travaux.'
                : 'Open it in one tap from your home screen, full-screen, and get new-job notifications.'}
            </p>
          </div>
        </div>

        {canInstall ? (
          <p className="text-xs text-zinc-600 leading-relaxed">
            {isFr
              ? 'Touchez « Installer », puis confirmez « Installer » dans la fenêtre du téléphone.'
              : 'Tap “Install”, then confirm “Install” in your phone’s dialog.'}
          </p>
        ) : (
          <ol className="space-y-2 text-xs text-zinc-700">
            {steps.map((text, i) => (
              <li key={text} className="flex gap-2.5">
                <span className="h-5 w-5 shrink-0 rounded-full bg-[#2563EB]/10 text-[#2563EB] text-[11px] font-bold flex items-center justify-center">
                  {i + 1}
                </span>
                <span className="pt-0.5">{text}</span>
              </li>
            ))}
          </ol>
        )}

        <div className="space-y-2 pt-1">
          {canInstall && (
            <button
              type="button"
              disabled={busy}
              onClick={onInstall}
              className="w-full h-12 rounded-2xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-bold cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
            >
              <Download className="h-4 w-4" />
              {busy ? (isFr ? 'Installation…' : 'Installing…') : isFr ? 'Installer' : 'Install'}
            </button>
          )}
          <button
            type="button"
            onClick={onLater}
            className={`w-full h-11 rounded-2xl text-sm font-semibold cursor-pointer ${
              canInstall ? 'text-zinc-500' : 'border border-zinc-200 text-zinc-700'
            }`}
          >
            {isFr ? 'Plus tard' : 'Later'}
          </button>
          <button
            type="button"
            onClick={onAlreadyInstalled}
            className="w-full text-xs font-medium text-zinc-400 hover:text-zinc-600 cursor-pointer py-1"
          >
            {isFr ? 'C’est déjà installé' : 'I already installed it'}
          </button>
        </div>
      </div>
    </div>
  );
}

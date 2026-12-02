import { Bell, CheckCircle2, MapPin, RefreshCw } from 'lucide-react';

type LocationPerm = 'loading' | 'granted' | 'prompt' | 'denied' | 'unsupported';
type NotifPerm = NotificationPermission | 'unsupported';

function detectPlatform(): 'ios' | 'android' | 'other' {
  if (typeof navigator === 'undefined') return 'other';
  const ua = navigator.userAgent;
  if (/iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'other';
}

/**
 * Web apps cannot open the phone's Settings screen, so when a permission is blocked we show the
 * exact steps for the driver's phone and re-check automatically when they come back to the app.
 */
function settingsSteps(kind: 'location' | 'notifications', platform: 'ios' | 'android' | 'other', installed: boolean, isFr: boolean): string[] {
  if (platform === 'ios') {
    if (kind === 'location') {
      // Location needs three switches on iPhone: Location Services, "Safari Websites", and Safari's
      // own website Location setting (a "Deny" there blocks the site even with the first two on).
      const steps = isFr
        ? [
            'Réglages → Confidentialité et sécurité → Service de localisation : activez-le.',
            'Dans la même liste, touchez Sites web Safari (ou DP FleetCore s’il apparaît) → « Lorsque l’app est active ».',
            'Réglages → Apps → Safari → Localisation : choisissez « Autoriser » ou « Demander » (iOS 17 et avant : Réglages → Safari → Localisation).',
          ]
        : [
            'Settings → Privacy & Security → Location Services: turn it On.',
            'In the same list, tap Safari Websites (or DP FleetCore, if listed) → “While Using the App”.',
            'Settings → Apps → Safari → Location: choose “Allow” or “Ask” (iOS 17 and earlier: Settings → Safari → Location).',
          ];
      if (!installed) {
        steps.push(
          isFr
            ? 'Dans Safari, touchez aA dans la barre d’adresse → Réglages du site web → Localisation → « Autoriser ».'
            : 'In Safari, tap aA in the address bar → Website Settings → Location → “Allow”.',
        );
      }
      steps.push(isFr ? 'Revenez ici et touchez « Vérifier à nouveau ».' : 'Come back here and tap “check again”.');
      return steps;
    }
    return isFr
      ? ['Ouvrez l’app Réglages de l’iPhone.', 'Touchez Notifications → DP FleetCore.', 'Activez « Autoriser les notifications ».', 'Revenez dans DP FleetCore.']
      : ['Open the iPhone Settings app.', 'Tap Notifications → DP FleetCore.', 'Turn on “Allow Notifications”.', 'Come back to DP FleetCore.'];
  }
  if (platform === 'android') {
    const what = kind === 'location' ? (isFr ? 'Localisation' : 'Location') : isFr ? 'Notifications' : 'Notifications';
    if (installed) {
      return isFr
        ? [
            'Appuyez longuement sur l’icône DP FleetCore de l’écran d’accueil, puis touchez ⓘ (Infos sur l’appli).',
            `Touchez Autorisations → ${what}.`,
            kind === 'location' ? 'Choisissez « Autoriser seulement si l’appli est en cours d’utilisation ».' : 'Activez les notifications.',
            'Revenez dans DP FleetCore.',
          ]
        : [
            'Long-press the DP FleetCore icon on your home screen, then tap ⓘ (App info).',
            `Tap Permissions → ${what}.`,
            kind === 'location' ? 'Choose “Allow only while using the app”.' : 'Turn notifications on.',
            'Come back to DP FleetCore.',
          ];
    }
    return isFr
      ? [
          'Touchez l’icône 🔒 (ou ⓘ) à gauche de l’adresse en haut du navigateur.',
          'Touchez Autorisations (ou Paramètres du site).',
          `Mettez ${what} sur « Autoriser ».`,
          'Rechargez la page.',
        ]
      : [
          'Tap the 🔒 (or ⓘ) icon left of the address bar at the top of the browser.',
          'Tap Permissions (or Site settings).',
          `Set ${what} to “Allow”.`,
          'Reload the page.',
        ];
  }
  const what = kind === 'location' ? (isFr ? 'la localisation' : 'Location') : isFr ? 'les notifications' : 'Notifications';
  return isFr
    ? ['Cliquez sur l’icône 🔒 à gauche de l’adresse du site.', `Autorisez ${what}.`, 'Rechargez la page.']
    : ['Click the 🔒 icon left of the site address.', `Set ${what} to “Allow”.`, 'Reload the page.'];
}

export function DevicePermissionsSheet({
  isFr,
  locationPerm,
  notifPerm,
  installed,
  busy,
  checking,
  locationMessage,
  onEnable,
  onRecheck,
  onReload,
  onLater,
}: {
  isFr: boolean;
  locationPerm: LocationPerm;
  notifPerm: NotifPerm;
  installed: boolean;
  busy: boolean;
  /** True while "check again" is asking the phone for a real position. */
  checking: boolean;
  /** Specific reason location is still not working (null = nothing to report). */
  locationMessage: string | null;
  onEnable: () => void;
  onRecheck: () => void;
  /** Reloads the app: iOS Safari can keep a page's earlier location answer until reload. */
  onReload: () => void;
  onLater: () => void;
}) {
  const platform = detectPlatform();
  const locBlocked = locationPerm === 'denied';
  const notifBlocked = notifPerm === 'denied';
  const anyBlocked = locBlocked || notifBlocked;
  const canAsk = locationPerm === 'prompt' || notifPerm === 'default';
  const iosNeedsInstall = platform === 'ios' && !installed && notifPerm === 'unsupported';

  const rows: Array<{ key: 'location' | 'notifications'; icon: typeof MapPin; title: string; why: string; state: 'on' | 'off' | 'blocked' | 'na' | 'checking' }> = [
    {
      key: 'location',
      icon: MapPin,
      title: isFr ? 'Localisation' : 'Location',
      why: isFr ? 'Votre répartiteur voit votre camion pendant les travaux.' : 'Dispatch can see your truck while you are on a job.',
      state:
        locationPerm === 'granted'
          ? 'on'
          : locationPerm === 'denied'
            ? 'blocked'
            : locationPerm === 'unsupported'
              ? 'na'
              : locationPerm === 'loading'
                ? 'checking'
                : 'off',
    },
    {
      key: 'notifications',
      icon: Bell,
      title: 'Notifications',
      why: isFr ? 'Recevez les nouveaux travaux et changements tout de suite.' : 'Get new jobs and changes right away.',
      state: notifPerm === 'granted' ? 'on' : notifPerm === 'denied' ? 'blocked' : notifPerm === 'unsupported' ? 'na' : 'off',
    },
  ];

  const stateLabel = (s: 'on' | 'off' | 'blocked' | 'na' | 'checking') =>
    s === 'checking'
      ? { text: isFr ? 'Vérification…' : 'Checking…', cls: 'bg-zinc-100 text-zinc-500' }
      : s === 'on'
      ? { text: isFr ? 'Activée' : 'On', cls: 'bg-emerald-100 text-emerald-700' }
      : s === 'blocked'
        ? { text: isFr ? 'Bloquée' : 'Blocked', cls: 'bg-red-100 text-red-700' }
        : s === 'na'
          ? { text: isFr ? 'Non disponible' : 'Not available', cls: 'bg-zinc-100 text-zinc-500' }
          : { text: isFr ? 'Désactivée' : 'Off', cls: 'bg-amber-100 text-amber-800' };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 p-3"
      role="dialog"
      aria-modal="true"
      aria-labelledby="perm-sheet-title"
    >
      <div className="w-full max-w-md max-h-[88vh] overflow-y-auto rounded-3xl bg-white p-5 shadow-xl space-y-4">
        <div className="space-y-1">
          <h2 id="perm-sheet-title" className="text-base font-bold text-zinc-900">
            {anyBlocked
              ? isFr ? 'Activez les autorisations dans les réglages' : 'Turn on permissions in Settings'
              : isFr ? 'Autorisez la localisation et les notifications' : 'Allow location and notifications'}
          </h2>
          <p className="text-xs text-zinc-600 leading-relaxed">
            {anyBlocked
              ? isFr
                ? 'Une autorisation a été refusée sur ce téléphone. L’app ne peut pas ouvrir les réglages elle-même : suivez les étapes ci-dessous, puis revenez ici.'
                : 'A permission was turned off on this phone. The app can’t open your settings for you — follow the steps below, then come back here.'
              : isFr
                ? 'Le téléphone va vous demander deux autorisations. Choisissez « Autoriser » (pas « Une fois »).'
                : 'Your phone will ask for two permissions. Choose “Allow” (not “Allow once”).'}
          </p>
        </div>

        <ul className="space-y-2">
          {rows.map((r) => {
            const lbl = stateLabel(r.state);
            return (
              <li key={r.key} className="flex items-start gap-3 rounded-2xl border border-zinc-200 p-3">
                <r.icon className="h-4 w-4 mt-0.5 text-[#2563EB] shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-zinc-900">{r.title}</span>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${lbl.cls}`}>{lbl.text}</span>
                  </div>
                  <p className="text-[11px] text-zinc-500 mt-0.5">{r.why}</p>
                  {r.key === 'location' && locationMessage && (
                    <p role="alert" className="mt-2 rounded-lg bg-red-50 border border-red-200 px-2.5 py-2 text-[11px] text-red-700">
                      {locationMessage}
                    </p>
                  )}
                  {r.state === 'blocked' && (
                    <ol className="mt-2.5 space-y-1.5 text-xs text-zinc-700">
                      {settingsSteps(r.key, platform, installed, isFr).map((step, i) => (
                        <li key={step} className="flex gap-2">
                          <span className="h-4.5 w-4.5 shrink-0 rounded-full bg-zinc-100 text-zinc-600 text-[10px] font-bold flex items-center justify-center">{i + 1}</span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                  {r.key === 'notifications' && iosNeedsInstall && (
                    <p className="mt-2 text-[11px] text-zinc-600">
                      {isFr
                        ? 'Sur iPhone, les notifications fonctionnent après avoir ajouté l’app à l’écran d’accueil (Partager ⬆️ → « Sur l’écran d’accueil »).'
                        : 'On iPhone, notifications work after you add the app to your Home Screen (Share ⬆️ → “Add to Home Screen”).'}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>

        <div className="space-y-2 pt-1">
          {canAsk && (
            <button
              type="button"
              disabled={busy}
              onClick={onEnable}
              className="w-full h-12 rounded-2xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-bold cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
            >
              <CheckCircle2 className="h-4 w-4" />
              {busy ? (isFr ? 'Activation…' : 'Turning on…') : isFr ? 'Autoriser' : 'Allow'}
            </button>
          )}
          {anyBlocked && (
            <button
              type="button"
              disabled={checking}
              onClick={onRecheck}
              className="w-full h-12 rounded-2xl border border-[#2563EB] text-[#2563EB] text-sm font-bold cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
            >
              <RefreshCw className={`h-4 w-4 ${checking ? 'animate-spin' : ''}`} />
              {checking
                ? isFr ? 'Vérification…' : 'Checking…'
                : isFr ? 'J’ai activé — vérifier à nouveau' : 'I’ve turned it on — check again'}
            </button>
          )}
          {locBlocked && platform === 'ios' && locationMessage && !checking && (
            <button
              type="button"
              onClick={onReload}
              className="w-full text-xs font-semibold text-[#2563EB] cursor-pointer py-1"
            >
              {isFr
                ? 'Toujours bloquée ? Recharger l’app (Safari garde parfois l’ancienne réponse)'
                : 'Still blocked? Reload the app (Safari can keep the old answer)'}
            </button>
          )}
          <button type="button" onClick={onLater} className="w-full h-11 rounded-2xl text-sm font-semibold text-zinc-500 cursor-pointer">
            {isFr ? 'Plus tard' : 'Later'}
          </button>
        </div>
      </div>
    </div>
  );
}

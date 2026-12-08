import { MapPin } from 'lucide-react';

/**
 * - live       dispatch received a position in the last 2 min (same rule as the dispatch map's LIVE)
 * - stale      sharing is on, but the last update reached dispatch more than 2 min ago
 * - searching  sharing is on, waiting for the phone's first GPS position
 * - offline    positions are found but can't reach dispatch (no internet / server error)
 * - off        location not turned on yet
 * - blocked    location permission refused
 * - checking   reading the permission
 * - unsupported this browser has no location support
 */
export type GpsShareState = 'live' | 'stale' | 'searching' | 'offline' | 'standby' | 'off' | 'blocked' | 'checking' | 'unsupported';

export const LIVE_WINDOW_MS = 120_000;

function ago(ms: number, isFr: boolean): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return isFr ? `il y a ${s} s` : `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return isFr ? `il y a ${m} min` : `${m} min ago`;
  const h = Math.round(m / 60);
  return isFr ? `il y a ${h} h` : `${h}h ago`;
}

export function GpsSharingCard({
  isFr,
  state,
  lastSentAt,
  accuracyM,
  jobNumber,
  now,
  onTurnOn,
}: {
  isFr: boolean;
  state: GpsShareState;
  lastSentAt: number | null;
  accuracyM: number | null;
  jobNumber: string | null;
  now: number;
  onTurnOn: () => void;
}) {
  const meta: Record<GpsShareState, { badge: string; tone: string; dot: string; text: string }> = {
    live: {
      badge: isFr ? 'En direct' : 'Live',
      tone: 'bg-emerald-100 text-emerald-700',
      dot: 'bg-emerald-500',
      text: isFr ? 'Votre répartiteur voit votre position en direct.' : 'Dispatch can see your location live.',
    },
    stale: {
      badge: isFr ? 'Pas en direct' : 'Not live',
      tone: 'bg-amber-100 text-amber-800',
      dot: 'bg-amber-500',
      text: isFr
        ? 'Aucune mise à jour récente. Gardez l’app ouverte à l’écran pendant les travaux.'
        : 'No recent update. Keep the app open on screen during jobs.',
    },
    searching: {
      badge: isFr ? 'Recherche GPS' : 'Finding GPS',
      tone: 'bg-amber-100 text-amber-800',
      dot: 'bg-amber-500',
      text: isFr
        ? 'Partage activé — recherche du signal GPS. Allez à l’extérieur si cela prend du temps.'
        : 'Sharing is on — looking for a GPS signal. Move outdoors if this takes a while.',
    },
    offline: {
      badge: isFr ? 'Hors ligne' : 'Offline',
      tone: 'bg-amber-100 text-amber-800',
      dot: 'bg-amber-500',
      text: isFr
        ? 'Position trouvée, mais elle n’arrive pas au répartiteur. Vérifiez votre connexion Internet.'
        : 'Your position is found but isn’t reaching dispatch. Check your internet connection.',
    },
    standby: {
      badge: isFr ? 'Prêt' : 'Ready',
      tone: 'bg-blue-100 text-blue-700',
      dot: 'bg-blue-500',
      text: isFr
        ? 'Le partage démarre automatiquement quand vous commencez à conduire vers un travail.'
        : 'Sharing starts automatically when you start driving to a job.',
    },
    off: {
      badge: isFr ? 'Désactivé' : 'Off',
      tone: 'bg-zinc-100 text-zinc-600',
      dot: 'bg-zinc-400',
      text: isFr ? 'Le partage de position n’est pas activé.' : 'Location sharing is not turned on.',
    },
    blocked: {
      badge: isFr ? 'Bloqué' : 'Blocked',
      tone: 'bg-red-100 text-red-700',
      dot: 'bg-red-500',
      text: isFr ? 'L’accès à la localisation est refusé sur ce téléphone.' : 'Location access is turned off on this phone.',
    },
    checking: {
      badge: isFr ? 'Vérification…' : 'Checking…',
      tone: 'bg-zinc-100 text-zinc-500',
      dot: 'bg-zinc-400',
      text: isFr ? 'Vérification de l’accès à la localisation…' : 'Checking location access…',
    },
    unsupported: {
      badge: isFr ? 'Non disponible' : 'Not available',
      tone: 'bg-zinc-100 text-zinc-500',
      dot: 'bg-zinc-400',
      text: isFr ? 'Ce navigateur ne permet pas la localisation.' : 'This browser doesn’t support location.',
    },
  };
  const m = meta[state];
  const sharingOn = state === 'live' || state === 'stale' || state === 'searching' || state === 'offline';

  return (
    <div className="rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm space-y-3">
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2.5 min-w-0">
          <MapPin className="h-4 w-4 text-[#2563EB] shrink-0" />
          <span className="text-sm font-bold text-zinc-900">{isFr ? 'Partage GPS' : 'GPS sharing'}</span>
        </span>
        <span className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${m.tone}`}>
          <span className="relative flex h-2 w-2">
            {state === 'live' && <span className={`absolute inline-flex h-full w-full rounded-full ${m.dot} opacity-75 animate-ping`} />}
            <span className={`relative inline-flex h-2 w-2 rounded-full ${m.dot}`} />
          </span>
          {m.badge}
        </span>
      </div>

      <p className="text-xs text-zinc-600 leading-relaxed">{m.text}</p>

      {sharingOn && (
        <dl className="grid grid-cols-2 gap-2 text-[11px]">
          <div className="rounded-xl bg-zinc-50 border border-zinc-100 px-3 py-2">
            <dt className="text-zinc-500">{isFr ? 'Dernière mise à jour' : 'Last update'}</dt>
            <dd className="font-semibold text-zinc-900">{lastSentAt ? ago(now - lastSentAt, isFr) : '—'}</dd>
          </div>
          <div className="rounded-xl bg-zinc-50 border border-zinc-100 px-3 py-2">
            <dt className="text-zinc-500">{isFr ? 'Précision' : 'Accuracy'}</dt>
            <dd className="font-semibold text-zinc-900">{accuracyM != null ? `± ${Math.round(accuracyM)} m` : '—'}</dd>
          </div>
          {jobNumber && (
            <div className="col-span-2 rounded-xl bg-zinc-50 border border-zinc-100 px-3 py-2">
              <dt className="text-zinc-500">{isFr ? 'Lié au travail' : 'Linked to job'}</dt>
              <dd className="font-semibold font-mono text-zinc-900">{jobNumber}</dd>
            </div>
          )}
        </dl>
      )}

      {(state === 'off' || state === 'blocked') && (
        <button
          type="button"
          onClick={onTurnOn}
          className="w-full py-2.5 rounded-2xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold cursor-pointer"
        >
          {state === 'blocked'
            ? isFr ? 'Comment l’activer' : 'How to turn it on'
            : isFr ? 'Activer le partage de position' : 'Turn on location sharing'}
        </button>
      )}

      <p className="text-[11px] text-zinc-400 leading-relaxed">
        {isFr
          ? 'La position est partagée tant que l’app DP FleetCore est ouverte à l’écran.'
          : 'Your location is shared while the DP FleetCore app is open on screen.'}
      </p>
    </div>
  );
}

/**
 * Geolocation helpers for the driver app.
 *
 * The Permissions API (`navigator.permissions.query({ name: 'geolocation' })`) is only a hint:
 * on iOS Safari / Home Screen web apps it can keep reporting the page's earlier decision after the
 * driver changes Settings. The only reliable check is to actually ask for a position.
 */
export type GeoPermission = 'loading' | 'granted' | 'prompt' | 'denied' | 'unsupported';

/**
 * - `denied`      PERMISSION_DENIED: website permission refused, or Location Services off.
 * - `unavailable` POSITION_UNAVAILABLE: permission given, but the phone can't get a position.
 * - `timeout`     TIMEOUT: permission given, but no position in time (weak GPS signal).
 * - `no-response` the browser never answered (e.g. the permission prompt was left open).
 * - `unsupported` no Geolocation API, or the page is not served over HTTPS.
 */
export type GeoFailure = 'denied' | 'unavailable' | 'timeout' | 'no-response' | 'unsupported';

export type GeoResult = { ok: true; position: GeolocationPosition } | { ok: false; reason: GeoFailure };

export function isGeolocationSupported(): boolean {
  return typeof navigator !== 'undefined' && Boolean(navigator.geolocation) && (typeof window === 'undefined' || window.isSecureContext !== false);
}

/** One position request. Resolves exactly once, even if the browser never calls back. */
export function requestCurrentPosition(options: PositionOptions = {}): Promise<GeoResult> {
  if (!isGeolocationSupported()) return Promise.resolve({ ok: false, reason: 'unsupported' });
  const timeout = options.timeout ?? 15_000;
  return new Promise((resolve) => {
    let settled = false;
    const finish = (r: GeoResult) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(guard);
      resolve(r);
    };
    // The spec's `timeout` doesn't run while a permission prompt is open; this guard stops a
    // forgotten prompt (or a WebView that never answers) from leaving the UI spinning forever.
    const guard = window.setTimeout(() => finish({ ok: false, reason: 'no-response' }), timeout + 15_000);
    try {
      navigator.geolocation.getCurrentPosition(
        (position) => finish({ ok: true, position }),
        (err) => {
          const reason: GeoFailure =
            err.code === err.PERMISSION_DENIED ? 'denied' : err.code === err.POSITION_UNAVAILABLE ? 'unavailable' : 'timeout';
          finish({ ok: false, reason });
        },
        { enableHighAccuracy: false, maximumAge: 0, ...options, timeout },
      );
    } catch {
      finish({ ok: false, reason: 'unsupported' });
    }
  });
}

/** Permissions API hint, or null when the browser doesn't support querying geolocation. */
export async function queryGeoPermission(): Promise<'granted' | 'prompt' | 'denied' | null> {
  if (typeof navigator === 'undefined' || !navigator.permissions?.query) return null;
  try {
    const status = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
    return status.state;
  } catch {
    return null;
  }
}

export function geoFailureMessage(reason: GeoFailure, isFr: boolean, isIos: boolean): string {
  switch (reason) {
    case 'denied':
      return isIos
        ? isFr
          ? 'L’accès à la localisation est toujours refusé. Vérifiez les réglages ci-dessous (Service de localisation et Safari), puis réessayez.'
          : 'Location access is still refused. Check the settings below (Location Services and Safari), then try again.'
        : isFr
          ? 'L’accès à la localisation est toujours refusé pour ce site. Suivez les étapes ci-dessous, puis réessayez.'
          : 'Location access is still refused for this site. Follow the steps below, then try again.';
    case 'unavailable':
      return isFr
        ? 'Autorisation accordée, mais le téléphone ne trouve pas votre position. Vérifiez que le Service de localisation est activé et que vous n’êtes pas en mode Avion.'
        : 'Permission is on, but the phone can’t find your position. Make sure Location Services are on and Airplane Mode is off.';
    case 'timeout':
      return isFr
        ? 'Autorisation accordée, mais le signal GPS est faible. Le suivi reprendra dès que le signal revient.'
        : 'Permission is on, but the GPS signal is weak. Tracking resumes as soon as the signal returns.';
    case 'no-response':
      return isFr
        ? 'Le téléphone n’a pas répondu. Si une fenêtre de localisation est ouverte, touchez « Autoriser », puis réessayez.'
        : 'The phone didn’t respond. If a location prompt is open, tap “Allow”, then try again.';
    case 'unsupported':
    default:
      return isFr
        ? 'Ce navigateur ne permet pas la localisation. Ouvrez l’app dans Safari ou Chrome.'
        : 'This browser doesn’t support location. Open the app in Safari or Chrome.';
  }
}

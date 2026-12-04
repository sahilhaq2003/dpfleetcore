import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Lock, MapPin } from 'lucide-react';
import { buildGoogleMapsDirectionsUrl, hasGoogleMapsKey, loadGoogleMaps, parseCoordsFromMapsUrl } from '../../utils/googleMaps.ts';

interface JobMapPreviewProps {
  location?: string | null;
  googleMapsUrl?: string | null;
  navigationUrl?: string | null;
  isFr?: boolean;
  /** When true the preview does not open Google Maps; tapping it calls `onLockedClick` instead. */
  locked?: boolean;
  onLockedClick?: () => void;
}

export function JobMapPreview({ location, googleMapsUrl, navigationUrl, isFr = false, locked = false, onLockedClick }: JobMapPreviewProps) {
  const coords = parseCoordsFromMapsUrl(googleMapsUrl) ?? parseCoordsFromMapsUrl(navigationUrl);
  const directionsUrl = buildGoogleMapsDirectionsUrl(location, googleMapsUrl, navigationUrl);
  const mapHostRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!coords || !hasGoogleMapsKey()) return;
    let active = true;

    void loadGoogleMaps().then(async (g) => {
      if (!active || !g?.maps || !mapHostRef.current) return;
      try {
        const mapsLib = (await g.maps.importLibrary('maps')) as {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          Map: new (el: HTMLElement, opts: Record<string, unknown>) => any;
        };
        if (!active || !mapHostRef.current) return;

        const map = new mapsLib.Map(mapHostRef.current, {
          center: coords,
          zoom: 15,
          disableDefaultUI: true,
          gestureHandling: 'none',
          clickableIcons: false,
          keyboardShortcuts: false,
        });

        new g.maps.Marker({
          position: coords,
          map,
          title: location ?? 'Job Site',
        });

        setReady(true);
      } catch {
        setReady(false);
      }
    });

    return () => {
      active = false;
    };
  }, [coords?.lat, coords?.lng, location]);

  if (!coords || !hasGoogleMapsKey()) return null;

  return (
    <a
      href={locked ? undefined : directionsUrl ?? '#'}
      target={locked ? undefined : '_blank'}
      rel="noreferrer"
      role={locked ? 'button' : undefined}
      onClick={
        locked
          ? (e) => {
              e.preventDefault();
              onLockedClick?.();
            }
          : undefined
      }
      className="group relative block h-36 w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100 cursor-pointer"
      aria-label={
        locked
          ? isFr ? 'Commencez le trajet pour ouvrir Google Maps' : 'Start the drive to open Google Maps'
          : isFr ? 'Ouvrir dans Google Maps' : 'Open in Google Maps'
      }
    >
      <div ref={mapHostRef} className="h-full w-full" />
      {!ready && (
        <div className="absolute inset-0 flex items-center justify-center gap-1.5 bg-slate-100 text-[11px] font-medium text-slate-500">
          <MapPin className="h-3.5 w-3.5 animate-pulse text-[#2563EB]" />
          <span>{isFr ? 'Chargement de la carte…' : 'Loading map preview…'}</span>
        </div>
      )}
      <div className="pointer-events-none absolute top-2 right-2 inline-flex items-center gap-1 rounded-lg bg-[#0F172A]/85 px-2.5 py-1 text-[10px] font-semibold text-white shadow-sm backdrop-blur-xs">
        {locked ? (
          <>
            <Lock className="h-3 w-3" />
            <span>{isFr ? 'Commencez le trajet' : 'Start drive first'}</span>
          </>
        ) : (
          <>
            <span>{isFr ? 'Google Maps' : 'Open Maps'}</span>
            <ExternalLink className="h-3 w-3" />
          </>
        )}
      </div>
      <div className="pointer-events-none absolute bottom-2 left-2 rounded-md bg-white/90 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700 shadow-xs backdrop-blur-xs">
        {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
      </div>
    </a>
  );
}

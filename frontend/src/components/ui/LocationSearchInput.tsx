import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Loader2, MapPin, Search, X } from 'lucide-react';
import { loadGoogleMaps, parseCoordsFromMapsUrl } from '../../utils/googleMaps.ts';
import { useAuthStore } from '../../stores/authStore.ts';
import { mapViewForCountry, useCompanyRegion } from '../../features/settings/companyRegion.ts';

export interface SelectedPlace {
  address: string;
  googleMapsUrl: string;
  lat: number | null;
  lng: number | null;
}

interface PlaceSuggestionItem {
  id: string;
  mainText: string;
  secondaryText: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  placePrediction: any;
}

/**
 * Location search input powered by Google Places API (New) AutocompleteSuggestion (Essentials tier).
 * Shows live suggestions AND renders an interactive mini Google Map preview with a draggable pin
 * right below the input once a location is chosen.
 */
export function LocationSearchInput({
  value,
  googleMapsUrl,
  onChange,
  onSelectPlace,
  placeholder = 'Search address or job site...',
  required = false,
  showMiniMap = true,
  className = '',
}: {
  value: string;
  googleMapsUrl?: string;
  onChange: (val: string) => void;
  onSelectPlace?: (place: SelectedPlace) => void;
  placeholder?: string;
  required?: boolean;
  showMiniMap?: boolean;
  className?: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const miniMapElRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const miniMapRef = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const miniMarkerRef = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const placesLibRef = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sessionTokenRef = useRef<any>(null);

  const [placesReady, setPlacesReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [suggestions, setSuggestions] = useState<PlaceSuggestionItem[]>([]);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(() => parseCoordsFromMapsUrl(googleMapsUrl));
  const skipNextFetch = useRef(false);
  const accessToken = useAuthStore((s) => s.accessToken);
  const companyCountry = useCompanyRegion(accessToken)?.country;

  // Sync mini map if editing an existing job with a Google Maps URL
  useEffect(() => {
    const parsed = parseCoordsFromMapsUrl(googleMapsUrl);
    if (parsed) setCoords(parsed);
    else if (!googleMapsUrl) setCoords(null);
  }, [googleMapsUrl]);

  useEffect(() => {
    let active = true;
    void loadGoogleMaps().then(async (g) => {
      if (!active || !g?.maps) return;
      try {
        const lib = g.maps.importLibrary ? await g.maps.importLibrary('places') : g.maps.places;
        if (!active || !lib?.AutocompleteSuggestion) return;
        placesLibRef.current = lib;
        if (lib.AutocompleteSessionToken) {
          sessionTokenRef.current = new lib.AutocompleteSessionToken();
        }
        setPlacesReady(true);
      } catch {
        /* ignore */
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  // Live debounced Google Places API (New) suggestions
  useEffect(() => {
    if (skipNextFetch.current) {
      skipNextFetch.current = false;
      return;
    }
    const q = value.trim();
    if (!placesReady || !placesLibRef.current?.AutocompleteSuggestion || q.length < 3) {
      setSuggestions([]);
      setOpen(false);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const req: Record<string, unknown> = { input: q };
        if (companyCountry) {
          // Prefer places in the company's country (Settings → Region) without hiding cross-border sites.
          req.region = companyCountry.toLowerCase();
          req.locationBias = { center: mapViewForCountry(companyCountry).center, radius: 50000 };
        }
        if (sessionTokenRef.current) req.sessionToken = sessionTokenRef.current;
        const res = await placesLibRef.current.AutocompleteSuggestion.fetchAutocompleteSuggestions(req);
        if (cancelled) return;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const mapped: PlaceSuggestionItem[] = (res?.suggestions ?? [])
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .filter((s: any) => s?.placePrediction)
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .map((s: any, idx: number) => {
            const p = s.placePrediction;
            const mainText = p.mainText?.text || p.text?.text || '';
            const secondaryText = p.secondaryText?.text || '';
            return {
              id: p.placeId || String(idx),
              mainText,
              secondaryText,
              placePrediction: p,
            };
          });
        setSuggestions(mapped);
        setOpen(mapped.length > 0);
      } catch {
        if (!cancelled) {
          setSuggestions([]);
          setOpen(false);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [value, placesReady, companyCountry]);

  // Render / update interactive mini Google Map preview with draggable pin
  useEffect(() => {
    if (!showMiniMap || !coords || !miniMapElRef.current) return;
    let cancelled = false;

    void loadGoogleMaps().then(async (g) => {
      if (cancelled || !g?.maps || !miniMapElRef.current) return;
      const mapsLib = g.maps.importLibrary ? await g.maps.importLibrary('maps') : g.maps;
      const MapCtor = mapsLib?.Map ?? g.maps.Map;
      if (!MapCtor) return;

      const emitPin = (lat: number, lng: number) => {
        const url = `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;
        setCoords({ lat, lng });
        onSelectPlace?.({ address: value, googleMapsUrl: url, lat, lng });
      };

      if (!miniMapRef.current) {
        miniMapRef.current = new MapCtor(miniMapElRef.current, {
          center: coords,
          zoom: 15,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
          zoomControl: true,
        });
        miniMarkerRef.current = new g.maps.Marker({
          position: coords,
          map: miniMapRef.current,
          draggable: true,
          title: value || 'Job location',
        });
        miniMarkerRef.current.addListener('dragend', () => {
          const p = miniMarkerRef.current.getPosition();
          if (p) emitPin(p.lat(), p.lng());
        });
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        miniMapRef.current.addListener('click', (e: any) => {
          if (e?.latLng) {
            miniMarkerRef.current.setPosition(e.latLng);
            emitPin(e.latLng.lat(), e.latLng.lng());
          }
        });
      } else {
        miniMapRef.current.setCenter(coords);
        miniMarkerRef.current?.setPosition(coords);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [coords?.lat, coords?.lng, showMiniMap]);

  // Clean up map instance if coords are cleared
  useEffect(() => {
    if (!coords) {
      miniMapRef.current = null;
      miniMarkerRef.current = null;
    }
  }, [coords]);

  async function handleSelect(item: PlaceSuggestionItem) {
    skipNextFetch.current = true;
    setOpen(false);
    setSuggestions([]);
    const fallbackLabel = item.secondaryText ? `${item.mainText}, ${item.secondaryText}` : item.mainText;
    onChange(fallbackLabel);

    try {
      const place = item.placePrediction.toPlace();
      // Essentials-tier fields only (10,000 FREE/month!)
      await place.fetchFields({ fields: ['formattedAddress', 'location', 'googleMapsURI'] });
      const lat: number | null = typeof place.location?.lat === 'function' ? place.location.lat() : (place.location?.lat ?? null);
      const lng: number | null = typeof place.location?.lng === 'function' ? place.location.lng() : (place.location?.lng ?? null);
      const address =
        item.mainText && place.formattedAddress && !String(place.formattedAddress).startsWith(item.mainText)
          ? `${item.mainText}, ${place.formattedAddress}`
          : place.formattedAddress || fallbackLabel;
      const url =
        lat !== null && lng !== null
          ? `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`
          : place.googleMapsURI || '';

      skipNextFetch.current = true;
      onChange(address);
      if (lat !== null && lng !== null) setCoords({ lat, lng });
      onSelectPlace?.({ address, googleMapsUrl: url, lat, lng });

      if (placesLibRef.current?.AutocompleteSessionToken) {
        sessionTokenRef.current = new placesLibRef.current.AutocompleteSessionToken();
      }
    } catch {
      onSelectPlace?.({
        address: fallbackLabel,
        googleMapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fallbackLabel)}`,
        lat: null,
        lng: null,
      });
    }
  }

  return (
    <div ref={rootRef} className="space-y-2">
      <div className="relative">
        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]">
          {loading ? (
            <Loader2 className="h-3.5 w-3.5 text-[#2563EB] animate-spin" />
          ) : placesReady ? (
            <Search className="h-3.5 w-3.5 text-[#2563EB]" />
          ) : (
            <MapPin className="h-3.5 w-3.5" />
          )}
        </span>
        <input
          type="text"
          required={required}
          value={value}
          onFocus={() => {
            if (suggestions.length > 0) setOpen(true);
          }}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete="off"
          className={`w-full pl-8 pr-7 ${className}`}
        />
        {value && (
          <button
            type="button"
            onClick={() => {
              onChange('');
              setSuggestions([]);
              setOpen(false);
              setCoords(null);
            }}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
            aria-label="Clear location"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}

        {open && suggestions.length > 0 && (
          <div className="absolute z-[9999] mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-xl overflow-hidden max-h-60 overflow-y-auto">
            {suggestions.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => void handleSelect(item)}
                className="w-full px-3 py-2 text-left hover:bg-[var(--bg)] flex items-start gap-2 border-b border-[var(--border)]/60 last:border-b-0 cursor-pointer transition"
              >
                <MapPin className="h-3.5 w-3.5 text-[#2563EB] shrink-0 mt-0.5" />
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-[var(--text)] truncate">{item.mainText}</span>
                  {item.secondaryText && (
                    <span className="block text-[10px] text-[var(--text-muted)] truncate">{item.secondaryText}</span>
                  )}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Interactive Mini Google Map Preview (appears once a location is picked) */}
      {showMiniMap && coords && (
        <div className="rounded-xl border border-[var(--border)] overflow-hidden bg-[var(--bg)]/40 shadow-2xs">
          <div ref={miniMapElRef} className="w-full h-36" />
          <div className="px-2.5 py-1.5 flex items-center justify-between text-[10px] text-[var(--text-muted)] bg-[var(--surface)] border-t border-[var(--border)]">
            <span className="font-mono">
              {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)} · Drag pin to adjust
            </span>
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${coords.lat.toFixed(6)},${coords.lng.toFixed(6)}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-[#2563EB] hover:underline"
            >
              <ExternalLink className="h-3 w-3" /> Open Maps
            </a>
          </div>
        </div>
      )}
    </div>
  );
}

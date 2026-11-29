import { useEffect, useRef, useState } from 'react';
import { Loader2, MapPin, Search, X } from 'lucide-react';
import { loadGoogleMaps } from '../../utils/googleMaps.ts';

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
 * Location search input powered by Google Places API (New) AutocompleteSuggestion.
 * Compatible with all new Google Cloud projects (does not use deprecated legacy Autocomplete widget).
 * Selecting a result fills the address AND auto-populates an exact lat/lng Google Maps URL.
 */
export function LocationSearchInput({
  value,
  onChange,
  onSelectPlace,
  placeholder = 'Search address or job site...',
  required = false,
  className = '',
}: {
  value: string;
  onChange: (val: string) => void;
  onSelectPlace?: (place: SelectedPlace) => void;
  placeholder?: string;
  required?: boolean;
  className?: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const placesLibRef = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sessionTokenRef = useRef<any>(null);
  const [placesReady, setPlacesReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [suggestions, setSuggestions] = useState<PlaceSuggestionItem[]>([]);
  const skipNextFetch = useRef(false);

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
        /* ignore if Places library unavailable */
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
    }, 260);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [value, placesReady]);

  async function handleSelect(item: PlaceSuggestionItem) {
    skipNextFetch.current = true;
    setOpen(false);
    setSuggestions([]);
    const fallbackLabel = item.secondaryText ? `${item.mainText}, ${item.secondaryText}` : item.mainText;
    onChange(fallbackLabel);

    try {
      const place = item.placePrediction.toPlace();
      await place.fetchFields({ fields: ['displayName', 'formattedAddress', 'location', 'googleMapsURI'] });
      const lat: number | null = typeof place.location?.lat === 'function' ? place.location.lat() : (place.location?.lat ?? null);
      const lng: number | null = typeof place.location?.lng === 'function' ? place.location.lng() : (place.location?.lng ?? null);
      const address =
        place.displayName && place.formattedAddress && !String(place.formattedAddress).startsWith(String(place.displayName))
          ? `${place.displayName}, ${place.formattedAddress}`
          : place.formattedAddress || place.displayName || fallbackLabel;
      const googleMapsUrl =
        lat !== null && lng !== null
          ? `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`
          : place.googleMapsURI || '';

      skipNextFetch.current = true;
      onChange(address);
      onSelectPlace?.({ address, googleMapsUrl, lat, lng });

      // Refresh session token for the next search session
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
    <div ref={rootRef} className="relative">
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
  );
}

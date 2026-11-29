import { useEffect, useRef, useState } from 'react';
import { MapPin, Search } from 'lucide-react';
import { loadGoogleMaps } from '../../utils/googleMaps.ts';

export interface SelectedPlace {
  address: string;
  googleMapsUrl: string;
  lat: number | null;
  lng: number | null;
}

/**
 * Location input enhanced with Google Places Autocomplete search.
 * Selecting a suggestion fills the address AND auto-generates an exact lat/lng Google Maps URL.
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
  const inputRef = useRef<HTMLInputElement>(null);
  const onChangeRef = useRef(onChange);
  const onSelectRef = useRef(onSelectPlace);
  const [placesReady, setPlacesReady] = useState(false);

  onChangeRef.current = onChange;
  onSelectRef.current = onSelectPlace;

  useEffect(() => {
    let active = true;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let listener: any = null;

    void loadGoogleMaps().then((g) => {
      if (!active || !g?.maps?.places || !inputRef.current) return;
      setPlacesReady(true);
      const autocomplete = new g.maps.places.Autocomplete(inputRef.current, {
        fields: ['formatted_address', 'geometry', 'name', 'url'],
      });
      listener = autocomplete.addListener('place_changed', () => {
        const place = autocomplete.getPlace();
        const lat = place?.geometry?.location?.lat?.() ?? null;
        const lng = place?.geometry?.location?.lng?.() ?? null;
        const address =
          place?.name && place?.formatted_address && !place.formatted_address.startsWith(place.name)
            ? `${place.name}, ${place.formatted_address}`
            : place?.formatted_address || place?.name || inputRef.current?.value || '';

        const googleMapsUrl =
          lat !== null && lng !== null
            ? `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`
            : place?.url || '';

        if (address) onChangeRef.current(address);
        if (onSelectRef.current && (address || googleMapsUrl)) {
          onSelectRef.current({ address, googleMapsUrl, lat, lng });
        }
      });
    });

    return () => {
      active = false;
      if (listener && window.google?.maps?.event) {
        window.google.maps.event.removeListener(listener);
      }
    };
  }, []);

  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]">
        {placesReady ? <Search className="h-3.5 w-3.5 text-[#2563EB]" /> : <MapPin className="h-3.5 w-3.5" />}
      </span>
      <input
        ref={inputRef}
        type="text"
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete="off"
        className={`w-full pl-8 pr-3 ${className}`}
      />
    </div>
  );
}

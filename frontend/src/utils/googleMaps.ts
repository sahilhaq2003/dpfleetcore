// Dynamic Google Maps JavaScript + Places (New) API loader (singleton with official callback)

declare global {
  interface Window {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    google?: any;
    __dpGmapsInit?: () => void;
  }
}

const API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';

let loaderPromise: Promise<typeof window.google | null> | null = null;

export function hasGoogleMapsKey(): boolean {
  return Boolean(API_KEY);
}

export function loadGoogleMaps(): Promise<typeof window.google | null> {
  if (!API_KEY || typeof window === 'undefined') return Promise.resolve(null);
  if (window.google?.maps?.importLibrary) return Promise.resolve(window.google);
  if (loaderPromise) return loaderPromise;

  loaderPromise = new Promise((resolve) => {
    window.__dpGmapsInit = () => {
      resolve(window.google?.maps ? window.google : null);
    };

    const existing = document.querySelector<HTMLScriptElement>('script[data-dp-gmaps="1"]');
    if (existing) {
      if (window.google?.maps?.importLibrary) {
        resolve(window.google);
      } else {
        existing.addEventListener('error', () => resolve(null));
      }
      return;
    }

    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(API_KEY)}&libraries=places&v=weekly&loading=async&callback=__dpGmapsInit`;
    script.async = true;
    script.defer = true;
    script.dataset.dpGmaps = '1';
    script.onerror = () => resolve(null);
    document.head.appendChild(script);
  });

  return loaderPromise;
}

export function parseCoordsFromMapsUrl(url?: string | null): { lat: number; lng: number } | null {
  if (!url) return null;
  const m = url.match(/(?:@|query=|q=|ll=)(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

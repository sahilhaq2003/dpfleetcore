// Dynamic Google Maps JavaScript + Places (New) API loader (singleton)

declare global {
  interface Window {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    google?: any;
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
    const existing = document.querySelector<HTMLScriptElement>('script[data-dp-gmaps="1"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(window.google?.maps ? window.google : null));
      existing.addEventListener('error', () => resolve(null));
      return;
    }

    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(API_KEY)}&libraries=places&v=weekly&loading=async`;
    script.async = true;
    script.defer = true;
    script.dataset.dpGmaps = '1';
    script.onload = () => resolve(window.google?.maps ? window.google : null);
    script.onerror = () => resolve(null);
    document.head.appendChild(script);
  });

  return loaderPromise;
}

export interface Coordinates { latitude: number; longitude: number }

function valid(latitude: number, longitude: number): Coordinates | null {
  return Number.isFinite(latitude) && Number.isFinite(longitude) && latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180
    ? { latitude, longitude }
    : null;
}

export function coordinatesFromGoogleMapsUrl(value: string | null | undefined): Coordinates | null {
  if (!value) return null;
  const decoded = decodeURIComponent(value.replace(/\+/g, ' '));
  const patterns = [
    /\/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:,|\/|$)/,
    /[?&](?:q|query|ll)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)(?:&|$)/,
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
  ];
  for (const pattern of patterns) {
    const match = decoded.match(pattern);
    if (match) {
      const result = valid(Number(match[1]), Number(match[2]));
      if (result) return result;
    }
  }
  return null;
}

export function mapsNavigationUrl(location: string, googleMapsUrl?: string | null): string {
  const coords = coordinatesFromGoogleMapsUrl(googleMapsUrl);
  if (coords) {
    return `https://www.google.com/maps/dir/?api=1&destination=${coords.latitude},${coords.longitude}&travelmode=driving`;
  }
  if (location.trim()) {
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(location.trim())}&travelmode=driving`;
  }
  return googleMapsUrl?.trim() || 'https://www.google.com/maps';
}

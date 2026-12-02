/**
 * Countries offered in Settings → Region, each with its IANA time zones.
 * The first zone of each country is the default picked when the country changes
 * (the most populated / capital zone).
 */
export interface CountryZones {
  code: string; // ISO 3166-1 alpha-2
  en: string;
  fr: string;
  zones: string[];
}

export const COUNTRY_TIME_ZONES: CountryZones[] = [
  { code: 'CA', en: 'Canada', fr: 'Canada', zones: ['America/Toronto', 'America/Montreal', 'America/Vancouver', 'America/Edmonton', 'America/Winnipeg', 'America/Regina', 'America/Halifax', 'America/Moncton', 'America/St_Johns', 'America/Whitehorse', 'America/Yellowknife', 'America/Iqaluit'] },
  { code: 'US', en: 'United States', fr: 'États-Unis', zones: ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu', 'America/Detroit', 'America/Indiana/Indianapolis', 'America/Boise'] },
  { code: 'MX', en: 'Mexico', fr: 'Mexique', zones: ['America/Mexico_City', 'America/Cancun', 'America/Monterrey', 'America/Chihuahua', 'America/Hermosillo', 'America/Tijuana'] },
  { code: 'FR', en: 'France', fr: 'France', zones: ['Europe/Paris'] },
  { code: 'BE', en: 'Belgium', fr: 'Belgique', zones: ['Europe/Brussels'] },
  { code: 'CH', en: 'Switzerland', fr: 'Suisse', zones: ['Europe/Zurich'] },
  { code: 'LU', en: 'Luxembourg', fr: 'Luxembourg', zones: ['Europe/Luxembourg'] },
  { code: 'GB', en: 'United Kingdom', fr: 'Royaume-Uni', zones: ['Europe/London'] },
  { code: 'IE', en: 'Ireland', fr: 'Irlande', zones: ['Europe/Dublin'] },
  { code: 'DE', en: 'Germany', fr: 'Allemagne', zones: ['Europe/Berlin'] },
  { code: 'NL', en: 'Netherlands', fr: 'Pays-Bas', zones: ['Europe/Amsterdam'] },
  { code: 'ES', en: 'Spain', fr: 'Espagne', zones: ['Europe/Madrid', 'Atlantic/Canary'] },
  { code: 'PT', en: 'Portugal', fr: 'Portugal', zones: ['Europe/Lisbon', 'Atlantic/Azores'] },
  { code: 'IT', en: 'Italy', fr: 'Italie', zones: ['Europe/Rome'] },
  { code: 'PL', en: 'Poland', fr: 'Pologne', zones: ['Europe/Warsaw'] },
  { code: 'SE', en: 'Sweden', fr: 'Suède', zones: ['Europe/Stockholm'] },
  { code: 'NO', en: 'Norway', fr: 'Norvège', zones: ['Europe/Oslo'] },
  { code: 'TR', en: 'Türkiye', fr: 'Turquie', zones: ['Europe/Istanbul'] },
  { code: 'MA', en: 'Morocco', fr: 'Maroc', zones: ['Africa/Casablanca'] },
  { code: 'DZ', en: 'Algeria', fr: 'Algérie', zones: ['Africa/Algiers'] },
  { code: 'TN', en: 'Tunisia', fr: 'Tunisie', zones: ['Africa/Tunis'] },
  { code: 'SN', en: 'Senegal', fr: 'Sénégal', zones: ['Africa/Dakar'] },
  { code: 'CI', en: "Côte d'Ivoire", fr: "Côte d'Ivoire", zones: ['Africa/Abidjan'] },
  { code: 'CM', en: 'Cameroon', fr: 'Cameroun', zones: ['Africa/Douala'] },
  { code: 'NG', en: 'Nigeria', fr: 'Nigeria', zones: ['Africa/Lagos'] },
  { code: 'EG', en: 'Egypt', fr: 'Égypte', zones: ['Africa/Cairo'] },
  { code: 'KE', en: 'Kenya', fr: 'Kenya', zones: ['Africa/Nairobi'] },
  { code: 'ZA', en: 'South Africa', fr: 'Afrique du Sud', zones: ['Africa/Johannesburg'] },
  { code: 'HT', en: 'Haiti', fr: 'Haïti', zones: ['America/Port-au-Prince'] },
  { code: 'DO', en: 'Dominican Republic', fr: 'République dominicaine', zones: ['America/Santo_Domingo'] },
  { code: 'JM', en: 'Jamaica', fr: 'Jamaïque', zones: ['America/Jamaica'] },
  { code: 'CO', en: 'Colombia', fr: 'Colombie', zones: ['America/Bogota'] },
  { code: 'PE', en: 'Peru', fr: 'Pérou', zones: ['America/Lima'] },
  { code: 'CL', en: 'Chile', fr: 'Chili', zones: ['America/Santiago', 'Pacific/Easter'] },
  { code: 'AR', en: 'Argentina', fr: 'Argentine', zones: ['America/Argentina/Buenos_Aires'] },
  { code: 'BR', en: 'Brazil', fr: 'Brésil', zones: ['America/Sao_Paulo', 'America/Manaus', 'America/Fortaleza', 'America/Recife', 'America/Belem', 'America/Cuiaba', 'America/Rio_Branco', 'America/Noronha'] },
  { code: 'AE', en: 'United Arab Emirates', fr: 'Émirats arabes unis', zones: ['Asia/Dubai'] },
  { code: 'SA', en: 'Saudi Arabia', fr: 'Arabie saoudite', zones: ['Asia/Riyadh'] },
  { code: 'QA', en: 'Qatar', fr: 'Qatar', zones: ['Asia/Qatar'] },
  { code: 'LB', en: 'Lebanon', fr: 'Liban', zones: ['Asia/Beirut'] },
  { code: 'IN', en: 'India', fr: 'Inde', zones: ['Asia/Kolkata'] },
  { code: 'PK', en: 'Pakistan', fr: 'Pakistan', zones: ['Asia/Karachi'] },
  { code: 'BD', en: 'Bangladesh', fr: 'Bangladesh', zones: ['Asia/Dhaka'] },
  { code: 'LK', en: 'Sri Lanka', fr: 'Sri Lanka', zones: ['Asia/Colombo'] },
  { code: 'NP', en: 'Nepal', fr: 'Népal', zones: ['Asia/Kathmandu'] },
  { code: 'SG', en: 'Singapore', fr: 'Singapour', zones: ['Asia/Singapore'] },
  { code: 'MY', en: 'Malaysia', fr: 'Malaisie', zones: ['Asia/Kuala_Lumpur'] },
  { code: 'TH', en: 'Thailand', fr: 'Thaïlande', zones: ['Asia/Bangkok'] },
  { code: 'VN', en: 'Vietnam', fr: 'Viêt Nam', zones: ['Asia/Ho_Chi_Minh'] },
  { code: 'PH', en: 'Philippines', fr: 'Philippines', zones: ['Asia/Manila'] },
  { code: 'ID', en: 'Indonesia', fr: 'Indonésie', zones: ['Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura'] },
  { code: 'CN', en: 'China', fr: 'Chine', zones: ['Asia/Shanghai'] },
  { code: 'HK', en: 'Hong Kong', fr: 'Hong Kong', zones: ['Asia/Hong_Kong'] },
  { code: 'JP', en: 'Japan', fr: 'Japon', zones: ['Asia/Tokyo'] },
  { code: 'KR', en: 'South Korea', fr: 'Corée du Sud', zones: ['Asia/Seoul'] },
  { code: 'AU', en: 'Australia', fr: 'Australie', zones: ['Australia/Sydney', 'Australia/Melbourne', 'Australia/Brisbane', 'Australia/Adelaide', 'Australia/Perth', 'Australia/Darwin', 'Australia/Hobart'] },
  { code: 'NZ', en: 'New Zealand', fr: 'Nouvelle-Zélande', zones: ['Pacific/Auckland'] },
];

export function findCountry(code: string | null | undefined): CountryZones | undefined {
  return COUNTRY_TIME_ZONES.find((c) => c.code === code?.toUpperCase());
}

/** The country a zone belongs to in the list above (used when the stored country is missing). */
export function countryForZone(zone: string): CountryZones | undefined {
  return COUNTRY_TIME_ZONES.find((c) => c.zones.includes(zone));
}

/** "UTC−05:00" style offset of a zone right now. */
export function zoneOffsetLabel(zone: string, at = new Date()): string {
  try {
    const part = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' })
      .formatToParts(at)
      .find((p) => p.type === 'timeZoneName')?.value;
    return part === 'GMT' ? 'UTC+00:00' : (part ?? '').replace('GMT', 'UTC');
  } catch {
    return '';
  }
}

/** "Toronto" from "America/Toronto", "Buenos Aires" from "America/Argentina/Buenos_Aires". */
export function zoneCityLabel(zone: string): string {
  return (zone.split('/').pop() ?? zone).replace(/_/g, ' ');
}

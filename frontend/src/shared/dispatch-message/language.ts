// GENERATED — edit in backend/src/domain, then run npm run sync:frontend
/**
 * Tiny local French/English detector for pasted dispatch messages (no library, no network).
 * Counts stop-words and trade words; addresses, names and codes carry no weight.
 * Pure TS, browser-safe (synced to frontend/src/shared).
 */
import { fold } from '../sms/text.ts';

export type MessageLanguage = 'fr' | 'en' | 'unknown';

const FR = new Set([
  'le', 'la', 'les', 'de', 'du', 'des', 'pour', 'au', 'aux', 'avec', 'chez', 'et', 'sur', 'pas', 'un', 'une', 'est', 'sont', 'svp', 'merci',
  'boul', 'rue', 'chemin', 'montee', 'rang', 'contremaitre', 'chargement', 'charger', 'vide', 'domper', 'dumper', 'decharger',
  'heure', 'tonne', 'voyage', 'camion', 'camions', 'roues', 'essieux', 'demain', 'aujourd', 'lundi', 'mardi', 'mercredi', 'jeudi',
  'vendredi', 'samedi', 'dimanche', 'janvier', 'fevrier', 'avril', 'mai', 'juin', 'juillet', 'aout', 'novembre', 'decembre', 'chandail', 'capuchon',
]);
const EN = new Set([
  'the', 'for', 'at', 'to', 'of', 'and', 'with', 'on', 'in', 'is', 'are', 'no', 'please', 'thanks', 'thank', 'you',
  'street', 'road', 'avenue', 'drive', 'foreman', 'load', 'loading', 'dump', 'empty', 'hour', 'hourly', 'ton', 'trip', 'truck', 'trucks',
  'wheeler', 'axle', 'tomorrow', 'today', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
  'january', 'february', 'april', 'june', 'july', 'august', 'november', 'december', 'hoodie', 'hoodies', 'wear', 'required',
]);

export function detectMessageLanguage(text: string): MessageLanguage {
  let fr = 0;
  let en = 0;
  for (const w of fold(text).split(/[^a-z]+/)) {
    if (FR.has(w)) fr++;
    if (EN.has(w)) en++;
  }
  if (fr + en < 2 || fr === en) return 'unknown';
  return fr > en ? 'fr' : 'en';
}

/** 'fr-CA' → 'fr'. */
export const siteLanguage = (locale: string): 'fr' | 'en' => (locale.toLowerCase().startsWith('en') ? 'en' : 'fr');

/** True only when the message is clearly in the other language than the site. */
export function needsTranslation(text: string, locale: string): boolean {
  const lang = detectMessageLanguage(text);
  return lang !== 'unknown' && lang !== siteLanguage(locale);
}

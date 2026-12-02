/**
 * Silent translation of a pasted dispatch message's FREE TEXT into the site language.
 *
 * Parse first, translate after: the rules run on the original text; only instructions, material
 * and unparsed fragments are translated. Addresses, place/client/person names, the job ref and
 * truck codes are never sent for translation.
 * Fail safe: disabled / no key / error / > 3 s → originals are returned and a warning is logged.
 * Free providers: self-hosted LibreTranslate (default, no data leaves your servers) or the public
 * MyMemory API (third party, outside Quebec — Law 25 review required, D-24). Called server-side only.
 */
import { createHash } from 'node:crypto';
import { detectMessageLanguage, siteLanguage, type MessageLanguage } from '../domain/dispatch-message/language.ts';
import type { ParseResult } from '../domain/dispatch-message/parse.ts';

export interface TranslateClient {
  translate(texts: string[], source: 'fr' | 'en', target: 'fr' | 'en', signal: AbortSignal): Promise<string[]>;
}

export interface TranslationConfig {
  enabled: boolean;
  client: TranslateClient | null;
  timeoutMs?: number;
  log?: (msg: string, meta?: Record<string, unknown>) => void;
}

export interface MessageTranslation {
  sourceLanguage: MessageLanguage;
  targetLanguage: 'fr' | 'en';
  /** True when at least one text was actually translated (or served from cache). */
  translated: boolean;
  instructions: string | null;
  material: string | null;
  unparsed: string[];
  /** Whole message in the site language, for `sourceMessageTranslated` (reference only, never parsed). */
  messageTranslated: string | null;
}

type FetchFn = typeof fetch;

/**
 * LibreTranslate (open source, free). Self-hosted = messages never leave your servers.
 * POST {url}/translate with q as an array → { translatedText: string[] }.
 */
export function libreTranslateClient(baseUrl: string, apiKey = '', fetchFn: FetchFn = fetch): TranslateClient {
  return {
    async translate(texts, source, target, signal) {
      const res = await fetchFn(`${baseUrl.replace(/\/+$/, '')}/translate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ q: texts, source, target, format: 'text', ...(apiKey ? { api_key: apiKey } : {}) }),
        signal,
      });
      if (!res.ok) throw new Error(`LibreTranslate HTTP ${res.status}`);
      const body = (await res.json()) as { translatedText?: string | string[] };
      const out = Array.isArray(body.translatedText) ? body.translatedText : typeof body.translatedText === 'string' ? [body.translatedText] : [];
      if (out.length !== texts.length) throw new Error('LibreTranslate returned an unexpected payload');
      return out;
    },
  };
}

/**
 * MyMemory public API (free, no key; ~5,000 chars/day anonymous, more with an e-mail).
 * One GET per text. Quota/limit answers are treated as failures (originals kept).
 */
export function myMemoryClient(email = '', fetchFn: FetchFn = fetch): TranslateClient {
  return {
    async translate(texts, source, target, signal) {
      return Promise.all(texts.map(async (q) => {
        const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(q)}&langpair=${source}|${target}${email ? `&de=${encodeURIComponent(email)}` : ''}`;
        const res = await fetchFn(url, { signal });
        if (!res.ok) throw new Error(`MyMemory HTTP ${res.status}`);
        const body = (await res.json()) as { responseStatus?: number | string; responseData?: { translatedText?: string } };
        const text = body.responseData?.translatedText;
        if (Number(body.responseStatus) !== 200 || typeof text !== 'string' || /MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(text)) {
          throw new Error(`MyMemory refused: ${String(body.responseStatus)}`);
        }
        return text;
      }));
    },
  };
}

/**
 * Machine translation handles ALL-CAPS badly ("NO CHANDAL WITH CAPUCHON"). All-caps text is sent
 * in sentence case and the result is upper-cased again, so safety notes keep their emphasis.
 */
const isShouting = (t: string): boolean => {
  const letters = t.replace(/[^\p{L}]/gu, '');
  return letters.length >= 4 && letters === letters.toUpperCase() && letters !== letters.toLowerCase();
};
const forTranslation = (t: string): string => (isShouting(t) ? t.charAt(0) + t.slice(1).toLowerCase() : t);

const MAX_CACHE = 1000;
const cache = new Map<string, string>();
const keyOf = (text: string, source: string, target: string): string => createHash('sha256').update(`${source}>${target}\n${text}`).digest('hex');
export function clearTranslationCache(): void {
  cache.clear();
}

export async function translateParsedMessage(original: string, parsed: ParseResult, locale: string, cfg: TranslationConfig): Promise<MessageTranslation> {
  const sourceLanguage = detectMessageLanguage(original);
  const target = siteLanguage(locale);
  const base: MessageTranslation = {
    sourceLanguage, targetLanguage: target, translated: false,
    instructions: parsed.fields.instructions.value, material: parsed.fields.material.value, unparsed: parsed.unparsed, messageTranslated: null,
  };
  if (sourceLanguage === 'unknown' || sourceLanguage === target) return base;
  const log = cfg.log ?? ((m, meta) => console.warn(m, meta ?? ''));
  if (!cfg.enabled || !cfg.client) {
    if (cfg.enabled) log('translation: enabled but no provider is configured; keeping original text');
    return base;
  }

  // Only free text. Order: instructions, material, unparsed…, whole message.
  const texts = [base.instructions ?? '', base.material ?? '', ...base.unparsed, original];
  const out = texts.map((t) => (t.trim() ? cache.get(keyOf(t, sourceLanguage, target)) : t));
  const missing = texts.map((t, i) => ({ t, i })).filter(({ i }) => out[i] === undefined);
  if (missing.length) {
    try {
      const result = await cfg.client.translate(missing.map((m) => forTranslation(m.t)), sourceLanguage, target, AbortSignal.timeout(cfg.timeoutMs ?? 3000));
      missing.forEach(({ t, i }, k) => {
        if (isShouting(t)) result[k] = result[k]!.toUpperCase();
        out[i] = result[k]!;
        if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value!);
        cache.set(keyOf(t, sourceLanguage, target), result[k]!);
      });
    } catch (err) {
      log('translation: failed, keeping original text', { error: err instanceof Error ? err.message : String(err) });
      return base;
    }
  }
  const [instructions, material, ...rest] = out as string[];
  return {
    ...base,
    translated: true,
    instructions: base.instructions === null ? null : instructions!,
    material: base.material === null ? null : material!,
    unparsed: rest.slice(0, base.unparsed.length),
    messageTranslated: rest[base.unparsed.length] ?? null,
  };
}

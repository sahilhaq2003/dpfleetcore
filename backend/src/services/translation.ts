/**
 * Silent translation of a pasted dispatch message's FREE TEXT into the site language.
 *
 * Parse first, translate after: the rules run on the original text; only instructions, material
 * and unparsed fragments are translated. Addresses, place/client/person names, the job ref and
 * truck codes are never sent for translation.
 * Fail safe: disabled / no key / error / > 3 s → originals are returned and a warning is logged.
 * Google Cloud Translation v2 with a server-side key; the key never reaches the browser.
 * Client messages leave Quebec when this is enabled (D-24, Law 25 review required).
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

/** Google Cloud Translation API v2 (REST). */
export function googleTranslateClient(apiKey: string): TranslateClient {
  return {
    async translate(texts, source, target, signal) {
      const res = await fetch(`https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ q: texts, source, target, format: 'text' }),
        signal,
      });
      if (!res.ok) throw new Error(`Google Translate HTTP ${res.status}`);
      const body = (await res.json()) as { data?: { translations?: { translatedText: string }[] } };
      const out = body.data?.translations?.map((t) => t.translatedText) ?? [];
      if (out.length !== texts.length) throw new Error('Google Translate returned an unexpected payload');
      return out;
    },
  };
}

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
    if (cfg.enabled) log('translation: enabled but GOOGLE_TRANSLATE_API_KEY is missing; keeping original text');
    return base;
  }

  // Only free text. Order: instructions, material, unparsed…, whole message.
  const texts = [base.instructions ?? '', base.material ?? '', ...base.unparsed, original];
  const out = texts.map((t) => (t.trim() ? cache.get(keyOf(t, sourceLanguage, target)) : t));
  const missing = texts.map((t, i) => ({ t, i })).filter(({ i }) => out[i] === undefined);
  if (missing.length) {
    try {
      const result = await cfg.client.translate(missing.map((m) => m.t), sourceLanguage, target, AbortSignal.timeout(cfg.timeoutMs ?? 3000));
      missing.forEach(({ t, i }, k) => {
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

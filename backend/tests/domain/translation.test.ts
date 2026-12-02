/** Silent translation of pasted dispatch messages — provider client / fetch are mocked. */
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseDispatchMessage, type ParseContext } from '../../src/domain/dispatch-message/parse.ts';
import { detectMessageLanguage, needsTranslation } from '../../src/domain/dispatch-message/language.ts';
import { clearTranslationCache, libreTranslateClient, myMemoryClient, translateParsedMessage, type TranslateClient, type TranslationConfig } from '../../src/services/translation.ts';

const fx = JSON.parse(readFileSync(new URL('../fixtures/dispatch-messages.json', import.meta.url), 'utf8')) as Record<'A' | 'B' | 'C', string>;
const ctx: ParseContext = { today: '2026-11-28', timezone: 'America/Toronto', clients: [{ id: 'c-lo', name: 'Loiselle' }, { id: 'c-rox', name: 'Roxboro' }] };

/** Fake provider: prefixes each text with "EN:" and records every call. */
function mockClient(fail?: 'error' | 'slow'): TranslateClient & { calls: string[][] } {
  const calls: string[][] = [];
  return {
    calls,
    async translate(texts, _s, target, signal) {
      calls.push(texts);
      if (fail === 'error') throw new Error('HTTP 403');
      if (fail === 'slow') await new Promise((_r, reject) => signal.addEventListener('abort', () => reject(new Error('timeout'))));
      return texts.map((t) => `${target.toUpperCase()}:${t}`);
    },
  };
}
const quiet = { log: () => {} };

beforeEach(() => clearTranslationCache());

describe('language detection', () => {
  test('French examples A/B/C are French; English message is English', () => {
    for (const k of ['A', 'B', 'C'] as const) assert.equal(detectMessageLanguage(fx[k]), 'fr', k);
    assert.equal(detectMessageLanguage('Tomorrow 7:00 am, 2 trucks for the job at 123 Main street. Foreman: John. Thanks'), 'en');
    assert.equal(detectMessageLanguage('26-076'), 'unknown');
  });
  test('needsTranslation only when languages differ', () => {
    assert.equal(needsTranslation(fx.C, 'fr-CA'), false);
    assert.equal(needsTranslation(fx.C, 'en-CA'), true);
  });
});

describe('translateParsedMessage', () => {
  test('French message + fr-CA site → no call, originals kept', async () => {
    const client = mockClient();
    const r = await translateParsedMessage(fx.C, parseDispatchMessage(fx.C, ctx), 'fr-CA', { enabled: true, client, ...quiet });
    assert.equal(client.calls.length, 0);
    assert.equal(r.translated, false);
    assert.equal(r.instructions, 'PAS DE CHANDAIL AVEC CAPUCHON');
  });

  test('French message + en-CA site → only free text translated; address, names, ref, truck code never sent', async () => {
    const client = mockClient();
    const parsed = parseDispatchMessage(fx.C, ctx);
    const r = await translateParsedMessage(fx.C, parsed, 'en-CA', { enabled: true, client, ...quiet });
    assert.equal(r.translated, true);
    assert.equal(r.instructions, 'EN:PAS DE CHANDAIL AVEC CAPUCHON');
    assert.equal(r.material, 'EN:Dolomite 100-200 mm');
    assert.ok(r.messageTranslated?.startsWith('EN:'));
    const sentFields = client.calls[0]!.slice(0, -1); // last item = whole message, stored for reference only
    for (const t of sentFields) {
      for (const never of ['1040', 'Valleyfield', 'Bruno Blais', '26106', 'flowboy', 'LOISELLE']) assert.ok(!t.includes(never), `${never} sent in "${t}"`);
    }
    // Form values that are never translated stay as parsed.
    assert.match(parsed.fields.siteLocation.value!, /1040 Boul des Érables, Valleyfield/);
    assert.equal(parsed.fields.siteContact.value, 'Bruno Blais');
  });

  test('ALL-CAPS text is sent in sentence case and returned in capitals', async () => {
    const client = mockClient();
    const r = await translateParsedMessage(fx.C, parseDispatchMessage(fx.C, ctx), 'en-CA', { enabled: true, client, ...quiet });
    assert.equal(client.calls[0]![0], 'Pas de chandail avec capuchon');
    assert.equal(r.instructions, 'EN:PAS DE CHANDAIL AVEC CAPUCHON');
    assert.equal(client.calls[0]![1], 'Dolomite 100-200 mm'); // mixed case untouched
  });

  test('API error → originals kept, warning logged, nothing thrown', async () => {
    const logs: string[] = [];
    const r = await translateParsedMessage(fx.C, parseDispatchMessage(fx.C, ctx), 'en-CA', { enabled: true, client: mockClient('error'), log: (m) => logs.push(m) });
    assert.equal(r.translated, false);
    assert.equal(r.instructions, 'PAS DE CHANDAIL AVEC CAPUCHON');
    assert.equal(logs.length, 1);
  });

  test('slower than the timeout → originals kept', async () => {
    const cfg: TranslationConfig = { enabled: true, client: mockClient('slow'), timeoutMs: 50, ...quiet };
    const r = await translateParsedMessage(fx.C, parseDispatchMessage(fx.C, ctx), 'en-CA', cfg);
    assert.equal(r.translated, false);
    assert.equal(r.material, 'Dolomite 100-200 mm');
  });

  test('disabled or no key → no call', async () => {
    const client = mockClient();
    const parsed = parseDispatchMessage(fx.C, ctx);
    assert.equal((await translateParsedMessage(fx.C, parsed, 'en-CA', { enabled: false, client, ...quiet })).translated, false);
    assert.equal((await translateParsedMessage(fx.C, parsed, 'en-CA', { enabled: true, client: null, ...quiet })).translated, false);
    assert.equal(client.calls.length, 0);
  });

  test('repeated message is served from the SHA-256 cache', async () => {
    const client = mockClient();
    const parsed = parseDispatchMessage(fx.C, ctx);
    const first = await translateParsedMessage(fx.C, parsed, 'en-CA', { enabled: true, client, ...quiet });
    const second = await translateParsedMessage(fx.C, parsed, 'en-CA', { enabled: true, client, ...quiet });
    assert.equal(client.calls.length, 1);
    assert.deepEqual(second, first);
  });
});

describe('free provider clients (fetch mocked)', () => {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const signal = AbortSignal.timeout(1000);

  test('LibreTranslate: one POST with q as an array, optional api_key', async () => {
    const seen: { url: string; body: Record<string, unknown> }[] = [];
    const fetchFn = (async (url: string, init: RequestInit) => {
      seen.push({ url, body: JSON.parse(String(init.body)) });
      return json({ translatedText: ['no hoodie', 'Dolomite'] });
    }) as unknown as typeof fetch;
    const out = await libreTranslateClient('http://lt.local:5000/', 'k1', fetchFn).translate(['pas de capuchon', 'Dolomite'], 'fr', 'en', signal);
    assert.deepEqual(out, ['no hoodie', 'Dolomite']);
    assert.equal(seen.length, 1);
    assert.equal(seen[0]!.url, 'http://lt.local:5000/translate');
    assert.deepEqual(seen[0]!.body, { q: ['pas de capuchon', 'Dolomite'], source: 'fr', target: 'en', format: 'text', api_key: 'k1' });
  });

  test('LibreTranslate: HTTP error or wrong payload throws (→ originals kept)', async () => {
    const err = (async () => json({ error: 'x' }, 500)) as unknown as typeof fetch;
    await assert.rejects(libreTranslateClient('http://lt', '', err).translate(['a'], 'fr', 'en', signal));
    const bad = (async () => json({ translatedText: [] })) as unknown as typeof fetch;
    await assert.rejects(libreTranslateClient('http://lt', '', bad).translate(['a'], 'fr', 'en', signal));
  });

  test('MyMemory: one GET per text with langpair; quota warning throws', async () => {
    const urls: string[] = [];
    const ok = (async (url: string) => {
      urls.push(url);
      return json({ responseStatus: 200, responseData: { translatedText: 'no hoodie' } });
    }) as unknown as typeof fetch;
    assert.deepEqual(await myMemoryClient('', ok).translate(['pas de capuchon'], 'fr', 'en', signal), ['no hoodie']);
    assert.equal(urls[0], 'https://api.mymemory.translated.net/get?q=pas%20de%20capuchon&langpair=fr|en');
    const quota = (async () => json({ responseStatus: 429, responseData: { translatedText: 'MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS' } })) as unknown as typeof fetch;
    await assert.rejects(myMemoryClient('', quota).translate(['a'], 'fr', 'en', signal));
  });

  test('provider failure inside translateParsedMessage keeps the original', async () => {
    const down = (async () => { throw new Error('ECONNREFUSED'); }) as unknown as typeof fetch;
    const r = await translateParsedMessage(fx.C, parseDispatchMessage(fx.C, ctx), 'en-CA', { enabled: true, client: libreTranslateClient('http://lt', '', down), ...quiet });
    assert.equal(r.translated, false);
    assert.equal(r.instructions, 'PAS DE CHANDAIL AVEC CAPUCHON');
  });
});

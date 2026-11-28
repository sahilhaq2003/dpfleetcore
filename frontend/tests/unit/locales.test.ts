import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const localesDir = fileURLToPath(new URL('../../src/locales/', import.meta.url));
const fr = JSON.parse(readFileSync(join(localesDir, 'fr-CA.json'), 'utf8')) as Record<string, unknown>;
const en = JSON.parse(readFileSync(join(localesDir, 'en-CA.json'), 'utf8')) as Record<string, unknown>;

const flat = (o: Record<string, unknown>, prefix = ''): string[] =>
  Object.entries(o).flatMap(([k, v]) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? flat(v as Record<string, unknown>, `${prefix}${k}.`)
      : [`${prefix}${k}`],
  );

test('frontend fr-CA and en-CA locales have identical key sets', () => {
  assert.deepEqual(flat(fr).sort(), flat(en).sort());
});

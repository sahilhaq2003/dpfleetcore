/** AT-10 (partial): every user-facing key emitted by the shared engine exists in fr-CA and en-CA, and both catalogues have identical key sets. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ASSIGNMENT_STATUSES } from '../../src/domain/status/assignment.ts';

const dir = fileURLToPath(new URL('../../src/', import.meta.url));
const fr = JSON.parse(readFileSync(join(dir, 'i18n/fr-CA.json'), 'utf8'));
const en = JSON.parse(readFileSync(join(dir, 'i18n/en-CA.json'), 'utf8'));
const flat = (o: Record<string, unknown>, p = ''): string[] => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? flat(v as Record<string, unknown>, `${p}${k}.`) : [`${p}${k}`]));
const get = (o: Record<string, any>, key: string): unknown => key.split('.').reduce<any>((a, k) => (a == null ? a : a[k]), o);
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : f.endsWith('.ts') ? [join(d, f)] : []));

test('fr-CA and en-CA have identical key sets', () => {
  assert.deepEqual(flat(fr).sort(), flat(en).sort());
});

test('every reason/warning/recommendation key used in code is translated', () => {
  const used = new Set<string>();
  for (const f of walk(dir)) for (const m of readFileSync(f, 'utf8').matchAll(/'((?:sms\.(?:reason|warning)|rec)\.[A-Za-z]+)'/g)) used.add(m[1]!);
  assert.ok(used.size > 20);
  for (const k of used) {
    assert.equal(typeof get(fr, k), 'string', `fr-CA missing ${k}`);
    assert.equal(typeof get(en, k), 'string', `en-CA missing ${k}`);
  }
});

test('every assignment status is translated', () => {
  for (const s of ASSIGNMENT_STATUSES) assert.ok(fr.status.assignment[s] && en.status.assignment[s], s);
});

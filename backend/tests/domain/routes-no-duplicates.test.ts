/**
 * Guard: the same METHOD + path must not be registered twice. Express silently serves the first
 * one, so a leftover copy shadows the real handler (this happened to GET /bills/export.xlsx).
 * Loads the routers only — no request is made and the database is never queried.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Router } from 'express';

const MODULES: Array<[string, string]> = [
  ['../../src/modules/operations.routes.ts', 'operationsRouter'],
  ['../../src/modules/masterData.routes.ts', 'masterDataRouter'],
  ['../../src/modules/office.routes.ts', 'officeRouter'],
  ['../../src/modules/company.routes.ts', 'companyRouter'],
];

type Layer = { route?: { path: string; methods: Record<string, boolean> } };

test('no route is registered twice', async () => {
  const seen = new Map<string, string>();
  const duplicates: string[] = [];
  for (const [path, name] of MODULES) {
    const mod = (await import(path)) as Record<string, Router>;
    const router = mod[name] as unknown as { stack: Layer[] };
    assert.ok(router?.stack, `${name} not found in ${path}`);
    for (const layer of router.stack) {
      if (!layer.route) continue;
      for (const method of Object.keys(layer.route.methods)) {
        const key = `${method.toUpperCase()} ${layer.route.path}`;
        if (seen.has(key)) duplicates.push(`${key} (${seen.get(key)} and ${name})`);
        else seen.set(key, name);
      }
    }
  }
  assert.deepEqual(duplicates, []);
});

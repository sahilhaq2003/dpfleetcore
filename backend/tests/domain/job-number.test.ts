import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compactJobNumberPrefix } from '../../src/services/jobNumber.ts';

test('dispatch number uses a compact YYMMDD prefix', () => {
  assert.equal(compactJobNumberPrefix('2026-11-30'), 'VF-261130-');
});

test('invalid service dates are rejected', () => {
  assert.throws(() => compactJobNumberPrefix('30/11/2026'), /Invalid service date/);
});

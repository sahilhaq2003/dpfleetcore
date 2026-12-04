import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compactJobNumberPrefix, nextFmjJobNumber } from '../../src/services/jobNumber.ts';

test('dispatch number uses a compact YYMMDD prefix', () => {
  assert.equal(compactJobNumberPrefix('2026-11-30'), 'VF-261130-');
});

test('invalid service dates are rejected', () => {
  assert.throws(() => compactJobNumberPrefix('30/11/2026'), /Invalid service date/);
});

test('FMJ continues its 2026 register at 26106', () => {
  assert.equal(nextFmjJobNumber('2026-11-30', []), '26106');
  assert.equal(nextFmjJobNumber('2026-12-01', ['26106', 'VF-20261130-250961', '25199']), '26107');
});

test('FMJ starts a new yearly register at 001', () => {
  assert.equal(nextFmjJobNumber('2027-01-02', ['26199']), '27001');
});

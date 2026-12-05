import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compactJobNumberPrefix, fmjJobNumberFromMessage, nextFmjJobNumber, usesFmjJobNumbers } from '../../src/services/jobNumber.ts';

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

test('FMJ job number comes from the pasted dispatch message', () => {
  const message = 'Lundi 30 nov 2026\n26106\n\n1040 boul des érables Valleyfield\n\nLOISELLE';
  assert.equal(fmjJobNumberFromMessage('2026-11-30', '26106', message), '26106');
});

test('FMJ numbering is enabled by a company setting, independent of an admin email', () => {
  assert.equal(usesFmjJobNumbers('FMJ'), true);
  assert.equal(usesFmjJobNumbers('fmj'), true);
  assert.equal(usesFmjJobNumbers(null), false);
  assert.equal(usesFmjJobNumbers({ email: 'pro@fmjtransport.ca' }), false);
});

test('typed or wrong-year references do not replace the generated job number', () => {
  assert.equal(fmjJobNumberFromMessage('2026-11-30', '26106', 'Message without a number'), null);
  assert.equal(fmjJobNumberFromMessage('2026-11-30', '25106', '25106'), null);
  assert.equal(fmjJobNumberFromMessage('2026-11-30', '26106', null), null);
});

/** VIN / No de série validation used by the fleet form, the API and the FMJ import. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expectedVinCheckDigit, isVinFormatValid, normalizeVin, vinCheckDigitOk, vinIssues, vinModelYear } from '../../src/domain/fleet/vin.ts';

test('real VINs from the FMJ registration list pass', () => {
  for (const vin of ['1NKZLP0XXMJ970618', '1NKZL40X6MJ972493', '1FVHG3DV3LHLP3209', '3BKDL40X6NF989384', '5KKHBWDV3TLWF5238', 'WDCTG4GB6HJ305915']) {
    assert.equal(isVinFormatValid(vin), true, vin);
    assert.equal(vinCheckDigitOk(vin), true, vin);
    assert.deepEqual(vinIssues(vin), [], vin);
  }
});

test('typos are caught', () => {
  assert.deepEqual(vinIssues('INKZL40X7NJ988459'), ['characters']); // letter I instead of 1
  assert.deepEqual(vinIssues('1NKZL40X7NJ988459'), []);
  assert.deepEqual(vinIssues('4V4NC9EHCN561090'), ['length']); // 16 characters
  assert.deepEqual(vinIssues('1FVHG3DV3LHLP3203'), ['checkDigit']);
  assert.equal(expectedVinCheckDigit('1FVHG3DV3LHLP3203'), '2');
  assert.equal(expectedVinCheckDigit('short'), null);
});

test('normalisation strips spaces and dashes', () => {
  assert.equal(normalizeVin(' 1nkzl40x6-mj972493 '), '1NKZL40X6MJ972493');
});

test('model year from position 10', () => {
  assert.equal(vinModelYear('1NKZLP0XXMJ970618', 2026), 2021); // M
  assert.equal(vinModelYear('5KKHBWDV3TLWF5238', 2026), 2026); // T
  assert.equal(vinModelYear('2NKBL50X9CM954410', 2026), 2012); // C
  assert.equal(vinModelYear('bad', 2026), null);
});

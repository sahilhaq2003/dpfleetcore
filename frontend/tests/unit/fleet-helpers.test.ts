/**
 * Fleet helpers: a truck's saved fuel card must prefill the gas-bill form faithfully,
 * and partner ownership must map to the right row colour (Abdul red, Elie purple).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ownershipTone, parseFuelCardHint } from '../../src/features/fleet/fleetHelpers.ts';

test('fuel card hints split into the form card type + number', () => {
  assert.deepEqual(parseFuelCardHint('PETRO #00056'), { cardType: 'PETRO', cardNumber: '00056' });
  assert.deepEqual(parseFuelCardHint('AMEX (92055)'), { cardType: 'AMEX', cardNumber: '92055' });
  assert.deepEqual(parseFuelCardHint('VISA (1319)'), { cardType: 'VISA', cardNumber: '1319' });
  assert.deepEqual(parseFuelCardHint('PETRO'), { cardType: 'PETRO', cardNumber: '' });
  assert.deepEqual(parseFuelCardHint('SuperPass 1234'), { cardType: 'SuperPass', cardNumber: '1234' });
  assert.deepEqual(parseFuelCardHint('TD VISA 4455'), { cardType: 'TD VISA', cardNumber: '4455' });
});

test('a truck with several cards keeps the other cards in the number field', () => {
  assert.deepEqual(parseFuelCardHint('VISA (3143) / AMEX 069'), { cardType: 'VISA', cardNumber: '3143 / AMEX 069' });
});

test('unknown or empty hints', () => {
  assert.equal(parseFuelCardHint(''), null);
  assert.equal(parseFuelCardHint(null), null);
  assert.deepEqual(parseFuelCardHint('Shell 7788'), { cardType: 'Other', cardNumber: 'Shell 7788' });
});

const FMJ_PARTNERS = { enabled: true, partners: [{ name: 'Abdul', color: 'red' as const }, { name: 'Elie', color: 'purple' as const }] };

test('partner colours come from the company partner list (FMJ: Abdul red, Elie purple)', () => {
  assert.equal(ownershipTone({ ownershipType: 'PARTNER', businessPartnerName: 'Abdul' }, FMJ_PARTNERS), 'red');
  assert.equal(ownershipTone({ ownershipType: 'PARTNER', businessPartnerName: ' abdul ' }, FMJ_PARTNERS), 'red');
  assert.equal(ownershipTone({ ownershipType: 'PARTNER', businessPartnerName: 'Élie' }, FMJ_PARTNERS), 'purple');
  assert.equal(ownershipTone({ ownershipType: 'PARTNER', businessPartnerName: 'Someone else' }, FMJ_PARTNERS), 'partner');
  assert.equal(ownershipTone({ ownershipType: 'COMPANY', businessPartnerName: null }, FMJ_PARTNERS), 'company');
});

test('companies without fleet partners never get partner colours', () => {
  const truck = { ownershipType: 'PARTNER', businessPartnerName: 'Abdul' };
  assert.equal(ownershipTone(truck, null), 'company');
  assert.equal(ownershipTone(truck, { enabled: false, partners: FMJ_PARTNERS.partners }), 'company');
});

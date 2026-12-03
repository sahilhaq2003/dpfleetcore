/** Fleet partners are a per-company setting: off unless a company switches it on (FMJ only). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_FLEET_PARTNERS, findPartner, normalizeFleetPartners } from '../../src/domain/fleet/partners.ts';

test('off by default and when nothing valid is stored', () => {
  assert.equal(DEFAULT_FLEET_PARTNERS.enabled, false);
  assert.deepEqual(normalizeFleetPartners(null), { enabled: false, partners: [] });
  assert.equal(normalizeFleetPartners({ enabled: true, partners: [] }).enabled, false); // on with no partners = off
  assert.equal(normalizeFleetPartners({ enabled: 'yes', partners: [{ name: 'Abdul', color: 'red' }] }).enabled, false);
});

test('FMJ-style setting: names, colours, duplicates and bad values', () => {
  const s = normalizeFleetPartners({
    enabled: true,
    partners: [{ name: ' Abdul ', color: 'red' }, { name: 'Elie', color: 'purple' }, { name: 'abdul', color: 'blue' }, { name: '', color: 'red' }, { name: 'Vitali', color: 'neon' }],
  });
  assert.equal(s.enabled, true);
  assert.deepEqual(s.partners, [{ name: 'Abdul', color: 'red' }, { name: 'Elie', color: 'purple' }, { name: 'Vitali', color: 'amber' }]);
  assert.equal(findPartner(s, 'ÉLIE')?.color, 'purple');
  assert.equal(findPartner(s, 'abdul ')?.color, 'red');
  assert.equal(findPartner(s, 'Someone'), undefined);
  assert.equal(findPartner({ ...s, enabled: false }, 'Abdul'), undefined); // feature off → no partner colours anywhere
});

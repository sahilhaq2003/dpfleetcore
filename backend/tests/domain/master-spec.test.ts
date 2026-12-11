import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { canManageUser, hasAbility, mayDeactivateSuperAdmin, ROLE_RANK } from '../../src/domain/rbac/abilities.ts';
import { assignmentsLocked, driverNextStatus, isActiveJob, transitionJob } from '../../src/domain/status/job.ts';
import { canTransitionBill, canTransitionRequest, canTransitionWeek, financialPeriodLocked } from '../../src/domain/status/business.ts';
import { coordinatesFromGoogleMapsUrl, mapsNavigationUrl } from '../../src/domain/map/coordinates.ts';

describe('authoritative role model', () => {
  test('rank and ability map exactly separate operational portals', () => {
    assert.equal(ROLE_RANK.super_admin, 100);
    assert.equal(ROLE_RANK.admin, 50);
    assert.equal(ROLE_RANK.dispatcher, 30);
    assert.equal(hasAbility('driver', 'driver_portal'), true);
    assert.equal(hasAbility('driver', 'dispatch'), false);
    assert.equal(hasAbility('client', 'client_portal'), true);
    assert.equal(hasAbility('report_viewer', 'live_map'), true);
    assert.equal(hasAbility('admin', 'override_locked_jobs'), false);
  });
  test('admin hierarchy and last super-admin safeguard', () => {
    assert.equal(canManageUser('admin', 1, 'driver', 2, 'dispatcher'), true);
    assert.equal(canManageUser('admin', 1, 'admin', 2), false);
    assert.equal(canManageUser('admin', 1, 'driver', 1, 'client'), false);
    assert.equal(mayDeactivateSuperAdmin(1, 'super_admin'), false);
    assert.equal(mayDeactivateSuperAdmin(2, 'super_admin'), true);
  });
});

describe('authoritative job lifecycle', () => {
  test('driver owns accepted through completion in strict order', () => {
    // Assigned → Accept → On the Way → Working → Done: the driver must accept before starting.
    assert.equal(driverNextStatus('assigned'), 'accepted');
    assert.equal(transitionJob('assigned', 'accepted', 'driver').ok, true);
    assert.equal(transitionJob('assigned', 'en_route', 'driver').ok, false);
    assert.equal(driverNextStatus('accepted'), 'en_route');
    assert.equal(transitionJob('accepted', 'en_route', 'staff').ok, false);
    assert.equal(transitionJob('accepted', 'arrived', 'driver').ok, false);
    assert.equal(transitionJob('working', 'completed', 'driver').ok, true);
  });
  test('management finalizes and override always requires reason', () => {
    assert.equal(transitionJob('completed', 'approved', 'management').ok, true);
    assert.equal(transitionJob('approved', 'closed', 'staff').ok, false);
    assert.equal(transitionJob('closed', 'working', 'super_admin').ok, false);
    assert.deepEqual(transitionJob('closed', 'working', 'super_admin', 'data correction'), { ok: true, override: true });
    assert.equal(assignmentsLocked('accepted'), true);
    assert.equal(assignmentsLocked('assigned'), false);
  });
});

describe('business locks and transitions', () => {
  test('requests, bills and weekly sheets use fixed state maps', () => {
    assert.equal(canTransitionRequest('new', 'reviewed'), true);
    assert.equal(canTransitionRequest('new', 'converted'), false);
    assert.equal(canTransitionBill('approved', 'submitted'), false);
    assert.equal(canTransitionBill('approved', 'submitted', true, 'correction'), true);
    assert.equal(canTransitionWeek('submitted', 'under_review'), true);
    assert.equal(financialPeriodLocked('under_review'), true);
  });
});

describe('destination map parsing', () => {
  test('supports all production Google Maps coordinate patterns', () => {
    assert.deepEqual(coordinatesFromGoogleMapsUrl('https://maps.google.com/@43.65,-79.38,15z'), { latitude: 43.65, longitude: -79.38 });
    assert.deepEqual(coordinatesFromGoogleMapsUrl('https://maps.google.com/?q=45.5017,-73.5673'), { latitude: 45.5017, longitude: -73.5673 });
    assert.deepEqual(coordinatesFromGoogleMapsUrl('https://maps.google.com/x!3d46.8139!4d-71.2080'), { latitude: 46.8139, longitude: -71.208 });
    // Opens Google Maps turn-by-turn directions (db05ddd).
    assert.match(mapsNavigationUrl('100 rue Principale, Montréal'), /destination=100%20rue/);
    assert.match(mapsNavigationUrl('100 rue Principale, Montréal'), /travelmode=driving/);
  });
});

describe('U-04 driver break / resume', () => {
  test('working ↔ on_break is driver-owned and repeatable; break blocks completion', () => {
    assert.equal(transitionJob('working', 'on_break', 'driver').ok, true);
    assert.equal(transitionJob('on_break', 'working', 'driver').ok, true);
    assert.equal(transitionJob('working', 'on_break', 'driver').ok, true);
    assert.equal(transitionJob('on_break', 'completed', 'driver').ok, false);
    assert.equal(transitionJob('working', 'on_break', 'staff').ok, false);
    assert.equal(isActiveJob('on_break'), true);
    assert.equal(assignmentsLocked('on_break'), true);
  });
});

describe('job recycle bin permission', () => {
  test('admin and super_admin can delete/restore jobs; dispatcher and driver cannot', () => {
    assert.equal(hasAbility('admin', 'delete_jobs'), true);
    assert.equal(hasAbility('super_admin', 'delete_jobs'), true);
    assert.equal(hasAbility('dispatcher', 'delete_jobs'), false);
    assert.equal(hasAbility('driver', 'delete_jobs'), false);
  });
});

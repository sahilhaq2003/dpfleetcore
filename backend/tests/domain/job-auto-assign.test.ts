/** Dispatch: a job given a driver is assigned without a separate click; reassign until driving starts. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autoAssignStatus, canReassign } from '../../src/domain/status/job.ts';

test('driver set → assigned automatically; driver removed → back to scheduled', () => {
  assert.equal(autoAssignStatus('scheduled', 'drv1'), 'assigned');
  assert.equal(autoAssignStatus('requested', 'drv1'), 'assigned');
  assert.equal(autoAssignStatus('scheduled', null), null);
  assert.equal(autoAssignStatus('assigned', null), 'scheduled');
  assert.equal(autoAssignStatus('assigned', 'drv2'), null);
  assert.equal(autoAssignStatus('en_route', 'drv1'), null); // driving already: untouched
});

test('reassign allowed until the driver starts driving', () => {
  for (const s of ['scheduled', 'assigned', 'accepted'] as const) assert.equal(canReassign(s), true, s);
  for (const s of ['requested', 'en_route', 'arrived', 'working', 'on_break', 'completed', 'approved', 'closed', 'cancelled'] as const) assert.equal(canReassign(s), false, s);
});

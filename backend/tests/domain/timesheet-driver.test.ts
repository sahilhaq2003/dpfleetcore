/** Driver weekly timesheet: manual submit, editing window, and resubmitting a rejected week. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canTransitionWeek, weeklyEditableByDriver } from '../../src/domain/status/business.ts';

test('driver submits a draft week manually', () => {
  assert.equal(canTransitionWeek('draft', 'submitted'), true);
});

test('a rejected week can be corrected and resubmitted by the driver', () => {
  assert.equal(weeklyEditableByDriver('rejected'), true);
  assert.equal(canTransitionWeek('rejected', 'submitted'), true);
  assert.equal(canTransitionWeek('rejected', 'draft'), true);
});

test('driver can edit until the office starts reviewing, never after', () => {
  assert.equal(weeklyEditableByDriver('draft'), true);
  assert.equal(weeklyEditableByDriver('submitted'), true);
  for (const s of ['under_review', 'adjusted', 'approved', 'paid', 'closed'] as const) {
    assert.equal(weeklyEditableByDriver(s), false, s);
  }
  assert.equal(canTransitionWeek('approved', 'submitted'), false);
});

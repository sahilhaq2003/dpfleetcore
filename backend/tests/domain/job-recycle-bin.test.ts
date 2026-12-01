import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { recycleCutoff, recycleDaysLeft } from '../../src/services/jobRecycleBin.ts';

describe('job recycle bin retention (30 days)', () => {
  const now = new Date('2026-12-01T12:00:00.000Z');
  test('a job deleted just now has 30 days left', () => {
    assert.equal(recycleDaysLeft(now, now), 30);
  });
  test('a job deleted 29.5 days ago has 1 day left, 31 days ago has 0', () => {
    assert.equal(recycleDaysLeft(new Date(now.getTime() - 29.5 * 86_400_000), now), 1);
    assert.equal(recycleDaysLeft(new Date(now.getTime() - 31 * 86_400_000), now), 0);
  });
  test('purge cutoff is exactly 30 days before now', () => {
    assert.equal(recycleCutoff(now).toISOString(), '2026-11-01T12:00:00.000Z');
  });
});

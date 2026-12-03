/** Dashboard KPI deltas: direction, size and whether it is good news. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kpiDelta } from '../../src/features/dashboard/kpi.ts';

test('percent change, good when up', () => {
  assert.deepEqual(kpiDelta(120, 100), { trend: 'up', value: 20, tone: 'good' });
  assert.deepEqual(kpiDelta(80, 100), { trend: 'down', value: -20, tone: 'bad' });
});

test('expenses: going up is bad news', () => {
  assert.deepEqual(kpiDelta(150, 100, { goodWhen: 'down' }), { trend: 'up', value: 50, tone: 'bad' });
  assert.deepEqual(kpiDelta(50, 100, { goodWhen: 'down' }), { trend: 'down', value: -50, tone: 'good' });
});

test('completion rate uses percentage points', () => {
  assert.deepEqual(kpiDelta(65, 50, { points: true }), { trend: 'up', value: 15, tone: 'good' });
  assert.deepEqual(kpiDelta(40, 0, { points: true }), { trend: 'up', value: 40, tone: 'good' });
});

test('no base period → "new", both zero → "none", equal → flat', () => {
  assert.deepEqual(kpiDelta(5, 0), { trend: 'new', value: null, tone: 'neutral' });
  assert.deepEqual(kpiDelta(0, 0), { trend: 'none', value: null, tone: 'neutral' });
  assert.deepEqual(kpiDelta(7, 7), { trend: 'flat', value: 0, tone: 'neutral' });
});

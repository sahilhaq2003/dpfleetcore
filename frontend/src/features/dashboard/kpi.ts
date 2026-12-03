/**
 * "vs previous period" deltas for the dashboard KPI tiles. Pure, unit-tested.
 * `goodWhen` says which direction is good news (expenses going up is bad).
 */
export type Trend = 'up' | 'down' | 'flat' | 'new' | 'none';
export interface Delta {
  trend: Trend;
  /** Percent change (or percentage points when `points`), rounded; null when there is no base. */
  value: number | null;
  tone: 'good' | 'bad' | 'neutral';
}

export function kpiDelta(current: number, previous: number, opts: { goodWhen?: 'up' | 'down'; points?: boolean } = {}): Delta {
  const goodWhen = opts.goodWhen ?? 'up';
  if (current === 0 && previous === 0) return { trend: 'none', value: null, tone: 'neutral' };
  let value: number;
  if (opts.points) value = Math.round(current - previous);
  else if (previous === 0) return { trend: 'new', value: null, tone: 'neutral' };
  else value = Math.round(((current - previous) / Math.abs(previous)) * 100);
  if (value === 0) return { trend: 'flat', value: 0, tone: 'neutral' };
  const trend: Trend = value > 0 ? 'up' : 'down';
  return { trend, value, tone: trend === goodWhen ? 'good' : 'bad' };
}

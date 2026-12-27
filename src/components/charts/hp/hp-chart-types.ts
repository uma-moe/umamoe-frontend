export type HpTriggerKind =
  'velocity' | 'accel' | 'recovery' | 'debuff' | 'passive' | 'mode' | 'other';

export type HpChartView = 'full' | 'spurt';

export interface HpBand {
  distance_m: number[];
  p10: number[];
  p50: number[];
  p90: number[];
}

export interface HpDecisionMark {
  at: number;
  check: number;
  need: number;
  delayedStart?: number;
}

export interface HpCourseEvent {
  kind: HpTriggerKind;
  label: string;
  detail: string;
  at: number;
  length?: number;
  hpDelta?: number;
  source: 'owned' | 'plan' | 'race';
}

export const TRIGGER_LABELS: Record<HpTriggerKind, string> = {
  velocity: 'Velocity',
  accel: 'Acceleration',
  recovery: 'Recovery',
  debuff: 'HP debuff',
  passive: 'Passive',
  mode: 'Race mode',
  other: 'Other'
};

export const TRIGGER_COLORS: Record<HpTriggerKind, string> = {
  velocity: '#69b7ee',
  accel: '#bd91d1',
  recovery: '#72c49a',
  debuff: '#ec8f9e',
  passive: '#8bc34a',
  mode: '#e8ad63',
  other: '#8993a2'
};

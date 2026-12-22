import {
  evaluateSupportCardEffect,
  maxSupportCardLevel,
  SUPPORT_EFFECT_TRAINING_EFF,
  SUPPORT_EFFECT_RACE_BONUS,
  SUPPORT_EFFECT_FAN_BONUS,
  SUPPORT_EFFECT_HINT_LEVELS,
  SUPPORT_EFFECT_HINT_FREQ,
  SUPPORT_EFFECT_SPECIALTY_PRIORITY,
  SUPPORT_EFFECT_EVENT_RECOVERY,
  SUPPORT_EFFECT_EVENT_EFF
} from '@/pages/companion/career/career-race';
import type { RosterEntry } from './roster';

type Support = Extract<RosterEntry, { kind: 'support' }>;

const labels = new Map([
  [SUPPORT_EFFECT_TRAINING_EFF, 'Training effectiveness'],
  [SUPPORT_EFFECT_RACE_BONUS, 'Race bonus'],
  [SUPPORT_EFFECT_FAN_BONUS, 'Fan bonus'],
  [SUPPORT_EFFECT_HINT_LEVELS, 'Hint levels'],
  [SUPPORT_EFFECT_HINT_FREQ, 'Hint frequency'],
  [SUPPORT_EFFECT_SPECIALTY_PRIORITY, 'Specialty priority'],
  [SUPPORT_EFFECT_EVENT_RECOVERY, 'Event recovery'],
  [SUPPORT_EFFECT_EVENT_EFF, 'Event effectiveness']
]);

export function supportBonuses(
  card: Pick<Support, 'level' | 'currentCap' | 'nextCap' | 'effects'>
) {
  const { level, currentCap, nextCap, effects } = card;
  if (!effects?.effects.length) return null;

  const maximum = maxSupportCardLevel(effects.rarity, 4);
  const columns = new Map<number, string>();
  if (level !== null) columns.set(level, 'Now');
  if (currentCap !== null && currentCap !== level) columns.set(currentCap, 'Cap');
  if (nextCap !== null) columns.set(nextCap, 'Next LB');
  if (level === null && currentCap === null)
    columns.set(maxSupportCardLevel(effects.rarity, 0), '0 LB');
  if (!columns.has(maximum)) columns.set(maximum, 'Max LB');

  const rows = [];
  for (const effect of effects.effects) {
    const name = labels.get(effect.effectType);
    if (!name) continue;

    const flat =
      effect.effectType === SUPPORT_EFFECT_HINT_LEVELS ||
      effect.effectType === SUPPORT_EFFECT_SPECIALTY_PRIORITY;
    const values = Array.from(columns.keys(), (at) => evaluateSupportCardEffect(effect, at));
    if (values.every((value) => value === 0)) continue;

    rows.push({
      name,
      cells: values.map((value, index) => ({
        text: value === 0 ? '-' : '+' + value + (flat ? '' : '%'),
        improved: value > (values[index - 1] ?? value)
      }))
    });
  }

  return rows.length
    ? { columns: Array.from(columns, ([level, label]) => ({ level, label })), rows }
    : null;
}

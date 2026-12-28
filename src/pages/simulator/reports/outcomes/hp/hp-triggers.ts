import {
  TRIGGER_COLORS,
  TRIGGER_LABELS,
  type HpCourseEvent,
  type HpTriggerKind
} from '@/components/charts/hp/hp-chart-types';
import type { SkillEffectAlternative } from '@/lib/game-data/skills/skill-effects';
import { skillIcon } from '@/lib/game-assets/art-links';
import { resolveEncodedSkill, type SkillData } from '@/lib/game-data/skills/skills';
import type { CourseDebuff } from '../../../setup/hp/hp-debuffs';
import type { HpPlan, PlanMarker } from '../../../setup/hp/hp-plan';
import { GREEN_BONUS, STAT_KEYS, STAT_LABELS } from '../../../setup/hp/hp-plan';
import type { StaminaResult } from '../../../simulator-repository';
import type { SimulatorUma } from '../../../simulator-uma';
import { hpModes } from './hp-modes';
import { silentReason, type HpRaceFacts, type SilentReason } from './hp-untriggered';

export { TRIGGER_COLORS, TRIGGER_LABELS, type HpCourseEvent, type HpTriggerKind };

export interface HpSkillTrigger {
  skillId: number;
  name: string;
  icon?: string;
  level: number;
  kind: HpTriggerKind;
  tags: HpTriggerKind[];
  /** Net max-HP share changed by this skill (e.g. +5.5 for gold recovery, -2.0 for an HP cost). */
  hpPercent?: number;
  /** Estimated HP change using the calculated max HP. */
  hpDelta?: number;
  /** HP she had at the finish because of this skill, as the simulator measured it in the median race. */
  hpImpact?: number;
  fired: boolean;
  /** Share of her races in which it fired. */
  rate?: number;
  /** Why it did not fire in an observed race, when the race it ran in is known. */
  silent?: SilentReason;
  /** Every distance (in metres) where this skill triggered in the median race. */
  distances: number[];
  times: number[];
}

export interface HpPlanTrigger {
  kind: HpTriggerKind;
  label: string;
  /** A mode's name in the simulator. */
  mode?: string;
  /** More than the label says, for its tooltip. */
  detail?: string;
  at?: number;
  length?: number;
}

export interface HpTriggerSummary {
  owned: HpSkillTrigger[];
  firedCount: number;
  hasObservation: boolean;
  extra: HpPlanTrigger[];
  courseEvents: HpCourseEvent[];
}

const KIND_PRIORITY: HpTriggerKind[] = [
  'recovery',
  'debuff',
  'velocity',
  'accel',
  'passive',
  'mode',
  'other'
];

function classifyByIcon(icon: string | undefined): HpTriggerKind {
  if (!icon) return 'other';
  if (icon.includes('2001') || icon.includes('2009')) return 'velocity';
  if (icon.includes('2002')) return 'recovery';
  if (icon.includes('2004') || icon.includes('2005')) return 'accel';
  if (icon.includes('3005') || icon.includes('300')) return 'debuff';
  if (icon.includes('100')) return 'passive';
  return 'other';
}

/** Sums any max-HP effect (kind === 9) in the skill's primary alternative as a percentage (e.g. +5.5 or -2). */
function skillHpPercent(
  skillId: number,
  effects: ReadonlyMap<number, SkillEffectAlternative[]>,
  catalog: Map<number, SkillData>
): number | undefined {
  const { skill } = resolveEncodedSkill(catalog, skillId);
  const resolvedId = skill?.skill_id ?? skillId;
  const alternatives = effects.get(skillId) ?? effects.get(resolvedId);
  const first = alternatives?.[0];
  if (!first) return undefined;

  let total = 0;
  let found = false;
  for (const effect of first.effects) {
    if (effect.kind === 9) {
      total += effect.value * 100;
      found = true;
    }
  }

  return found ? total : undefined;
}

/** Classifies a skill's effect types into readable Uma trigger categories. */
export function classifySkillEffects(
  skillId: number,
  effects: ReadonlyMap<number, SkillEffectAlternative[]>,
  catalog: Map<number, SkillData>
): { kind: HpTriggerKind; tags: HpTriggerKind[] } {
  const { skill } = resolveEncodedSkill(catalog, skillId);
  const resolvedId = skill?.skill_id ?? skillId;
  const alternatives = effects.get(skillId) ?? effects.get(resolvedId);
  const found = new Set<HpTriggerKind>();

  if (alternatives) {
    for (const alt of alternatives) {
      for (const effect of alt.effects) {
        if (effect.kind === 9) found.add(effect.value >= 0 ? 'recovery' : 'debuff');
        else if (effect.kind === 27 || effect.kind === 22) found.add('velocity');
        else if (effect.kind === 31) found.add('accel');
        else if (effect.kind >= 1 && effect.kind <= 5) found.add('passive');
      }
    }
  }

  if (!found.size) found.add(classifyByIcon(skill?.icon));

  const tags = KIND_PRIORITY.filter((kind) => found.has(kind));
  return { kind: tags[0] ?? 'other', tags };
}

const mapMarkerKind = (kind: PlanMarker['kind']): HpTriggerKind =>
  kind === 'speed' ? 'velocity' : kind;

function formatMetres(value: number): string {
  return Math.round(value).toLocaleString('en-US') + ' m';
}

/**
 * Collects every skill and trigger included in an HP calculation: the runner's own skills
 * (with observed activation distances when simulated), extra counted skills, green bonuses, and the modes
 * her races went through.
 */
export function buildHpTriggers({
  result,
  umaSkills = [],
  markers = [],
  plan,
  race,
  debuffs = [],
  distance,
  catalog,
  effects
}: {
  result?: StaminaResult;
  umaSkills?: SimulatorUma['skills'];
  markers?: PlanMarker[];
  plan?: HpPlan;
  /** The race the result ran, to tell a skill it rules out from one that only missed. */
  race?: HpRaceFacts;
  /** HP debuffs the other two teams brought. */
  debuffs?: Array<Pick<CourseDebuff, 'name'> & { count: number }>;
  /** The course's length, to place the modes of her races on it. */
  distance?: number;
  catalog: Map<number, SkillData>;
  effects: ReadonlyMap<number, SkillEffectAlternative[]>;
}): HpTriggerSummary {
  const hasObservation = Boolean(result?.skill_activations);
  const activationMap = new Map<number, Array<{ distance: number; time: number }>>();

  for (const act of result?.skill_activations ?? []) {
    const list = activationMap.get(act.skill_id) ?? [];
    list.push({ distance: act.distance_m, time: act.time_seconds });
    activationMap.set(act.skill_id, list);
  }

  const impactById = new Map((result?.skill_hp ?? []).map((entry) => [entry.skill_id, entry.hp]));
  const levelById = new Map<number, number>(
    umaSkills.map((skill) => [skill.skillId, skill.level ?? 1])
  );
  const orderedIds = [
    ...new Set([
      ...umaSkills.map((skill) => skill.skillId),
      ...(result?.skill_activations ?? []).map((act) => act.skill_id)
    ])
  ];

  const owned: HpSkillTrigger[] = orderedIds.map((skillId) => {
    const { skill } = resolveEncodedSkill(catalog, skillId);
    const { kind, tags } = classifySkillEffects(skillId, effects, catalog);
    const acts = activationMap.get(skillId) ?? [];
    const hpPercent = skillHpPercent(skillId, effects, catalog);
    const hpDelta =
      hpPercent !== undefined && result?.max_hp ? (hpPercent / 100) * result.max_hp : undefined;

    const fired = acts.length > 0;
    const silent =
      hasObservation && !fired && race ? silentReason(skill?.conditions ?? '', race) : undefined;

    return {
      skillId,
      name: skill?.name ?? 'Skill ' + skillId,
      icon: skillIcon(skill?.icon),
      level: levelById.get(skillId) ?? 1,
      kind,
      tags,
      hpPercent,
      hpDelta,
      hpImpact: impactById.get(skillId),
      rate: result?.skill_races?.[skillId],
      fired,
      silent,
      distances: acts.map((entry) => entry.distance),
      times: acts.map((entry) => entry.time)
    };
  });

  // Sort fired skills by activation distance (passives at start first), then unfired skills.
  owned.sort((a, b) => {
    if (a.fired !== b.fired) return a.fired ? -1 : 1;
    const distA = a.distances[0] ?? Infinity;
    const distB = b.distances[0] ?? Infinity;
    if (distA !== distB) return distA - distB;
    return KIND_PRIORITY.indexOf(a.kind) - KIND_PRIORITY.indexOf(b.kind) || a.skillId - b.skillId;
  });

  const extra: HpPlanTrigger[] = markers.map((marker) => ({
    kind: mapMarkerKind(marker.kind),
    label: marker.label.replace(/^Speed \(/, 'Velocity ('),
    at: marker.at,
    length: marker.length
  }));

  for (const debuff of debuffs) {
    extra.push({
      kind: 'debuff',
      label: debuff.name + ' ×' + debuff.count,
      detail: plan?.debuffsHitHer
        ? 'Hits her ' + (debuff.count > 1 ? debuff.count + ' times' : 'once') + ' in every race.'
        : 'Brought by ' + debuff.count + ' of the 6 opponents. It lands when its owner can cast it.'
    });
  }

  if (plan) {
    for (const stat of STAT_KEYS) {
      for (const tier of ['gold', 'white'] as const) {
        const count = plan.green[stat][tier];
        if (count <= 0) continue;
        const symbol = tier === 'gold' ? '◎' : '○';
        const bonus = count * GREEN_BONUS[tier];
        extra.push({
          kind: 'passive',
          label: `${STAT_LABELS[stat]} ${symbol} +${bonus}${count > 1 ? ` (×${count})` : ''}`
        });
      }
    }
  }

  const courseEvents: HpCourseEvent[] = [];

  for (const trigger of owned) {
    if (!trigger.fired || trigger.kind === 'passive') continue;
    trigger.distances.forEach((at, index) => {
      const time = trigger.times[index];
      courseEvents.push({
        kind: trigger.kind,
        label: trigger.name,
        detail:
          `${trigger.name} (${TRIGGER_LABELS[trigger.kind]}) at ${formatMetres(at)}` +
          (time != null ? ` (${time.toFixed(1)} s)` : ''),
        at,
        hpDelta: trigger.hpDelta,
        source: 'owned'
      });
    });
  }

  for (const item of extra) {
    if (item.at === undefined) continue;
    courseEvents.push({
      kind: item.kind,
      label: item.label,
      detail: item.label + ' from ' + formatMetres(item.at),
      at: item.at,
      length: item.length,
      source: 'plan'
    });
  }

  for (const mode of distance ? hpModes(result, distance) : []) {
    extra.push({
      kind: 'mode',
      label: mode.label + ' in ' + mode.races,
      mode: mode.key,
      detail: mode.detail
    });

    for (const { at, length } of mode.stretches) {
      courseEvents.push({
        kind: 'mode',
        label: mode.label + ' ' + mode.races,
        detail: mode.detail,
        at,
        length,
        source: 'race'
      });
    }
  }

  return {
    owned,
    firedCount: owned.filter((skill) => skill.fired).length,
    hasObservation,
    extra,
    courseEvents
  };
}

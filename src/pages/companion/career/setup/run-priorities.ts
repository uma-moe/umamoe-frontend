import { CAREER_PLAN_NAME_MAX_LENGTH } from '../career-plan-repository';
import {
  SETUP_STYLES,
  type SetupRunGoal,
  type SetupSkillListRecord,
  type SetupUmaRecord
} from './setup-library';

export type RunPriorities = Pick<SetupUmaRecord, 'runGoal' | 'style' | 'skills'>;

export function suggestedSkillList(
  { runGoal, style }: Pick<RunPriorities, 'runGoal' | 'style'>,
  lists: readonly SetupSkillListRecord[]
): SetupSkillListRecord | undefined {
  const runningStyle = SETUP_STYLES.find((item) => item.planStyle === style);
  if (!runningStyle) return;

  const prefix = runGoal === 'loop' ? 'loop-' : 'ladder-';

  return lists.find(
    (item) => item.builtIn && item.id.startsWith(prefix) && item.styles.includes(runningStyle.id)
  );
}

export function changeRunPriorities(
  current: RunPriorities,
  change: { runGoal: SetupRunGoal } | { style: RunPriorities['style'] },
  lists: readonly SetupSkillListRecord[]
): RunPriorities {
  const { runGoal, style, skills } = current;
  const next = { runGoal, style, skills, ...change };
  if (skills?.mode === 'override') return next;

  const previous = suggestedSkillList(current, lists);
  if (skills && (skills.refId !== previous?.id || previous.customized)) return next;

  const suggested = suggestedSkillList(next, lists);
  return { ...next, skills: suggested ? { mode: 'linked', refId: suggested.id } : null };
}

export function singleListStyle(list: SetupSkillListRecord) {
  if (list.styles.length !== 1) return null;

  return SETUP_STYLES.find((item) => item.id === list.styles[0])?.planStyle ?? null;
}

export function skillListLabel(list: SetupSkillListRecord): string {
  if (!list.builtIn || !list.id.startsWith('loop-')) return list.name;

  return `${list.name} loop`;
}

export function runName({ runGoal, style }: RunPriorities): string {
  const label = SETUP_STYLES.find((item) => item.planStyle === style)?.short;
  const goal = runGoal === 'run' ? 'Ace' : 'Parent loop';
  return label ? `${label} ${goal.toLowerCase()}` : goal;
}

export function availableRunName(
  plan: RunPriorities & { cardId?: number | null },
  careers: readonly SetupUmaRecord[],
  characterName?: (id: number) => string
) {
  const trainee = plan.cardId != null && characterName ? characterName(plan.cardId) : '';
  const name = [trainee, runName(plan)]
    .filter(Boolean)
    .join(' / ')
    .slice(0, CAREER_PLAN_NAME_MAX_LENGTH);
  const existing = new Set(careers.map((career) => career.name));
  let candidate = name;
  let index = 2;

  while (existing.has(candidate)) {
    const suffix = ` (${index++})`;
    candidate = name.slice(0, CAREER_PLAN_NAME_MAX_LENGTH - suffix.length) + suffix;
  }

  return candidate;
}

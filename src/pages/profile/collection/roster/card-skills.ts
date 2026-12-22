import { loadPotentialSkills, type PotentialSkill } from '@/lib/game-data/cards/potential-skills';
import { loadSkills, type SkillData } from '@/lib/game-data/skills/skills';
import { discountedSkillCost } from '@/pages/companion/career/career-planner';
import { loadProviderCatalog } from '@/pages/tools/skill-explorer/skill-card/skill-providers';
import type { RosterEntry } from './roster';

type Trainee = Extract<RosterEntry, { kind: 'trainee' }>;

export function awakeningSkills(
  { potentialLevel, hints }: Pick<Trainee, 'potentialLevel' | 'hints'>,
  unlocks: readonly PotentialSkill[],
  skills: ReadonlyMap<number, SkillData>
) {
  const levels = new Map<number, number | null>();
  for (const { skillId, level } of unlocks) levels.set(skillId, level);

  const hintLevels = new Map<number, number>();
  for (const { skillId, level } of hints ?? []) {
    hintLevels.set(skillId, level);
    // A synced hint can precede its entry in the local skill catalog.
    if (!levels.has(skillId) && level > 0) levels.set(skillId, null);
  }

  return Array.from(levels, ([skillId, level]) => {
    const skill = skills.get(skillId);
    const unlocked = level === null || potentialLevel === null ? null : potentialLevel >= level;
    const hint = hints === null ? null : (hintLevels.get(skillId) ?? 0);
    const cost =
      hint !== null && skill?.baseCost ? discountedSkillCost(skill.baseCost, hint, false) : null;

    return { skillId, skill, level, unlocked, hint, cost };
  }).sort((a, b) => (a.level ?? Infinity) - (b.level ?? Infinity));
}

export async function loadCardSkills(kind: RosterEntry['kind']) {
  const [skills, [providers, potential]] = await Promise.all([
    loadSkills(),
    Promise.allSettled([loadProviderCatalog(), kind === 'trainee' ? loadPotentialSkills() : null])
  ]);

  return (entry: RosterEntry) => {
    const catalog = providers.status === 'fulfilled' ? providers.value : null;
    const sources = entry.kind === 'support' ? catalog?.supports : catalog?.umas;
    const provider = sources?.find((source) => source.cardId === entry.id);
    const extra = new Set(provider?.skills);
    const unlocks = potential.status === 'fulfilled' ? potential.value?.get(entry.id) : null;
    const awakening = entry.kind === 'trainee' ? awakeningSkills(entry, unlocks ?? [], skills) : [];

    const hintSkills =
      entry.kind === 'support'
        ? entry.hintIds.map((id) => skills.get(id)).filter((skill) => skill !== undefined)
        : [];

    for (const row of awakening) extra.delete(row.skillId);
    for (const skill of hintSkills) extra.delete(skill.skill_id);

    return {
      awakening,
      hintSkills,
      pool: Array.from(extra, (id) => skills.get(id)).filter((skill) => skill !== undefined),
      incomplete: providers.status === 'rejected' || potential.status === 'rejected'
    };
  };
}

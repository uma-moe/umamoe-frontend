import { skillIcon } from '@/lib/game-assets/art-links';
import type { FactorMetadata } from '@/lib/game-data/factors/factors';
import type { SkillData } from '@/lib/game-data/skills/skills';
import type {
  LoopSkillInfoNote,
  LoopStyleGoal,
  LoopTargetSkill,
  MatchedLoopSkill
} from './loop-types';

export function normalizeLoopSkillName(value: string): string {
  return value.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

export const LOOP_SKILL_INFO_NOTES: readonly LoopSkillInfoNote[] = [
  {
    id: 'generic-over-style',
    title: 'Generic skills over style-specific picks',
    tag: 'Priority',
    summary:
      'Looping prioritizes generic skills over style-specific ones because generic skills make parents reusable across teams and are harder to pick up during ace runs.'
  },
  {
    id: 'tiers-unordered',
    title: 'Skills within priority tiers are unordered',
    tag: 'Tiering',
    summary:
      'Focus on consistency and SS rating first. Picking fewer target skills dramatically improves your odds of hitting every spark in one run.'
  },
  {
    id: 'future-anniversary-shifts',
    title: 'Future anniversary roadmap shifts',
    tag: 'Roadmap',
    summary:
      '1.5 Anni adds new dirt races, 3.5 Anni adds 2 extra spark rerolls, and 4th Anni introduces pink selection, hidden whites, and race rotation changes enabling event-specific GGP+ lineages focused on map skills and speed greens rather than generic Tail Combo parents.'
  },
  {
    id: 'gametora-datamine-caveat',
    title: 'Confirm Global skill availability in-game',
    tag: 'Datamine',
    summary:
      'Loop skill evaluations reference Gametora datamines, so use in-game filters to verify whether newer skills are released on Global.'
  }
];

export const LOOP_SKILLS: readonly LoopTargetSkill[] = [
  {
    id: 'groundwork',
    name: 'Groundwork',
    factorId: 201600,
    styles: ['front'],
    isGeneric: false,
    priority: 'core',
    rarity: 'white',
    sourceType: 'support-hint',
    sourcesSummary: 'Support hints, scenario events, or Gold/innate sources',
    details:
      'Mandatory Front opener early on. Once Gacha Mihono Bourbon Wit releases, her chain gives Groundwork for free, yet keeping Groundwork sparks stays valuable for 1-Wit Ramonu decks and builds easy lineages because Gold sources have double generation chance.'
  },
  {
    id: 'early-lead',
    name: 'Early Lead',
    factorId: 200530,
    goldVariantName: 'Taking the Lead',
    styles: ['front'],
    isGeneric: false,
    priority: 'core',
    rarity: 'white',
    sourceType: 'support-chain',
    sourcesSummary: 'Support cards or Taking the Lead Gold upgrade',
    details:
      'Core Front acceleration. Its spark priority rises after Mihono Bourbon Wit releases because swapping off older Front supports removes easy Taking the Lead access.'
  },
  {
    id: 'dodging-danger',
    name: 'Dodging Danger',
    factorId: 201260,
    comboGroup: 'Lane Combo',
    styles: ['front'],
    isGeneric: false,
    priority: 'core',
    rarity: 'white',
    sourceType: 'combo',
    sourcesSummary: 'Lane Combo package, support hints, and Front parent sparks',
    details:
      'Part of the Front Lane Combo alongside Prudent Positioning and Ignited Spirit WIT for reliable early lane movement and Groundwork triggering.'
  },
  {
    id: 'prudent-positioning',
    name: 'Prudent Positioning',
    factorId: 200450,
    comboGroup: 'Lane Combo',
    styles: ['front'],
    isGeneric: false,
    priority: 'core',
    rarity: 'white',
    sourceType: 'combo',
    sourcesSummary: 'Lane Combo package and support hints',
    details:
      'Second half of the Front Lane Combo paired with Dodging Danger and Ignited Spirit WIT.'
  },
  {
    id: 'ignited-spirit-wit',
    name: 'Ignited Spirit WIT',
    factorId: 210050,
    comboGroup: 'Lane Combo',
    styles: ['front'],
    isGeneric: false,
    priority: 'core',
    rarity: 'white',
    sourceType: 'scenario',
    sourcesSummary: 'Unity Cup scenario skill (avoid + variant on long-term parents)',
    details:
      'Core Front Unity Cup scenario spark that completes the Lane Combo. Run Unity until you hold at least 5/6 non-plus Ignited Spirit WIT before switching to Grand Concert or Trackblazer.',
    scenarioId: 'unity',
    hasPlusVariant: true
  },
  {
    id: 'racing-spirit-stamina',
    name: 'Racing Spirit Stamina',
    styles: ['front', 'non-front', 'end'],
    isGeneric: true,
    priority: 'core',
    rarity: 'white',
    sourceType: 'scenario',
    sourcesSummary: 'URA Finale scenario skill (avoid + variant on long-term parents)',
    details:
      'Hard-to-obtain URA Finale scenario spark valued across both Front and Non-Front lineages. Seed it first in URA before moving to Unity or Trackblazer, and avoid plus copies on rentals.',
    scenarioId: 'ura',
    hasPlusVariant: true
  },
  {
    id: 'uma-stan',
    name: 'Uma Stan',
    factorId: 201590,
    styles: ['non-front', 'end'],
    isGeneric: true,
    priority: 'core',
    rarity: 'white',
    sourceType: 'support-hint',
    sourcesSummary: 'Generic support hints and high-value parent spark',
    details:
      'Cornerstone Non-Front generic spark that can make or break CM parent builds. Prioritize reaching 5/6 or 6/6 copies on your GGPs and GPs.'
  },
  {
    id: 'nimble-navigator',
    name: 'Nimble Navigator',
    factorId: 200490,
    goldVariantName: 'No Stopping Me!',
    styles: ['non-front', 'end'],
    isGeneric: true,
    priority: 'core',
    rarity: 'white',
    sourceType: 'scenario',
    sourcesSummary: 'Free No Stopping Me! in Unity Cup, or support hints',
    details:
      'Core Non-Front acceleration spark. Unity Cup grants No Stopping Me! for free, giving you 40% base spark generation chance for Nimble Navigator without spending deck slots.'
  },
  {
    id: 'racing-spirit-power',
    name: 'Racing Spirit Power',
    styles: ['non-front', 'end'],
    isGeneric: true,
    priority: 'high',
    rarity: 'white',
    sourceType: 'scenario',
    sourcesSummary: 'Optional Non-Front URA Finale scenario skill',
    details:
      'Optional Non-Front URA Finale spark farmed alongside Racing Spirit Stamina. Skip it if you prefer faster SS consistency over dual URA scenario sparks.',
    scenarioId: 'ura',
    hasPlusVariant: true
  },
  {
    id: 'restraint',
    name: 'Restraint',
    factorId: 202160,
    styles: ['non-front', 'end'],
    isGeneric: true,
    priority: 'high',
    rarity: 'white',
    sourceType: 'support-hint',
    sourcesSummary: 'Hard-to-obtain hint skill across Non-Front decks',
    details:
      'Highlighted in the looping guide as a difficult white spark that benefits strongly from lineage stacking once core skills are secured.'
  },
  {
    id: 'straightaway-spurt',
    name: 'Straightaway Spurt',
    factorId: 200640,
    styles: ['end', 'non-front'],
    isGeneric: false,
    priority: 'high',
    rarity: 'white',
    sourceType: 'support-hint',
    sourcesSummary: 'End Closer acceleration hint or surplus SP addition',
    details:
      'Top priority for End Closer lineages and a strong surplus SP pickup on flexible Non-Front parents.'
  },
  {
    id: 'tail-held-high',
    name: 'Tail Held High',
    factorId: 201610,
    comboGroup: 'Tail Combo',
    styles: ['front', 'non-front', 'end'],
    isGeneric: true,
    priority: 'high',
    rarity: 'white',
    sourceType: 'combo',
    sourcesSummary: 'Generic mid-race velocity skill for Tail Combo parents',
    details:
      'Anchor skill for generic Tail Combo parents prior to 4th Anniversary event-specific GGP+ farming.'
  },
  {
    id: 'ramp-up',
    name: 'Ramp Up',
    factorId: 200460,
    goldVariantName: "It's On!",
    styles: ['non-front', 'end'],
    isGeneric: true,
    priority: 'high',
    rarity: 'white',
    sourceType: 'scenario',
    sourcesSummary: "Free It's On! in Unity Cup or generic hints",
    details:
      "Generic mid-race skill whose Gold version It's On! is free in Unity Cup, yielding a 40% base white spark rate when bought in-run."
  },
  {
    id: 'head-on',
    name: 'Head-On',
    factorId: 201900,
    styles: ['non-front'],
    isGeneric: false,
    priority: 'situational',
    rarity: 'white',
    sourceType: 'support-hint',
    sourcesSummary: 'Pace Chaser surplus SP pickup',
    details:
      'Style-specific Pace Chaser skill worth taking with surplus SP on flexible Non-Front parents without sacrificing SS consistency.'
  },
  {
    id: 'full-throttle',
    name: 'Full Throttle',
    factorId: 202150,
    styles: ['non-front'],
    isGeneric: false,
    priority: 'situational',
    rarity: 'white',
    sourceType: 'support-hint',
    sourcesSummary: 'Late Surger surplus SP pickup',
    details:
      'Style-specific Late Surger skill worth buying with surplus SP once core generic sparks are locked in.'
  },
  {
    id: 'its-on',
    name: "It's On!",
    baseSparkName: 'Ramp Up',
    styles: ['non-front', 'end'],
    isGeneric: true,
    priority: 'situational',
    rarity: 'gold',
    sourceType: 'scenario',
    sourcesSummary: 'Free Unity Cup Gold upgrade for Ramp Up (40% base white rate)',
    details:
      'Buying this Gold skill in Unity Cup rolls the Ramp Up white spark at 40% base rate (scaling up to 70.9% at 6/6 Ramp Up copies).',
    scenarioId: 'unity'
  },
  {
    id: 'no-stopping-me',
    name: 'No Stopping Me!',
    baseSparkName: 'Nimble Navigator',
    styles: ['non-front', 'end'],
    isGeneric: true,
    priority: 'situational',
    rarity: 'gold',
    sourceType: 'scenario',
    sourcesSummary: 'Free Unity Cup Gold upgrade for Nimble Navigator (40% base white rate)',
    details:
      'Buying this Gold skill in Unity Cup rolls the Nimble Navigator white spark at 40% base rate (scaling up to 70.9% at 6/6 Nimble Navigator copies).',
    scenarioId: 'unity'
  },
  {
    id: 'taking-the-lead',
    name: 'Taking the Lead',
    baseSparkName: 'Early Lead',
    styles: ['front'],
    isGeneric: false,
    priority: 'situational',
    rarity: 'gold',
    sourceType: 'support-chain',
    sourcesSummary: 'Gold upgrade for Early Lead (40% base white rate)',
    details:
      'Buying Taking the Lead in-run rolls the Early Lead white spark at 40% base rate (up to 70.9% at 6/6 Early Lead copies).'
  }
];

export const LOOP_SKILLS_BY_ID: ReadonlyMap<string, LoopTargetSkill> = new Map(
  LOOP_SKILLS.map((skill) => [skill.id, skill])
);

export function isCoreSkillForStyle(skill: LoopTargetSkill, styleGoal: LoopStyleGoal): boolean {
  if (!skill.styles.includes(styleGoal)) return false;
  if (skill.priority === 'core') return true;
  return styleGoal === 'end' && skill.id === 'straightaway-spurt';
}

export function loopSkillsForStyle(styleGoal: LoopStyleGoal): LoopTargetSkill[] {
  const priorityOrder: Record<LoopTargetSkill['priority'], number> = {
    core: 0,
    high: 1,
    situational: 2
  };
  return LOOP_SKILLS.filter((skill) => skill.styles.includes(styleGoal)).sort((left, right) => {
    const leftCore = isCoreSkillForStyle(left, styleGoal) ? 0 : 1;
    const rightCore = isCoreSkillForStyle(right, styleGoal) ? 0 : 1;
    return leftCore - rightCore || priorityOrder[left.priority] - priorityOrder[right.priority];
  });
}

export function defaultPinnedSkillIdsForStyle(styleGoal: LoopStyleGoal): string[] {
  return LOOP_SKILLS.filter((skill) => isCoreSkillForStyle(skill, styleGoal)).map(
    (skill) => skill.id
  );
}

export function matchSkillInCatalog(
  skill: LoopTargetSkill,
  factorCatalog?: ReadonlyMap<number, FactorMetadata> | readonly FactorMetadata[],
  skillsMap?: ReadonlyMap<number, SkillData>
): MatchedLoopSkill {
  const factorsById = new Map<number, FactorMetadata>();
  const factorsByName = new Map<string, FactorMetadata>();
  if (factorCatalog) {
    const entries = Array.isArray(factorCatalog) ? factorCatalog : [...factorCatalog.values()];
    for (const entry of entries) {
      const id = Number(entry.id);
      if (Number.isFinite(id)) factorsById.set(id, entry);
      factorsByName.set(normalizeLoopSkillName(entry.text), entry);
    }
  }

  const baseName = skill.baseSparkName ?? skill.name;
  const directFactor =
    (skill.factorId != null ? factorsById.get(skill.factorId) : undefined) ??
    factorsByName.get(normalizeLoopSkillName(skill.name));
  const baseFactor =
    (skill.factorId != null ? factorsById.get(skill.factorId) : undefined) ??
    factorsByName.get(normalizeLoopSkillName(baseName));

  let matchedSkill: SkillData | undefined;
  if (skillsMap) {
    const targetName = normalizeLoopSkillName(skill.name);
    const fallbackName = normalizeLoopSkillName(baseName);
    let fallbackSkill: SkillData | undefined;
    for (const candidate of skillsMap.values()) {
      const normalized = normalizeLoopSkillName(candidate.name);
      if (normalized === targetName) {
        if (!candidate.inherited && candidate.skill_id < 900000) {
          matchedSkill = candidate;
          break;
        }
        matchedSkill ??= candidate;
      } else if (!fallbackSkill && normalized === fallbackName && !candidate.inherited) {
        fallbackSkill = candidate;
      }
    }
    matchedSkill ??= fallbackSkill;
  }

  const resolvedFactorId = directFactor
    ? Number(directFactor.id)
    : (skill.factorId ?? (baseFactor ? Number(baseFactor.id) : null));
  const resolvedBaseFactorId = baseFactor ? Number(baseFactor.id) : (skill.factorId ?? null);

  return {
    skill,
    factorId: resolvedFactorId,
    baseFactorId: resolvedBaseFactorId,
    skillId: matchedSkill?.skill_id ?? null,
    icon: matchedSkill?.icon ? skillIcon(matchedSkill.icon) : undefined,
    releasedInCatalog: Boolean(directFactor || baseFactor || matchedSkill)
  };
}

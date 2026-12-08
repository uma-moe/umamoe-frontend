import type {
  LoopRaceAndSparkRule,
  LoopRampStep,
  LoopRunMode,
  LoopScenarioGuide,
  LoopScenarioId,
  LoopSkillRarity,
  LoopStageDepth,
  LoopStyleGoal,
  TachyonUpgradePriority
} from './loop-types';

const RARITY_BASE_CHANCE: Record<LoopSkillRarity, number> = {
  white: 20,
  'double-circle': 25,
  gold: 40
};

export function generationChancePct(rarity: LoopSkillRarity, lineageCount: number): number {
  const clamped = Math.max(0, Math.min(6, Math.trunc(lineageCount)));
  const base = RARITY_BASE_CHANCE[rarity];
  return Math.round(base * 1.1 ** clamped * 10) / 10;
}

export const LINEAGE_RAMP_STEPS: readonly LoopRampStep[] = [
  {
    id: 'step-0-ura-seed',
    stage: 0,
    label: '0/6 Start',
    title: 'Seed scenario sparks in URA Finale',
    recipe: 'Best own parent + 2/6 Rental GP pair',
    goal: 'Hit Racing Spirit Stamina (or Power for Non-Front) on a new parent.',
    tip: 'Ignore SS consistency in URA Finale and load skill cards to land your first 1/6 own parent.',
    recommendedScenario: 'ura'
  },
  {
    id: 'step-1-three-sixth',
    stage: 3,
    label: '3/6 Base',
    title: 'Combine your 1/6 parent with a 2/6 rental',
    recipe: 'New parent (1) + Rental GP pair (2) = 3/6',
    goal: 'Run Step 1 parent + Rental until hitting the target spark again.',
    tip: 'Both parents and grandparents give the exact same 1.1x spark generation multiplier per copy.',
    recommendedScenario: 'ura'
  },
  {
    id: 'step-2-four-sixth',
    stage: 4,
    label: '4/6 Build',
    title: 'Stack your second self-made copy to reach 4/6',
    recipe: 'New parent (1) + Rental GP (2) + Step 1 parent (1) = 4/6',
    goal: 'Run until hitting both scenario and core target skills.',
    tip: 'Switch to a side-grade parent if it keeps the same scenario sparks while upgrading other Whites or Dirt Pink.',
    recommendedScenario: 'unity'
  },
  {
    id: 'step-3-five-sixth',
    stage: 5,
    label: '5/6 Threshold',
    title: 'Lock in 5/6 coverage and pivot scenarios',
    recipe: 'Step 2 parent + Rental GP pair -> 5/6 lineage',
    goal: 'Safe threshold for Front lineages to leave Unity once Ignited Spirit WIT reaches 5/6.',
    tip: 'Front Independent Training can transition to Grand Concert at 5/6 Ignited Spirit WIT for steadier SS runs.',
    recommendedScenario: 'unity'
  },
  {
    id: 'step-4-six-sixth',
    stage: 6,
    label: '6/6 Endgame',
    title: 'Complete 6/6 white lineage and refine Pinks and Blues',
    recipe: 'Full 6/6 parent + grandparent white spark coverage',
    goal: 'Iterate for side-grade Whites, Dirt Pinks, and eventually Blue and Pink optimization.',
    tip: 'Once all target Whites are secured, apply the same loop to polish Blue and Pink stars for CM.',
    recommendedScenario: 'grand-concert'
  }
];

export const SIDE_GRADE_AND_RENTAL_NOTES: readonly LoopRaceAndSparkRule[] = [
  {
    id: 'side-grade-rule',
    title: 'Side-grade parent switching',
    summary:
      'Switch to a new parent whenever it matches your current scenario spark count while adding extra target Whites or a usable Dirt Pink.',
    bullets: [
      'Take side-grade upgrades immediately so every following run starts with a stronger white pool.',
      'Blue sparks remain low priority until your core White spark lineage is complete.'
    ]
  },
  {
    id: 'rental-skip-risk',
    title: 'Risk of skipping URA Finale early',
    summary:
      'Trying to pull Racing Spirit Stamina purely from one rental side cuts inspiration odds in half and caps spark generation at 3/6.',
    bullets: [
      'Only skip URA if you already hold established lineages of 4 or more target skills.',
      'Fresh loopers should always start in URA Finale to establish both sides of the tree.'
    ]
  }
];

export const SCENARIO_PATH_GUIDES: readonly LoopScenarioGuide[] = [
  {
    id: 'ura',
    name: 'URA Finale',
    shortName: 'URA',
    role: 'Initial RS Stamina / Power seeding',
    manualSummary:
      'Start here from 0/6 to seed Racing Spirit Stamina (and optionally Racing Spirit Power for Non-Front). Load skill cards over SS consistency.',
    independentSummary:
      'Use URA manually to seed initial Racing Spirit parents before moving automated runs to Unity Cup or Grand Concert.',
    plusAvoidanceRule: "Do not max Happy Meek's level during manual runs to avoid + variants.",
    highlights: [
      'Required starting scenario when you do not yet own Racing Spirit Stamina parents.',
      'Deck prioritizes target skill cards over stat rating because SS is difficult in URA.'
    ]
  },
  {
    id: 'unity',
    name: 'Unity Cup',
    shortName: 'Unity',
    role: 'Fast runs, free golds, Front Ignited Spirit WIT',
    manualSummary:
      "Faster runs with free It's On! and No Stopping Me! upgrades. Mandatory for Front lineages until reaching 5/6 Ignited Spirit WIT.",
    independentSummary:
      'Good for Front Ignited Spirit WIT farming (watch for Ignited Spirit WIT+ rolls). For Non-Front, SS rank is generally impossible without specific setups.',
    plusAvoidanceRule:
      'Do not race the upgraded S-Rank Elite Team during the 4th Unity Race in manual runs.',
    highlights: [
      "Grants It's On! (Ramp Up) and No Stopping Me! (Nimble Navigator) for free at 40% base white rate.",
      'Flexible support decks because two core golds come directly from the scenario.'
    ]
  },
  {
    id: 'trackblazer',
    name: 'Trackblazer',
    shortName: 'TB',
    role: 'High manual ceiling without race locks',
    manualSummary:
      'Higher parent ceiling for manual runs with no forced race objectives and no rival skill pool dilution.',
    independentSummary:
      'Manual-first scenario. Less consistent for Non-Front core skills unless your deck and inspiration compensate.',
    plusAvoidanceRule: 'Does not generate URA or Unity + scenario sparks.',
    highlights: [
      'Best manual ceiling once core scenario sparks are already stacked in your lineage.',
      'Free race scheduling maximizes G1 win overlap and affinity bonuses.'
    ]
  },
  {
    id: 'grand-concert',
    name: 'Grand Concert',
    shortName: 'GC',
    role: 'Best Independent Training SS and SP yield',
    manualSummary:
      'Strong SP totals for late-stage parent polishing, though extra SP often spills into off-target skills.',
    independentSummary:
      'Best Independent Training option for consistent SS rank and high SP yield. Ideal for Front once holding 5/6 to 6/6 Ignited Spirit WIT.',
    plusAvoidanceRule: 'Cannot roll Ignited Spirit WIT+ or Racing Spirit+ variants.',
    highlights: [
      'Most reliable SS rank consistency under Independent Training.',
      'High SP yield helps buy surplus generic and style-specific whites.'
    ]
  }
];

export const TACHYON_UPGRADE_PRIORITIES: readonly TachyonUpgradePriority[] = [
  {
    rank: 1,
    target: 'Distance Pink GPs',
    goal: 'Max out Blue and Pink sparks',
    reason:
      'Reusable grandparents for any CM, ideally backed by GGPs carrying Dirt, Mile, or Medium aptitude fixes.'
  },
  {
    rank: 2,
    target: 'Turf Pink GPs',
    goal: 'Max out Blue and Pink sparks',
    reason:
      'Highest value if you high-roll Surface + Distance S on aces because you can rent the matching distance GP.'
  },
  {
    rank: 3,
    target: 'Dirt GGPs / GGGPs',
    goal: 'Max out Pink spark',
    reason:
      'Strong long-term play for Dirt rotations so future parents inherit A Dirt and farm better GPs.'
  },
  {
    rank: 4,
    target: 'Mile and Medium GGPs / GGGPs',
    goal: 'Max out Pink spark',
    reason:
      'Solid fallback when you do not have a high-white GP to boost and already own maxed Dirt GGP options.'
  },
  {
    rank: 5,
    target: 'Long GGPs / GGGPs',
    goal: 'Max out Pink spark',
    reason:
      'Adds at most 2 extra G1s and Triple Crown, gaining minor extra value once 4th Anni Triple Crown hidden sparks release.'
  }
];

export const RACE_AND_SPARK_RULES: readonly LoopRaceAndSparkRule[] = [
  {
    id: 'g1-rotation',
    title: 'G1 Race Rotation',
    summary:
      'Run every available G1 race unless it is late in the run with a critical skill hint or you are behind on SS stats.',
    bullets: [
      'Avoid 4+ consecutive race chains where possible to prevent race fatigue and stat penalties.',
      'Pair Asahi Hai with Triple Crown (common Front parent route) and Hanshin Juvenile Fillies with Triple Tiara.',
      'Choose Crown vs Tiara either to match your loop lineup objectives or to match common CM ace parents.'
    ]
  },
  {
    id: 'uma-inbreeding',
    title: 'Uma Selection and Inbreeding',
    summary:
      'Pick loop Umas with minimum workable Mile and Medium aptitudes, matching stat bonuses, and at most 1 inbreeding point.',
    bullets: [
      'Keep inbreeding (Trainee matching a Grandparent base character) at 0 ideally, and never above 1.',
      'Adding Long gives full Triple Crown access, and adding Dirt unlocks full Dirt rotations for a large Affinity boost.',
      'Avoid putting active CM aces or final CM parents inside your loop lineup so GP hits stay free to reuse.'
    ]
  },
  {
    id: 'dirt-pinks',
    title: 'Dirt Pinks and Affinity',
    summary:
      'A 1-star Dirt Pink raises B Dirt aptitude to A Dirt, letting trainees generate Dirt Pinks and run full Dirt G1 rotations.',
    bullets: [
      'Dirt rotations sharply boost Affinity and soften minor inbreeding penalties across the tree.',
      'Treat Dirt Pinks as secondary to White spark progression early on, and keep Blue sparks low priority until Whites finish.'
    ]
  },
  {
    id: 'plus-vs-non-plus',
    title: 'Plus vs Non-Plus Scenario Sparks',
    summary:
      'Plus variants (Racing Spirit+, Ignited Spirit+) give small bonus stats and equal skill inspiration odds, but do not boost non-plus generation outside their home scenario.',
    bullets: [
      'Inside their matching scenario, + copies push kept rolls toward + and away from the normal non-plus spark.',
      'Outside their matching scenario, + copies provide no meaningful boost to normal white generation and act like half-value copies.',
      'Avoid renting + parents, use accidental + hits only alongside strong Whites, and breed them out later.'
    ]
  },
  {
    id: 'tachyon-spark-research',
    title: 'Agnes Tachyon Spark Research',
    summary:
      'Starts roughly 1 month into Grandmasters (around Dec 2026) and reruns every 1 to 3 months, granting 3 expiring Research Reports (+1 star Blue, Pink, or Green, up to 3 stars).',
    bullets: [
      'Reports cannot upgrade White sparks and expire after the event ends, so spend all 3 before reset.',
      'Never spend Reports on final CM Parents because you rebuild parents per CM while reusable GPs and GGPs keep paying off.',
      'Evaluate upgrade targets by White spark quality first, then follow the GP/GGP priority order.'
    ]
  }
];

export function recommendedScenarioForState(
  styleGoal: LoopStyleGoal,
  runMode: LoopRunMode,
  stage: LoopStageDepth,
  selectedScenario: LoopScenarioId | 'auto' = 'auto'
): LoopScenarioGuide {
  if (selectedScenario !== 'auto') {
    return (
      SCENARIO_PATH_GUIDES.find((guide) => guide.id === selectedScenario) ??
      SCENARIO_PATH_GUIDES[0]!
    );
  }

  let recommendedId: LoopScenarioId;
  if (stage < 3) {
    recommendedId = 'ura';
  } else if (styleGoal === 'front' && stage < 5) {
    recommendedId = 'unity';
  } else if (runMode === 'independent') {
    recommendedId = 'grand-concert';
  } else if (stage >= 6) {
    recommendedId = 'trackblazer';
  } else {
    recommendedId = 'unity';
  }

  return (
    SCENARIO_PATH_GUIDES.find((guide) => guide.id === recommendedId) ?? SCENARIO_PATH_GUIDES[0]!
  );
}

export function recommendedRampStep(stage: LoopStageDepth): LoopRampStep {
  if (stage < 3) return LINEAGE_RAMP_STEPS[0]!;
  if (stage === 3) return LINEAGE_RAMP_STEPS[1]!;
  if (stage === 4) return LINEAGE_RAMP_STEPS[2]!;
  if (stage === 5) return LINEAGE_RAMP_STEPS[3]!;
  return LINEAGE_RAMP_STEPS[4]!;
}

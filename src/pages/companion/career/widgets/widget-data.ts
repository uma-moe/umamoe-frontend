import type { CareerFacilityColumn, CareerStatKey } from '@/components/game/career-types';
import type {
  LiveCareerPhaseName,
  LiveCareerRacePreviewPayload,
  LiveRaceResultPayload
} from '../../companion-live-state';
import type { LiveCareerViewModel } from '../career-helper';

interface WidgetUpdates {
  phase?: LiveCareerPhaseName;
  selectedFacility?: number | null;
  hoveredFacility?: number | null;
  racePreview?: LiveCareerRacePreviewPayload | null;
  lastRace?: LiveRaceResultPayload | null;
  previewFacility?: number | null;
  event?: {
    storyId: number;
    title: string;
    choiceNumbers: readonly number[];
  } | null;
  hoveredChoice?: number | null;
}

function namedStats(values: LiveCareerViewModel['stats']): Record<CareerStatKey, number> {
  const [speed, stamina, power, guts, wit] = values;

  return { speed, stamina, power, guts, wit };
}

function trainingOffer(facility: CareerFacilityColumn) {
  return {
    facilityIndex: facility.facilityIndex,
    statKey: facility.statKey,
    label: facility.label,
    level: facility.level,
    gains: namedStats(facility.rawGains),
    compensatedGains: namedStats(facility.compensatedGains),
    totalGain: facility.totalRawGain,
    skillPointGain: facility.skillPointGain,
    energyDelta: facility.energyDelta,
    failRate: facility.failRate,
    evScore: facility.evScore,
    isRecommended: facility.isRecommended,
    hintCount: facility.hintCount,
    rainbowCount: facility.rainbowCount,
    usefulBondGain: facility.usefulBondGain,
    shardColor: facility.gmShardColor ?? null,
    shardDoubled: facility.gmShardDoubled ?? false,
    bonusGains: facility.gmBonusStats ? namedStats(facility.gmBonusStats) : null,
    bonusSkillPoints: facility.gmBonusSp ?? 0,
    partners: facility.partners.map((partner) => ({
      id: partner.id,
      name: partner.name,
      bond: partner.bond,
      bondGain: partner.bondGain,
      usefulBondGain: partner.usefulBondGain,
      reachesCutoff: partner.reachesCutoff,
      isRainbow: partner.isRainbow,
      hasHint: partner.hasHint
    }))
  };
}

function previewRace(race: LiveCareerRacePreviewPayload) {
  return {
    stage: race.stage,
    turn: race.turn,
    programId: race.program_id,
    courseId: race.course_id,
    name: race.race_name,
    grade: race.grade,
    distance: race.distance,
    ground: race.ground,
    weather: race.weather,
    groundCondition: race.ground_condition,
    runners: race.runners.map((runner) => ({
      isPlayer: runner.is_player,
      frameOrder: runner.frame_order,
      cardId: runner.card_id,
      stats: namedStats(runner.stats),
      style: runner.running_style,
      popularity: runner.popularity,
      skills: runner.skills.map((skill) => ({ skillId: skill.skill_id, level: skill.level }))
    }))
  };
}

// Only copy individual game values. Packets, account identifiers and asset URLs stay in the host.
export function buildWidgetData(career: LiveCareerViewModel, updates: WidgetUpdates = {}) {
  const { event, hoveredChoice, previewFacility, racePreview, lastRace } = updates;

  return {
    turn: career.turn,
    maxTurns: career.maxTurns,
    phase: updates.phase ?? null,
    calendarLabel: career.calendarLabel,
    cardId: career.cardId,
    traineeName: career.traineeName,
    scenarioId: career.scenarioId,
    scenarioName: career.scenarioName,
    energy: career.energy,
    maxEnergy: career.maxEnergy,
    mood: career.mood,
    skillPoints: career.skillPoints,
    fans: career.fans,
    wins: career.wins,
    races: career.races,
    evaluationValue: career.evaluationValue,
    stats: namedStats(career.stats),
    statCaps: namedStats(career.statCaps),
    conditions: career.conditions.map(({ id, label }) => ({ id, label })),
    aptitudes: career.aptitudes.map(({ id, label, grade }) => ({ id, label, grade })),
    previewFacility: previewFacility ?? null,
    selectedFacility: updates.selectedFacility ?? null,
    hoveredFacility: updates.hoveredFacility ?? null,
    facilities: career.facilities.map(trainingOffer),
    deck: career.deckPartners.map((partner) => ({
      slot: partner.slot,
      supportCardId: partner.supportCardId,
      name: partner.name,
      type: partner.type,
      isSpecialNpc: partner.isSpecialNpc,
      bond: partner.bond,
      cutoff: partner.cutoff,
      hasHint: partner.hasHint,
      facilityIndex: partner.facilityIndex
    })),
    skills: career.learnedSkills.map(({ skillId, name, level }) => ({ skillId, name, level })),
    hints: career.skillHints.map(({ skillId, name, hintLevel }) => ({ skillId, name, hintLevel })),
    scheduledRaces: career.scheduledRaces.map((race) => ({
      programId: race.programId,
      turn: race.turn,
      name: race.badge.name,
      isGoal: race.isGoal ?? false,
      needFanCount: race.needFanCount
    })),
    racePreview: racePreview ? previewRace(racePreview) : null,
    lastRace: lastRace
      ? {
          turn: lastRace.turn,
          programId: lastRace.program_id,
          rank: lastRace.result_rank,
          statGains: namedStats(lastRace.stat_gains),
          skillPoints: lastRace.skill_points,
          energyDelta: lastRace.energy_delta,
          fans: lastRace.fans
        }
      : null,
    event: event
      ? {
          storyId: event.storyId,
          title: event.title,
          choiceNumbers: event.choiceNumbers.slice(),
          hoveredChoice: hoveredChoice ?? null
        }
      : null
  };
}

export type WidgetData = ReturnType<typeof buildWidgetData>;

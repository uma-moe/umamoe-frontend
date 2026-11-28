import { describe, expect, it } from 'vitest';
import type { ParsedRaceCapture, RaceRunner } from '@/lib/race/capture/race-capture-parser';
import type { SkillData } from '@/lib/game-data/skills/skills';
import { defaultReplayRunner, highestSpRunner } from './default-replay-runner';

function runner(index: number, overrides: Partial<RaceRunner> = {}): RaceRunner {
  return {
    index,
    name: `Runner ${index + 1}`,
    isPlayer: false,
    stats: {},
    aptitudes: {},
    skillIds: [],
    raw: {},
    ...overrides
  };
}

function captureOf(runners: RaceRunner[]): ParsedRaceCapture {
  return {
    source: 'api',
    fileName: 'race.json',
    frames: [],
    events: [],
    runners,
    track: {}
  };
}

function skill(skillId: number, baseCost: number): [number, SkillData] {
  return [
    skillId,
    {
      skill_id: skillId,
      name: `Skill ${skillId}`,
      rarity: 1,
      icon: 'icon.png',
      baseCost
    }
  ];
}

describe('defaultReplayRunner', () => {
  it('picks the player runner with the highest SP even if an opponent has higher SP', () => {
    const catalog = new Map<number, SkillData>([
      skill(200011, 180),
      skill(200021, 340),
      skill(200031, 500)
    ]);
    const ownLow = runner(0, { isPlayer: true, skillIds: [200011] });
    const ownHigh = runner(1, { isPlayer: true, skillIds: [200011, 200021] });
    const opponentHighest = runner(2, { isPlayer: false, skillIds: [200011, 200021, 200031] });

    const picked = defaultReplayRunner(captureOf([ownLow, ownHigh, opponentHighest]), {
      skillCatalog: catalog
    });

    expect(picked?.index).toBe(1);
  });

  it('prefers the provided focused team runners when supplied', () => {
    const catalog = new Map<number, SkillData>([skill(200011, 200), skill(200021, 400)]);
    const teamA = runner(0, { skillIds: [200011] });
    const teamB = runner(1, { skillIds: [200021] });
    const outsider = runner(2, { skillIds: [200011, 200021] });

    const picked = defaultReplayRunner(captureOf([teamA, teamB, outsider]), {
      skillCatalog: catalog,
      preferredRunners: [teamA, teamB]
    });

    expect(picked?.index).toBe(1);
  });

  it('falls back to rank score and skill count when skill costs are unavailable', () => {
    const lowScore = runner(0, {
      isPlayer: true,
      raw: { rank_score: 19500 },
      skillIds: [200011, 200021]
    });
    const highScore = runner(1, {
      isPlayer: true,
      raw: { rank_score: 23400 },
      skillIds: [200011]
    });

    expect(highestSpRunner([lowScore, highScore])?.index).toBe(1);
  });
});

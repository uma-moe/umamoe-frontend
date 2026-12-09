import type { ParsedRaceCapture } from '@/lib/race/capture/race-capture-parser';
import type { TeamTrialScore } from '@/lib/race/capture/team-trial-capture';
import { TEAM_TRIALS_RACE_TYPE } from '@/lib/race/capture/team-trial-capture';
import type { SkillData } from '@/lib/game-data/skills/skills';

export const demoCharacters = [
  [100101, 'Special Week'],
  [100201, 'Silence Suzuka'],
  [100301, 'Tokai Teio'],
  [100601, 'Oguri Cap'],
  [100701, 'Gold Ship'],
  [100801, 'Vodka'],
  [100901, 'Daiwa Scarlet'],
  [101001, 'Taiki Shuttle'],
  [101301, 'Mejiro McQueen'],
  [101701, 'Symboli Rudolf'],
  [102401, 'Mayano Top Gun'],
  [103001, 'Rice Shower'],
  [103201, 'Agnes Tachyon'],
  [104101, 'Sakura Bakushin O'],
  [106101, 'King Halo']
] as const;

export const demoSkills = new Map([
  [200001, 'Corner Recovery ○'],
  [200002, 'Straightaway Adept'],
  [200003, 'Concentration'],
  [200004, 'Professor of Curvature'],
  [200005, 'Homestretch Haste'],
  [200006, 'Swinging Maestro'],
  [200007, 'Right-Handed ○'],
  [100101, 'Shooting Star']
]);

export const demoSkillCatalog = new Map<number, SkillData>([
  [200001, { skill_id: 200001, name: 'Corner Recovery ○', rarity: 1, icon: '' }],
  [200002, { skill_id: 200002, name: 'Straightaway Adept', rarity: 1, icon: '' }],
  [200003, { skill_id: 200003, name: 'Concentration', rarity: 2, icon: '' }],
  [200004, { skill_id: 200004, name: 'Professor of Curvature', rarity: 2, icon: '' }],
  [200005, { skill_id: 200005, name: 'Homestretch Haste', rarity: 1, icon: '' }],
  [200006, { skill_id: 200006, name: 'Swinging Maestro', rarity: 2, icon: '' }],
  [200007, { skill_id: 200007, name: 'Right-Handed ○', rarity: 1, icon: '' }],
  [100101, { skill_id: 100101, name: 'Shooting Star', rarity: 4, icon: '', unique: true }]
]);

export const demoMeetings = [
  { value: 'tokyo', label: 'Tokyo Turf 2,400m', distance: 2400, course: 10606 },
  { value: 'hanshin', label: 'Hanshin Turf 2,200m', distance: 2200, course: 10906 },
  { value: 'nakayama', label: 'Nakayama Turf 2,500m', distance: 2500, course: 10506 }
];

export function makeDemoRaces(
  count = 72,
  meeting = 'tokyo',
  simulated = false
): ParsedRaceCapture[] {
  const course = demoMeetings.find((item) => item.value === meeting) ?? demoMeetings[0]!;
  let seed = course.course + (simulated ? 713 : 0);
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  return Array.from({ length: count }, (_, raceIndex) => {
    seed = course.course + (raceIndex % 12) * 193;
    const choices = [...demoCharacters];
    for (let i = choices.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [choices[i], choices[j]] = [choices[j]!, choices[i]!];
    }

    let outcomeSeed = course.course + raceIndex * 931 + (simulated ? 713 : 0);
    const outcome = () => {
      outcomeSeed = (Math.imul(outcomeSeed, 1664525) + 1013904223) >>> 0;
      return outcomeSeed / 4294967296;
    };

    const finishTimes = Array.from(
      { length: 9 },
      (_, index) => course.distance / 20 + outcome() * 5 + index * 0.07
    );

    const runners = choices.slice(0, 9).map(([cardId, name], index) => ({
      index,
      cardId,
      name,
      trainerName: `Demo trainer ${1 + (raceIndex % 12) + Math.floor(index / 3) * 12}`,
      isPlayer: index < 3,
      stats: {
        speed: 1000 + Math.floor(random() * 200),
        stamina: 700 + Math.floor(random() * 400),
        power: 900 + Math.floor(random() * 300),
        guts: 400 + Math.floor(random() * 300),
        wit: 700 + Math.floor(random() * 450)
      },
      aptitudes: { surface: 7, distance: random() > 0.5 ? 8 : 7, style: 7 },
      skillIds: [...demoSkills.keys()].filter(() => random() > 0.25),
      raw: {
        team_id: 1 + Math.floor(index / 3),
        rank_score: 13000 + Math.floor(random() * 6000),
        motivation: 3 + ((raceIndex + index) % 3)
      },
      result: {
        finishOrder: finishTimes.filter((time) => time < finishTimes[index]!).length + 1,
        finishTime: finishTimes[index]!,
        finishDiffTime: finishTimes[index]! - Math.min(...finishTimes),
        startDelayTime: random() * 0.15,
        lastSpurtStartDistance: course.distance * (0.65 + random() * 0.1),
        runningStyle: 1 + Math.floor(random() * 4)
      }
    }));

    const duration = Math.max(...finishTimes);
    const frames = Array.from({ length: 101 }, (_, frameIndex) => ({
      time: (duration * frameIndex) / 100,
      horses: runners.map((runner, index) => {
        const progress = Math.min(1, (duration * frameIndex) / 100 / finishTimes[index]!);
        return {
          distance: course.distance * progress,
          lanePosition: 400 + index * 520 + Math.sin(frameIndex / 13 + index) * 180,
          speed:
            progress >= 1
              ? 0
              : 100 *
                (course.distance / finishTimes[index]! + Math.sin(frameIndex / 9 + index) * 0.7),
          hp: Math.max(0, runner.stats.stamina * (1 - progress * (1.02 - index * 0.015))),
          temptationMode: 0,
          blockFrontHorseIndex: -1
        };
      })
    }));

    for (const [start, end] of [
      [20, 27],
      [50, 56]
    ]) {
      const order = frames[start!]!.horses.map((horse, index) => ({ horse, index })).sort(
        (a, b) => a.horse.distance - b.horse.distance
      );

      const behind = order[4]!.index,
        ahead = order[5]!.index;

      for (let i = start! - 3; i <= end! + 3; i++) {
        const horse = frames[i]!.horses[behind]!,
          front = frames[i]!.horses[ahead]!;

        const blend = Math.max(0, Math.min(1, (i - start! + 3) / 3, (end! + 3 - i) / 3));
        horse.distance += (front.distance - 1.2 - horse.distance) * blend;
        horse.lanePosition += (front.lanePosition - horse.lanePosition) * blend;
        horse.speed += (front.speed - horse.speed) * blend;
        if (i >= start! && i < end!) horse.blockFrontHorseIndex = ahead;
      }
    }

    if (raceIndex % 3 === 0) {
      const rushed = (raceIndex * 5) % 9;
      for (let i = 15; i <= 25; i++) frames[i]!.horses[rushed]!.temptationMode = 1;
    }

    const frontRunners = runners.filter((runner) => runner.result.runningStyle === 1);
    const raceMarks = [
      ...(frontRunners.length >= 2
        ? frontRunners.map((runner) => ({
            frameTime: duration * 0.12,
            type: 4,
            params: [runner.index]
          }))
        : []),
      ...(raceIndex % 2 === 0
        ? runners
            .filter((runner) => runner.result.finishOrder <= 2)
            .map((runner) => ({ frameTime: duration * 0.9, type: 5, params: [runner.index] }))
        : [])
    ];

    const events = runners
      .flatMap((runner) =>
        runner.skillIds
          .filter(() => random() > 0.15)
          .map((skill) => ({
            frameTime: duration * (0.15 + random() * 0.75),
            type: 3,
            params: [runner.index, skill]
          }))
      )
      .concat(raceMarks)
      .sort((a, b) => a.frameTime - b.frameTime);

    return {
      source: 'api',
      fileName: `Demo race ${raceIndex + 1}`,
      courseId: course.course,
      raceDistance: course.distance,
      raceType: 'Champions Meeting',
      randomSeed: raceIndex + 1,
      track: { condition: 'Firm', weather: 'Sunny', season: 'Spring' },
      runners,
      frames,
      events
    };
  });
}

const DEMO_TT_SLOTS = [
  { round: 1, distanceType: 1, distance: 1200, surface: 'Turf' as const, courseId: 10501 },
  { round: 2, distanceType: 2, distance: 1600, surface: 'Turf' as const, courseId: 10602 },
  { round: 3, distanceType: 3, distance: 2000, surface: 'Turf' as const, courseId: 10604 },
  { round: 4, distanceType: 4, distance: 3000, surface: 'Turf' as const, courseId: 10811 },
  { round: 5, distanceType: 5, distance: 1600, surface: 'Dirt' as const, courseId: 10612 }
] as const;

const DEMO_TT_BENCH = [
  [101401, 'El Condor Pasa'],
  [101501, 'T.M. Opera O'],
  [102701, 'Mejiro Ryan']
] as const;

export function makeDemoTeamTrials(days = 6, matchesPerDay = 2): ParsedRaceCapture[] {
  let seed = 20261209;
  const nextRand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const captures: ParsedRaceCapture[] = [];
  const totalMatches = days * matchesPerDay;
  const carriedSkills = [200001, 200002, 200003, 200004, 200005, 200006, 200007, 100101];
  const opponents = [
    'Haru Club',
    'Tracen Ace',
    'Spica Squad',
    'Rigil Racing',
    'Canopus Lab',
    'Tachyon Field'
  ];

  for (let matchIndex = 0; matchIndex < totalMatches; matchIndex += 1) {
    const dayIndex = Math.floor(matchIndex / matchesPerDay);
    const dayNum = String(4 + dayIndex).padStart(2, '0');
    const matchDate = `2026-12-${dayNum}`;
    const isAssumed = dayIndex === 0;
    const matchKey = isAssumed
      ? `legacy-replay-${matchIndex + 1}.json`
      : `TT-202612${dayNum}_${String(10 + (matchIndex % matchesPerDay) * 6).padStart(2, '0')}1500_000.json`;
    const opponent = opponents[matchIndex % opponents.length]!;

    for (const slot of DEMO_TT_SLOTS) {
      const slotIndex = slot.round - 1;
      const teamMembers: Array<{
        cardId: number;
        name: string;
        trainedId: number;
        slotIdx: number;
      }> = [];

      for (let pos = 0; pos < 3; pos += 1) {
        const rosterIdx = slotIndex * 3 + pos;
        let cardId: number = demoCharacters[rosterIdx]![0];
        let name: string = demoCharacters[rosterIdx]![1];
        let trainedId = 1000 + rosterIdx;

        if (dayIndex < 2 && pos === 2 && slotIndex < 3) {
          const bench = DEMO_TT_BENCH[slotIndex]!;
          cardId = bench[0];
          name = bench[1];
          trainedId = 2000 + slotIndex;
        } else if (dayIndex < 2 && slotIndex === 3 && pos === 0) {
          cardId = demoCharacters[3]![0];
          name = demoCharacters[3]![1];
          trainedId = 1003;
        }

        teamMembers.push({ cardId, name, trainedId, slotIdx: rosterIdx });
      }

      const won = nextRand() < 0.72;
      const duration = slot.distance / 17.5;
      const finishOrders = Array.from({ length: 12 }, (_, idx) => idx + 1);
      for (let i = finishOrders.length - 1; i > 0; i -= 1) {
        const j = Math.floor(nextRand() * (i + 1));
        [finishOrders[i], finishOrders[j]] = [finishOrders[j]!, finishOrders[i]!];
      }
      if (won && Math.min(finishOrders[0]!, finishOrders[1]!, finishOrders[2]!) > 2) {
        const winnerSlot = finishOrders.indexOf(1);
        const swap = finishOrders[0]!;
        finishOrders[0] = 1;
        finishOrders[winnerSlot] = swap;
      }

      const events: ParsedRaceCapture['events'] = [];
      let roundTeamTotal = 15000 + (won ? 10000 : 0);

      const runners = Array.from({ length: 12 }, (_, idx) => {
        const isPlayer = idx < 3;
        const member = isPlayer ? teamMembers[idx]! : undefined;
        const fallbackChar = demoCharacters[(idx + slotIndex * 2) % demoCharacters.length]!;
        const cardId = member?.cardId ?? fallbackChar[0];
        const name = member?.name ?? fallbackChar[1];
        const trainedCharaId = member?.trainedId ?? 5000 + idx;
        const finishOrder = finishOrders[idx]!;
        const finishTime = duration + (finishOrder - 1) * 0.14;
        const strongStarter = isPlayer && idx === 0;
        const startDelay = strongStarter
          ? nextRand() < 0.8
            ? 0.012
            : 0.045
          : nextRand() < 0.25
            ? 0.016
            : 0.055;
        const isStaminaCollapse = isPlayer && slotIndex === 3 && idx === 2 && matchIndex % 4 === 0;
        const isPartialSpurt =
          !isStaminaCollapse && isPlayer && slotIndex === 3 && idx === 1 && matchIndex % 3 === 0;
        const defeatReason = finishOrder === 1 ? 1 : isStaminaCollapse ? 6 : isPartialSpurt ? 8 : 2;

        const scores: TeamTrialScore[] = [];
        if (isPlayer) {
          const placeBase = Math.max(1200, (13 - finishOrder) * 1400);
          const oppBonus = Math.round(placeBase * 0.45);
          scores.push({
            rawScoreId: 59 + finishOrder,
            count: 1,
            score: placeBase + oppBonus,
            bonuses: [{ bonusId: 2, score: oppBonus }]
          });

          if (finishOrder === 1) {
            scores.push({
              rawScoreId: 14,
              count: 1,
              score: 2600,
              bonuses: [{ bonusId: 2, score: 800 }]
            });
          }

          events.push({ frameTime: 0, type: 3, params: [idx, 200007, -1] });

          const skillBias = 0.55 + dayIndex * 0.03 + (idx === 0 ? 0.14 : idx === 2 ? -0.1 : 0);
          let whiteCount = 0;
          let goldCount = 0;
          let uniqueFired = false;

          for (const skillId of [200001, 200002, 200005]) {
            if (nextRand() < skillBias) {
              whiteCount += 1;
              events.push({
                frameTime: duration * (0.2 + nextRand() * 0.65),
                type: 3,
                params: [idx, skillId, 15000]
              });
            }
          }
          for (const skillId of [200003, 200004, 200006]) {
            if (nextRand() < skillBias - 0.05) {
              goldCount += 1;
              events.push({
                frameTime: duration * (0.25 + nextRand() * 0.6),
                type: 3,
                params: [idx, skillId, 35000]
              });
            }
          }
          if (nextRand() < skillBias + 0.1) {
            uniqueFired = true;
            events.push({
              frameTime: duration * (0.65 + nextRand() * 0.25),
              type: 3,
              params: [idx, 100101, 45000]
            });
          }

          if (whiteCount > 0) {
            const total = whiteCount * 950;
            scores.push({
              rawScoreId: 57,
              count: whiteCount,
              score: total,
              bonuses: [{ bonusId: 2, score: Math.round(total * 0.35) }]
            });
          }
          if (goldCount > 0) {
            const total = goldCount * 2250;
            scores.push({
              rawScoreId: 56,
              count: goldCount,
              score: total,
              bonuses: [{ bonusId: 2, score: Math.round(total * 0.35) }]
            });
          }
          if (uniqueFired) {
            scores.push({
              rawScoreId: 40,
              count: 1,
              score: 3400,
              bonuses: [{ bonusId: 1, score: 600 }]
            });
          }
          if (startDelay <= 0.02) {
            scores.push({
              rawScoreId: 25,
              count: 1,
              score: 1650,
              bonuses: [{ bonusId: 2, score: 450 }]
            });
          }
          if (nextRand() < 0.45) {
            scores.push({
              rawScoreId: 58,
              count: 1,
              score: 900,
              bonuses: []
            });
          }

          roundTeamTotal += scores.reduce((sum, item) => sum + item.score, 0);
        }

        return {
          index: idx,
          cardId,
          trainedCharaId,
          ...(isPlayer ? { teamMemberId: idx + 1 } : {}),
          name,
          trainerName: isPlayer ? 'Demo Trainer' : opponent,
          isPlayer,
          stats: {
            speed: 1150 + (idx % 3) * 20,
            stamina: slotIndex === 3 ? 1020 : 820,
            power: 1080,
            guts: 650,
            wit: 1050
          },
          aptitudes: { surface: 8, distance: 8, style: 7 },
          skillIds: carriedSkills,
          teamTrialScores: isPlayer ? scores : undefined,
          raw: {
            team_id: isPlayer ? 1 : idx < 6 ? 2 : 0,
            ...(isPlayer ? { team_member_id: idx + 1 } : {}),
            viewer_id: isPlayer ? 100001 : idx < 6 ? 200001 : 0,
            trained_chara_id: trainedCharaId,
            rank_score: 21500 + (idx % 3) * 650,
            running_style: (idx % 4) + 1
          },
          result: {
            finishOrder,
            finishTime,
            finishDiffTime: finishTime - duration,
            startDelayTime: startDelay,
            lastSpurtStartDistance: isStaminaCollapse ? -1 : slot.distance * 0.67,
            runningStyle: (idx % 4) + 1,
            defeatReason
          }
        };
      });

      const frames = Array.from({ length: 41 }, (_, frameIdx) => ({
        time: (duration * frameIdx) / 40,
        horses: runners.map((r) => {
          const progress = Math.min(1, (duration * frameIdx) / 40 / r.result.finishTime);
          return {
            distance: slot.distance * progress,
            lanePosition: 350 + r.index * 320,
            speed: progress >= 1 ? 0 : 1950,
            hp: Math.max(0, 1200 * (1 - progress * 0.85)),
            temptationMode: 0,
            blockFrontHorseIndex: -1
          };
        })
      }));

      captures.push({
        source: 'api',
        fileName: `${matchKey} · Race ${slot.round}`,
        courseId: slot.courseId,
        raceDistance: slot.distance,
        raceType: TEAM_TRIALS_RACE_TYPE,
        randomSeed: matchIndex * 10 + slot.round,
        track: { condition: 'Firm', weather: 'Sunny', season: 'Spring' },
        runners,
        frames,
        events: events.sort((a, b) => a.frameTime - b.frameTime),
        teamTrial: {
          round: slot.round,
          distanceType: slot.distanceType,
          surface: slot.surface,
          teamTotalScore: roundTeamTotal,
          winType: won ? 1 : 2,
          supportCardBonus: 202,
          selfEvaluate: 140000,
          opponentEvaluate: 146000,
          teamScores: [],
          matchKey,
          matchDate,
          dateSource: isAssumed ? 'assumed' : 'capture',
          lastModified: Date.UTC(2026, 11, 4 + dayIndex, 12, 0, 0),
          opponent,
          scenarioDecoded: true,
          unmatchedTeam: false
        }
      });
    }
  }

  return captures;
}

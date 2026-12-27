import { describe, expect, it } from 'vitest';
import { careerYears, countdown, nextCareerGoal, timelineMarkers } from './career-progress';

describe('Career timeline', () => {
  it('uses the actual final turn for short and full careers', () => {
    expect(careerYears(12)).toMatchObject([{ label: 'Junior', start: 1, end: 12 }]);
    expect(careerYears(66).at(-1)).toMatchObject({ label: 'Senior', start: 49, end: 66 });
    expect(careerYears(78).at(-1)).toMatchObject({ label: 'Finals', start: 73, end: 78 });
  });

  it('keeps simultaneous races, fan targets and goal requirements on the same tick', () => {
    const { markers } = timelineMarkers(
      [
        { kind: 'scenario', isRace: true, turn: 48, label: 'WBC' },
        { kind: 'fans', isRace: false, turn: 48, label: '10k Fans' },
        { kind: 'goal', isRace: true, turn: 48, label: 'Arima Kinen', detail: 'Top 3' }
      ],
      78
    );

    expect(markers).toEqual([
      {
        turn: 48,
        isRace: true,
        kinds: ['scenario', 'fans', 'goal'],
        title: 'Turn 48, WBC, 10k Fans, Arima Kinen (Top 3)'
      }
    ]);
  });

  it('clips camp spans at the end of the run and keeps concerts out of the race countdown', () => {
    const { markers, spans } = timelineMarkers(
      [
        { kind: 'scenario', isRace: false, turn: 36, label: 'Concert' },
        { kind: 'summer', isRace: false, turn: 37, endTurn: 40, label: 'Classic summer' }
      ],
      39
    );

    expect(markers).toMatchObject([{ turn: 36, isRace: false }]);
    expect(spans).toMatchObject([{ start: 37, end: 39, kind: 'summer' }]);
  });

  it('orders races by race day and excludes turns outside a shortened career', () => {
    const { markers } = timelineMarkers(
      [
        { kind: 'reserved', isRace: true, turn: 0, label: 'Unknown' },
        { kind: 'finale', isRace: true, turn: 65, endTurn: 66, label: "Prix de l'Arc" },
        { kind: 'reserved', isRace: true, turn: 65, label: 'Reserved race' },
        { kind: 'finale', isRace: true, turn: 78, label: 'Finals' }
      ],
      66
    );

    expect(markers.map((marker) => marker.turn)).toEqual([65, 66]);
    expect(markers[1]?.title).toBe("Turn 66, Prix de l'Arc");
  });

  it('keeps the next required goal visible through an earlier camp and an optional race', () => {
    const milestones = [
      { kind: 'debut', isRace: true, turn: 12, label: 'Debut' },
      { kind: 'reserved', isRace: true, turn: 36, label: 'Takarazuka Kinen' },
      { kind: 'summer', isRace: false, turn: 37, endTurn: 40, label: 'Classic summer' },
      { kind: 'goal', isRace: true, turn: 46, label: 'Mile Championship' },
      { kind: 'fans', isRace: false, turn: 48, label: '10k Fans' }
    ] as const;

    expect(nextCareerGoal(milestones, 36)?.turn).toBe(46);
    expect(nextCareerGoal(milestones, 46)?.turn).toBe(46);
    expect(nextCareerGoal(milestones, 47)?.turn).toBe(48);
    expect(nextCareerGoal(milestones, 49)).toBeUndefined();
  });

  it('shows when a goal is due', () => {
    expect(countdown(0)).toBe('Now');
    expect(countdown(1)).toBe('Next turn');
    expect(countdown(10)).toBe('In 10 turns');
  });
});

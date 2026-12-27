import type { CareerTimelineMilestone } from './career-types';

const years = [
  { label: 'Junior', short: 'Jr', start: 1, end: 24 },
  { label: 'Classic', short: 'Cl', start: 25, end: 48 },
  { label: 'Senior', short: 'Sr', start: 49, end: 72 },
  { label: 'Finals', short: 'Finals', start: 73, end: 78 }
];

export function careerYears(maxTurns: number) {
  return years
    .filter((year) => year.start <= maxTurns)
    .map((year) => ({ ...year, end: Math.min(year.end, maxTurns) }));
}

type Milestone = Pick<
  CareerTimelineMilestone,
  'turn' | 'endTurn' | 'kind' | 'isRace' | 'label' | 'detail'
>;

export function nextCareerGoal(milestones: readonly Milestone[], current: number) {
  return milestones.find((item) => {
    if ((item.endTurn ?? item.turn) < current) return false;

    return (
      item.kind === 'debut' ||
      item.kind === 'goal' ||
      item.kind === 'fans' ||
      item.kind === 'finale'
    );
  });
}

export function countdown(turns: number) {
  if (turns <= 0) return 'Now';
  if (turns === 1) return 'Next turn';

  return `In ${turns} turns`;
}

export function milestoneName(item: Milestone) {
  return item.detail ? `${item.label} (${item.detail})` : item.label;
}

export function timelineMarkers(milestones: readonly Milestone[], maxTurns: number) {
  const byTurn = new Map<number, Milestone[]>();
  const spans = [];

  for (const item of milestones) {
    if (item.turn < 1 || item.turn > maxTurns) continue;

    if (!item.isRace && item.endTurn !== undefined && item.endTurn > item.turn) {
      const end = Math.min(item.endTurn, maxTurns);
      spans.push({
        start: item.turn,
        end,
        kind: item.kind,
        title: `Turns ${item.turn}-${end}, ${item.label}`
      });
      continue;
    }

    const turn = item.endTurn ?? item.turn;
    if (turn > maxTurns) continue;

    const events = byTurn.get(turn) ?? [];
    events.push(item);
    byTurn.set(turn, events);
  }

  const markers = Array.from(byTurn, ([turn, events]) => ({
    turn,
    isRace: events.some((item) => item.isRace),
    kinds: [...new Set(events.map((item) => item.kind))],
    title: [`Turn ${turn}`, ...events.map(milestoneName)].join(', ')
  })).sort((a, b) => a.turn - b.turn);

  return { markers, spans };
}

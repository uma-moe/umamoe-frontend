import { decodeFactor } from '@/lib/game-data/factors/factors';
import type { InheritanceEvent } from './inheritance/activations';
import { hintLabel } from '../training-analysis';
import { signed } from '../logs/compare';
import { scenarioNotes } from './scenario/grandmasters';
import type { CareerStep } from './turns';

export interface EventFilters {
  query: string;
  type: string;
  year: string;
}

interface EventLabels {
  inheritance?: InheritanceEvent[];
  conditionName: (id: number) => string;
  skillName: (id: number) => string;
  cardName: (id: number) => string;
}

export function eventLog(
  steps: CareerStep[],
  { conditionName, skillName, cardName, inheritance }: EventLabels
) {
  return steps.map((step, index) => {
    const { row, action, risk, failure, chosen } = step;
    const groups = new Map<string, Map<string, number>>();

    function add(kind: string, text: string) {
      const counts = groups.get(kind) ?? new Map<string, number>();
      counts.set(text, (counts.get(text) ?? 0) + 1);
      groups.set(kind, counts);
    }

    const notes = chosen?.partners.flatMap((p) => (p.cardId ? [cardName(p.cardId)] : [])) ?? [];

    if (row.inferred) notes.unshift('Inferred');
    if (risk !== null && risk > 0) notes.push(risk + '% risk');
    if (failure) notes.push(row.outcome === null ? 'Likely failed' : 'Failed');

    const actionText = [action, ...notes].join(' / ');
    const actionNotes = notes.join(' / ');

    for (const note of scenarioNotes(step)) add('Scenario', note);

    const taken: string[] = [];
    const offered: string[] = [];
    for (const f of row.offeredFacilities) {
      for (const partner of f.partners) {
        if (!partner.cardId) continue;
        const name = cardName(partner.cardId);
        if (partner.isRainbow) {
          const group = f.isChosen ? taken : offered;
          group.push(name);
        }

        if (partner.hasHint) add('Hint offered', f.isChosen ? name + ' / taken' : name);
      }
    }

    const friendships = [];
    if (taken.length) friendships.push('Taken ' + taken.join(', '));
    if (offered.length) friendships.push('Offered ' + offered.join(', '));
    if (friendships.length) add('Friendship', friendships.join(' / '));

    const inspiration = inheritance?.find((entry) => entry.turn === row.turn);
    if (inspiration?.complete && !inspiration.hits.length)
      add('Inheritance', 'No sparks activated');

    for (const hit of inspiration?.hits ?? []) {
      const spark = decodeFactor(hit.encodedId);
      add('Inheritance', spark.level + '★ ' + (spark.type < 0 ? 'Unknown spark' : spark.name));
    }

    for (const hint of row.hintsGained)
      add('Hint gained', [skillName(hint.skillId), hintLabel(hint)].join(' ').trim());
    for (const skill of step.skills) add('Skill', skillName(skill.skillId) + ' Lv' + skill.level);
    if (step.mood) add('Mood', signed(step.mood) + ' mood');
    if (step.fans) add('Fans', signed(step.fans) + ' fans');
    for (const id of step.added) add('Condition', 'Gained ' + conditionName(id));
    for (const id of step.removed) add('Condition', 'Removed ' + conditionName(id));
    if (row.isSummerCamp && !steps[index - 1]?.row.isSummerCamp)
      add('Calendar', 'Summer camp starts');

    const details = Array.from(groups, ([kind, counts]) => ({
      kind,
      text: Array.from(counts, ([text, count]) => (count === 1 ? text : count + ' × ' + text)).join(
        ', '
      )
    }));
    const search = [
      'T' + row.turn,
      row.calendarLabel,
      actionText,
      ...details.map((item) => item.kind + ' ' + item.text)
    ]
      .join(' ')
      .toLowerCase();

    return { step, actionText, actionNotes, details, search };
  });
}

export function filterEvents(turns: ReturnType<typeof eventLog>, filters: EventFilters) {
  const search = filters.query.trim().toLowerCase();
  return turns.filter(({ step, details, search: text }) => {
    if (filters.year && filters.year !== step.row.phase) return false;
    if (search && !text.includes(search)) return false;
    if (filters.type === 'Race') return step.row.action === 'race';
    if (filters.type === 'Failed training') return step.failure === true;

    return !filters.type || details.some((event) => event.kind === filters.type);
  });
}

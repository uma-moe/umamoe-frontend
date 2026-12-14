import { hintLabel } from '../training-analysis';
import { signed } from '../logs/compare';
import { scenarioNotes } from './scenario/grandmasters';
import type { CareerStep } from './turns';
interface EventLabels {
  conditionName: (id: number) => string;
  skillName: (id: number) => string;
  cardName: (id: number) => string;
}
export function eventLog(steps: CareerStep[], { conditionName, skillName, cardName }: EventLabels) {
  return steps.flatMap((step, index) => {
    const { row, action, risk, failure, chosen } = step;
    const items: { kind: string; text: string }[] = [];
    const add = (kind: string, text: string) => items.push({ kind, text });
    const partners = chosen?.partners.flatMap((p) => (p.cardId ? [cardName(p.cardId)] : [])) ?? [];
    const notes = [action + (row.inferred ? ' (inferred)' : ''), ...partners];
    if (risk !== null) notes.push(risk + '% risk');
    if (failure) notes.push(row.outcome === null ? 'Likely failed' : 'Failed');
    add('Action', notes.join(' / '));
    for (const note of scenarioNotes(step)) add('Scenario', note);
    for (const f of row.offeredFacilities) {
      for (const partner of f.partners) {
        if (!partner.cardId) continue;
        const name = cardName(partner.cardId);
        const result = f.isChosen ? 'taken' : 'offered';
        if (partner.isRainbow) add('Friendship', name + ' / ' + result);
        if (partner.hasHint) add('Hint offered', name + ' / ' + result);
      }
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
    return items.map((item) => ({
      ...item,
      step,
      search: (
        'T' +
        row.turn +
        ' ' +
        row.calendarLabel +
        ' ' +
        item.kind +
        ' ' +
        item.text
      ).toLowerCase()
    }));
  });
}

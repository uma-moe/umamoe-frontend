import type { HudWidget, WidgetId } from './widget';

export function energyWidget(id: WidgetId): HudWidget {
  return {
    id,
    name: 'Energy gauge',
    visible: true,
    source: `function render(data: WidgetData): string {
  const { energy, maxEnergy } = data
  return \`
    <div>Energy <b>\${energy} / \${maxEnergy}</b></div>
    <progress value="\${energy}" max="\${maxEnergy}"></progress>
  \`
}`,
    css: `body {
  display: grid;
  align-content: center;
  gap: 6px;
  padding: 8px 12px;
  font-size: clamp(12px, 6vw, 22px);
}

div {
  display: flex;
  justify-content: space-between;
  color: var(--muted);
}

b { color: var(--accent); }

progress {
  width: 100%;
  accent-color: var(--accent);
}`
  };
}

const readingStyle = `body {
  display: grid;
  align-content: center;
  padding: 6px 10px;
  color: var(--muted);
  font-size: clamp(12px, 5vw, 18px);
}

b {
  color: var(--accent);
  font-size: clamp(16px, 8vw, 28px);
  line-height: 1.15;
}`;

type Example = Pick<HudWidget, 'name' | 'source' | 'css'>;

export const widgetExamples: Example[] = [
  energyWidget('widget1'),
  {
    name: 'Turns left',
    css: readingStyle,
    source: `function render(data: WidgetData): string {
  const remaining = Math.max(0, data.maxTurns - data.turn)
  return '<b>' + remaining + ' left</b><div>Turn ' + data.turn + ' / ' + data.maxTurns + '</div>'
}`
  },
  {
    name: 'Training focus',
    css: readingStyle,
    source: `function render(data: WidgetData): string {
  const index = data.previewFacility ?? data.hoveredFacility ?? data.selectedFacility
  const offer = data.facilities.find(item => item.facilityIndex === index)
    ?? data.facilities.find(item => item.isRecommended)
  if (!offer) return 'No training selected'

  const stat = offer.statKey.toUpperCase()
  return '<b>' + stat + ' +' + offer.totalGain + '</b><div>+' + offer.skillPointGain + ' SP, ' + offer.failRate + '% fail</div>'
}`
  },
  {
    name: 'Support bonds',
    css:
      readingStyle +
      `

div {
  display: flex;
  justify-content: space-between;
  gap: 2px;
}`,
    source: `function render(data: WidgetData): string {
  const cards = data.deck.filter(card => !card.isSpecialNpc)
  if (!cards.length) return 'No support cards'

  const values = cards.map(card => '<b>' + card.bond + '</b>')
  return 'Bond by slot<div>' + values.join('') + '</div>'
}`
  },
  {
    name: 'Skill budget',
    css: readingStyle,
    source: `function render(data: WidgetData): string {
  const points = data.skillPoints
  const hints = data.hints.filter(hint => hint.hintLevel > 0)
  return '<b>' + points + ' SP</b><div>' + hints.length + ' hints, ' + data.skills.length + ' learned</div>'
}`
  }
];

export function newWidget(widgets: HudWidget[], id: WidgetId, example: Example): HudWidget {
  let name = example.name;
  let index = 2;
  while (widgets.some((widget) => widget.name.toLowerCase() === name.toLowerCase())) {
    name = example.name + ' ' + index++;
  }

  return { ...example, name, id, visible: true };
}

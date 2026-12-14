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

export const WIDGET_IDS = [
  'widget1',
  'widget2',
  'widget3',
  'widget4',
  'widget5',
  'widget6',
  'widget7',
  'widget8',
  'widget9',
  'widget10',
  'widget11',
  'widget12'
] as const;
export type WidgetId = (typeof WIDGET_IDS)[number];
export const MAX_WIDGET_SOURCE = 16384;
export const MAX_WIDGET_CSS = 8192;
export const MAX_WIDGET_HTML = 32_768;
export const MAX_WIDGET_ERROR = 256;
export const MAX_WIDGET_NAME = 40;

export interface HudWidget {
  id: WidgetId;
  name: string;
  source: string;
  css: string;
  visible: boolean;
}

export function isWidgetId(value: unknown): value is WidgetId {
  return WIDGET_IDS.some((id) => id === value);
}

function readWidget(value: unknown): HudWidget | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  if (!('id' in value) || !isWidgetId(value.id)) return null;
  if (!('name' in value) || typeof value.name !== 'string') return null;
  if (!('source' in value) || typeof value.source !== 'string') return null;
  if (!('css' in value) || typeof value.css !== 'string') return null;
  if (!('visible' in value) || typeof value.visible !== 'boolean') return null;

  const { id, source, css, visible } = value;
  const name = value.name.trim();
  if (!name || name.length > MAX_WIDGET_NAME) return null;
  if (!source.trim() || source.length > MAX_WIDGET_SOURCE || css.length > MAX_WIDGET_CSS)
    return null;

  return { id, name, source, css, visible };
}

export function readWidgets(value: unknown): HudWidget[] {
  if (!Array.isArray(value)) return [];

  const widgets: HudWidget[] = [];
  for (const candidate of value.slice(0, WIDGET_IDS.length)) {
    const widget = readWidget(candidate);
    if (!widget || widgets.some(({ id }) => id === widget.id)) continue;

    widgets.push(widget);
  }

  return widgets;
}

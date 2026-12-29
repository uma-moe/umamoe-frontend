import {
  availableLayoutName,
  captureLayout,
  MAX_PRESETS,
  readTrainingDisplay,
  updateWidgets,
  type TrainingDisplay
} from './training-display';
import type { TrainingGrid } from './training-grid';
import { WIDGET_IDS, type HudWidget, type WidgetId } from '../widgets/widget';

const CODE_KIND = 'hud-layout';
const CODE_VERSION = 1;
export const MAX_CODE_LENGTH = 200_000;
const MAX_JSON_BYTES = 1_000_000;

export class LayoutCodeError extends Error {}

function streamOf(
  content: string | Uint8Array<ArrayBuffer>
): ReadableStream<Uint8Array<ArrayBuffer>> {
  const { body } = new Response(content);
  if (!body) throw new LayoutCodeError('This browser cannot read layout codes.');

  return body;
}

async function readLimited(stream: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();

    bytes += value.byteLength;
    if (bytes > MAX_JSON_BYTES) {
      await reader.cancel();
      throw new LayoutCodeError('This layout code is too large.');
    }

    text += decoder.decode(value, { stream: true });
  }
}

/** The active layout and the widgets it shows, as base64 of gzipped JSON like a build code. */
export async function encodeLayout(display: TrainingDisplay): Promise<string> {
  const { name, settings } = captureLayout(display.active, display);
  const widgets = display.widgets.filter((widget) => widget.visible);
  const json = JSON.stringify({ kind: CODE_KIND, version: CODE_VERSION, name, settings, widgets });
  const stream = streamOf(json).pipeThrough(new CompressionStream('gzip'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());

  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);

  return btoa(binary);
}

interface SharedLayout {
  name: string;
  display: TrainingDisplay;
}

export async function decodeLayout(code: string): Promise<SharedLayout> {
  const compact = code.replace(/\s+/g, '');
  if (!compact) throw new LayoutCodeError('Paste a layout code first.');
  if (compact.length > MAX_CODE_LENGTH) {
    throw new LayoutCodeError('This layout code is too large.');
  }

  let value: unknown;
  try {
    const bytes = Uint8Array.from(atob(compact), (char) => char.charCodeAt(0));
    const stream = streamOf(bytes).pipeThrough(new DecompressionStream('gzip'));
    value = JSON.parse(await readLimited(stream));
  } catch (reason: unknown) {
    if (reason instanceof LayoutCodeError) throw reason;

    throw new LayoutCodeError('This is not a layout code. Copy the whole code and try again.');
  }

  if (typeof value !== 'object' || value === null || !('kind' in value)) {
    throw new LayoutCodeError('This code is not a HUD layout.');
  }
  if (value.kind !== CODE_KIND) throw new LayoutCodeError('This code is not a HUD layout.');
  if (!('version' in value) || value.version !== CODE_VERSION) {
    throw new LayoutCodeError('This layout comes from a newer version. Reload the page first.');
  }

  const name = 'name' in value && typeof value.name === 'string' ? value.name : 'Shared layout';
  const settings = 'settings' in value && typeof value.settings === 'object' ? value.settings : {};
  const widgets = 'widgets' in value ? value.widgets : [];

  return { name, display: readTrainingDisplay({ ...settings, widgets }) };
}

function renameWidgets(grid: TrainingGrid | undefined, ids: Map<WidgetId, WidgetId>) {
  if (!grid) return grid;

  const result = { ...grid };
  for (const id of WIDGET_IDS) delete result[id];
  for (const [from, to] of ids) {
    const rect = grid[from];
    if (rect) result[to] = rect;
  }

  return result;
}

export interface ImportedLayout {
  display: TrainingDisplay;
  /** Widgets left out because every widget slot is taken. */
  skipped: string[];
}

/** Adds a shared layout beside the player's own and switches to it. */
export function importLayout(display: TrainingDisplay, shared: SharedLayout): ImportedLayout {
  if (display.presets.length >= MAX_PRESETS) {
    throw new LayoutCodeError('All layout slots are in use. Delete a layout first.');
  }

  const ids = new Map<WidgetId, WidgetId>();
  const skipped: string[] = [];
  const widgets: HudWidget[] = display.widgets.map((widget) => ({ ...widget, visible: false }));

  for (const incoming of shared.display.widgets) {
    const same = widgets.find(
      (widget) => widget.source === incoming.source && widget.css === incoming.css
    );
    if (same && !same.visible) {
      same.visible = true;
      ids.set(incoming.id, same.id);
      continue;
    }

    const free = WIDGET_IDS.find((id) => !widgets.some((widget) => widget.id === id));
    if (!free) {
      skipped.push(incoming.name);
      continue;
    }

    widgets.push({ ...incoming, id: free, visible: true });
    ids.set(incoming.id, free);
  }

  const { grids, ...settings } = shared.display;
  const next = {
    ...settings,
    grids: { wide: renameWidgets(grids.wide, ids), tall: renameWidgets(grids.tall, ids) },
    active: availableLayoutName(display, shared.name),
    presets: [...display.presets, captureLayout(display.active, display)]
  };

  return { display: updateWidgets(next, widgets), skipped };
}

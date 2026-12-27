import { MAX_WIDGET_ERROR, MAX_WIDGET_HTML, MAX_WIDGET_SOURCE } from '../widget';

export type WidgetRequest = { source: string; dataJson: string };
export type WidgetResult = { ok: true; html: string } | { ok: false; error: string };
export type WidgetReply = WidgetResult | { stopped: string };

const STARTUP_MS = 15_000;
const RESPONSE_MS = 1_000;

function isWidgetReply(value: unknown): value is WidgetReply {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if ('stopped' in value) {
    return typeof value.stopped === 'string' && value.stopped.length <= MAX_WIDGET_ERROR;
  }

  if (!('ok' in value)) return false;
  if (value.ok === true) {
    return (
      'html' in value && typeof value.html === 'string' && value.html.length <= MAX_WIDGET_HTML
    );
  }

  return (
    value.ok === false &&
    'error' in value &&
    typeof value.error === 'string' &&
    value.error.length <= MAX_WIDGET_ERROR
  );
}

export class WidgetRunner {
  #worker: Worker | null = null;
  #pending: WidgetRequest | null = null;
  #running: string | null = null;
  #paused: string | null = null;
  #ready = false;
  #destroyed = false;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #onresult: (result: WidgetResult) => void;

  constructor(onresult: (result: WidgetResult) => void) {
    this.#onresult = onresult;
  }

  update(source: string, dataJson: string) {
    if (this.#destroyed || this.#paused === source) return;

    this.#paused = null;
    if (source.length > MAX_WIDGET_SOURCE || dataJson.length > 1024 * 1024) {
      this.#stop();
      this.#onresult({ ok: false, error: 'Widget code or turn data is too large.' });
      return;
    }

    if (this.#running !== null && this.#running !== source) this.#stop();

    // Keep only the latest turn while the worker is loading or busy.
    this.#pending = { source, dataJson };
    if (!this.#worker) this.#start();
    else this.#sendPending();
  }

  destroy() {
    this.#destroyed = true;
    this.#stop();
  }

  #start() {
    try {
      const worker = new Worker(new URL('./widget-worker.ts', import.meta.url), { type: 'module' });
      this.#worker = worker;
      this.#timer = setTimeout(
        () => this.#fail('Widget runtime took too long to load.'),
        STARTUP_MS
      );
      worker.onmessage = ({ data }: MessageEvent<unknown>) => {
        if (worker !== this.#worker) return;

        clearTimeout(this.#timer);
        if (data === 'ready' && !this.#ready) {
          this.#ready = true;
        } else if (!isWidgetReply(data)) {
          this.#fail('Invalid widget response.');
          return;
        } else if ('stopped' in data) {
          this.#fail(data.stopped);
          return;
        } else if (this.#running === null) {
          this.#fail('Unexpected widget response.');
          return;
        } else {
          this.#running = null;
          if (!this.#pending) this.#onresult(data);
        }

        this.#sendPending();
      };
      worker.onerror = worker.onmessageerror = () => {
        if (worker === this.#worker) this.#fail('Widget stopped. Edit the code to restart it.');
      };
    } catch {
      this.#fail('Could not start the widget runtime.');
    }
  }

  #sendPending() {
    if (!this.#worker || !this.#ready || this.#running !== null || !this.#pending) return;

    this.#running = this.#pending.source;
    this.#timer = setTimeout(
      () => this.#fail('Widget took too long. Edit the code to restart it.'),
      RESPONSE_MS
    );
    this.#worker.postMessage(this.#pending);
    this.#pending = null;
  }

  #fail(error: string) {
    this.#paused = this.#running ?? this.#pending?.source ?? null;
    this.#stop();
    this.#onresult({ ok: false, error });
  }

  #stop() {
    clearTimeout(this.#timer);
    this.#worker?.terminate();
    this.#worker = null;
    this.#running = null;
    this.#pending = null;
    this.#ready = false;
  }
}

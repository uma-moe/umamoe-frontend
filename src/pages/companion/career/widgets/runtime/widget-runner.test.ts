import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_WIDGET_SOURCE } from '../widget';
import { WidgetRunner } from './widget-runner';

class TestWorker {
  static instances: TestWorker[] = [];
  postMessage = vi.fn();
  terminate = vi.fn();
  onmessage?: (message: { data: unknown }) => void;
  onerror?: () => void;

  constructor() {
    TestWorker.instances.push(this);
  }

  static latest() {
    const worker = TestWorker.instances.at(-1);
    if (!worker) throw new Error('Expected a worker');

    return worker;
  }
}

describe('widget updates', () => {
  const onresult = vi.fn();
  let runner: WidgetRunner;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('Worker', TestWorker);
    runner = new WidgetRunner(onresult);
  });

  afterEach(() => {
    runner.destroy();
    TestWorker.instances.length = 0;
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('displays the latest update without queuing intermediate turns', () => {
    runner.update('code', '1');
    const worker = TestWorker.latest();
    runner.update('code', '2');
    worker.onmessage?.({ data: 'ready' });
    runner.update('code', '3');
    runner.update('code', '4');

    expect(worker.postMessage).toHaveBeenCalledExactlyOnceWith({ source: 'code', dataJson: '2' });
    worker.onmessage?.({ data: { ok: true, html: 'old' } });
    expect(onresult).not.toHaveBeenCalled();
    expect(worker.postMessage).toHaveBeenLastCalledWith({ source: 'code', dataJson: '4' });

    worker.onmessage?.({ data: { ok: true, html: 'current' } });
    expect(onresult).toHaveBeenCalledExactlyOnceWith({ ok: true, html: 'current' });
  });

  it('ignores a stale reply after replacing the running script', () => {
    runner.update('old', '{}');
    const old = TestWorker.latest();
    old.onmessage?.({ data: 'ready' });

    runner.update('new', '{}');
    const current = TestWorker.latest();
    old.onmessage?.({ data: { ok: true, html: 'late' } });
    old.onerror?.();
    current.onmessage?.({ data: 'ready' });

    expect(old.terminate).toHaveBeenCalledOnce();
    expect(onresult).not.toHaveBeenCalled();
    expect(current.postMessage).toHaveBeenCalledExactlyOnceWith({ source: 'new', dataJson: '{}' });
  });

  it('terminates stalled workers and only restarts after a code change', () => {
    runner.update('loop', '1');
    const first = TestWorker.latest();
    first.onmessage?.({ data: 'ready' });
    runner.update('loop', '2');

    vi.runAllTimers();
    runner.update('loop', '3');

    expect(first.terminate).toHaveBeenCalledOnce();
    expect(onresult).toHaveBeenCalledExactlyOnceWith({
      ok: false,
      error: expect.stringContaining('too long')
    });
    expect(TestWorker.instances).toHaveLength(1);

    runner.update('fixed', '4');
    expect(TestWorker.instances).toHaveLength(2);
  });

  it('pauses interrupted scripts but recovers from data-dependent errors', () => {
    runner.update('code', '1');
    const worker = TestWorker.latest();
    worker.onmessage?.({ data: 'ready' });
    worker.onmessage?.({ data: { ok: false, error: 'Missing event' } });

    runner.update('code', '2');
    expect(worker.postMessage).toHaveBeenCalledTimes(2);

    worker.onmessage?.({ data: { stopped: 'Timeout' } });
    runner.update('code', '3');

    expect(onresult).toHaveBeenLastCalledWith({ ok: false, error: 'Timeout' });
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(TestWorker.instances).toHaveLength(1);
  });

  it('stops stalled downloads', () => {
    runner.update('script', '{}');
    const worker = TestWorker.latest();

    vi.runAllTimers();

    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(onresult).toHaveBeenCalledExactlyOnceWith({
      ok: false,
      error: expect.stringContaining('load')
    });
  });

  it.each([null, 'ready', { ok: true, html: 5 }, { ok: true, html: 'a'.repeat(32769) }])(
    'pauses the widget on an invalid reply (%#)',
    (data) => {
      runner.update('code', '{}');
      const worker = TestWorker.latest();
      worker.onmessage?.({ data: 'ready' });

      worker.onmessage?.({ data });
      runner.update('code', 'next');

      expect(worker.terminate).toHaveBeenCalledOnce();
      expect(onresult).toHaveBeenCalledExactlyOnceWith({
        ok: false,
        error: 'Invalid widget response.'
      });
      expect(TestWorker.instances).toHaveLength(1);
    }
  );

  it('rejects oversized source before launching the worker', () => {
    runner.update('x'.repeat(MAX_WIDGET_SOURCE + 1), '{}');

    expect(TestWorker.instances).toHaveLength(0);
    expect(onresult).toHaveBeenCalledWith({ ok: false, error: expect.any(String) });
  });

  it('cancels pending work on disposal', () => {
    runner.update('script', '{}');
    const worker = TestWorker.latest();

    runner.destroy();
    worker.onmessage?.({ data: 'ready' });
    vi.runAllTimers();
    runner.update('new', '{}');

    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(worker.postMessage).not.toHaveBeenCalled();
    expect(onresult).not.toHaveBeenCalled();
    expect(TestWorker.instances).toHaveLength(1);
  });
});

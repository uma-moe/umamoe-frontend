// @vitest-environment node
import release from '@jitl/quickjs-wasmfile-release-sync';
import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core';
import { beforeAll, describe, expect, it } from 'vitest';
import { createWidgetRenderer } from './widget-engine';

describe('isolated widget execution', () => {
  let render: ReturnType<typeof createWidgetRenderer>;

  beforeAll(async () => {
    const engine = await newQuickJSWASMModuleFromVariant(release);
    render = createWidgetRenderer(engine);
  });

  it('executes typed render functions with a new snapshot on each turn', () => {
    const source = `
      function render(data: WidgetData): string {
        const stats: number[] = [data.stats.speed, data.stats.power]
        return stats.map(value => '<b>' + value + '</b>').join('')
      }`;
    const first = render({ source, dataJson: '{"stats":{"speed":10,"power":20}}' });
    const next = render({ source, dataJson: '{"stats":{"speed":12,"power":20}}' });

    expect(first).toEqual({ ok: true, html: '<b>10</b><b>20</b>' });
    expect(next).toEqual({ ok: true, html: '<b>12</b><b>20</b>' });
  });

  it('keeps JSON fields as data even when they contain code or unusual property names', () => {
    const message = '")\nthrow new Error("should not run")//';
    const dataJson = JSON.stringify({ message, ['__proto__']: { inherited: 'unexpected' } });
    const source = 'const render = (data: WidgetData) => data.inherited ?? data.message';

    expect(render({ source, dataJson })).toEqual({ ok: true, html: message });
  });

  it('exposes no browser, worker, storage, network or module bindings', () => {
    const source = `
      function render() {
        const names = ['window','parent','top','document','sessionStorage','localStorage',
          'indexedDB','caches','fetch','WebSocket','XMLHttpRequest','importScripts',
          'Worker','postMessage','process','require','module','WebAssembly'];
        const root = Function('return globalThis')()
        return names.filter(name => name in root).join(',')
      }`;

    expect(render({ source, dataJson: '{}' })).toEqual({ ok: true, html: '' });
  });

  it('rejects module imports', () => {
    const source = 'import fs from "node:fs"\nfunction render() { return typeof fs }';

    expect(render({ source, dataJson: '{}' })).toMatchObject({ ok: false });
  });

  it('discards global state between calls', () => {
    const source =
      'function render() { globalThis.calls ??= 0; return String(++globalThis.calls) }';
    const first = render({ source, dataJson: '{}' });
    const next = render({ source, dataJson: '{}' });

    expect(first).toEqual({ ok: true, html: '1' });
    expect(next).toEqual(first);
  });

  it('recovers after a missing event causes an exception', () => {
    const source = 'const render = (data: WidgetData) => data.event.title';
    const missing = render({ source, dataJson: '{}' });
    const available = render({ source, dataJson: '{"event":{"title":"Training"}}' });

    expect(missing).toMatchObject({ ok: false });
    expect(available).toEqual({ ok: true, html: 'Training' });
  });

  it.each([
    'function render(',
    'function render(){return 42}',
    'async function render(){return "later"}',
    'function render(){return "x".repeat(32769)}',
    'function render(){return new ArrayBuffer(16 * 1024 * 1024).byteLength.toString()}',
    'function render(){return render()}'
  ])('fails safely for %s', (source) => {
    expect(render({ source, dataJson: '{}' })).toMatchObject({
      ok: false,
      error: expect.any(String)
    });
  });

  it('interrupts runaway scripts', () => {
    const source = 'function render(){while(true) {}}';

    expect(render({ source, dataJson: '{}' })).toEqual({
      stopped: expect.stringContaining('too long')
    });
  });
});

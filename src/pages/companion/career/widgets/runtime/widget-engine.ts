import type { QuickJSWASMModule, QuickJSContext } from 'quickjs-emscripten-core';
import { transform } from 'sucrase';
import { MAX_WIDGET_ERROR, MAX_WIDGET_HTML } from '../widget';
import type { WidgetReply, WidgetRequest, WidgetResult } from './widget-runner';

const EXECUTION_MS = 80;

function readOutput(context: QuickJSContext, script: string): WidgetResult {
  const result = context.evalCode(script, 'widget.ts', { type: 'global', strict: true });

  try {
    if (result.error) {
      const error = context.getString(result.error).slice(0, MAX_WIDGET_ERROR);
      return { ok: false, error: error || 'Could not run the widget.' };
    }

    if (context.typeof(result.value) !== 'string') {
      return { ok: false, error: 'render(data) must return a string.' };
    }

    const html = context.getString(result.value);
    if (html.length > MAX_WIDGET_HTML) {
      return { ok: false, error: 'Keep the rendered HTML under 32,768 characters.' };
    }

    return { ok: true, html };
  } finally {
    result.dispose();
  }
}

export function createWidgetRenderer(engine: QuickJSWASMModule) {
  let compiled: { source: string; code: string } | undefined;

  return ({ source, dataJson }: WidgetRequest): WidgetReply => {
    if (compiled?.source !== source) {
      try {
        const { code } = transform(source, {
          transforms: ['typescript'],
          disableESTransforms: true,
          keepUnusedImports: true
        });
        compiled = { source, code };
      } catch (reason) {
        const error = reason instanceof Error ? reason.message : 'Invalid TypeScript.';
        return { ok: false, error: error.slice(0, MAX_WIDGET_ERROR) };
      }
    }

    // Every snapshot gets a fresh VM with no module loader or host bindings.
    const context = engine.newContext();
    try {
      context.runtime.setMemoryLimit(8 * 1024 * 1024);
      context.runtime.setMaxStackSize(256 * 1024);
      const deadline = performance.now() + EXECUTION_MS;
      context.runtime.setInterruptHandler(() => performance.now() >= deadline);

      const output = readOutput(
        context,
        `${compiled.code}\n;render(JSON.parse(${JSON.stringify(dataJson)}))`
      );
      if (performance.now() >= deadline) {
        return { stopped: 'Widget took too long. Edit the code to restart it.' };
      }

      return output;
    } finally {
      context.dispose();
    }
  };
}

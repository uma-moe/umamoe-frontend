import loadModule from '@jitl/quickjs-wasmfile-release-sync/emscripten-module';
import { QuickJSFFI } from '@jitl/quickjs-wasmfile-release-sync/ffi';
import wasmUrl from '@jitl/quickjs-wasmfile-release-sync/wasm?url';
import { QuickJSWASMModule } from 'quickjs-emscripten-core';
import { createWidgetRenderer } from './widget-engine';
import type { WidgetRequest } from './widget-runner';

async function start() {
  // The default QuickJS factory uses dynamic imports that cannot ship in a single worker bundle.
  const module = await loadModule({ locateFile: () => wasmUrl });
  module.type = 'sync';
  const engine = new QuickJSWASMModule(module, new QuickJSFFI(module));
  const render = createWidgetRenderer(engine);

  self.onmessage = ({ data }: MessageEvent<WidgetRequest>) => {
    try {
      self.postMessage(render(data));
    } catch {
      self.postMessage({ stopped: 'Widget stopped. Edit the code to restart it.' });
    }
  };
  self.postMessage('ready');
}

start().catch(() => {
  self.postMessage({ stopped: 'Could not load the widget runtime. Reload the page to retry.' });
});

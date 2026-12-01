// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { compile, preprocess } from 'svelte/compiler';
import { describe, expect, it } from 'vitest';

describe('CompanionPage client compilation and route-scoped lifecycle', () => {
  it('compiles cleanly for browser DOM without warnings and binds bridge activation to onMount', async () => {
    const filename = path.resolve('src/pages/companion/CompanionPage.svelte');
    const source = readFileSync(filename, 'utf8');
    const preprocessed = await preprocess(source, vitePreprocess(), { filename });
    const compiled = compile(preprocessed.code, { filename, generate: 'client' });

    expect(compiled.warnings).toEqual([]);
    expect(source).toContain('onMount(');
    expect(source).toContain('session.activate(');
    expect(source).toContain('session.stop()');
  });
});

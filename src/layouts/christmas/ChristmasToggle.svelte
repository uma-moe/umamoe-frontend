<script
  module
  lang="ts"
>
  import {
    christmasTheme,
    initializeChristmasTheme,
    toggleChristmasTheme
  } from '@/stores/christmas';

  // The theme's only styles ship with the decorations, so it can wait for this module instead of the app start.
  initializeChristmasTheme();
</script>

<script lang="ts">
  import IconButton from '@/components/controls/IconButton.svelte';
  import type { ShellDecorationTargets } from './decorate-shell';

  interface Props {
    shellTargets: () => ShellDecorationTargets;
  }

  let { shellTargets }: Props = $props();

  // The decorations load only once the theme is on, so a visitor who never enables it never downloads them.
  const loadDecorations = () => import('./index');

  function toggle(event: MouseEvent): void {
    const button = event.currentTarget as HTMLElement;
    toggleChristmasTheme();
    if (!$christmasTheme) return;

    void loadDecorations()
      .then(({ triggerBurstFromElement }) => {
        requestAnimationFrame(() => triggerBurstFromElement(button, 22));
      })
      .catch(() => {});
  }

  $effect(() => {
    if (!$christmasTheme) return;

    let active = true;
    let undecorate: (() => void) | undefined;
    void loadDecorations()
      .then(({ decorateShell }) => {
        if (active) undecorate = decorateShell(shellTargets());
      })
      .catch((error: unknown) => {
        console.warn('Christmas theme decorations could not be loaded.', error);
      });

    return () => {
      active = false;
      undecorate?.();
    };
  });
</script>

<IconButton
  icon="snowflake"
  label={$christmasTheme ? 'Disable Christmas theme' : 'Enable Christmas theme'}
  title={$christmasTheme ? 'Christmas theme: on' : 'Christmas theme: off'}
  selected={$christmasTheme}
  onclick={toggle}
/>

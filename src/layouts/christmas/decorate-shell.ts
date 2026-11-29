import { mount, unmount } from 'svelte';
import ChristmasAtmosphere from './ChristmasAtmosphere.svelte';
import ChristmasBuddy from './ChristmasBuddy.svelte';
import ChristmasLights from './ChristmasLights.svelte';

export interface ShellDecorationTargets {
  viewport: HTMLElement;
  header: HTMLElement;
  rail: HTMLElement;
  routeContent: HTMLElement;
}

/**
 * Mounts the decorations where the shell would render them: the atmosphere just before the viewport, the rest as
 * the last child of their container. Kept out of AppShell so none of it ships in the base shell.
 */
export function decorateShell(targets: ShellDecorationTargets): () => void {
  const viewportParent = targets.viewport.parentElement;
  const decorations = [
    ...(viewportParent
      ? [mount(ChristmasAtmosphere, { target: viewportParent, anchor: targets.viewport })]
      : []),
    mount(ChristmasLights, { target: targets.header }),
    mount(ChristmasBuddy, { target: targets.rail, props: { placement: 'rail' } }),
    mount(ChristmasBuddy, { target: targets.routeContent, props: { placement: 'footer' } })
  ];

  return () => {
    for (const decoration of decorations) void unmount(decoration);
  };
}

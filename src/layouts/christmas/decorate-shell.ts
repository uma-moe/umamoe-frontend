import { mount, unmount } from 'svelte';
import ChristmasAtmosphere from './ChristmasAtmosphere.svelte';
import ChristmasLights from './ChristmasLights.svelte';

export interface ShellDecorationTargets {
  viewport: HTMLElement;
  header?: HTMLElement;
  rail: HTMLElement;
  routeContent: HTMLElement;
}

export function decorateShell(targets: ShellDecorationTargets): () => void {
  const viewportParent = targets.viewport.parentElement;
  const decorations = [
    ...(viewportParent
      ? [
          mount(ChristmasAtmosphere, {
            target: viewportParent,
            anchor: targets.viewport,
            props: { capsHost: targets.routeContent }
          })
        ]
      : []),
    ...(targets.header ? [mount(ChristmasLights, { target: targets.header })] : [])
  ];

  return () => {
    for (const decoration of decorations) void unmount(decoration);
  };
}

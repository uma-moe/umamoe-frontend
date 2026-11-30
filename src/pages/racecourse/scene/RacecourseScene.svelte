<script lang="ts">
  import { onMount } from 'svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import {
    createRacecourseScene,
    type MarkedCourse,
    type RacecourseScene as RacecourseSceneView
  } from './racecourse-scene';
  import { hasWebGL2 } from './webgl';

  interface Props {
    /** The files of the course to draw: one whole-course model, or the prefabs it is assembled from. */
    urls?: string[];
    /** The selected course, to mark on the track. */
    marked?: MarkedCourse;
    /** What the model shows, for the stage's accessible name and the loader. */
    label: string;
  }

  let { urls = [], marked, label }: Props = $props();

  const stageId = $props.id();
  const instructionsId = `${stageId}-instructions`;

  let host: HTMLDivElement;
  let canvas: HTMLCanvasElement;
  let labelLayer: HTMLDivElement;
  let view = $state.raw<RacecourseSceneView>();
  let unsupported = $state(false);
  let failure = $state('');
  let percent = $state<number | null>(null);
  /** Whether the racing surface's edges are drawn over the course. */
  let rails = $state(false);
  /** Where the camera is, shown so a view can be quoted and reproduced. */
  let spot = $state<{ x: number; y: number; z: number }>();

  function onProgress(loaded: number, total: number) {
    percent = total > 0 ? Math.round((loaded / total) * 100) : null;
  }

  function onFailure(message: string) {
    failure = message;
    percent = null;
  }

  async function show(scene: RacecourseSceneView, targets: string[]) {
    percent = 0;
    try {
      await scene.load(targets);
      // The marks are fitted to the model, so a new model is marked again.
      scene.markCourse(marked);
    } catch {
      failure = 'This course model could not be loaded. Check the connection and try again.';
    } finally {
      percent = null;
    }
  }

  onMount(() => {
    if (!hasWebGL2()) {
      unsupported = true;
      return;
    }
    view = createRacecourseScene({
      canvas,
      host,
      labelLayer,
      handlers: {
        onProgress,
        onFailure,
        onCameraMove: (x, y, z) => (spot = { x, y, z })
      }
    });
    return () => {
      view?.dispose();
      view = undefined;
    };
  });

  $effect(() => {
    const scene = view;
    const targets = urls;
    if (!scene || targets.length === 0) return;
    void show(scene, targets);
  });

  // The marks follow the course selection.
  $effect(() => {
    const scene = view;
    const course = marked;
    if (!scene) return;
    scene.markCourse(course);
  });

  // The rail outline follows the toggle; a new course redraws it from the scene itself.
  $effect(() => {
    const scene = view;
    const on = rails;
    if (!scene) return;
    scene.rails(on);
  });
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex (The stage takes the keys that move the view.) -->
<div
  class="racecourse-stage track-palette"
  data-surface={marked?.course.surface === 2 ? 'dirt' : 'turf'}
  role="group"
  tabindex="0"
  aria-label={`3D view of the ${label} course`}
  aria-describedby={instructionsId}
  bind:this={host}
>
  <p
    id={instructionsId}
    class="sr-only"
  >
    Drag to move over the course. Drag with the right mouse button, or with two fingers, to turn and
    tilt, and scroll or pinch to zoom. While the view has focus, W, A, S, D or the arrow keys move
    it, Q and E turn it, R and F tilt it, and plus and minus zoom. The buttons zoom, frame the whole
    course, and look straight down at it.
  </p>

  <canvas
    bind:this={canvas}
    aria-hidden="true"
  ></canvas>
  <div
    class="racecourse-stage-labels"
    bind:this={labelLayer}
    aria-hidden="true"
  ></div>

  {#if unsupported}
    <p
      class="racecourse-stage-message"
      role="alert"
    >
      This browser cannot draw 3D. Use a current browser, or open the course details in the
      simulator instead.
    </p>
  {:else if failure}
    <p
      class="racecourse-stage-message"
      role="alert"
    >
      {failure}
    </p>
  {:else if percent !== null}
    <!-- Switching courses keeps the old one on screen; this says what is happening over it. -->
    <div class="racecourse-stage-loading">
      <div class="racecourse-stage-loading-content">
        <Spinner
          centered
          label={`Loading ${label}`}
        />
        <span
          class="racecourse-stage-loading-bar"
          role="progressbar"
          aria-label={`Loading ${label}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
        >
          <span
            class="racecourse-stage-loading-fill"
            style:width={`${percent}%`}
          ></span>
        </span>
      </div>
    </div>
  {:else}
    <p
      class="racecourse-stage-hint"
      aria-hidden="true"
    >
      <span class="hint-pointer">
        Drag to move, right-drag to turn, scroll to zoom, or WASD and Q/E
      </span>
      <span class="hint-touch">Drag to move, pinch to zoom, two fingers to turn</span>
    </p>
    {#if spot}
      <p class="racecourse-stage-spot">
        {spot.x.toFixed(0)}, {spot.y.toFixed(0)}, {spot.z.toFixed(0)}
      </p>
    {/if}
  {/if}

  {#if !unsupported && !failure}
    <!-- Google-Maps style: a small stack in the corner for the things a mouse-less reader needs. -->
    <div class="racecourse-stage-controls">
      <IconButton
        icon="add"
        label="Zoom in"
        size="sm"
        onclick={() => view?.zoom(1)}
      />
      <IconButton
        icon="minus"
        label="Zoom out"
        size="sm"
        onclick={() => view?.zoom(-1)}
      />
      <IconButton
        icon="compass"
        label="Frame the whole course"
        size="sm"
        onclick={() => view?.frame()}
      />
      <IconButton
        icon="grid"
        label="Look straight down"
        size="sm"
        onclick={() => view?.topDown()}
      />
      <IconButton
        icon="eye"
        label="Show the rails"
        selected={rails}
        size="sm"
        onclick={() => (rails = !rails)}
      />
    </div>
  {/if}
</div>

<style>
  @import '../../competitive/race-analysis/replay/track-palette.css';
  @import './racecourse-stage.css';
</style>

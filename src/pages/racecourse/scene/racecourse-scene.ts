// The three.js side of the racecourse viewer: one scene, one course at a time, moved like a map.
//
// The models are the game's own geometry with its baked textures embedded, drawn in game units
// (Tokyo measures ~1429 x 63 x 979), so the camera frames whatever the loaded model turns out to be
// rather than a constant size.
//
// This file coordinates. It holds what is on screen and how the camera is driven; the stage, the loop,
// the sky, the trees, the marked course and the loading all live beside it.

import { Box3, Group, Sphere, Vector2, Vector3, type Mesh, type Object3D } from 'three';
import type { Course, CourseShape } from '@/pages/competitive/race-analysis/replay/replay-course';
import { applyUnityMaterials } from './unity-materials';
import { collectBillboards, faceBillboards, type Billboard } from './billboards';
import { collectSurfaces, courseBounds, createSurfaceQuery, findSkyNodes } from './course-model';
import { createCourseLabelLayer } from './course-marks/course-labels';
import { courseMarks } from './course-marks/course-marks';
import { createCourseMarksMesh } from './course-marks/course-marks-mesh';
import { repeatedStretches } from './course-marks/repeated-stretches';
import { fitTrackFrame } from './course-marks/track-frame';
import { disposeObjects } from './dispose';
import {
  NEAR_PLANE,
  OPENING_DIRECTION,
  PORTRAIT_DIRECTION,
  farFor,
  fitDistance,
  topDownDistance
} from './framing';
import { assembleCourse, createCourseLoader, type LoadedCourse } from './loading';
import { createMapCamera } from './map-camera';
import { createRailOutline } from './rail-outline';
import { createRenderLoop } from './render-loop';
import {
  FOG_BOOT,
  HAZE,
  applyHaze,
  fogBand,
  followSky,
  hazeFromSky,
  skyOf,
  unfog,
  worldBounds,
  type CourseSky
} from './sky';
import { createStage } from './stage';

/** How often the camera's position is reported to the stage, in milliseconds. */
const CAMERA_REPORT_INTERVAL = 120;
/** The radius assumed before a course is loaded, so the far plane has something to size itself by. */
const NO_COURSE_RADIUS = 1000;
/** How much further back than the framed views the reader may pull the camera. */
const FARTHEST_VIEW = 1.6;
/** Straight down has no compass, so the camera leans this share of its height south of the centre. */
const NORTH_UP_LEAN = 1e-3;

export interface RacecourseSceneHandlers {
  onProgress?: (loaded: number, total: number) => void;
  onFailure?: (message: string) => void;
  /** Where the camera is, so the stage can show it. */
  onCameraMove?: (x: number, y: number, z: number) => void;
}

export interface RacecourseSceneOptions {
  canvas: HTMLCanvasElement;
  /**
   * The element the canvas fills. Its size drives the renderer and the camera aspect, and it takes
   * the keys that move the view while it has focus.
   */
  host: HTMLElement;
  /** An element over the canvas that the marked course's names are placed in. */
  labelLayer: HTMLElement;
  handlers?: RacecourseSceneHandlers;
}

/** A course to mark on the track: the simulator's line for it, and its sections and slopes. */
export interface MarkedCourse {
  shape: CourseShape;
  course: Course;
}

export interface RacecourseScene {
  /** Draws one course, from one whole-course file or the prefabs it is assembled from. */
  load(targets: string[]): Promise<void>;
  /** Puts the camera back around the current model. */
  frame(): void;
  /** Looks straight down at the course, north up: the whole ring flat in the frame. */
  topDown(): void;
  /** Closes in on what the camera looks at (`1`) or pulls back from it (`-1`). */
  zoom(direction: 1 | -1): void;
  /** Marks a course on the track the way the replay's course map draws it, or clears the marks. */
  markCourse(marked?: MarkedCourse): void;
  /** Draws the edges of the racing surface, so the rail a marked course should follow is visible. */
  rails(on: boolean): void;
  dispose(): void;
}

export function createRacecourseScene({
  canvas,
  host,
  labelLayer,
  handlers = {}
}: RacecourseSceneOptions): RacecourseScene {
  const stage = createStage({
    canvas,
    host,
    haze: HAZE,
    fogBand: FOG_BOOT,
    onContextLost: contextLost
  });
  const { renderer, scene, camera, fog } = stage;

  const mapCamera = createMapCamera({ camera, canvas, keyTarget: host });
  const loader = createCourseLoader((loaded, total) => handlers.onProgress?.(loaded, total));
  const courseLabels = createCourseLabelLayer(labelLayer);
  const stageSize = new Vector2();

  /** The course's sky, which follows the camera so the reader is always inside it. */
  let sky: CourseSky | undefined;
  /** How far the camera may stand from the course: well past the dome, so the opening frame fits. */
  let world: Sphere | undefined;
  /** Trees inside the oval. They are flat quads, so they only read as trees when they face the camera. */
  let billboards: Billboard[] = [];
  /** The racing surface: the meshes a marked course is laid on. */
  let surfaces: Mesh[] = [];
  /** The strips, edges and lines drawn for the selected course. */
  let marksMesh: Mesh | undefined;
  /** The rails drawn over the racing surface, when the reader asks to see them. */
  let railOutline: Group | undefined;
  let railsShown = false;
  let model: Object3D | undefined;
  let area: Box3 | undefined;
  let sceneRadius = NO_COURSE_RADIUS;
  /** How far the racing surface reaches from its centre, which the followed sky has to stay beyond. */
  let courseRadius = NO_COURSE_RADIUS;
  /** The stage is gone: nothing more may be drawn on it or shown in it. */
  let stopped = false;
  let lastReport = 0;

  /** Puts the near and far planes where a camera this far out needs them. */
  function setCameraReach(distance: number): void {
    camera.far = farFor(distance, sceneRadius);
    camera.near = NEAR_PLANE;
    camera.updateProjectionMatrix();
  }

  /** The racing surface's box, which the framed views fit and the camera is kept around. */
  function courseBox(): Box3 | undefined {
    const box = area ?? (model ? courseBounds(model) : undefined);
    return box && !box.isEmpty() ? box : undefined;
  }

  /**
   * Keeps what the camera looks at over the course, and the camera no further back than a little past
   * the framed views, which depend on the stage's shape.
   */
  function limitView({ box, centre }: { box: Box3; centre: Vector3 }): void {
    const size = box.getSize(new Vector3());
    const geometry = { size, aspect: camera.aspect, fov: camera.fov };
    const framedDistance = Math.max(
      fitDistance({ ...geometry, direction: OPENING_DIRECTION }),
      fitDistance({ ...geometry, direction: PORTRAIT_DIRECTION }),
      topDownDistance(geometry)
    );
    const reach = box.getBoundingSphere(new Sphere()).radius;
    const farthest = Math.min(framedDistance * FARTHEST_VIEW, world?.radius ?? Infinity);

    mapCamera.setLimits({ centre, reach, farthest });
    setCameraReach(farthest + reach);
  }

  /**
   * Frames the whole course in the stage from the opening direction: fits the box's silhouette the
   * way a model viewer does, rather than all eight corners, and never starts outside the sky dome.
   */
  function frame(): void {
    const box = courseBox();
    if (!box) return;
    const centre = box.getCenter(new Vector3());
    limitView({ box, centre });

    const direction = camera.aspect < 1 ? PORTRAIT_DIRECTION : OPENING_DIRECTION;
    const distance = fitDistance({
      size: box.getSize(new Vector3()),
      aspect: camera.aspect,
      direction,
      fov: camera.fov
    });
    mapCamera.look(centre.clone().addScaledVector(direction, distance), centre);
  }

  function zoom(direction: 1 | -1): void {
    mapCamera.zoom(direction);
  }

  /**
   * Looks straight down at the course from above its centre, north up, at the distance that fits the
   * whole ring in the stage.
   */
  function topDown(): void {
    const box = courseBox();
    if (!box) return;
    const centre = box.getCenter(new Vector3());
    limitView({ box, centre });

    const distance = topDownDistance({
      size: box.getSize(new Vector3()),
      aspect: camera.aspect,
      fov: camera.fov
    });
    const above = new Vector3(centre.x, centre.y + distance, centre.z + distance * NORTH_UP_LEAN);
    mapCamera.look(above, centre);
  }

  function clearMarks(): void {
    courseLabels.show([]);
    if (!marksMesh) return;

    marksMesh.removeFromParent();
    disposeObjects(marksMesh);
    marksMesh = undefined;
  }

  /** Swaps the marks on screen for the given course's, fitted onto the model that is loaded. */
  function markCourse(marked?: MarkedCourse): void {
    clearMarks();
    if (!marked || !model) return;

    const frame = fitTrackFrame({
      line: marked.shape,
      centre: (area ?? courseBounds(model)).getBoundingSphere(new Sphere()).center,
      heightAt: createSurfaceQuery(surfaces, area?.max.y)
    });
    if (!frame) return;

    const { marks, arrows, labels } = courseMarks({
      course: marked.course,
      repeats: repeatedStretches(marked.shape)
    });
    marksMesh = createCourseMarksMesh(frame, { marks, arrows });
    scene.add(marksMesh);
    courseLabels.show(
      labels.map((label) => ({
        ...label,
        positions: [label.distance, ...(label.fallbacks ?? [])].map((distance) =>
          frame.at(distance, label.lateral)
        )
      }))
    );
  }

  function showRails(on: boolean): void {
    railsShown = on;
    rebuildRails();
  }

  /**
   * Draws the rail outline when it is asked for, and takes the last one away either way: a new course
   * replaces the rails it had.
   */
  function rebuildRails(): void {
    if (railOutline) {
      railOutline.removeFromParent();
      disposeObjects(railOutline);
      railOutline = undefined;
    }
    if (!railsShown || surfaces.length === 0) return;

    railOutline = createRailOutline(surfaces);
    scene.add(railOutline);
  }

  function clear(): void {
    if (!model) return;
    model.removeFromParent();
    disposeObjects(model);
    model = undefined;
    area = undefined;
  }

  /** Applies the game's shading, then puts the course on screen once it is ready to draw. */
  async function show({ token, gltfs }: LoadedCourse): Promise<void> {
    for (const gltf of gltfs) {
      try {
        await applyUnityMaterials(gltf);
      } catch {
        // A missing lightmap should not cost the reader the whole course: keep the loaded materials.
      }
    }

    // A slower load that lost the race to a newer one must not replace what is on screen.
    if (stopped || loader.isStale(token)) {
      disposeObjects(...gltfs.map((gltf) => gltf.scene));
      return;
    }

    const loaded = assembleCourse(gltfs);
    // The course already on screen stays while the next one streams in, so a track change is a swap
    // rather than a blank stage.
    const previous = model;
    model = loaded;
    scene.add(loaded);
    sceneRadius = new Box3().setFromObject(loaded).getBoundingSphere(new Sphere()).radius;

    for (const node of findSkyNodes(loaded)) {
      sky = skyOf(node, new Box3().setFromObject(node).getBoundingSphere(new Sphere()));
    }
    world = worldBounds(sky, sceneRadius);

    area = courseBounds(loaded);
    courseRadius = area.getBoundingSphere(new Sphere()).radius;
    billboards = collectBillboards(loaded, area);
    surfaces = collectSurfaces(loaded);
    rebuildRails();

    const band = fogBand(area.getSize(new Vector3()).length() / 2);
    fog.near = band.near;
    fog.far = band.far;

    for (const node of findSkyNodes(loaded)) {
      unfog(node);
      applyHaze(hazeFromSky(node), scene, fog);
    }

    frame();
    if (sky) followSky(sky, camera, courseRadius);

    if (previous) {
      previous.removeFromParent();
      disposeObjects(previous);
    }
  }

  function load(targets: string[]): Promise<void> {
    return loader.load(targets).then((loaded) => (loaded ? show(loaded) : undefined));
  }

  function stop(): void {
    stopped = true;
    renderLoop.stop();
  }

  function contextLost(): void {
    stop();
    handlers.onFailure?.('The 3D view stopped. Reload the page to bring it back.');
  }

  function dispose(): void {
    stop();
    mapCamera.dispose();
    railsShown = false;
    rebuildRails();
    clear();
    clearMarks();
    courseLabels.dispose();
    loader.dispose();
    stage.dispose();
  }

  const renderLoop = createRenderLoop((delta, now) => {
    mapCamera.update(delta);
    if (now - lastReport > CAMERA_REPORT_INTERVAL) {
      lastReport = now;
      handlers.onCameraMove?.(camera.position.x, camera.position.y, camera.position.z);
    }
    faceBillboards(billboards, camera.position);
    if (sky) followSky(sky, camera, courseRadius);
    renderer.render(scene, camera);
    renderer.getSize(stageSize);
    courseLabels.update(camera, stageSize.x, stageSize.y);
  });

  renderLoop.start();

  return { load, frame, topDown, zoom, markCourse, rails: showRails, dispose };
}

// The overview camera, driven the way a map is. A mouse drags the ground, turns and tilts with the
// right button (or Ctrl, Shift or Cmd and the left one), and zooms to the cursor with the wheel. A
// finger drags the ground, two fingers pinch to zoom and drag to turn and tilt. While the stage has
// focus, the keys do the same: WASD or the arrows move, Q and E turn, R and F tilt, + and - zoom.

import { Spherical, Vector3, type PerspectiveCamera } from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';

/** Close enough to read the rail, far enough that the near plane never cuts the turf. */
const CLOSEST = 3;
/** Just above the horizon: the stands stay in view, the camera never goes under the course. */
const LOWEST_TILT = Math.PI * 0.47;
/** A drag the stage's height turns the view a little over half a circle rather than a whole one. */
const TURN_SPEED = 0.6;
/** How far the keys move the view each second, as a share of the distance to what it looks at. */
const KEY_MOVE_RATE = 0.9;
const KEY_TURN_RATE = 1.2;
const KEY_TILT_RATE = 0.8;
const KEY_ZOOM_RATE = 1.4;
/** One press of a zoom button closes in to this share of the distance, or pulls back by its inverse. */
const ZOOM_BUTTON_STEP = 0.6;
/** How quickly a button zoom plays out: the share of what is left that each second covers. */
const ZOOM_EASING = 10;
/** What is left of a button zoom below this (as a log scale) is too small to see. */
const SETTLED_ZOOM = 1e-4;
/** A long frame (a background tab coming back) moves the view as if it were this long. */
const LONGEST_FRAME = 0.1;

const MOVE_KEYS: Record<string, readonly [number, number]> = {
  KeyW: [1, 0],
  ArrowUp: [1, 0],
  KeyS: [-1, 0],
  ArrowDown: [-1, 0],
  KeyD: [0, 1],
  ArrowRight: [0, 1],
  KeyA: [0, -1],
  ArrowLeft: [0, -1]
};
const TURN_KEYS: Record<string, number> = { KeyQ: 1, KeyE: -1 };
const TILT_KEYS: Record<string, number> = { KeyR: -1, KeyF: 1 };
const ZOOM_KEYS: Record<string, number> = {
  Equal: 1,
  NumpadAdd: 1,
  Minus: -1,
  NumpadSubtract: -1
};

function isViewKey(code: string): boolean {
  return code in MOVE_KEYS || code in TURN_KEYS || code in TILT_KEYS || code in ZOOM_KEYS;
}

export interface MapCameraLimits {
  /** The point on the course the view is kept around. */
  centre: Vector3;
  /** How far what the camera looks at may wander from the centre, in metres. */
  reach: number;
  /** How far back the camera may stand from what it looks at, in metres. */
  farthest: number;
}

export interface MapCamera {
  /** Stands the camera at `position`, looking at `target` on the ground. */
  look(position: Vector3, target: Vector3): void;
  setLimits(limits: MapCameraLimits): void;
  /** Closes in on what the camera looks at (`1`) or pulls back from it (`-1`). */
  zoom(direction: 1 | -1): void;
  update(deltaSeconds: number): void;
  dispose(): void;
}

export interface MapCameraOptions {
  camera: PerspectiveCamera;
  /** Takes the pointer and touch gestures. */
  canvas: HTMLCanvasElement;
  /** The focusable element that takes the keys, so typing elsewhere on the page never moves the view. */
  keyTarget: HTMLElement;
}

export function createMapCamera({ camera, canvas, keyTarget }: MapCameraOptions): MapCamera {
  const controls = new MapControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.zoomToCursor = true;
  controls.minDistance = CLOSEST;
  controls.maxPolarAngle = LOWEST_TILT;
  controls.rotateSpeed = TURN_SPEED;

  const keys = new Set<string>();
  const offset = new Vector3();
  const spherical = new Spherical();
  const forward = new Vector3();
  const right = new Vector3();
  const move = new Vector3();
  /** The zoom the buttons asked for and the view has not caught up with yet, as a log scale. */
  let pendingZoom = 0;

  function heldTotal(table: Record<string, number>): number {
    let total = 0;
    for (const code of keys) total += table[code] ?? 0;
    return total;
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.altKey || event.ctrlKey || event.metaKey || !isViewKey(event.code)) return;
    keys.add(event.code);
    // The arrows would scroll the page as well.
    event.preventDefault();
  }

  function onKeyUp(event: KeyboardEvent): void {
    keys.delete(event.code);
  }

  function onFocusOut(): void {
    keys.clear();
  }

  function onPointerDown(): void {
    keyTarget.focus({ preventScroll: true });
  }

  /** Applies the held keys and the rest of a button zoom to the camera, around what it looks at. */
  function steer(seconds: number): void {
    const moves = { ahead: 0, across: 0 };
    for (const code of keys) {
      const [ahead, across] = MOVE_KEYS[code] ?? [0, 0];
      moves.ahead += ahead;
      moves.across += across;
    }
    const turn = heldTotal(TURN_KEYS);
    const tilt = heldTotal(TILT_KEYS);
    const zoomStep = pendingZoom * Math.min(1, ZOOM_EASING * seconds);
    const zoom = heldTotal(ZOOM_KEYS) * KEY_ZOOM_RATE * seconds + zoomStep;
    pendingZoom -= zoomStep;
    if (Math.abs(pendingZoom) < SETTLED_ZOOM) pendingZoom = 0;

    const still = moves.ahead === 0 && moves.across === 0 && turn === 0 && tilt === 0 && zoom === 0;
    if (still) return;

    offset.subVectors(camera.position, controls.target);
    spherical.setFromVector3(offset);

    // Along the ground the way the camera faces, and across it to the right.
    forward.set(-Math.sin(spherical.theta), 0, -Math.cos(spherical.theta));
    right.set(Math.cos(spherical.theta), 0, -Math.sin(spherical.theta));
    move.set(0, 0, 0).addScaledVector(forward, moves.ahead).addScaledVector(right, moves.across);
    if (move.lengthSq() > 0) {
      move.setLength(spherical.radius * KEY_MOVE_RATE * seconds);
      controls.target.add(move);
    }

    spherical.theta += turn * KEY_TURN_RATE * seconds;
    spherical.phi = Math.min(
      Math.max(spherical.phi + tilt * KEY_TILT_RATE * seconds, controls.minPolarAngle),
      controls.maxPolarAngle
    );
    spherical.radius = Math.min(
      Math.max(spherical.radius * Math.exp(-zoom), controls.minDistance),
      controls.maxDistance
    );
    spherical.makeSafe();

    camera.position.copy(controls.target).add(offset.setFromSpherical(spherical));
    camera.lookAt(controls.target);
  }

  function look(position: Vector3, target: Vector3): void {
    // Settle what a drag left gliding first, so it cannot carry the new view off.
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = true;
    pendingZoom = 0;

    controls.target.copy(target);
    camera.position.copy(position);
    camera.lookAt(target);
    controls.update();
  }

  function setLimits({ centre, reach, farthest }: MapCameraLimits): void {
    controls.cursor.copy(centre);
    controls.maxTargetRadius = reach;
    controls.maxDistance = farthest;
  }

  function zoom(direction: 1 | -1): void {
    pendingZoom += -Math.log(ZOOM_BUTTON_STEP) * direction;
  }

  function update(deltaSeconds: number): void {
    steer(Math.min(deltaSeconds, LONGEST_FRAME));
    controls.update();
  }

  function dispose(): void {
    controls.dispose();
    keyTarget.removeEventListener('keydown', onKeyDown);
    keyTarget.removeEventListener('keyup', onKeyUp);
    keyTarget.removeEventListener('focusout', onFocusOut);
    canvas.removeEventListener('pointerdown', onPointerDown);
  }

  keyTarget.addEventListener('keydown', onKeyDown);
  keyTarget.addEventListener('keyup', onKeyUp);
  keyTarget.addEventListener('focusout', onFocusOut);
  canvas.addEventListener('pointerdown', onPointerDown);

  return { look, setLimits, zoom, update, dispose };
}

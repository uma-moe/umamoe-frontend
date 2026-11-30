import { PerspectiveCamera, Vector3 } from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { createMapCamera, type MapCamera } from './map-camera';

const CENTRE = new Vector3(0, 0, 0);
/** South of the centre and above it, looking north at the course. */
const SOUTH = new Vector3(0, 100, 100);

let mapCamera: MapCamera | undefined;

function setUp() {
  const camera = new PerspectiveCamera(50, 1.5, 0.1, 5000);
  const canvas = document.createElement('canvas');
  const stage = document.createElement('div');
  stage.append(canvas);
  document.body.append(stage);

  mapCamera = createMapCamera({ camera, canvas, keyTarget: stage });
  mapCamera.setLimits({ centre: CENTRE, reach: 1000, farthest: 400 });
  mapCamera.look(SOUTH, CENTRE);

  const press = (code: string, init: KeyboardEventInit = {}) =>
    stage.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, ...init }));
  const release = (code: string) =>
    stage.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
  const run = (frames: number) => {
    for (let frame = 0; frame < frames; frame += 1) mapCamera?.update(1 / 60);
  };

  return { camera, stage, press, release, run };
}

afterEach(() => {
  mapCamera?.dispose();
  mapCamera = undefined;
  document.body.replaceChildren();
});

describe('createMapCamera', () => {
  it('moves the view north over the ground while W is held, keeping its height', () => {
    const { camera, press, release, run } = setUp();

    press('KeyW');
    run(30);
    release('KeyW');

    expect(camera.position.x).toBeCloseTo(0, 6);
    expect(camera.position.z).toBeLessThan(SOUTH.z - 50);
    expect(camera.position.y).toBeCloseTo(SOUTH.y, 6);
  });

  it('turns around what it looks at while Q is held', () => {
    const { camera, press, release, run } = setUp();
    const distanceBefore = camera.position.distanceTo(CENTRE);

    press('KeyQ');
    run(30);
    release('KeyQ');

    expect(camera.position.x).toBeGreaterThan(10);
    expect(camera.position.distanceTo(CENTRE)).toBeCloseTo(distanceBefore, 3);
  });

  it('leaves keys pressed with Ctrl to the browser', () => {
    const { camera, press, run } = setUp();

    press('KeyW', { ctrlKey: true });
    run(30);

    expect(camera.position.z).toBeCloseTo(SOUTH.z, 6);
  });

  it('stops moving once focus leaves the stage', () => {
    const { camera, stage, press, run } = setUp();

    press('KeyW');
    stage.dispatchEvent(new FocusEvent('focusout'));
    run(30);

    expect(camera.position.z).toBeCloseTo(SOUTH.z, 6);
  });

  it('eases a button zoom in over a few frames, and never pulls back past the farthest view', () => {
    const { camera, run } = setUp();
    const distanceBefore = camera.position.distanceTo(CENTRE);

    mapCamera?.zoom(1);
    run(60);
    const closer = camera.position.distanceTo(CENTRE);
    for (let press = 0; press < 6; press += 1) mapCamera?.zoom(-1);
    run(120);
    const farthest = camera.position.distanceTo(CENTRE);

    expect(closer).toBeCloseTo(distanceBefore * 0.6, 1);
    expect(farthest).toBeCloseTo(400, 1);
  });
});

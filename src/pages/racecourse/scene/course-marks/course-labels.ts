// Names on the marked course, the way the replay course map labels it. They are page text laid over
// the canvas, so they stay sharp and keep their size however far away the camera flies.

import { Vector3, type Camera } from 'three';
import type { CourseLabel } from './course-marks';

/** Space kept clear between two labels, in CSS pixels, so neighbours never touch. */
const LABEL_GAP = 4;

export interface PlacedCourseLabel extends CourseLabel {
  /** Where the label may stand in the model, in order of preference. */
  positions: readonly (readonly [number, number, number])[];
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface LabelEntry {
  element: HTMLSpanElement;
  anchors: Vector3[];
  size?: { width: number; height: number };
}

export interface CourseLabelLayer {
  show(labels: readonly PlacedCourseLabel[]): void;
  /**
   * Places the labels for this frame, each at its first spot clear of more important ones. A label
   * with no clear spot is hidden.
   */
  update(camera: Camera, width: number, height: number): void;
  dispose(): void;
}

function overlaps(box: Box, other: Box): boolean {
  return (
    box.left < other.right &&
    other.left < box.right &&
    box.top < other.bottom &&
    other.top < box.bottom
  );
}

export function createCourseLabelLayer(layer: HTMLElement): CourseLabelLayer {
  let entries: LabelEntry[] = [];
  const projected = new Vector3();

  function show(labels: readonly PlacedCourseLabel[]): void {
    layer.replaceChildren();
    entries = labels.map((label) => {
      const element = document.createElement('span');
      element.className = `course-label ${label.kind}`;
      element.textContent = label.text;
      element.style.visibility = 'hidden';
      if (label.color !== undefined) element.style.setProperty('--label-color', label.color);
      layer.append(element);

      return { element, anchors: label.positions.map((position) => new Vector3(...position)) };
    });
  }

  /** Sizes are read before any label moves, so a frame never interleaves layout reads and writes. */
  function measure(): void {
    for (const entry of entries) {
      if (entry.size) continue;

      const { offsetWidth: width, offsetHeight: height } = entry.element;
      if (width > 0) entry.size = { width, height };
    }
  }

  function update(camera: Camera, width: number, height: number): void {
    measure();

    const placed: Box[] = [];
    const margin = LABEL_GAP / 2;

    const clearSpot = (anchor: Vector3, size: { width: number; height: number }) => {
      projected.copy(anchor).project(camera);
      const inFront = projected.z > -1 && projected.z < 1;
      if (!inFront) return undefined;

      const x = ((projected.x + 1) / 2) * width - size.width / 2;
      const y = ((1 - projected.y) / 2) * height - size.height / 2;
      const box = {
        left: x - margin,
        top: y - margin,
        right: x + size.width + margin,
        bottom: y + size.height + margin
      };

      const onStage = box.left >= 0 && box.right <= width && box.top >= 0 && box.bottom <= height;
      if (!onStage || placed.some((other) => overlaps(box, other))) return undefined;

      return { x, y, box };
    };

    for (const { element, anchors, size } of entries) {
      let spot: ReturnType<typeof clearSpot>;
      if (size) {
        for (const anchor of anchors) {
          spot = clearSpot(anchor, size);
          if (spot) break;
        }
      }

      element.style.visibility = spot ? 'visible' : 'hidden';
      if (!spot) continue;

      placed.push(spot.box);
      element.style.transform = `translate(${Math.round(spot.x)}px, ${Math.round(spot.y)}px)`;
    }
  }

  function dispose(): void {
    layer.replaceChildren();
    entries = [];
  }

  return { show, update, dispose };
}

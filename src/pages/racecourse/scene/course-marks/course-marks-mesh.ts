// The three.js half of the course marks: every patch in one mesh, coloured per vertex.

import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial
} from 'three';
import type { CourseMarks } from './course-marks';
import type { TrackFrame } from './track-frame';

/** How far apart a patch is sampled along the course, in metres: enough to follow a corner. */
const SAMPLE_STEP = 2;

/**
 * Lays the marks on the track. They share one mesh drawn in the marks' order without writing depth,
 * so a later mark covers an earlier one and a lap that runs over itself blends instead of flickering.
 */
export function createCourseMarksMesh(
  frame: TrackFrame,
  { marks, arrows }: Pick<CourseMarks, 'marks' | 'arrows'>
): Mesh {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const color = new Color();

  for (const mark of marks) {
    const span = mark.end - mark.start;
    if (span <= 0) continue;

    color.set(mark.color);
    const steps = Math.max(1, Math.ceil(span / SAMPLE_STEP));
    const first = positions.length / 3;

    for (let step = 0; step <= steps; step += 1) {
      const distance = mark.start + (span * step) / steps;
      positions.push(...frame.at(distance, mark.inner), ...frame.at(distance, mark.outer));
      colors.push(color.r, color.g, color.b, mark.opacity, color.r, color.g, color.b, mark.opacity);

      if (step > 0) {
        const previous = first + (step - 1) * 2;
        indices.push(
          previous,
          previous + 1,
          previous + 2,
          previous + 1,
          previous + 3,
          previous + 2
        );
      }
    }
  }

  // A chevron is a few metres long, so its corners are laid on the track one by one.
  for (const arrow of arrows) {
    color.set(arrow.color);
    for (const [distance, lateral] of arrow.triangles) {
      indices.push(positions.length / 3);
      positions.push(...frame.at(distance, lateral));
      colors.push(color.r, color.g, color.b, arrow.opacity);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 4));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();

  const mesh = new Mesh(
    geometry,
    new MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      fog: false
    })
  );
  mesh.renderOrder = 2;
  return mesh;
}

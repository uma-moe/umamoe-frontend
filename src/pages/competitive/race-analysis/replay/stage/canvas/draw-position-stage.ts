import { BANDS_BOTTOM, type CourseScene, type StageGeometry } from '../position-scene';
import type { MinimapScene } from '../minimap-scene';
import type { StageMarker } from '../stage-markers';
import { drawEnsembleOverlay, type ProjectedRunnerCloud } from '../../ensemble/draw-ensemble';
import {
  DotSpriteCache,
  type EnsembleDisplayMode,
  type EnsembleOpacityMode
} from '../../ensemble/ensemble-dots';
import { resetFontCache, type Paint2D } from './canvas-paint';
import { drawCourse } from './draw-course';
import { drawMarkers, drawSpeedUpChecks, type MarkerFocus } from './draw-markers';
import { drawMinimap } from './draw-minimap';
import type { StageImages } from './stage-images';
import type { StagePalette } from './stage-palette';

export interface PositionEnsemble {
  clouds: ProjectedRunnerCloud[];
  mode: EnsembleDisplayMode;
  opacityMode: EnsembleOpacityMode;
  trails: boolean;
  dark: boolean;
  pixelRatio: number;
  totalRunners: number;
}

/** Everything the race positions stage shows at one moment, in stage pixels. */
export interface PositionFrame {
  geometry: StageGeometry;
  course: CourseScene;
  markers: StageMarker[];
  ensemble?: PositionEnsemble;
  minimap?: MinimapScene;
  /** Phone widths draw the hovered runner's name smaller. */
  compactMarkers: boolean;
}

const fallbackSprites = new DotSpriteCache();

export function drawPositionStage(
  context: Paint2D,
  frame: PositionFrame,
  focus: MarkerFocus,
  {
    palette,
    images,
    sprites
  }: { palette: StagePalette; images: StageImages; sprites?: DotSpriteCache }
) {
  drawCourse(context, frame.course, frame.geometry, palette);

  if (frame.ensemble) {
    drawEnsembleOverlay(context, frame.ensemble.clouds, {
      width: frame.geometry.size.width,
      height: frame.geometry.size.height,
      mode: frame.ensemble.mode,
      opacityMode: frame.ensemble.opacityMode,
      trails: frame.ensemble.trails,
      dark: frame.ensemble.dark,
      pixelRatio: frame.ensemble.pixelRatio,
      totalRunners: frame.ensemble.totalRunners,
      sprites: sprites ?? fallbackSprites,
      fontFamily: palette.fontFamily,
      textColor: palette.textPrimary,
      pillBackground: palette.surface1,
      pillBorder: palette.borderPrimary,
      medianOutline: palette.surface1,
      clipBottom: frame.geometry.railY
    });
  } else {
    drawSpeedUpChecks(context, frame.markers, { top: BANDS_BOTTOM, bottom: frame.geometry.railY });
    drawMarkers(context, frame.markers, focus, {
      palette,
      images,
      compact: frame.compactMarkers
    });
    resetFontCache(context);
  }

  if (frame.minimap) drawMinimap(context, frame.minimap, palette);
}

export type CareerRacePreviewState = { kind: 'none' } | { kind: 'dismissed'; captureId: string };

export type CareerRacePreviewEvent =
  { type: 'dismiss'; captureId: string } | { type: 'clear-dismissal' };

export type CareerRacePreviewView = 'hidden' | 'visible' | 'dismissed';

export interface CareerRacePreviewConditions {
  enabled: boolean;
  activeCaptureId: string | null;
}

export const INITIAL_CAREER_RACE_PREVIEW_STATE: CareerRacePreviewState = { kind: 'none' };

export function transitionCareerRacePreview(
  state: CareerRacePreviewState,
  event: CareerRacePreviewEvent
): CareerRacePreviewState {
  switch (event.type) {
    case 'dismiss':
      if (state.kind === 'dismissed' && state.captureId === event.captureId) return state;
      return { kind: 'dismissed', captureId: event.captureId };
    case 'clear-dismissal':
      return state.kind === 'none' ? state : INITIAL_CAREER_RACE_PREVIEW_STATE;
  }
}

export function selectCareerRacePreviewView(
  state: CareerRacePreviewState,
  conditions: CareerRacePreviewConditions
): CareerRacePreviewView {
  if (!conditions.enabled || conditions.activeCaptureId === null) return 'hidden';
  if (state.kind === 'dismissed' && state.captureId === conditions.activeCaptureId) {
    return 'dismissed';
  }
  return 'visible';
}

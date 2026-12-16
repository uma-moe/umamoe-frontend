import { describe, expect, it } from 'vitest';
import {
  INITIAL_CAREER_RACE_PREVIEW_STATE,
  selectCareerRacePreviewView,
  transitionCareerRacePreview
} from './career-race-preview';

const enabled = { enabled: true, activeCaptureId: 'race-1' };

describe('career race preview dismissal', () => {
  it('makes the preview visible when an active capture is enabled', () => {
    expect(selectCareerRacePreviewView(INITIAL_CAREER_RACE_PREVIEW_STATE, enabled)).toBe('visible');
    expect(
      selectCareerRacePreviewView(INITIAL_CAREER_RACE_PREVIEW_STATE, {
        enabled: false,
        activeCaptureId: 'race-1'
      })
    ).toBe('hidden');
    expect(
      selectCareerRacePreviewView(INITIAL_CAREER_RACE_PREVIEW_STATE, {
        enabled: true,
        activeCaptureId: null
      })
    ).toBe('hidden');
  });

  it('dismisses only the matching capture until cleared', () => {
    const dismissed = transitionCareerRacePreview(INITIAL_CAREER_RACE_PREVIEW_STATE, {
      type: 'dismiss',
      captureId: 'race-1'
    });
    expect(selectCareerRacePreviewView(dismissed, enabled)).toBe('dismissed');
    expect(
      selectCareerRacePreviewView(dismissed, { enabled: true, activeCaptureId: 'race-2' })
    ).toBe('visible');

    expect(transitionCareerRacePreview(dismissed, { type: 'clear-dismissal' })).toBe(
      INITIAL_CAREER_RACE_PREVIEW_STATE
    );
    expect(
      selectCareerRacePreviewView(
        transitionCareerRacePreview(dismissed, { type: 'clear-dismissal' }),
        enabled
      )
    ).toBe('visible');
  });

  it('returns to the dismissed view after the panel hides and shows the same capture', () => {
    const dismissed = transitionCareerRacePreview(INITIAL_CAREER_RACE_PREVIEW_STATE, {
      type: 'dismiss',
      captureId: 'race-1'
    });

    expect(
      selectCareerRacePreviewView(dismissed, { enabled: false, activeCaptureId: 'race-1' })
    ).toBe('hidden');
    expect(selectCareerRacePreviewView(dismissed, enabled)).toBe('dismissed');
  });

  it('returns the same state for repeated dismissal or clearing an empty state', () => {
    const dismissed = transitionCareerRacePreview(INITIAL_CAREER_RACE_PREVIEW_STATE, {
      type: 'dismiss',
      captureId: 'race-1'
    });
    expect(transitionCareerRacePreview(dismissed, { type: 'dismiss', captureId: 'race-1' })).toBe(
      dismissed
    );
    expect(
      transitionCareerRacePreview(INITIAL_CAREER_RACE_PREVIEW_STATE, { type: 'clear-dismissal' })
    ).toBe(INITIAL_CAREER_RACE_PREVIEW_STATE);
  });
});

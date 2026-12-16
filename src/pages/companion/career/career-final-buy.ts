import type { LiveCareerPhaseName } from '../companion-live-state';

export type FinalBuyPreference = 'auto' | 'manual' | 'dismissed';

export type FinalBuyView = 'closed' | 'open_auto' | 'open_manual' | 'dismissed';

export interface CareerFinalBuyState {
  preference: FinalBuyPreference;
  reachedPreComplete: boolean;
  observedPhase: LiveCareerPhaseName | null;
  homePacketKey: string | null;
}

export type CareerFinalBuyEvent =
  | { type: 'run-reset' }
  | { type: 'phase'; phase: LiveCareerPhaseName | null }
  | { type: 'home-packet'; key: string; phase: LiveCareerPhaseName | null }
  | { type: 'toggle'; open: boolean };

export interface CareerFinalBuyConditions {
  hasLiveCareer: boolean;
  hasCareer: boolean;
  hasPlan: boolean;
  hasFactors: boolean;
  phase: LiveCareerPhaseName | null;
  turn: number;
  maxTurns: number;
  sampleFinish: boolean;
}

export const INITIAL_CAREER_FINAL_BUY_STATE: CareerFinalBuyState = {
  preference: 'auto',
  reachedPreComplete: false,
  observedPhase: null,
  homePacketKey: null
};

export function transitionCareerFinalBuy(
  state: CareerFinalBuyState,
  event: CareerFinalBuyEvent
): CareerFinalBuyState {
  switch (event.type) {
    case 'run-reset':
      if (
        state.preference === 'auto' &&
        !state.reachedPreComplete &&
        state.observedPhase === null &&
        state.homePacketKey === null
      ) {
        return state;
      }
      return INITIAL_CAREER_FINAL_BUY_STATE;
    case 'phase': {
      if (event.phase === state.observedPhase) return state;

      const observed = { ...state, observedPhase: event.phase };
      if (event.phase === 'pre_complete') {
        return {
          ...observed,
          reachedPreComplete: true,
          preference: state.preference === 'dismissed' ? 'auto' : state.preference
        };
      }
      if (event.phase === 'skills_shop') {
        return {
          ...observed,
          preference: state.preference === 'dismissed' ? 'auto' : state.preference
        };
      }
      if (event.phase === 'training') {
        return { ...observed, preference: 'auto' };
      }
      return observed;
    }
    case 'home-packet': {
      if (event.key === state.homePacketKey) return state;

      const observed = { ...state, homePacketKey: event.key };
      const phaseKeepsFinalBuy = event.phase === 'pre_complete' || event.phase === 'skills_shop';
      return state.homePacketKey !== null && !phaseKeepsFinalBuy
        ? { ...observed, preference: 'auto' }
        : observed;
    }
    case 'toggle': {
      const preference: FinalBuyPreference = event.open ? 'dismissed' : 'manual';
      return preference === state.preference ? state : { ...state, preference };
    }
  }
}

export function selectCareerFinalBuyView(
  state: CareerFinalBuyState,
  conditions: CareerFinalBuyConditions
): FinalBuyView {
  const eligible =
    conditions.hasCareer &&
    conditions.hasPlan &&
    !conditions.hasFactors &&
    conditions.phase !== 'complete';
  if (!eligible) return 'closed';
  if (conditions.sampleFinish) return 'open_auto';
  if (state.preference === 'manual') return 'open_manual';
  if (state.preference === 'dismissed') return 'dismissed';
  if (!conditions.hasLiveCareer) return 'closed';

  const autoPhase =
    conditions.phase === 'pre_complete' ||
    (conditions.phase === 'skills_shop' &&
      (conditions.turn >= conditions.maxTurns || state.reachedPreComplete));
  return autoPhase ? 'open_auto' : 'closed';
}

export function isCareerFinalBuyOpen(view: FinalBuyView): boolean {
  return view === 'open_auto' || view === 'open_manual';
}

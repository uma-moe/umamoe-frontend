export type CareerDemoPage = 'turn' | 'finish' | 'sparks';
export type CareerDemoSparkStage = 'initial' | 'reroll1' | 'reroll2';
export type DemoLaunchTarget = 'turn' | 'pre-race' | 'finish' | 'sparks';

export type CareerDemoState =
  | { kind: 'off' }
  | { kind: 'active'; page: 'turn'; showEvent: boolean; showPreRace: boolean }
  | { kind: 'active'; page: 'finish' }
  | { kind: 'active'; page: 'sparks'; rerollStage: CareerDemoSparkStage };

export type CareerDemoEvent =
  | { type: 'launch'; target: DemoLaunchTarget }
  | { type: 'set-page'; page: CareerDemoPage }
  | { type: 'set-show-event'; visible: boolean }
  | { type: 'set-show-pre-race'; visible: boolean }
  | { type: 'set-reroll-stage'; stage: CareerDemoSparkStage }
  | { type: 'exit' }
  | { type: 'live-career' };

export const INITIAL_CAREER_DEMO_STATE: CareerDemoState = { kind: 'off' };

export function careerDemoTargetFromSampleParam(value: string | null): DemoLaunchTarget | null {
  if (value === 'finish' || value === 'sparks') return value;
  if (value === '1') return 'turn';
  return null;
}

function launchCareerDemo(target: DemoLaunchTarget): CareerDemoState {
  switch (target) {
    case 'turn':
      return { kind: 'active', page: 'turn', showEvent: false, showPreRace: false };
    case 'pre-race':
      return { kind: 'active', page: 'turn', showEvent: false, showPreRace: true };
    case 'finish':
      return { kind: 'active', page: 'finish' };
    case 'sparks':
      return { kind: 'active', page: 'sparks', rerollStage: 'reroll2' };
  }
}

export function transitionCareerDemo(
  state: CareerDemoState,
  event: CareerDemoEvent
): CareerDemoState {
  switch (event.type) {
    case 'launch':
      return launchCareerDemo(event.target);
    case 'set-page':
      if (state.kind === 'active' && state.page === event.page) return state;
      return launchCareerDemo(event.page);
    case 'set-show-event':
      if (state.kind !== 'active' || state.page !== 'turn' || state.showEvent === event.visible) {
        return state;
      }
      return { ...state, showEvent: event.visible };
    case 'set-show-pre-race':
      if (state.kind !== 'active' || state.page !== 'turn' || state.showPreRace === event.visible) {
        return state;
      }
      return { ...state, showPreRace: event.visible };
    case 'set-reroll-stage':
      if (state.kind !== 'active' || state.page !== 'sparks' || state.rerollStage === event.stage) {
        return state;
      }
      return { ...state, rerollStage: event.stage };
    case 'exit':
    case 'live-career':
      return state.kind === 'off' ? state : INITIAL_CAREER_DEMO_STATE;
  }
}

export function selectCareerDemoPage(state: CareerDemoState): CareerDemoPage {
  return state.kind === 'active' ? state.page : 'turn';
}

export function selectCareerDemoSparkStage(state: CareerDemoState): CareerDemoSparkStage {
  return state.kind === 'active' && state.page === 'sparks' ? state.rerollStage : 'reroll2';
}

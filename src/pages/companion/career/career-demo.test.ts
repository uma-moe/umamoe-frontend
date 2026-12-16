import { describe, expect, it } from 'vitest';
import {
  careerDemoTargetFromSampleParam,
  INITIAL_CAREER_DEMO_STATE,
  selectCareerDemoPage,
  selectCareerDemoSparkStage,
  transitionCareerDemo,
  type CareerDemoState
} from './career-demo';

describe('career demo mode state machine', () => {
  it('starts off and reports default page and spark stage selectors', () => {
    expect(INITIAL_CAREER_DEMO_STATE).toEqual({ kind: 'off' });
    expect(selectCareerDemoPage(INITIAL_CAREER_DEMO_STATE)).toBe('turn');
    expect(selectCareerDemoSparkStage(INITIAL_CAREER_DEMO_STATE)).toBe('reroll2');
  });

  it('launches each demo target with only its page options', () => {
    const turn = transitionCareerDemo(INITIAL_CAREER_DEMO_STATE, {
      type: 'launch',
      target: 'turn'
    });
    expect(turn).toEqual({
      kind: 'active',
      page: 'turn',
      showEvent: false,
      showPreRace: false
    });
    expect(
      transitionCareerDemo(INITIAL_CAREER_DEMO_STATE, { type: 'launch', target: 'pre-race' })
    ).toEqual({ kind: 'active', page: 'turn', showEvent: false, showPreRace: true });
    expect(
      transitionCareerDemo(INITIAL_CAREER_DEMO_STATE, { type: 'launch', target: 'finish' })
    ).toEqual({ kind: 'active', page: 'finish' });
    expect(
      transitionCareerDemo(INITIAL_CAREER_DEMO_STATE, { type: 'launch', target: 'sparks' })
    ).toEqual({ kind: 'active', page: 'sparks', rerollStage: 'reroll2' });
  });

  it('resets page options when switching pages and ignores switching to the same page', () => {
    const preRaceTurn = transitionCareerDemo(INITIAL_CAREER_DEMO_STATE, {
      type: 'launch',
      target: 'pre-race'
    });
    expect(transitionCareerDemo(preRaceTurn, { type: 'set-page', page: 'turn' })).toBe(preRaceTurn);

    const finish = transitionCareerDemo(preRaceTurn, { type: 'set-page', page: 'finish' });
    expect(finish).toEqual({ kind: 'active', page: 'finish' });
    expect(transitionCareerDemo(finish, { type: 'set-page', page: 'finish' })).toBe(finish);

    const sparkRoll = transitionCareerDemo(
      transitionCareerDemo(INITIAL_CAREER_DEMO_STATE, { type: 'launch', target: 'sparks' }),
      { type: 'set-reroll-stage', stage: 'reroll1' }
    );
    expect(sparkRoll).toEqual({ kind: 'active', page: 'sparks', rerollStage: 'reroll1' });
    expect(transitionCareerDemo(sparkRoll, { type: 'set-page', page: 'sparks' })).toBe(sparkRoll);

    const backToSparks = transitionCareerDemo(
      transitionCareerDemo(sparkRoll, { type: 'set-page', page: 'finish' }),
      { type: 'set-page', page: 'sparks' }
    );
    expect(backToSparks).toEqual({ kind: 'active', page: 'sparks', rerollStage: 'reroll2' });
  });

  it('updates turn options only on the turn page and spark stage only on the sparks page', () => {
    const turn = transitionCareerDemo(INITIAL_CAREER_DEMO_STATE, {
      type: 'launch',
      target: 'turn'
    });
    const withEvent = transitionCareerDemo(turn, { type: 'set-show-event', visible: true });
    expect(withEvent).toEqual({
      kind: 'active',
      page: 'turn',
      showEvent: true,
      showPreRace: false
    });
    expect(transitionCareerDemo(withEvent, { type: 'set-show-event', visible: true })).toBe(
      withEvent
    );

    const withPreRace = transitionCareerDemo(withEvent, {
      type: 'set-show-pre-race',
      visible: true
    });
    expect(withPreRace).toEqual({
      kind: 'active',
      page: 'turn',
      showEvent: true,
      showPreRace: true
    });

    const finish = transitionCareerDemo(INITIAL_CAREER_DEMO_STATE, {
      type: 'launch',
      target: 'finish'
    });
    expect(transitionCareerDemo(finish, { type: 'set-show-event', visible: true })).toBe(finish);
    expect(transitionCareerDemo(finish, { type: 'set-reroll-stage', stage: 'initial' })).toBe(
      finish
    );

    const sparks = transitionCareerDemo(INITIAL_CAREER_DEMO_STATE, {
      type: 'launch',
      target: 'sparks'
    });
    const rerolled = transitionCareerDemo(sparks, {
      type: 'set-reroll-stage',
      stage: 'reroll1'
    });
    expect(rerolled).toEqual({ kind: 'active', page: 'sparks', rerollStage: 'reroll1' });
    expect(selectCareerDemoSparkStage(rerolled)).toBe('reroll1');
    expect(transitionCareerDemo(rerolled, { type: 'set-reroll-stage', stage: 'reroll1' })).toBe(
      rerolled
    );
  });

  it('ends demo mode on exit or when a live career starts', () => {
    const active: CareerDemoState = {
      kind: 'active',
      page: 'turn',
      showEvent: true,
      showPreRace: true
    };
    expect(transitionCareerDemo(active, { type: 'exit' })).toBe(INITIAL_CAREER_DEMO_STATE);
    expect(transitionCareerDemo(active, { type: 'live-career' })).toBe(INITIAL_CAREER_DEMO_STATE);
    expect(transitionCareerDemo(INITIAL_CAREER_DEMO_STATE, { type: 'exit' })).toBe(
      INITIAL_CAREER_DEMO_STATE
    );
  });

  it('maps the sample query parameter to a demo launch target', () => {
    expect(careerDemoTargetFromSampleParam('finish')).toBe('finish');
    expect(careerDemoTargetFromSampleParam('sparks')).toBe('sparks');
    expect(careerDemoTargetFromSampleParam('1')).toBe('turn');
    expect(careerDemoTargetFromSampleParam('pre-race')).toBeNull();
    expect(careerDemoTargetFromSampleParam(null)).toBeNull();
  });
});

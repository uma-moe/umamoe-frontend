import { describe, expect, it } from 'vitest';
import {
  INITIAL_CAREER_FINAL_BUY_STATE,
  isCareerFinalBuyOpen,
  selectCareerFinalBuyView,
  transitionCareerFinalBuy,
  type CareerFinalBuyConditions,
  type CareerFinalBuyState
} from './career-final-buy';

const liveConditions: CareerFinalBuyConditions = {
  hasLiveCareer: true,
  hasCareer: true,
  hasPlan: true,
  hasFactors: false,
  phase: null,
  turn: 36,
  maxTurns: 78,
  sampleFinish: false
};

const manualState: CareerFinalBuyState = {
  ...INITIAL_CAREER_FINAL_BUY_STATE,
  preference: 'manual'
};

const dismissedState: CareerFinalBuyState = {
  ...INITIAL_CAREER_FINAL_BUY_STATE,
  preference: 'dismissed'
};

describe('career final buy preference machine', () => {
  it('resets the preference and run observations on a new run', () => {
    const used = transitionCareerFinalBuy(
      transitionCareerFinalBuy(
        transitionCareerFinalBuy(manualState, { type: 'phase', phase: 'pre_complete' }),
        { type: 'home-packet', key: 'cap:36:100601', phase: 'pre_complete' }
      ),
      { type: 'toggle', open: true }
    );

    expect(used).toMatchObject({
      preference: 'dismissed',
      reachedPreComplete: true,
      observedPhase: 'pre_complete',
      homePacketKey: 'cap:36:100601'
    });
    expect(transitionCareerFinalBuy(used, { type: 'run-reset' })).toBe(
      INITIAL_CAREER_FINAL_BUY_STATE
    );
    expect(transitionCareerFinalBuy(INITIAL_CAREER_FINAL_BUY_STATE, { type: 'run-reset' })).toBe(
      INITIAL_CAREER_FINAL_BUY_STATE
    );
  });

  it('marks pre_complete and clears a dismissal without dropping a manual open', () => {
    const fromDismissed = transitionCareerFinalBuy(dismissedState, {
      type: 'phase',
      phase: 'pre_complete'
    });
    expect(fromDismissed).toMatchObject({
      preference: 'auto',
      reachedPreComplete: true,
      observedPhase: 'pre_complete'
    });

    const fromManual = transitionCareerFinalBuy(manualState, {
      type: 'phase',
      phase: 'pre_complete'
    });
    expect(fromManual).toMatchObject({ preference: 'manual', reachedPreComplete: true });

    expect(transitionCareerFinalBuy(fromDismissed, { type: 'phase', phase: 'pre_complete' })).toBe(
      fromDismissed
    );
  });

  it('applies phase transitions for training, skills_shop and other phases', () => {
    expect(
      transitionCareerFinalBuy(manualState, { type: 'phase', phase: 'skills_shop' })
    ).toMatchObject({ preference: 'manual', observedPhase: 'skills_shop' });
    expect(
      transitionCareerFinalBuy(dismissedState, { type: 'phase', phase: 'skills_shop' })
    ).toMatchObject({ preference: 'auto', observedPhase: 'skills_shop' });

    const reached = transitionCareerFinalBuy(INITIAL_CAREER_FINAL_BUY_STATE, {
      type: 'phase',
      phase: 'pre_complete'
    });
    const training = transitionCareerFinalBuy(manualState, {
      type: 'phase',
      phase: 'training'
    });
    expect(training).toMatchObject({ preference: 'auto', observedPhase: 'training' });
    expect(transitionCareerFinalBuy(reached, { type: 'phase', phase: 'training' })).toMatchObject({
      preference: 'auto',
      reachedPreComplete: true
    });

    const inspiration = transitionCareerFinalBuy(manualState, {
      type: 'phase',
      phase: 'inspiration'
    });
    expect(inspiration).toMatchObject({ preference: 'manual', observedPhase: 'inspiration' });
    expect(
      transitionCareerFinalBuy(dismissedState, { type: 'phase', phase: 'complete' })
    ).toMatchObject({ preference: 'dismissed', observedPhase: 'complete' });
  });

  it('resets the preference on a changed home packet outside the end phases only', () => {
    const firstPacket = transitionCareerFinalBuy(manualState, {
      type: 'home-packet',
      key: 'cap:10:100601',
      phase: 'training'
    });
    expect(firstPacket).toMatchObject({
      preference: 'manual',
      homePacketKey: 'cap:10:100601'
    });
    expect(
      transitionCareerFinalBuy(firstPacket, {
        type: 'home-packet',
        key: 'cap:10:100601',
        phase: 'training'
      })
    ).toBe(firstPacket);

    expect(
      transitionCareerFinalBuy(firstPacket, {
        type: 'home-packet',
        key: 'cap:11:100601',
        phase: 'training'
      })
    ).toMatchObject({ preference: 'auto', homePacketKey: 'cap:11:100601' });

    const endPhases = ['pre_complete', 'skills_shop'] as const;
    for (const phase of endPhases) {
      const kept = transitionCareerFinalBuy(
        { ...firstPacket, homePacketKey: 'cap:11:100601' },
        { type: 'home-packet', key: 'cap:12:100601', phase }
      );
      expect(kept, phase).toMatchObject({ preference: 'manual', homePacketKey: 'cap:12:100601' });
    }
  });

  it('toggles between manual open and dismissed', () => {
    const manual = transitionCareerFinalBuy(INITIAL_CAREER_FINAL_BUY_STATE, {
      type: 'toggle',
      open: false
    });
    expect(manual).toMatchObject({ preference: 'manual' });
    expect(transitionCareerFinalBuy(manual, { type: 'toggle', open: false })).toBe(manual);

    const dismissed = transitionCareerFinalBuy(manual, { type: 'toggle', open: true });
    expect(dismissed).toMatchObject({ preference: 'dismissed' });
    expect(transitionCareerFinalBuy(dismissed, { type: 'toggle', open: true })).toBe(dismissed);
  });
});

describe('career final buy view selection', () => {
  it('opens automatically at pre_complete and late skills_shop for a live career', () => {
    const atPreComplete = transitionCareerFinalBuy(INITIAL_CAREER_FINAL_BUY_STATE, {
      type: 'phase',
      phase: 'pre_complete'
    });
    expect(
      selectCareerFinalBuyView(atPreComplete, { ...liveConditions, phase: 'pre_complete' })
    ).toBe('open_auto');

    const atSkillsShop = transitionCareerFinalBuy(atPreComplete, {
      type: 'phase',
      phase: 'skills_shop'
    });
    expect(
      selectCareerFinalBuyView(atSkillsShop, {
        ...liveConditions,
        phase: 'skills_shop',
        turn: 72,
        maxTurns: 78
      })
    ).toBe('open_auto');
    expect(
      selectCareerFinalBuyView(atSkillsShop, {
        ...liveConditions,
        phase: 'skills_shop',
        turn: 78,
        maxTurns: 78
      })
    ).toBe('open_auto');

    const earlyShop = transitionCareerFinalBuy(INITIAL_CAREER_FINAL_BUY_STATE, {
      type: 'phase',
      phase: 'skills_shop'
    });
    expect(
      selectCareerFinalBuyView(earlyShop, {
        ...liveConditions,
        phase: 'skills_shop',
        turn: 36,
        maxTurns: 78
      })
    ).toBe('closed');
  });

  it('does not show the auto open for dismissed, manual, ineligible or demo states', () => {
    const atPreComplete = transitionCareerFinalBuy(INITIAL_CAREER_FINAL_BUY_STATE, {
      type: 'phase',
      phase: 'pre_complete'
    });
    const preComplete = { ...liveConditions, phase: 'pre_complete' as const };

    expect(
      selectCareerFinalBuyView({ ...atPreComplete, preference: 'dismissed' }, preComplete)
    ).toBe('dismissed');
    expect(selectCareerFinalBuyView({ ...atPreComplete, preference: 'manual' }, preComplete)).toBe(
      'open_manual'
    );
    expect(selectCareerFinalBuyView(manualState, liveConditions)).toBe('open_manual');
    expect(selectCareerFinalBuyView(atPreComplete, { ...preComplete, hasCareer: false })).toBe(
      'closed'
    );
    expect(selectCareerFinalBuyView(atPreComplete, { ...preComplete, hasPlan: false })).toBe(
      'closed'
    );
    expect(selectCareerFinalBuyView(atPreComplete, { ...preComplete, hasFactors: true })).toBe(
      'closed'
    );
    expect(selectCareerFinalBuyView(atPreComplete, { ...preComplete, phase: 'complete' })).toBe(
      'closed'
    );
    expect(selectCareerFinalBuyView(atPreComplete, { ...preComplete, hasLiveCareer: false })).toBe(
      'closed'
    );
    expect(selectCareerFinalBuyView(atPreComplete, { ...preComplete, sampleFinish: true })).toBe(
      'open_auto'
    );
    expect(
      selectCareerFinalBuyView(INITIAL_CAREER_FINAL_BUY_STATE, {
        ...liveConditions,
        hasLiveCareer: false,
        phase: null,
        sampleFinish: true
      })
    ).toBe('open_auto');
  });

  it('counts only open_auto and open_manual as an open final buy screen', () => {
    expect(isCareerFinalBuyOpen('open_auto')).toBe(true);
    expect(isCareerFinalBuyOpen('open_manual')).toBe(true);
    expect(isCareerFinalBuyOpen('dismissed')).toBe(false);
    expect(isCareerFinalBuyOpen('closed')).toBe(false);
  });
});

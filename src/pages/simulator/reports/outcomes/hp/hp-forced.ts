import type { ForcedModes } from '../../../requests/stamina-request';
import type { StaminaResult } from '../../../simulator-repository';
import { raceShare } from './hp-needed';

/** The modes the result can rule out or have in every race. */
export type ForcedMode = keyof ForcedModes;
export type Happens = 'random' | 'never' | 'always';

/** How the line under her full spurts names the races without and with each. */
const RACES: Record<ForcedMode, { without: string; with: string }> = {
  spot_struggle: { without: 'without position fight', with: 'with' },
  rushed: { without: 'when not rushed', with: 'when rushed' }
};

/** Below this many races on either side, a difference can be luck. */
const FEWEST_RACES = 30;
/** Share of full spurts a mode has to move before the result mentions it. */
const WORTH_SAYING = 0.25;

export function howOften(forced: ForcedModes, mode: ForcedMode): Happens {
  if (forced[mode] === undefined) return 'random';

  return forced[mode] ? 'always' : 'never';
}

export function withForced(forced: ForcedModes, mode: ForcedMode, happens: Happens): ForcedModes {
  const next = { ...forced };
  if (happens === 'random') delete next[mode];
  else next[mode] = happens === 'always';

  return next;
}

/** Her full spurts without and with the mode that changes them most, when one does. */
export function decidingMode(result: StaminaResult | undefined): string {
  const distribution = result?.distribution;
  if (!distribution) return '';

  const splits = (Object.keys(RACES) as ForcedMode[]).flatMap((mode) => {
    const share = (happened: boolean) => {
      const margins = distribution.full_spurt_margin_hp.filter(
        (_, race) => distribution[mode]?.[race] === happened
      );
      if (margins.length < FEWEST_RACES) return undefined;

      return margins.filter((margin) => margin !== null && margin >= 0).length / margins.length;
    };

    const without = share(false);
    const having = share(true);
    if (without === undefined || having === undefined) return [];

    return [{ mode, without, having, gap: Math.abs(without - having) }];
  });

  const [most] = splits.sort((a, b) => b.gap - a.gap);
  if (!most || most.gap < WORTH_SAYING) return '';

  const races = RACES[most.mode];
  const without = raceShare(most.without, 1) + ' ' + races.without;
  return without + ', ' + raceShare(most.having, 1) + ' ' + races.with;
}

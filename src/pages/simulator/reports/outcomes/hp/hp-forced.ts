import type { ForcedModes } from '../../../requests/stamina-request';
import type { StaminaResult } from '../../../simulator-repository';

/** The modes a click on their chip rules out, then has in every race, then leaves to the race again. */
export type ForcedMode = keyof ForcedModes;

const FORCEABLE: Record<
  ForcedMode,
  { never: string; always: string; without: string; with: string }
> = {
  spot_struggle: {
    never: 'Without position fight',
    always: 'With position fight',
    without: 'without position fight',
    with: 'with'
  },
  rushed: {
    never: 'Never rushed',
    always: 'Always rushed',
    without: 'when not rushed',
    with: 'when rushed'
  }
};

export const FORCED_MODES = Object.keys(FORCEABLE) as ForcedMode[];

/** Below this many races on either side, a difference can be luck. */
const FEWEST_RACES = 30;
/** Share of full spurts a mode has to move before the result mentions it. */
const WORTH_SAYING = 0.25;

export const isForceable = (mode: string | undefined): mode is ForcedMode =>
  mode !== undefined && mode in FORCEABLE;

export const forcedLabel = (mode: ForcedMode, happens: boolean) =>
  happens ? FORCEABLE[mode].always : FORCEABLE[mode].never;

/** The modes forced, in the order the result lists them. */
export function forcedList(forced: ForcedModes): Array<{ mode: ForcedMode; happens: boolean }> {
  return FORCED_MODES.flatMap((mode) => {
    const happens = forced[mode];
    return happens === undefined ? [] : [{ mode, happens }];
  });
}

export function withoutForced(forced: ForcedModes, mode: ForcedMode): ForcedModes {
  const { [mode]: _, ...rest } = forced;
  return rest;
}

/** Left to the race, then never, then in every race, then left to the race again. */
export function nextForced(forced: ForcedModes, mode: ForcedMode): ForcedModes {
  if (forced[mode] === true) return withoutForced(forced, mode);

  return { ...forced, [mode]: forced[mode] === false };
}

/** Her full spurts without and with the mode that changes them most, when one does. */
export function decidingMode(result: StaminaResult | undefined): string {
  const distribution = result?.distribution;
  if (!distribution) return '';

  const splits = FORCED_MODES.flatMap((mode) => {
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

  const says = FORCEABLE[most.mode];
  const percent = (share: number) => Math.round(share * 100) + '% ';
  return percent(most.without) + says.without + ', ' + percent(most.having) + says.with;
}

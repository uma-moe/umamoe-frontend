const QUICK_KEY = 'uma:gacha-quick-pulls';
const SOUND_KEY = 'uma:gacha-pull-sounds';

/** True when the reader asked for pulls without their animations; remembered per device. */
export function readQuickPulls(): boolean {
  try {
    return window.localStorage.getItem(QUICK_KEY) === 'on';
  } catch {
    return false;
  }
}

export function writeQuickPulls(quick: boolean): void {
  try {
    window.localStorage.setItem(QUICK_KEY, quick ? 'on' : 'off');
  } catch {
    /* The choice still holds for this session when storage is blocked. */
  }
}

/** Pulls are heard unless the reader turned their sounds off; remembered per device. */
export function readPullSounds(): boolean {
  try {
    return window.localStorage.getItem(SOUND_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function writePullSounds(enabled: boolean): void {
  try {
    window.localStorage.setItem(SOUND_KEY, enabled ? 'on' : 'off');
  } catch {
    /* The choice still holds for this session when storage is blocked. */
  }
}

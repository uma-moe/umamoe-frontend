import type { RaceReplayRow, TrainingRunRow } from './companion-repository';

type VerifiedRun = Pick<TrainingRunRow, 'verification' | 'verification_reason' | 'kept_until'>;
type VerifiedRace = Pick<RaceReplayRow, 'verification' | 'verification_reason'>;

const RUN_REASONS: Record<string, string> = {
  old_version: 'uploaded by an old Umapyon version',
  no_turns: 'there are no turns to check',
  turns_missing: 'Umapyon did not see every turn',
  started_late: 'Umapyon was started during the career',
  end_unseen: 'Umapyon did not see the end of the career',
  rushed: 'turns were played faster than the game allows',
  copied: 'the same career was already uploaded',
  build_changed: 'the finished Uma does not match the career',
  gain_too_big: 'a turn gained more than the game can give',
  gains_unexplained: 'the stats do not match the turns',
  official_differs: 'the Uma has other values on the official server',
  rating_wrong: 'the rating does not match the finished Uma',
  rating_unknown: 'uma.moe does not know this rating yet',
  local_archive: 'uploaded from a local archive'
};

const RACE_REASONS: Record<string, string> = {
  old_version: 'uploaded by an old Umapyon version',
  not_in_race: 'none of your Umas ran in this race',
  runner_differs: 'an Uma differs from the one you own',
  room_differs: 'the players do not match the room',
  replay_pending: 'uma.moe still checks this race',
  replay_differs: 'the race does not run like its recording',
  not_replayed: 'uma.moe cannot replay this race yet'
};

function withReason(reason: string | undefined): string {
  return reason ? `Not verified: ${reason}` : 'Not verified';
}

export function runVerificationText(run: VerifiedRun): string | null {
  if (!run.verification) return null;
  if (run.verification === 'verified') return 'Verified';

  const text = withReason(RUN_REASONS[run.verification_reason ?? '']);
  return run.kept_until ? `${text}, kept until ${longDate(run.kept_until)}` : text;
}

export function raceVerificationText(race: VerifiedRace): string | null {
  if (!race.verification) return null;
  if (race.verification === 'verified') return 'Verified';

  return withReason(RACE_REASONS[race.verification_reason ?? '']);
}

/** Updating Umapyon is the one reason that the player can do something about in advance. */
export function hasRunOfOldVersion(runs: readonly VerifiedRun[]): boolean {
  return runs.some((run) => run.verification_reason === 'old_version');
}

function longDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
}

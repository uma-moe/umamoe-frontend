import type { TrainingRunRow } from './companion-repository';

type VerifiedRun = Pick<TrainingRunRow, 'verification' | 'kept_until'>;

export function verificationText(run: VerifiedRun): string | null {
  switch (run.verification) {
    case 'verified':
      return 'Verified';
    case 'unchecked':
      return 'No complete log to verify';
    case 'unverified':
      return run.kept_until ? `Unverified, kept until ${longDate(run.kept_until)}` : 'Unverified';
    default:
      return null;
  }
}

export function hasUnverifiedRun(runs: readonly VerifiedRun[]): boolean {
  return runs.some((run) => run.verification === 'unverified');
}

function longDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
}

import type { TrainingRunRow } from './companion-repository';

export type BotVerification = 'verified' | 'mismatch' | 'unseen';

interface VerificationBadge {
  label: string;
  tone: 'success' | 'warning' | 'neutral';
  help: string;
}

const BADGES: Record<BotVerification, VerificationBadge> = {
  verified: {
    label: 'Verified',
    tone: 'success',
    help: 'Our bots saw this veteran in the game with the same stats.'
  },
  mismatch: {
    label: 'Does not match',
    tone: 'warning',
    help: 'Our bots saw this veteran in the game with different stats.'
  },
  unseen: {
    label: 'Not verified yet',
    tone: 'neutral',
    help: 'Our bots have not seen this veteran in Team Trials or a CM practice room.'
  }
};

export function verificationBadge(
  run: Pick<TrainingRunRow, 'bot_verification' | 'region' | 'status'>
): VerificationBadge | null {
  // Bots only read the Global server, so other runs would wait forever.
  if (!run.bot_verification || run.region !== 'global' || run.status !== 'completed') return null;
  return BADGES[run.bot_verification];
}

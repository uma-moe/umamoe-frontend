import { appHttp } from '@/services/http/app-http';

const PATH = '/api/v4/companion/trainer-proofs';

const STATES = ['linked', 'locked', 'needs_career', 'taken', 'refused', 'paused'] as const;

export type TrainerLinkState = (typeof STATES)[number];

export interface TrainerLink {
  accountId: string;
  trainerName: string | null;
  state: TrainerLinkState;
}

export function isLinked(trainer: TrainerLink): boolean {
  return trainer.state === 'linked' || trainer.state === 'locked';
}

function parseTrainerLink(value: unknown): TrainerLink | null {
  if (typeof value !== 'object' || value === null) return null;

  const row = value as Record<string, unknown>;
  const state = STATES.find((known) => known === row.state);
  if (typeof row.account_id !== 'string' || !state) return null;

  return {
    accountId: row.account_id,
    trainerName: typeof row.trainer_name === 'string' ? row.trainer_name : null,
    state
  };
}

/** The trainers that Umapyon saw logging in to the game, latest first. */
export async function loadTrainerLinks(): Promise<TrainerLink[]> {
  const response = await appHttp.request<{ trainers?: unknown }>(PATH);
  if (!Array.isArray(response.trainers)) return [];

  return response.trainers.map(parseTrainerLink).filter((trainer) => trainer !== null);
}

/** A trainer that the player removed stays away until they allow it again. */
export async function allowTrainer(accountId: string): Promise<void> {
  await appHttp.request(`${PATH}/allow`, { method: 'POST', body: { account_id: accountId } });
}

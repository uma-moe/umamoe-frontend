import { appHttp } from '@/services/http/app-http';
import { HttpError } from '@/services/http/http-client';
import type { UmapyonInstallation } from '../companion-live-state';

type Registration = NonNullable<UmapyonInstallation['registration']>;

export type RegistrationResult = 'registered' | 'removed' | 'banned';

const FINAL_REFUSALS: Record<string, RegistrationResult> = {
  companion_installation_revoked: 'removed',
  companion_banned: 'banned'
};

function errorCode(reason: unknown): string | undefined {
  if (!(reason instanceof HttpError)) return undefined;

  const body: unknown = reason.body;
  if (typeof body !== 'object' || body === null || !('code' in body)) return undefined;

  return typeof body.code === 'string' ? body.code : undefined;
}

const SYSTEMS = ['Windows', 'Mac', 'Linux'];

function deviceName(): string {
  const system = SYSTEMS.find((name) => navigator.userAgent.includes(name));

  return system ? `Umapyon on ${system}` : 'Umapyon';
}

/** `reconnect` brings back an installation that the player removed before. */
export async function registerInstallation(
  { key, proof }: Registration,
  reconnect: boolean
): Promise<RegistrationResult> {
  try {
    await appHttp.request('/api/v4/companion/installations', {
      method: 'POST',
      body: { key, proof, device_name: deviceName(), reconnect }
    });
    return 'registered';
  } catch (reason: unknown) {
    const refusal = FINAL_REFUSALS[errorCode(reason) ?? ''];
    if (refusal) return refusal;

    throw reason;
  }
}

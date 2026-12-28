import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseDesktopCompanionStatus, type DesktopCompanionStatus } from '../companion-live-state';
import type { RegistrationResult } from './installation-repository';
import { UmapyonConnection } from './umapyon-connection.svelte';

const USER = '0193a5c0-0000-7000-8000-00000000000a';
const OTHER_USER = '0193a5c0-0000-7000-8000-00000000000b';
const OFFER = { user_id: USER, key: 'key', proof: 'proof' };

function status(installation?: object, branch = 'live'): DesktopCompanionStatus {
  const parsed = parseDesktopCompanionStatus({ companion_version: '1.0.0', branch, installation });
  if (!parsed) throw new Error('The status is not valid');

  return parsed;
}

function setup(...results: Array<RegistrationResult | Error>) {
  const requestRegistration = vi.fn(() => true);
  const confirmRegistration = vi.fn(() => true);
  const register = vi.fn(async (_registration: object, _reconnect: boolean) => {
    const result = results.shift() ?? 'registered';
    if (result instanceof Error) throw result;

    return result;
  });
  const connection = new UmapyonConnection(
    { requestRegistration, confirmRegistration },
    { register, hostname: 'uma.moe' }
  );

  return { connection, requestRegistration, confirmRegistration, register };
}

describe('UmapyonConnection', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('registers the key of a new Umapyon without a click', async () => {
    const { connection, requestRegistration, confirmRegistration, register } = setup();

    connection.follow(status({ state: 'not_connected' }), USER);
    connection.follow(status({ state: 'not_connected' }), USER);
    expect(requestRegistration).toHaveBeenCalledExactlyOnceWith(USER);
    expect(connection.state.kind).toBe('connecting');

    connection.follow(status({ state: 'not_connected', registration: OFFER }), USER);
    await vi.advanceTimersByTimeAsync(0);
    expect(register).toHaveBeenCalledExactlyOnceWith(
      { userId: USER, key: 'key', proof: 'proof' },
      false
    );
    expect(confirmRegistration).toHaveBeenCalledExactlyOnceWith(USER);

    connection.follow(status({ state: 'connected', user_id: USER }), USER);
    expect(connection.state.kind).toBe('connected');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(requestRegistration).toHaveBeenCalledOnce();
  });

  it('asks again when Umapyon does not answer', async () => {
    const { connection, requestRegistration } = setup();

    connection.follow(status({ state: 'not_connected' }), USER);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(requestRegistration).toHaveBeenCalledTimes(2);

    connection.follow(null, USER);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(requestRegistration).toHaveBeenCalledTimes(2);
  });

  it('says what went wrong and tries again', async () => {
    const { connection, register } = setup(new Error('503: down'));

    connection.follow(status({ state: 'not_connected', registration: OFFER }), USER);
    await vi.advanceTimersByTimeAsync(0);
    expect(connection.state).toEqual({ kind: 'connecting', problem: '503: down' });

    await vi.advanceTimersByTimeAsync(15_000);
    expect(register).toHaveBeenCalledTimes(2);
    expect(connection.state).toEqual({ kind: 'connecting', problem: null });
  });

  it('does not loop when the site refuses a key that was just registered', async () => {
    const { connection, register } = setup();

    for (let round = 0; round < 5; round += 1) {
      connection.follow(status({ state: 'not_connected', registration: OFFER }), USER);
      await vi.advanceTimersByTimeAsync(100);
      connection.follow(status({ state: 'connected', user_id: USER }), USER);
    }

    expect(register).toHaveBeenCalledOnce();
  });

  it('brings a removed Umapyon back only when the player asks for it', async () => {
    const { connection, register, confirmRegistration } = setup('removed', 'registered');
    const offered = status({ state: 'not_connected', registration: OFFER });

    connection.follow(offered, USER);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(connection.state.kind).toBe('removed');
    expect(register).toHaveBeenCalledOnce();

    connection.connectAgain();
    await vi.advanceTimersByTimeAsync(0);
    expect(register).toHaveBeenLastCalledWith(expect.anything(), true);
    expect(confirmRegistration).toHaveBeenCalledExactlyOnceWith(USER);
  });

  it('asks Umapyon first when it already knows that it was removed', async () => {
    const { connection, requestRegistration, register } = setup();

    connection.follow(status({ state: 'removed' }), USER);
    expect(requestRegistration).not.toHaveBeenCalled();

    connection.connectAgain();
    expect(requestRegistration).toHaveBeenCalledOnce();
    connection.follow(status({ state: 'removed', registration: OFFER }), USER);
    await vi.advanceTimersByTimeAsync(0);
    expect(register).toHaveBeenCalledExactlyOnceWith(expect.anything(), true);
  });

  it('stops for a banned account', async () => {
    const { connection, register } = setup('banned');

    connection.follow(status({ state: 'not_connected', registration: OFFER }), USER);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(connection.state.kind).toBe('banned');
    expect(register).toHaveBeenCalledOnce();
  });

  it('uploads for whoever is signed in on this PC', async () => {
    const { connection, requestRegistration } = setup();

    connection.follow(status({ state: 'connected', user_id: OTHER_USER }), null);
    expect(connection.state.kind).toBe('connected');
    connection.follow(status({ state: 'connected', user_id: OTHER_USER }), USER);
    expect(requestRegistration).toHaveBeenCalledExactlyOnceWith(USER);
  });

  it('only watches from a second page', () => {
    const { connection, requestRegistration } = setup();

    connection.follow(status({ state: 'not_connected' }), USER, false);
    expect(connection.state.kind).toBe('connecting');
    expect(requestRegistration).not.toHaveBeenCalled();
  });

  it('leaves versions and sites alone that it cannot connect', () => {
    const { connection, requestRegistration } = setup();

    connection.follow(status(), USER);
    expect(connection.state.kind).toBe('outdated');
    connection.follow(status({ state: 'not_connected' }, 'beta'), USER);
    expect(connection.state).toEqual({ kind: 'other-site', site: 'beta.uma.moe' });
    connection.follow(status({ state: 'not_connected' }), null);
    expect(connection.state.kind).toBe('signed-out');
    expect(requestRegistration).not.toHaveBeenCalled();
  });
});

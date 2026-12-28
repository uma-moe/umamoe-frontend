import { fireEvent, render, screen } from '@testing-library/svelte';
import { expect, it, vi } from 'vitest';
import type { UmapyonConnectionState } from './umapyon-connection.svelte';
import UmapyonNotice from './UmapyonNotice.svelte';

function show(state: UmapyonConnectionState) {
  const onConnectAgain = vi.fn();
  render(UmapyonNotice, { props: { state, onConnectAgain } });

  return onConnectAgain;
}

it.each<UmapyonConnectionState>([
  { kind: 'offline' },
  { kind: 'signed-out' },
  { kind: 'connected' },
  { kind: 'connecting', problem: null }
])('stays quiet while nothing is wrong ($kind)', (state) => {
  show(state);
  expect(screen.queryByRole('status')).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
});

it.each<[UmapyonConnectionState, string]>([
  [{ kind: 'outdated' }, 'Update Umapyon'],
  [{ kind: 'banned' }, 'Uploads are blocked'],
  [{ kind: 'other-site', site: 'beta.uma.moe' }, 'Umapyon uses another site'],
  [{ kind: 'connecting', problem: '503: down' }, 'Umapyon is not connected yet']
])('says why nothing is verified', (state, title) => {
  show(state);
  expect(screen.getByText(title)).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();
});

it('connects a removed PC again after a click', async () => {
  const onConnectAgain = show({ kind: 'removed' });
  await fireEvent.click(screen.getByRole('button', { name: 'Connect again' }));
  expect(onConnectAgain).toHaveBeenCalledOnce();
});

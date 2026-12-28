import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TrainerLinks from './TrainerLinks.svelte';

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('@/services/http/app-http', () => ({ appHttp: { request } }));

const TRAINER = '123456789012';
const PATH = '/api/v4/companion/trainer-proofs';

function answerWith(state: string): void {
  request.mockImplementation(async () => ({
    trainers: [
      { account_id: TRAINER, trainer_name: 'Lars', state },
      { account_id: '999999999999', trainer_name: null, state: 'made up' }
    ]
  }));
}

function show(unlinkedTrainerId: string | null = TRAINER) {
  const onLinked = vi.fn();
  const onAllowed = vi.fn();
  render(TrainerLinks, { props: { unlinkedTrainerId, onLinked, onAllowed } });

  return { onLinked, onAllowed };
}

describe('TrainerLinks', () => {
  beforeEach(() => request.mockReset());

  it('asks for nothing when every trainer in the game is linked', () => {
    show(null);
    expect(request).not.toHaveBeenCalled();
  });

  it('tells the page once a login linked the trainer', async () => {
    answerWith('linked');
    const { onLinked } = show();
    await waitFor(() => expect(onLinked).toHaveBeenCalledWith(TRAINER));
    expect(screen.queryByText(/Lars/)).toBeNull();
  });

  it.each([
    ['needs_career', 'Finish a career to link your trainer'],
    ['taken', 'Trainer linked to another account'],
    ['paused', 'Link your trainer with a code']
  ])('explains the state %s', async (state, title) => {
    answerWith(state);
    show();
    expect(await screen.findByText(title)).toBeTruthy();
    expect(screen.getByText(/Lars \(123456789012\)/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Link again' })).toBeNull();
  });

  it('links a removed trainer again only after a click', async () => {
    answerWith('refused');
    const { onAllowed } = show();
    await fireEvent.click(await screen.findByRole('button', { name: 'Link again' }));
    expect(request).toHaveBeenCalledWith(`${PATH}/allow`, {
      method: 'POST',
      body: { account_id: TRAINER }
    });
    await waitFor(() => expect(onAllowed).toHaveBeenCalledOnce());
  });
});

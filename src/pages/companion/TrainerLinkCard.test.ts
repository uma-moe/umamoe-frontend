import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerTrainerLink, loadTrainerLinks, type TrainerLinkState } from './trainer-links';
import TrainerLinkCard from './TrainerLinkCard.svelte';

vi.mock('./trainer-links', () => ({
  loadTrainerLinks: vi.fn(),
  answerTrainerLink: vi.fn()
}));

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
);

const TRAINER_ID = '123456789012';

function trainerIn(state: TrainerLinkState): void {
  vi.mocked(loadTrainerLinks).mockResolvedValue([
    { accountId: TRAINER_ID, trainerName: 'Lars', state }
  ]);
}

function open({ unlinkedTrainerId = TRAINER_ID as string | null, showHints = true } = {}) {
  const onLinked = vi.fn();
  const { container } = render(TrainerLinkCard, { unlinkedTrainerId, showHints, onLinked });

  return { container, onLinked };
}

describe('TrainerLinkCard', () => {
  beforeEach(() => {
    vi.mocked(answerTrainerLink).mockReset().mockResolvedValue();
    vi.mocked(loadTrainerLinks).mockReset().mockResolvedValue([]);
  });

  afterEach(() => vi.useRealTimers());

  it('links a proven trainer only after the player agrees', async () => {
    trainerIn('proven');
    const { onLinked } = open({ showHints: false });

    const agree = await screen.findByRole('button', { name: 'Link trainer' });
    expect(screen.getByText(/Lars \(123456789012\)/)).toBeTruthy();
    expect(answerTrainerLink).not.toHaveBeenCalled();
    await fireEvent.click(agree);

    await waitFor(() => expect(onLinked).toHaveBeenCalledWith(TRAINER_ID));
    expect(answerTrainerLink).toHaveBeenCalledWith(TRAINER_ID, true);
    expect(screen.queryByText('Is this your trainer?')).toBeNull();
  });

  it('does not link a trainer the player rejects', async () => {
    trainerIn('proven');
    const { onLinked } = open();

    await fireEvent.click(await screen.findByRole('button', { name: 'No, do not ask again' }));

    await waitFor(() => expect(answerTrainerLink).toHaveBeenCalledWith(TRAINER_ID, false));
    expect(onLinked).not.toHaveBeenCalled();
  });

  it('keeps the question and says why when linking fails', async () => {
    trainerIn('proven');
    vi.mocked(answerTrainerLink).mockRejectedValue(new Error('Already linked elsewhere'));
    const { onLinked } = open();

    await fireEvent.click(await screen.findByRole('button', { name: 'Link trainer' }));

    expect(await screen.findByText('Already linked elsewhere')).toBeTruthy();
    expect(screen.getByText('Is this your trainer?')).toBeTruthy();
    expect(onLinked).not.toHaveBeenCalled();
  });

  it('points to the code when another account has the trainer', async () => {
    trainerIn('taken');
    open();

    expect(await screen.findByText('Trainer linked to another account')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('keeps hints out of the career view', async () => {
    trainerIn('taken');
    const { container } = open({ showHints: false });

    await waitFor(() => expect(loadTrainerLinks).toHaveBeenCalled());
    expect(container.textContent?.trim()).toBe('');
  });

  it('asks as soon as the finished career is proven', async () => {
    vi.useFakeTimers();
    open();
    await vi.advanceTimersByTimeAsync(0);
    expect(screen.getByText('Link your trainer without a code')).toBeTruthy();

    trainerIn('proven');
    await vi.advanceTimersByTimeAsync(15_000);
    expect(screen.getByText('Is this your trainer?')).toBeTruthy();

    const loads = vi.mocked(loadTrainerLinks).mock.calls.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(loadTrainerLinks).toHaveBeenCalledTimes(loads);
  });
});

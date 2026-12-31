import { fireEvent, render, screen } from '@testing-library/svelte';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import Combobox from './Combobox.svelte';

beforeAll(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
  );
});

async function typeAndPressEnter(query: string, eagerHidden: boolean) {
  const onchange = vi.fn();
  render(Combobox, {
    id: 'skill',
    label: 'Skill',
    action: true,
    options: [
      { value: '1', label: 'Eager', hidden: eagerHidden },
      { value: '2', label: 'Speed Eater' }
    ],
    onchange
  });

  const input = screen.getByRole('combobox', { name: 'Skill' });
  await fireEvent.input(input, { target: { value: query } });
  await fireEvent.keyDown(input, { key: 'Enter' });

  return onchange;
}

describe('Combobox', () => {
  it('chooses the closest match with Enter', async () => {
    const onchange = await typeAndPressEnter('eagr', false);

    expect(onchange).toHaveBeenCalledExactlyOnceWith('1');
  });

  it('does not offer a lookalike for a hidden option', async () => {
    const onchange = await typeAndPressEnter('eager', true);

    expect(onchange).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toContain('No matching options');
  });
});

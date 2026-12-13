import { fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SkillPreview from './SkillPreview.svelte';

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Career priority chips', () => {
  const skill = { skill_id: 17, name: 'Groundwork', icon: 'skill', rarity: 1 };
  const props = {
    label: 'Core',
    ids: [skill.skill_id],
    catalog: new Map([[skill.skill_id, skill]])
  };

  it('keeps the embedded remove button independent of inspection', async () => {
    const onremove = vi.fn();
    render(SkillPreview, { props: { ...props, onremove } });

    const inspect = screen.getByRole('button', { name: 'Inspect Groundwork' });
    const remove = screen.getByRole('button', { name: 'Remove Groundwork' });
    expect(remove.closest('.skill-chip')).toBeTruthy();
    expect(inspect.contains(remove)).toBe(false);

    await fireEvent.click(remove);

    expect(onremove).toHaveBeenCalledWith(skill.skill_id);
    expect(inspect.getAttribute('aria-expanded')).toBe('false');
  });

  it('keeps the inspection action on read-only previews', () => {
    render(SkillPreview, { props });

    expect(screen.getByRole('button', { name: 'Inspect Groundwork' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remove Groundwork' })).toBeNull();
  });
});

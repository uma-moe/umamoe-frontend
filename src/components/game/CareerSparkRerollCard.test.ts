import { render, screen } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SAMPLE_CAREER_FACTORS,
  SAMPLE_CAREER_FACTORS_REROLL_CANDIDATES,
  SAMPLE_FACTORS_CATALOG
} from '@/pages/companion/career/career-sparks';
import CareerSparkRerollCard from './CareerSparkRerollCard.svelte';

const ODDS_TEXT = /God Roll|Top \d|Bottom \d|next try|Reroll again|Use new roll|Keep previous/;

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
);

describe('CareerSparkRerollCard', () => {
  beforeEach(() => localStorage.clear());

  it('shows the rolled sparks without odds or a verdict when learned skills are missing', () => {
    const { container } = render(CareerSparkRerollCard, {
      factors: {
        ...SAMPLE_CAREER_FACTORS,
        candidate_factors: [...SAMPLE_CAREER_FACTORS_REROLL_CANDIDATES],
        reroll_count: 1,
        skill_ids: []
      },
      factorsCatalog: SAMPLE_FACTORS_CATALOG
    });

    expect(screen.queryByText('Not enough data')).not.toBeNull();
    expect(container.querySelectorAll('.roll-white-row').length).toBeGreaterThan(0);
    expect(container.textContent).not.toMatch(ODDS_TEXT);
    expect(container.innerHTML).not.toContain('tier-');
    expect(container.querySelector('.analytics-band')).toBeNull();
  });

  it('does not suggest a reroll after the player confirms the sparks', () => {
    const { container } = render(CareerSparkRerollCard, {
      factors: { ...SAMPLE_CAREER_FACTORS, trained_chara_id: 4073, max_reroll_count: null },
      factorsCatalog: SAMPLE_FACTORS_CATALOG
    });

    expect(screen.getAllByText('No rerolls left').length).toBeGreaterThan(0);
    expect(container.textContent).not.toMatch(/1 reroll left|next try/);
  });

  it('keeps the odds when only the G1 wins are empty', () => {
    const { container } = render(CareerSparkRerollCard, {
      factors: { ...SAMPLE_CAREER_FACTORS, win_saddle_ids: [] },
      factorsCatalog: SAMPLE_FACTORS_CATALOG
    });

    expect(screen.queryByText('Not enough data')).toBeNull();
    expect(container.textContent).toMatch(ODDS_TEXT);
  });
});

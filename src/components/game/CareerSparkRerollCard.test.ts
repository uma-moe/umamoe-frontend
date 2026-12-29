import { render, screen } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SAMPLE_CAREER_FACTORS,
  SAMPLE_CAREER_FACTORS_REROLL_CANDIDATES,
  SAMPLE_FACTORS_CATALOG
} from '@/pages/companion/career/career-sparks';
import { remoteFactorsToMasterCatalog } from '@/pages/companion/career/local-master';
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

  it('resolves race, unique, and inverted white skill sparks from remote factor fallback metadata', () => {
    const remoteCatalog = remoteFactorsToMasterCatalog([
      { id: '30', text: 'Power', type: 0 },
      { id: '330', text: 'Medium', type: 1 },
      { id: '1058010', text: 'I Never Goof Up!', type: 5 },
      { id: '100100', text: 'Japanese Derby', type: 2 },
      { id: '100160', text: 'Tenno Sho (Autumn)', type: 2 },
      { id: '100240', text: 'Hopeful S.', type: 2 },
      { id: '201590', text: 'Uma Stan', type: 3 },
      { id: '201650', text: 'Slipstream', type: 3 },
      { id: '201660', text: "Playtime's Over!", type: 3 }
    ]);

    const { container } = render(CareerSparkRerollCard, {
      factors: {
        ...SAMPLE_CAREER_FACTORS,
        card_id: 105801,
        factors: [301, 3302, 10580101, 1001002, 1001603, 1002402, 2015902, 2016502, 2016602],
        skill_ids: [201591, 201652, 201662],
        win_saddle_ids: [12, 15, 34]
      },
      factorsCatalog: remoteCatalog
    });

    const text = container.textContent ?? '';
    expect(text).toContain('Japanese Derby');
    expect(text).toContain('Tenno Sho (Autumn)');
    expect(text).toContain('Hopeful S.');
    expect(text).toContain('Uma Stan');
    expect(text).toContain('Slipstream');
    expect(text).toContain("Playtime's Over!");
    expect(text).toContain('I Never Goof Up!');
    expect(text).not.toContain('Spark #1001002');
    expect(text).not.toContain('Superstan');
    expect(text).not.toContain('Perfect Spot!');
    expect(text).not.toContain('See Ya Later!');
  });
});

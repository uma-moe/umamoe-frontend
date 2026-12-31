import { cleanup, render, screen } from '@testing-library/svelte';
import { afterEach, assert, beforeEach, expect, it, vi } from 'vitest';
import type { ComponentProps } from 'svelte';
import {
  buildLiveCareerViewModel,
  SAMPLE_CAREER_PACKET,
  SAMPLE_CAREER_TURN
} from '@/pages/companion/career/career-helper';
import {
  DEFAULT_FACILITY_ROW_PREFS,
  readTrainingDisplay
} from '@/pages/companion/career/display/training-display';
import type { CareerScheduledRace } from './career-types';
import FacilityTrainingTable from './FacilityTrainingTable.svelte';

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
  cleanup();
  vi.unstubAllGlobals();
});

const goalRace: CareerScheduledRace = {
  programId: 1,
  turn: 12,
  turnsUntil: 0,
  yearLabel: 'Junior',
  scheduleLabel: 'Jun Late',
  badge: { id: '1', name: 'Junior Make Debut', grade: 'G1' },
  needFanCount: null,
  fanDeficit: 0,
  isGoal: true
};

function renderTrainings(props: Partial<ComponentProps<typeof FacilityTrainingTable>> = {}) {
  const career = buildLiveCareerViewModel({
    turn: SAMPLE_CAREER_TURN,
    packet: SAMPLE_CAREER_PACKET,
    catalog: {
      characters: new Map(),
      supportCards: new Map(),
      skills: new Map(),
      racePrograms: new Map()
    }
  });
  assert(career);
  const display = readTrainingDisplay(null);

  render(FacilityTrainingTable, {
    columns: career.facilities,
    hud: display.hud,
    matrix: display.numbers.matrix,
    ongainmodechange: vi.fn(),
    onviewchange: vi.fn(),
    onopenraces: vi.fn(),
    ...props
  });
}

function metrics() {
  return screen.queryAllByRole('rowheader').map((header) => header.textContent?.trim());
}

function raceAction() {
  const race = screen.getByRole('button', { name: /^Race/ });
  return { isHighlighted: race.classList.contains('is-goal'), text: race.textContent };
}

it('keeps every training row on a normal turn', () => {
  renderTrainings();

  expect(metrics()).toEqual([
    'EV',
    'Total',
    'Stats',
    'SP',
    'Energy',
    'Fail %',
    'Bonus',
    'Partners'
  ]);
  expect(raceAction().isHighlighted).toBe(false);
});

it('shows fewer training rows and highlights the race on a goal race turn', () => {
  renderTrainings({ goalRaceToday: goalRace });

  expect(metrics()).toEqual(['EV', 'Stats', 'Energy', 'Fail %', 'Partners']);
  expect(raceAction().isHighlighted).toBe(true);
  expect(raceAction().text).toContain('Goal');
});

it('hides the trainings only on goal race turns when the player asks for it', () => {
  const rows = { ...DEFAULT_FACILITY_ROW_PREFS, hideOnGoalTurns: true };

  renderTrainings({ rows, goalRaceToday: goalRace });
  expect(metrics()).toEqual([]);
  expect(raceAction().isHighlighted).toBe(true);

  cleanup();
  renderTrainings({ rows });
  expect(metrics()).toHaveLength(8);
});

it('merges Rest and Rec into one action with its shard during Summer Camp', () => {
  const blueShard = {
    label: 'Rec',
    color: 'blue',
    spiritId: 14,
    image: '',
    doubled: true
  } as const;
  const actions = () =>
    screen.getByRole('contentinfo', { name: 'Rest, Recreation, and Race actions' });

  renderTrainings({ isSummerCamp: true, mood: 4, gmActionShards: [blueShard] });
  expect(screen.queryByText('Rest')).toBeNull();
  expect(screen.queryByText('Rec')).toBeNull();
  expect(actions().textContent).toMatch(/Rest & Rec\s*x2\s*Mood \+1, \+40 E/);
  expect(screen.getByTitle(/Mood \+1.*Night Owl.*x2 fragment/)).toBeTruthy();

  cleanup();
  renderTrainings();
  expect(screen.getByText('Rest')).toBeTruthy();
  expect(screen.getByText('Rec')).toBeTruthy();
  expect(screen.queryByText('Rest & Rec')).toBeNull();
});

it('saves the choice to hide the trainings, which is off by default', () => {
  const saved = readTrainingDisplay({ rows: { hideOnGoalTurns: true } });

  expect(readTrainingDisplay(null).rows.hideOnGoalTurns).toBe(false);
  expect(saved.rows.hideOnGoalTurns).toBe(true);
});

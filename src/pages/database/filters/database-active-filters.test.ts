import { describe, expect, it } from 'vitest';
import {
  activeInheritanceFilterCount,
  inheritanceSearchQuery,
  type InheritanceFilterMode,
  type InheritanceSearchFilters
} from '@/lib/inheritance/search/inheritance-search';
import {
  compactStateFromFilters,
  decodeDatabaseFilterState,
  filtersFromCompactState,
  type CompactDatabaseFilterState
} from '../database-preferences';
import { buildActiveDatabaseFilters } from './database-active-filters';

function buildChips(
  filters: InheritanceSearchFilters,
  filterMode: InheritanceFilterMode = 'advanced'
) {
  return buildActiveDatabaseFilters({
    filters,
    filterMode,
    uqlState: 'valid',
    characterOptions: [
      { id: '100101', name: 'Special Week' },
      { id: '100201', name: 'Silence Suzuka' },
      { id: '100301', name: 'Tokai Teio' },
      { id: '105001', name: 'Narita Taishin' }
    ],
    supportOptions: [],
    factorLabels: new Map([
      ['10', 'Speed'],
      ['200010', 'Corner Adept']
    ]),
    includeMaxFollowers: (filters.maxFollowerNum ?? 999) >= 1000,
    onclear: () => {
      filters.uql = '';
    },
    onclearlegacy: () => {
      filters.p2MainCharaId = undefined;
      filters.p2WinSaddle = [];
    },
    onclearmaxfollowers: () => {
      filters.maxFollowerNum = 999;
    }
  });
}

describe('buildActiveDatabaseFilters', () => {
  it('exposes and removes the shared mcwc=20 filter payload in both advanced and basic modes', () => {
    const compact = decodeDatabaseFilterState('eyJtY3djIjoyMH0=');
    const filters = filtersFromCompactState(compact, 'advanced');

    expect(activeInheritanceFilterCount(filters)).toBe(1);

    const basicChips = buildChips(filters, 'basic');
    expect(basicChips.map((chip) => chip.label)).toEqual(['Main common factors ≥ 20']);

    const advancedChips = buildChips(filters, 'advanced');
    expect(advancedChips.map((chip) => chip.label)).toEqual(['Main common factors ≥ 20']);

    advancedChips[0]!.remove();

    expect(activeInheritanceFilterCount(filters)).toBe(0);
    expect(compactStateFromFilters(filters, compact)).toEqual({});
    expect(inheritanceSearchQuery(filters, 0, 12).get('min_main_common_white_count')).toBeNull();
  });

  it('produces removable chips for every main white category, parent slot, and standalone limit break', () => {
    const cases: Array<{ compact: CompactDatabaseFilterState; label: string; queryParam: string }> =
      [
        {
          compact: { mcwc: 20 },
          label: 'Main common factors ≥ 20',
          queryParam: 'min_main_common_white_count'
        },
        {
          compact: { mcws: 12 },
          label: 'Main common stars ≥ 12',
          queryParam: 'min_main_common_white_stars_sum'
        },
        {
          compact: { mswc: 2 },
          label: 'Main scenario factors ≥ 2',
          queryParam: 'min_main_scenario_white_count'
        },
        {
          compact: { msws: 5 },
          label: 'Main scenario stars ≥ 5',
          queryParam: 'min_main_scenario_white_stars_sum'
        },
        {
          compact: { mrwc: 3 },
          label: 'Main race factors ≥ 3',
          queryParam: 'min_main_race_white_count'
        },
        {
          compact: { mrws: 7 },
          label: 'Main race stars ≥ 7',
          queryParam: 'min_main_race_white_stars_sum'
        },
        {
          compact: { mmwc: 4 },
          label: 'Main white factors ≥ 4',
          queryParam: 'min_main_white_count'
        },
        {
          compact: { t: [null, null, 100201, null, null, null, null] },
          label: 'Great parent 1: Silence Suzuka',
          queryParam: 'parent_left_id'
        },
        {
          compact: { t: [null, null, null, 100301, null, null, null] },
          label: 'Great parent 2: Tokai Teio',
          queryParam: 'parent_right_id'
        },
        { compact: { lb: 4 }, label: 'Support LB ≥ 4', queryParam: 'min_limit_break' }
      ];

    for (const entry of cases) {
      const filters = filtersFromCompactState(entry.compact, 'advanced');
      const chips = buildChips(filters, 'advanced');

      expect(activeInheritanceFilterCount(filters)).toBe(1);
      expect(chips.map((chip) => chip.label)).toEqual([entry.label]);

      chips[0]!.remove();

      expect(activeInheritanceFilterCount(filters)).toBe(0);
      expect(compactStateFromFilters(filters, entry.compact)).toEqual({});
      expect(inheritanceSearchQuery(filters, 0, 12).get(entry.queryParam)).toBeNull();
    }
  });

  it('clears persisted imp, optional white, and lineage white entries when their chips are removed', () => {
    const compact: CompactDatabaseFilterState = {
      imp: [105001],
      ow: [[200010, 1]],
      lw: [200010]
    };

    const filters = filtersFromCompactState(compact, 'advanced');
    const chips = buildChips(filters, 'advanced');

    expect(chips.map((chip) => chip.label)).toEqual([
      'Allow main: Narita Taishin',
      'Preferred: Corner Adept 1–9★',
      'Lineage: Corner Adept 1–9★'
    ]);

    for (const chip of chips) chip.remove();

    expect(activeInheritanceFilterCount(filters)).toBe(0);
    expect(compactStateFromFilters(filters, compact)).toEqual({});

    const query = inheritanceSearchQuery(filters, 0, 12);
    expect(query.get('main_parent_id')).toBeNull();
    expect(query.get('optional_white_sparks')).toBeNull();
    expect(query.get('lineage_white')).toBeNull();
  });

  it('hides form chips in UQL mode and hides UQL chips in form mode', () => {
    const filters = filtersFromCompactState({ mcwc: 20, uql: 'Speed >= 6' }, 'uql');

    expect(buildChips(filters, 'uql').map((chip) => chip.label)).toEqual(['UQL: Active']);
    expect(buildChips(filters, 'advanced').map((chip) => chip.label)).toEqual([
      'Main common factors ≥ 20'
    ]);
  });
});

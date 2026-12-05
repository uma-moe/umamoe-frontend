import type {
  CharacterPickerOption,
  SupportCardPickerOption
} from '@/components/pickers/picker-types';
import { scenarioLabel } from '@/lib/game-data/scenarios';
import type {
  InheritanceFilterMode,
  InheritanceSearchFilters,
  TrainerNameMatch
} from '@/lib/inheritance/search/inheritance-search';
import type { UqlValidation } from '@/lib/inheritance/uql/uql';

export type ActiveChipTone =
  | 'blue'
  | 'pink'
  | 'green'
  | 'white'
  | 'optional'
  | 'character'
  | 'exclude'
  | 'support'
  | 'default';

export interface ActiveFilterView {
  id: string;
  label: string;
  tone: ActiveChipTone;
  remove: () => void;
}

export interface BuildActiveDatabaseFiltersOptions {
  filters: InheritanceSearchFilters;
  filterMode: InheritanceFilterMode;
  uqlState: UqlValidation['state'];
  characterOptions: Pick<CharacterPickerOption, 'id' | 'name'>[];
  supportOptions: SupportCardPickerOption[];
  factorLabels: ReadonlyMap<string, string>;
  legacyName?: string;
  sharedLegacyLabel?: string;
  includeMaxFollowers: boolean;
  onclear: () => void;
  onclearlegacy: () => void;
  onclearmaxfollowers: () => void;
}

const trainerNameMatchLabels = {
  contains: '',
  exact: ' (exact)',
  exact_case: ' (exact, case-sensitive)'
} satisfies Record<TrainerNameMatch, string>;

const characterGroups = [
  ['mainParentIds', 'Allow main', 'character'],
  ['includeParentIds', 'Allow great', 'character'],
  ['excludeMainParentIds', 'Hide main', 'exclude'],
  ['excludeParentIds', 'Hide great', 'exclude']
] as const satisfies ReadonlyArray<
  readonly [keyof InheritanceSearchFilters, string, ActiveChipTone]
>;

const factorGroups = [
  ['blue', 'Blue', 'blue'],
  ['pink', 'Pink', 'pink'],
  ['green', 'Green', 'green'],
  ['white', 'White', 'white'],
  ['mainBlue', 'Main blue', 'blue'],
  ['mainPink', 'Main pink', 'pink'],
  ['mainGreen', 'Main green', 'green'],
  ['mainWhite', 'Main white', 'white'],
  ['optionalWhite', 'Preferred', 'optional'],
  ['optionalMainWhite', 'Preferred main', 'optional'],
  ['lineageWhite', 'Lineage', 'optional']
] as const satisfies ReadonlyArray<
  readonly [keyof InheritanceSearchFilters, string, ActiveChipTone]
>;

const scalarGroups = [
  ['minWinCount', 'Wins ≥', 'default'],
  ['minWhiteCount', 'White factors ≥', 'white'],
  ['minBlueStarsSum', 'Blue stars ≥', 'blue'],
  ['minPinkStarsSum', 'Pink stars ≥', 'pink'],
  ['minGreenStarsSum', 'Green stars ≥', 'green'],
  ['minWhiteStarsSum', 'White stars ≥', 'white'],
  ['minCommonWhiteCount', 'Common factors ≥', 'white'],
  ['minCommonWhiteStarsSum', 'Common stars ≥', 'white'],
  ['minScenarioWhiteCount', 'Scenario factors ≥', 'white'],
  ['minScenarioWhiteStarsSum', 'Scenario stars ≥', 'white'],
  ['minRaceWhiteCount', 'Race factors ≥', 'white'],
  ['minRaceWhiteStarsSum', 'Race stars ≥', 'white'],
  ['minMainCommonWhiteCount', 'Main common factors ≥', 'white'],
  ['minMainCommonWhiteStarsSum', 'Main common stars ≥', 'white'],
  ['minMainScenarioWhiteCount', 'Main scenario factors ≥', 'white'],
  ['minMainScenarioWhiteStarsSum', 'Main scenario stars ≥', 'white'],
  ['minMainRaceWhiteCount', 'Main race factors ≥', 'white'],
  ['minMainRaceWhiteStarsSum', 'Main race stars ≥', 'white'],
  ['minMainWhiteCount', 'Main white factors ≥', 'white']
] as const satisfies ReadonlyArray<
  readonly [keyof InheritanceSearchFilters, string, ActiveChipTone]
>;

export function buildActiveDatabaseFilters({
  filters,
  filterMode,
  uqlState,
  characterOptions,
  supportOptions,
  factorLabels,
  legacyName,
  sharedLegacyLabel,
  includeMaxFollowers,
  onclear,
  onclearlegacy,
  onclearmaxfollowers
}: BuildActiveDatabaseFiltersOptions): ActiveFilterView[] {
  const views: ActiveFilterView[] = [];
  const add = (id: string, label: string, tone: ActiveChipTone, remove: () => void) =>
    views.push({ id, label, tone, remove });

  if (filterMode === 'uql') {
    if (filters.uql?.trim())
      add('uql', `UQL: ${uqlState === 'valid' ? 'Active' : 'Editing'}`, 'default', onclear);
    return views;
  }

  const characterName = (id: number) =>
    characterOptions.find((option) =>
      id >= 10000 ? Number(option.id) === id : Math.floor(Number(option.id) / 100) === id
    )?.name ?? `Character ${id}`;

  if (filters.playerCharaId)
    add('target', `Target: ${characterName(filters.playerCharaId)}`, 'character', () => {
      filters.playerCharaId = undefined;
    });

  if (filters.parentLeftId)
    add(
      'parent-left',
      `Great parent 1: ${characterName(filters.parentLeftId)}`,
      'character',
      () => {
        filters.parentLeftId = undefined;
      }
    );

  if (filters.parentRightId)
    add(
      'parent-right',
      `Great parent 2: ${characterName(filters.parentRightId)}`,
      'character',
      () => {
        filters.parentRightId = undefined;
      }
    );

  if (legacyName !== undefined)
    add('legacy', `Legacy: ${legacyName}`, 'character', () => onclearlegacy());
  else if (sharedLegacyLabel) add('legacy', sharedLegacyLabel, 'character', () => onclearlegacy());

  if (filters.trainerId?.trim())
    add('trainer-id', `Trainer ID: ${filters.trainerId.trim()}`, 'default', () => {
      filters.trainerId = undefined;
    });

  if (filters.trainerName?.trim())
    add(
      'trainer-name',
      `Username${trainerNameMatchLabels[filters.trainerNameMatch ?? 'contains']}: ${filters.trainerName.trim()}`,
      'default',
      () => {
        filters.trainerName = undefined;
        filters.trainerNameMatch = 'contains';
      }
    );

  for (const [key, prefix, tone] of characterGroups) {
    const ids = filters[key];
    ids.forEach((id, index) =>
      add(`${String(key)}-${id}-${index}`, `${prefix}: ${characterName(id)}`, tone, () => {
        filters[key] = ids.filter((_, itemIndex) => itemIndex !== index);
        if (key === 'mainParentIds')
          filters.includeMainParentIds = filters.includeMainParentIds.filter((item) => item !== id);
      })
    );
  }

  for (const [key, prefix, tone] of factorGroups) {
    const requirements = filters[key];
    requirements.forEach((requirement, index) => {
      if (
        !Number.isFinite(requirement.factorId) ||
        requirement.factorId < 0 ||
        (requirement.factorId === 0 && (tone === 'white' || tone === 'optional'))
      )
        return;

      const starRange =
        requirement.maximumStars && requirement.maximumStars !== requirement.minimumStars
          ? `${requirement.minimumStars}–${requirement.maximumStars}★`
          : `${requirement.minimumStars}★`;

      const range =
        requirement.metric === 'occurrences'
          ? `${requirement.minimumOccurrences ?? 0}–${requirement.maximumOccurrences ?? 3}×`
          : starRange;

      add(
        `${String(key)}-${requirement.factorId}-${index}`,
        `${prefix}: ${requirement.factorId === 0 ? 'Any' : (factorLabels.get(String(requirement.factorId)) ?? requirement.factorId)} ${range}`,
        tone,
        () => {
          filters[key] = requirements.filter((_, itemIndex) => itemIndex !== index);
          if (key === 'optionalWhite')
            filters.optionalWhiteIds = filters.optionalWhiteIds.filter(
              (id) => id !== requirement.factorId
            );
          else if (key === 'lineageWhite')
            filters.lineageWhiteIds = filters.lineageWhiteIds.filter(
              (id) => id !== requirement.factorId
            );
        }
      );
    });
  }

  if (filters.supportCardId)
    add(
      'support',
      `Support: ${supportOptions.find((option) => Number(option.id) === filters.supportCardId)?.title ?? filters.supportCardId}${filters.minLimitBreak ? `, LB${filters.minLimitBreak}` : ''}`,
      'support',
      () => {
        filters.supportCardId = undefined;
        filters.minLimitBreak = undefined;
      }
    );
  else if (filters.minLimitBreak && filters.minLimitBreak > 0)
    add('min-limit-break', `Support LB ≥ ${filters.minLimitBreak}`, 'support', () => {
      filters.minLimitBreak = undefined;
    });

  filters.scenarioIds.forEach((id) =>
    add(`scenario-${id}`, `Scenario: ${scenarioLabel(id) ?? id}`, 'default', () => {
      filters.scenarioIds = filters.scenarioIds.filter((value) => value !== id);
    })
  );

  for (const [key, prefix, tone] of scalarGroups) {
    const value = filters[key];
    if (typeof value === 'number' && value > 0)
      add(String(key), `${prefix} ${value}`, tone, () => {
        filters[key] = undefined;
      });
  }

  if ((filters.minParentRank ?? 1) > 1)
    add('minParentRank', `Rank ≥ ${filters.minParentRank}`, 'default', () => {
      filters.minParentRank = 1;
    });

  if (includeMaxFollowers)
    add('max-followers', 'Max followers: Included', 'default', onclearmaxfollowers);

  if (filters.raceSchedule.length)
    add(
      'races',
      `${filters.raceSchedule.length} required race${filters.raceSchedule.length === 1 ? '' : 's'}`,
      'default',
      () => {
        filters.raceSchedule = [];
        filters.mainWinSaddle = [];
      }
    );

  return views;
}

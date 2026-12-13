import { parseConditions } from '@/lib/game-data/skills/skill-conditions';
import type { SkillData } from '@/lib/game-data/skills/skills';
import { cmGet, snapshotPath } from '@/pages/competitive/champions-meeting/cm-data';
import {
  skillStyles,
  type SkillOverview
} from '@/pages/competitive/champions-meeting/cm-exploration';
import {
  loadScope,
  type SkillPoint,
  type StyleKey
} from '@/pages/tools/skill-explorer/skill-explorer-data';
import { readCachedCmJson, writeCachedCmJson } from './setup-cm-cache';
import { clearCmDeckCache, loadSetupCmSnapshots } from './setup-cm-decks';
import {
  SETUP_DISTANCES,
  SETUP_STYLES,
  type SetupDistance,
  type SetupStyle
} from './setup-library';

export interface SetupCmSkillMetric {
  skillId: number;
  players: number;
  pickPct: number;
  winPct: number;
  expectedWinPts: number | null;
  source: 'cm' | 'explorer';
}

export interface SetupCmSkillDataset {
  metrics: Map<number, SetupCmSkillMetric>;
  sourceLabel: string;
  source: 'cm' | 'explorer' | 'none';
  snapshotCount: number;
}

const SNAPSHOT_TTL_MS = 7 * 24 * 60 * 60_000;
const overviewCache = new Map<string, Promise<SkillOverview | null>>();

function fetchSnapshotOverview(snapshotId: string): Promise<SkillOverview | null> {
  const cached = overviewCache.get(snapshotId);
  if (cached) return cached;

  const cacheKey = `skill-overview-v1:${snapshotId}`;
  const req = (async (): Promise<SkillOverview | null> => {
    const persisted = await readCachedCmJson<SkillOverview>(cacheKey, SNAPSHOT_TTL_MS);
    if (persisted && Array.isArray(persisted.rows) && persisted.rows.length > 0) {
      return persisted;
    }

    const fresh = await cmGet<SkillOverview>(
      snapshotPath(snapshotId, 'skills/overview'),
      undefined,
      snapshotId
    ).catch(() => null);

    if (!fresh || !Array.isArray(fresh.rows) || fresh.rows.length === 0) {
      overviewCache.delete(snapshotId);
      return null;
    }

    void writeCachedCmJson(cacheKey, fresh);
    return fresh;
  })();

  overviewCache.set(snapshotId, req);
  return req;
}

export function clearCmSkillCache(): void {
  overviewCache.clear();
  clearCmDeckCache();
}

export function prewarmSetupCmSkills(): void {
  if (typeof fetch === 'undefined') return;
  void loadSetupCmSkills([], [], 'all');
}

export function skillMatchesFilters(
  skill: SkillData,
  distances: readonly SetupDistance[],
  styles: readonly SetupStyle[]
): boolean {
  if (distances.length === 0 && styles.length === 0) return true;

  const cond = skill.conditions?.trim() ?? '';
  if (!cond) return true;

  const wantedDistanceValues = new Set<number>(
    distances.map((d) => Number(SETUP_DISTANCES.find((entry) => entry.id === d)?.explorerKey ?? 0))
  );
  const wantedStyleValues = new Set<number>(
    styles.map((s) => Number(SETUP_STYLES.find((entry) => entry.id === s)?.explorerKey ?? 0))
  );

  if (/[=<>!]/.test(cond)) {
    const alts = parseConditions(cond);
    if (alts.length === 0) return true;
    return alts.some((terms) => {
      const distAllowed = new Set<number>();
      const styleAllowed = new Set<number>();
      for (const term of terms) {
        if (term.op !== '==') continue;
        if (term.key === 'distance_type') distAllowed.add(term.value);
        if (term.key === 'running_style') styleAllowed.add(term.value);
      }
      const distOk =
        distances.length === 0 ||
        distAllowed.size === 0 ||
        [...distAllowed].some((v) => wantedDistanceValues.has(v));
      const styleOk =
        styles.length === 0 ||
        styleAllowed.size === 0 ||
        [...styleAllowed].some((v) => wantedStyleValues.has(v));
      return distOk && styleOk;
    });
  }

  const lower = cond.toLowerCase();
  if (distances.length > 0) {
    const mentioned = new Set<SetupDistance>();
    if (/\b(sprint|short)\b/.test(lower)) mentioned.add('sprint');
    if (/\bmile\b/.test(lower)) mentioned.add('mile');
    if (/\b(medium|middle)\b/.test(lower)) mentioned.add('medium');
    if (/\blong\b/.test(lower)) mentioned.add('long');
    if (mentioned.size > 0 && !distances.some((d) => mentioned.has(d))) return false;
  }
  if (styles.length > 0) {
    const mentioned = new Set<SetupStyle>();
    if (/\bfront\b/.test(lower)) mentioned.add('front');
    if (/\bpace\b/.test(lower)) mentioned.add('pace');
    if (/\blate\b/.test(lower)) mentioned.add('late');
    if (/\bend\b/.test(lower)) mentioned.add('end');
    if (mentioned.size > 0 && !styles.some((s) => mentioned.has(s))) return false;
  }
  return true;
}

export function aggregateCmOverviews(
  overviews: readonly SkillOverview[],
  styles: readonly SetupStyle[]
): Map<number, SetupCmSkillMetric> {
  const wantedStyleIds =
    styles.length === 0
      ? null
      : new Set(
          styles
            .map((s) => SETUP_STYLES.find((entry) => entry.id === s)?.cmStyleId)
            .filter((v): v is number => v !== undefined)
        );

  const grouped = new Map<
    number,
    { players: number; active: number; wins: number; owned: number }
  >();

  let totalEntriesAcrossSnapshots = 0;
  let totalPlayersAcrossSnapshots = 0;

  for (const overview of overviews) {
    const popEntries = Object.entries(overview.populationByStyle ?? {});
    const styleEntriesPool =
      wantedStyleIds === null
        ? popEntries.reduce((sum, [, pair]) => sum + (pair?.[0] ?? 0), 0)
        : popEntries.reduce((sum, [key, pair]) => {
            const id = skillStyles[key];
            return id !== undefined && wantedStyleIds.has(id) ? sum + (pair?.[0] ?? 0) : sum;
          }, 0);

    totalEntriesAcrossSnapshots += styleEntriesPool;
    totalPlayersAcrossSnapshots += Math.max(1, overview.players);

    const perSnapshotSeen = new Set<number>();
    for (const row of overview.rows) {
      const [skillId, styleKey, owners, owned, active, , , wins] = row;
      const styleId = skillStyles[styleKey];
      if (wantedStyleIds !== null && (styleId === undefined || !wantedStyleIds.has(styleId))) {
        continue;
      }
      const acc = grouped.get(skillId) ?? {
        players: 0,
        active: 0,
        wins: 0,
        owned: 0
      };
      if (wantedStyleIds === null) {
        if (!perSnapshotSeen.has(skillId)) {
          perSnapshotSeen.add(skillId);
          acc.players += overview.allPlayerCounts?.[skillId] ?? owners;
        }
      } else {
        acc.players += owners;
      }
      acc.owned += owned;
      acc.active += active;
      acc.wins += wins;
      grouped.set(skillId, acc);
    }
  }

  const useEntryDenominator = totalEntriesAcrossSnapshots > 0;
  const denominator = Math.max(
    1,
    useEntryDenominator ? totalEntriesAcrossSnapshots : totalPlayersAcrossSnapshots
  );
  const metrics = new Map<number, SetupCmSkillMetric>();
  for (const [skillId, acc] of grouped.entries()) {
    const numerator = useEntryDenominator ? acc.owned : acc.players;
    const pickPct = Math.min(100, (numerator / denominator) * 100);
    const winPct = acc.active > 0 ? (acc.wins / acc.active) * 100 : Number.NaN;
    metrics.set(skillId, {
      skillId,
      players: acc.players,
      pickPct,
      winPct,
      expectedWinPts: null,
      source: 'cm'
    });
  }
  return metrics;
}

async function loadExplorerFallback(
  distances: readonly SetupDistance[],
  styles: readonly SetupStyle[]
): Promise<SetupCmSkillDataset> {
  const distanceKeys: Array<'all' | '1' | '2' | '3' | '4'> =
    distances.length === 0
      ? ['all']
      : distances.map((d) => SETUP_DISTANCES.find((e) => e.id === d)?.explorerKey ?? 'all');
  const styleKeys: StyleKey[] =
    styles.length === 0
      ? ['all']
      : styles.map((s) => SETUP_STYLES.find((e) => e.id === s)?.explorerKey ?? 'all');

  const scopes = await Promise.all(
    distanceKeys.map((distance) =>
      loadScope({ kind: 'group', surface: 'all', distance }).catch(() => null)
    )
  );
  const valid = scopes.filter((s): s is NonNullable<typeof s> => s !== null);
  if (valid.length === 0) {
    return { metrics: new Map(), sourceLabel: 'Catalog order', source: 'none', snapshotCount: 0 };
  }

  const sums = new Map<number, { expected: number; rate: number; win: number; count: number }>();
  for (const scope of valid) {
    for (const sk of styleKeys) {
      const list: SkillPoint[] = scope.styles[sk]?.length ? scope.styles[sk] : scope.styles.all;
      for (const point of list) {
        const entry = sums.get(point.skillId) ?? { expected: 0, rate: 0, win: 0, count: 0 };
        entry.expected += point.expected;
        entry.rate += point.rate;
        entry.win += point.win;
        entry.count += 1;
        sums.set(point.skillId, entry);
      }
    }
  }

  const metrics = new Map<number, SetupCmSkillMetric>();
  for (const [skillId, entry] of sums.entries()) {
    const avgExpected = entry.expected / Math.max(1, entry.count);
    const avgRate = entry.rate / Math.max(1, entry.count);
    const avgWin = entry.win / Math.max(1, entry.count);
    metrics.set(skillId, {
      skillId,
      players: Math.round(avgExpected * 100),
      pickPct: Math.min(100, avgRate * 100),
      winPct: avgWin,
      expectedWinPts: avgExpected,
      source: 'explorer'
    });
  }

  return {
    metrics,
    sourceLabel: 'Skill Explorer model',
    source: 'explorer',
    snapshotCount: valid.length
  };
}

export async function loadSetupCmSkills(
  distances: readonly SetupDistance[],
  styles: readonly SetupStyle[],
  snapshotId = 'all'
): Promise<SetupCmSkillDataset> {
  if (typeof fetch === 'undefined') {
    return { metrics: new Map(), sourceLabel: 'Catalog order', source: 'none', snapshotCount: 0 };
  }

  try {
    const snapshots = await loadSetupCmSnapshots();
    const chosenSnapshots: typeof snapshots = [];
    let selectedSnapLabel: string | null = null;

    if (snapshotId && snapshotId !== 'all') {
      const match = snapshots.find((snap) => snap.id === snapshotId && snap.hasSkillAnalysis);
      if (match) {
        chosenSnapshots.push(match);
        selectedSnapLabel = match.label;
      }
    } else {
      const wantedDistances = new Set(distances);
      const seenDistances = new Set<string>();
      for (const snapshot of snapshots) {
        if (!snapshot.hasSkillAnalysis) continue;
        if (
          distances.length > 0 &&
          (!snapshot.distance || !wantedDistances.has(snapshot.distance))
        ) {
          continue;
        }
        const bucketKey = snapshot.distance ?? snapshot.id;
        if (seenDistances.has(bucketKey)) continue;
        seenDistances.add(bucketKey);
        chosenSnapshots.push(snapshot);
        if (distances.length === 0 && chosenSnapshots.length >= 4) break;
      }
    }

    if (chosenSnapshots.length > 0) {
      const overviews = (
        await Promise.all(chosenSnapshots.map((snap) => fetchSnapshotOverview(snap.id)))
      ).filter((item): item is SkillOverview => item !== null && item.rows.length > 0);

      if (overviews.length > 0) {
        const metrics = aggregateCmOverviews(overviews, styles);
        const distPart =
          distances.length === 0
            ? 'All distances'
            : distances.map((d) => SETUP_DISTANCES.find((e) => e.id === d)?.short ?? d).join(' / ');
        const stylePart =
          styles.length === 0
            ? 'All styles'
            : styles.map((s) => SETUP_STYLES.find((e) => e.id === s)?.short ?? s).join(' / ');
        return {
          metrics,
          sourceLabel: selectedSnapLabel
            ? `${selectedSnapLabel} (${stylePart})`
            : `CM data (${distPart}, ${stylePart})`,
          source: 'cm',
          snapshotCount: overviews.length
        };
      }
    }
  } catch {
    return loadExplorerFallback(distances, styles);
  }

  return loadExplorerFallback(distances, styles);
}

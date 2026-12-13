import type { SelectOption } from '@/components/controls/SelectField.svelte';
import { cmGet, loadCmManifest, snapshotPath } from '@/pages/competitive/champions-meeting/cm-data';
import type { Performer, TeamSearchResponse } from '@/pages/competitive/hakuraku-types';
import { readCachedCmJson, writeCachedCmJson } from './setup-cm-cache';
import {
  SETUP_DISTANCES,
  SETUP_STYLES,
  type SetupDistance,
  type SetupStyle
} from './setup-library';

export interface SetupCmSnapshotOption {
  id: string;
  label: string;
  distance: SetupDistance | null;
  hasSkillAnalysis: boolean;
}

export interface SetupCmSupportMetric {
  supportCardId: number;
  decks: number;
  usagePct: number;
  avgLb: number;
}

export interface SetupCmDeckDataset {
  metrics: Map<number, SetupCmSupportMetric>;
  deckCount: number;
  sourceLabel: string;
  source: 'cm' | 'none';
}

interface CompactSnapshotDeckCounts {
  deckCount: number;
  entries: Array<[number, number, number]>;
}

const MANIFEST_TTL_MS = 15 * 60_000;
const SNAPSHOT_TTL_MS = 7 * 24 * 60 * 60_000;
const MIN_STYLE_DECKS_FROM_ALL = 20;
const TEAM_SAMPLE_LIMIT = 40;

const snapshotListCache = { promise: null as Promise<SetupCmSnapshotOption[]> | null };
const deckCountsCache = new Map<string, Promise<CompactSnapshotDeckCounts | null>>();

function inferDistanceFromCourse(
  course: string | undefined,
  courseDistance: string | undefined
): SetupDistance | null {
  const raw = (courseDistance ?? '').trim().toLowerCase();
  if (raw === 'sprint' || raw === 'short') return 'sprint';
  if (raw === 'mile') return 'mile';
  if (raw === 'medium' || raw === 'middle') return 'medium';
  if (raw === 'long') return 'long';

  if (!course) return null;
  const match = course.match(/(\d{3,4})\s*m/i);
  if (!match) return null;
  const meters = Number(match[1]);
  if (!Number.isFinite(meters)) return null;
  if (meters <= 1400) return 'sprint';
  if (meters <= 1800) return 'mile';
  if (meters <= 2400) return 'medium';
  return 'long';
}

function summarizeTeams(
  teams: readonly Performer[],
  styleId: number | null
): CompactSnapshotDeckCounts {
  const counts = new Map<number, { decks: number; lbSum: number }>();
  let deckCount = 0;

  for (const team of teams) {
    for (const member of team.members) {
      if (!member.deck || member.deck.length === 0) continue;
      if (styleId !== null && member.style !== styleId) continue;

      deckCount += 1;
      const seenInDeck = new Set<number>();
      for (const entry of member.deck) {
        const cardId = Number(entry.id);
        if (!Number.isInteger(cardId) || cardId <= 0 || seenInDeck.has(cardId)) continue;
        seenInDeck.add(cardId);
        const acc = counts.get(cardId) ?? { decks: 0, lbSum: 0 };
        acc.decks += 1;
        acc.lbSum += Number.isFinite(entry.lb) ? Math.max(0, Math.min(4, entry.lb)) : 0;
        counts.set(cardId, acc);
      }
    }
  }

  return {
    deckCount,
    entries: [...counts.entries()].map(([cardId, acc]) => [cardId, acc.decks, acc.lbSum])
  };
}

function cacheKeyFor(snapshotId: string, styleId: number | null): string {
  return `deck-counts-v1:${snapshotId}:${styleId ?? 'all'}`;
}

function seedStyleCountsFromAll(snapshotId: string, teams: readonly Performer[]): void {
  for (const style of SETUP_STYLES) {
    const styleKey = cacheKeyFor(snapshotId, style.cmStyleId);
    if (deckCountsCache.has(styleKey)) continue;
    const summary = summarizeTeams(teams, style.cmStyleId);
    if (summary.deckCount >= MIN_STYLE_DECKS_FROM_ALL) {
      deckCountsCache.set(styleKey, Promise.resolve(summary));
      void writeCachedCmJson(styleKey, summary);
    }
  }
}

async function fetchSnapshotDeckCounts(
  snapshotId: string,
  styleId: number | null
): Promise<CompactSnapshotDeckCounts | null> {
  const key = cacheKeyFor(snapshotId, styleId);
  const existing = deckCountsCache.get(key);
  if (existing) return existing;

  const request = (async (): Promise<CompactSnapshotDeckCounts | null> => {
    const persisted = await readCachedCmJson<CompactSnapshotDeckCounts>(key, SNAPSHOT_TTL_MS);
    if (persisted && persisted.deckCount > 0) return persisted;

    const params = new URLSearchParams({
      players: 'unique',
      sort: 'lower',
      limit: String(TEAM_SAMPLE_LIMIT),
      offset: '0'
    });
    if (styleId !== null) {
      params.set('slots', JSON.stringify([{ style: styleId }]));
    }

    const res = await cmGet<TeamSearchResponse>(
      snapshotPath(snapshotId, `teams?${params.toString()}`)
    ).catch(() => null);

    if (!res?.teams || res.teams.length === 0) {
      deckCountsCache.delete(key);
      return null;
    }

    const summary = summarizeTeams(res.teams, styleId);
    if (summary.deckCount === 0) {
      deckCountsCache.delete(key);
      return null;
    }

    if (styleId === null) {
      seedStyleCountsFromAll(snapshotId, res.teams);
    }
    void writeCachedCmJson(key, summary);
    return summary;
  })();

  deckCountsCache.set(key, request);
  return request;
}

export function clearCmDeckCache(): void {
  deckCountsCache.clear();
  snapshotListCache.promise = null;
}

export function setupCmDistanceLabel(distance: SetupDistance | null): string {
  if (!distance) return '';
  return SETUP_DISTANCES.find((entry) => entry.id === distance)?.label ?? '';
}

export function buildSetupCmSelectOptions(
  snapshots: readonly SetupCmSnapshotOption[]
): SelectOption[] {
  return [
    { value: 'all', label: 'All recent CMs', description: 'All distances' },
    ...snapshots.map((snap) => {
      const distLabel = setupCmDistanceLabel(snap.distance);
      return {
        value: snap.id,
        label: snap.label,
        description: distLabel || undefined
      };
    })
  ];
}

export async function loadSetupCmSnapshots(): Promise<SetupCmSnapshotOption[]> {
  if (typeof fetch === 'undefined') return [];
  if (snapshotListCache.promise) return snapshotListCache.promise;

  snapshotListCache.promise = (async () => {
    try {
      const persisted = await readCachedCmJson<SetupCmSnapshotOption[]>(
        'cm-snapshots-v1',
        MANIFEST_TTL_MS
      );
      if (persisted && persisted.length > 0) return persisted;

      const manifest = await loadCmManifest();
      const mapped = manifest.snapshots.map((snapshot) => ({
        id: snapshot.snapshotId,
        label: snapshot.meta?.course?.trim() || snapshot.label,
        distance: inferDistanceFromCourse(snapshot.meta?.course, snapshot.meta?.courseDistance),
        hasSkillAnalysis: Boolean(snapshot.skillAnalysis)
      }));
      if (mapped.length > 0) {
        void writeCachedCmJson('cm-snapshots-v1', mapped);
      }
      return mapped;
    } catch {
      snapshotListCache.promise = null;
      return [];
    }
  })();

  return snapshotListCache.promise;
}

export function aggregateCmTeamDecks(
  teams: readonly Performer[],
  styleId: number | null
): { metrics: Map<number, SetupCmSupportMetric>; deckCount: number } {
  const summary = summarizeTeams(teams, styleId);
  return combineSnapshotDeckCounts([summary]);
}

function combineSnapshotDeckCounts(summaries: ReadonlyArray<CompactSnapshotDeckCounts | null>): {
  metrics: Map<number, SetupCmSupportMetric>;
  deckCount: number;
} {
  const counts = new Map<number, { decks: number; lbSum: number }>();
  let deckCount = 0;

  for (const summary of summaries) {
    if (!summary || summary.deckCount <= 0) continue;
    deckCount += summary.deckCount;
    for (const [cardId, decks, lbSum] of summary.entries) {
      const acc = counts.get(cardId) ?? { decks: 0, lbSum: 0 };
      acc.decks += decks;
      acc.lbSum += lbSum;
      counts.set(cardId, acc);
    }
  }

  const metrics = new Map<number, SetupCmSupportMetric>();
  if (deckCount === 0) return { metrics, deckCount: 0 };

  for (const [supportCardId, acc] of counts.entries()) {
    metrics.set(supportCardId, {
      supportCardId,
      decks: acc.decks,
      usagePct: Math.min(100, (acc.decks / deckCount) * 100),
      avgLb: acc.lbSum / Math.max(1, acc.decks)
    });
  }

  return { metrics, deckCount };
}

function pickSnapshotsForDeckQuery(
  snapshots: readonly SetupCmSnapshotOption[],
  distance: SetupDistance | 'all',
  snapshotId: string
): { chosen: SetupCmSnapshotOption[]; selectedSnapLabel: string | null } {
  if (snapshotId && snapshotId !== 'all') {
    const match = snapshots.find((snap) => snap.id === snapshotId);
    return match
      ? { chosen: [match], selectedSnapLabel: match.label }
      : { chosen: [], selectedSnapLabel: null };
  }

  const chosen: SetupCmSnapshotOption[] = [];
  const seenDistances = new Set<string>();
  for (const snapshot of snapshots) {
    if (distance !== 'all' && snapshot.distance !== distance) continue;
    const bucket = snapshot.distance ?? snapshot.id;
    if (distance === 'all' && seenDistances.has(bucket)) continue;
    seenDistances.add(bucket);
    chosen.push(snapshot);
    if (distance !== 'all' && chosen.length >= 2) break;
    if (distance === 'all' && chosen.length >= 3) break;
  }
  return { chosen, selectedSnapLabel: null };
}

export async function loadSetupCmSupportCards(
  style: SetupStyle | 'all',
  distance: SetupDistance | 'all' = 'all',
  snapshotId = 'all'
): Promise<SetupCmDeckDataset> {
  if (typeof fetch === 'undefined') {
    return { metrics: new Map(), deckCount: 0, sourceLabel: 'Catalog order', source: 'none' };
  }

  const styleId =
    style === 'all' ? null : (SETUP_STYLES.find((entry) => entry.id === style)?.cmStyleId ?? null);

  try {
    const snapshots = await loadSetupCmSnapshots();
    const { chosen, selectedSnapLabel } = pickSnapshotsForDeckQuery(
      snapshots,
      distance,
      snapshotId
    );

    if (chosen.length === 0) {
      return { metrics: new Map(), deckCount: 0, sourceLabel: 'Catalog order', source: 'none' };
    }

    const summaries = await Promise.all(
      chosen.map((snap) => fetchSnapshotDeckCounts(snap.id, styleId))
    );
    const { metrics, deckCount } = combineSnapshotDeckCounts(summaries);

    if (deckCount === 0) {
      return { metrics: new Map(), deckCount: 0, sourceLabel: 'Catalog order', source: 'none' };
    }

    const distLabel =
      distance === 'all'
        ? 'All distances'
        : (SETUP_DISTANCES.find((entry) => entry.id === distance)?.short ?? distance);
    const styleLabel =
      style === 'all'
        ? 'All styles'
        : (SETUP_STYLES.find((entry) => entry.id === style)?.short ?? style);

    return {
      metrics,
      deckCount,
      sourceLabel: selectedSnapLabel
        ? `${selectedSnapLabel} (${styleLabel}, ${deckCount} decks)`
        : `CM data (${distLabel}, ${styleLabel}, ${deckCount} decks)`,
      source: 'cm'
    };
  } catch {
    return { metrics: new Map(), deckCount: 0, sourceLabel: 'Catalog order', source: 'none' };
  }
}

export function prewarmSetupCmDecks(): void {
  if (typeof fetch === 'undefined') return;
  void loadSetupCmSupportCards('all', 'all', 'all');
}

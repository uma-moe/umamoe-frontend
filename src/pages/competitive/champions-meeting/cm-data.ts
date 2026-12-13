import type { Runner, Summary, Snapshot, TeamDetail } from '../hakuraku-types';
import type { RaceRunner } from '@/lib/race/capture/race-capture-parser';
import { loadCharacters } from '@/lib/game-data/characters';
import { skillPointTotal, type SkillData } from '@/lib/game-data/skills/skills';
import { RequestCache } from '@/services/cache/request-cache';

// Served by uma.moe using Hakuraku's published SimData schema and chart semantics (public/hakuraku/LICENSE).
// VITE_CM_API_BASE lets local development read a simdata API or fixture folder instead of the published one.
const configuredCmApi = (import.meta.env.VITE_CM_API_BASE ?? '').trim().replace(/\/$/, '');
export const CM_API = configuredCmApi || 'https://uma.moe/api/simdata';
export const styleOrder = [5, 1, 2, 3, 4, 6];
export const styleNames: Record<number, string> = {
  1: 'Front Runner',
  2: 'Pace Chaser',
  3: 'Late Surger',
  4: 'End Closer',
  5: 'Runaway',
  6: 'Debuffer'
};

export const styleColors: Record<number, string> = {
  1: '#5e98e7',
  2: '#a4db22',
  3: '#fdde34',
  4: '#ffb231',
  5: '#b266ff',
  6: '#ef4444'
};

export const accessibleColors: Record<number, string> = {
  1: '#648fff',
  2: '#dc267f',
  3: '#fe6100',
  4: '#ffb000',
  5: '#785ef0',
  6: '#b8c0cc'
};

export const pct = (n: number, digits = 1) =>
  Number.isFinite(n) ? (n * 100).toFixed(digits) + '%' : '—';

export const number = (n: number) => n.toLocaleString('en-US');
export const snapshotPath = (id: string, path: string) =>
  '/snapshots/' + encodeURIComponent(id) + '/' + path;

/**
 * Computes effective SP from learned skills when the catalog can price them all, falling back to the snapshot's
 * published SP total when learned skills are omitted or contain unpriced entries.
 */
export function capturedSkillPoints(
  runner: Pick<Runner, 'skillPoints' | 'skills'>,
  catalog?: ReadonlyMap<number, SkillData>
): number | null {
  if (catalog && runner.skills !== undefined) {
    const computed = skillPointTotal(
      catalog,
      runner.skills.map(([id]) => id)
    );
    if (computed !== null) return computed;
  }

  if (
    typeof runner.skillPoints === 'number' &&
    Number.isFinite(runner.skillPoints) &&
    runner.skillPoints >= 0
  ) {
    return runner.skillPoints;
  }

  return null;
}

const sharedReads = new RequestCache();
// Published CM snapshots update at most daily, and a published snapshot never changes.
const manifestTtlMs = 5 * 60_000;
const summaryTtlMs = 60 * 60_000;

export async function cmGet<T>(
  path: string,
  signal?: AbortSignal,
  snapshotId?: string
): Promise<T> {
  const response = await fetch(CM_API + path, { signal, credentials: 'omit' });
  if (!response.ok) throw new Error('CM data is unavailable (HTTP ' + response.status + ').');
  const bytes = new Uint8Array(await response.arrayBuffer());
  const json =
    bytes[0] === 31 && bytes[1] === 139
      ? new TextDecoder().decode((await import('pako')).ungzip(bytes))
      : new TextDecoder().decode(bytes);

  const data = JSON.parse(json);
  if (!data || typeof data !== 'object' || (snapshotId && data.snapshotId !== snapshotId))
    throw new Error('The results do not match this snapshot. Reload to try again.');
  return data as T;
}

/** A captured team with every member's full build: skills, deck and parents. */
export function loadTeamDetail(
  snapshotId: string,
  teamId: string,
  signal = new AbortController().signal
): Promise<TeamDetail> {
  return cmGet<TeamDetail>(
    snapshotPath(snapshotId, 'teams/' + encodeURIComponent(teamId)),
    signal,
    snapshotId
  );
}

/** The published snapshots, newest first, shared by every page that lists or picks a meeting. */
export function loadCmManifest(): Promise<Manifest> {
  return sharedReads.get('manifest', manifestTtlMs, () => cmGet<Manifest>('/manifest'));
}

/** Keep the published statistics, resolving display labels through uma.moe's catalog. */
export function loadCmSummary(id: string): Promise<Summary> {
  return sharedReads.get(`summary:${id}`, summaryTtlMs, () => readCmSummary(id));
}

async function readCmSummary(id: string): Promise<Summary> {
  const [data, characters] = await Promise.all([
    cmGet<Summary>(snapshotPath(id, 'summary'), undefined, id),
    loadCharacters().catch(() => new Map())
  ]);

  const cards = Object.fromEntries(
    Object.entries(data.cards).map(([id, card]) => {
      const character = characters.get(Number(id));
      return [
        id,
        {
          ...card,
          sourceName: card.name,
          sourceOutfit: card.outfit,
          name: character?.name || card.name,
          outfit: character?.subtitle || card.outfit
        }
      ];
    })
  );

  return {
    ...data,
    cards,
    pairs: data.pairs.map((pair) => ({
      ...pair,
      name: cards[pair.card]?.name ?? pair.name,
      outfit: cards[pair.card]?.outfit ?? pair.outfit
    }))
  };
}

export function buildRunner(
  build: Runner & { aptitudes?: [string, string, string] },
  data: Pick<Summary, 'cards'>,
  index = 0
): RaceRunner {
  const grade = (value: string | undefined) =>
    value && /^[SABCDEFG]$/.test(value) ? 'GFEDCBAS'.indexOf(value) + 1 : undefined;

  return {
    index,
    cardId: build.card,
    charaId: build.chara,
    name: data.cards[build.card]?.name ?? String(build.card),
    isPlayer: false,
    stats: {
      speed: build.stats?.[0],
      stamina: build.stats?.[1],
      power: build.stats?.[2],
      guts: build.stats?.[3],
      wit: build.stats?.[4]
    },
    aptitudes: {
      distance: grade(build.aptitudes?.[0]),
      surface: grade(build.aptitudes?.[1]),
      style: grade(build.aptitudes?.[2])
    },
    skillIds: build.skills?.map(([id]) => id) ?? [],
    raw: { rank_score: build.score, runningStyle: build.racingStyle, analysisStyle: build.style }
  };
}

export type Manifest = { snapshots: Snapshot[] };

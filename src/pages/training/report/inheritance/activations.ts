import { factorArrays } from './factor-arrays';
import { decodeFactorEntry } from '@/lib/game-data/factors/factors';
import { INSPIRATION_TURNS } from '@/pages/companion/career/career-inspiration';
import { fields } from '@/pages/profile/records/records-data';
import { extractRawTurnList } from '../../training-analysis';
import { observedRolls } from '../rolls';
import type { InheritanceExpectation, InheritanceSource } from './expectation';

interface Activation {
  encodedId: number;
  positionId: number | null;
}

export interface InheritanceEvent {
  turn: number;
  hits: Activation[];
  complete: boolean;
}

function positive(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null;
}

function readHit(value: unknown): Activation | null {
  const id = positive(fields(value) ? (value.factor_id ?? value.id) : value);
  if (!id) return null;

  const level = fields(value) ? positive(value.level) : null;
  const positionId = fields(value) ? positive(value.position_id ?? value.position) : null;
  const decoded = decodeFactorEntry(id, level ?? undefined);
  if (decoded.id < 1 || decoded.level < 1 || decoded.level > 3) return null;

  return { encodedId: decoded.id * 10 + decoded.level, positionId };
}

function turnOf(data: unknown) {
  if (!fields(data)) return null;
  const common = fields(data.single_mode_load_common) ? data.single_mode_load_common : data;
  return fields(common.chara_info) ? positive(common.chara_info.turn) : null;
}

function recordEvent(events: Map<number, InheritanceEvent>, turn: number, values: unknown[]) {
  // A repeated event packet is a snapshot. Equal sparks inside one snapshot can be different ancestors.
  if (!values.length) return;
  const hits = values.map(readHit).filter((hit) => hit !== null);
  if (!hits.length) return;

  const previous = events.get(turn);
  const event = { turn, hits, complete: hits.length === values.length };
  if (!previous) {
    events.set(turn, event);
    return;
  }

  const fingerprint = (entries: Activation[]) =>
    entries
      .map((hit) => hit.encodedId)
      .sort()
      .join(',');
  const consistent = fingerprint(previous.hits) === fingerprint(hits);
  const best = hits.length > previous.hits.length ? event : previous;
  best.complete = consistent && previous.complete && event.complete;
  events.set(turn, best);
}

export function recordedInheritance(turnLog: unknown) {
  const events = new Map<number, InheritanceEvent>();
  for (const raw of extractRawTurnList(turnLog)) {
    if (!fields(raw)) continue;
    const payload = fields(raw.payload) ? raw.payload : raw;
    const turn = turnOf(payload.home) ?? positive(payload.turn) ?? positive(raw.turn);
    const packets = Array.isArray(payload.events) ? payload.events : [];
    const snapshots = packets.map((packet) => (fields(packet) ? (packet.data ?? packet) : null));

    for (const data of [payload.home, payload, ...snapshots]) {
      const current = turnOf(data) ?? turn;
      if (!current || !INSPIRATION_TURNS.some((candidate) => candidate === current)) continue;

      for (const values of factorArrays(data)) recordEvent(events, current, values);
    }
  }

  return [...events.values()].sort((a, b) => a.turn - b.turn);
}

function sourceMatches(hits: Activation[], sources: InheritanceSource[]) {
  const remaining = new Set(sources);
  const matched = new Map<Activation, InheritanceSource>();
  const ordered = [...hits].sort(
    (a, b) => Number(b.positionId !== null) - Number(a.positionId !== null)
  );
  for (const hit of ordered) {
    const possible = sources.filter(
      (source) =>
        remaining.has(source) &&
        source.encodedId === hit.encodedId &&
        (hit.positionId === null || hit.positionId === source.positionId)
    );
    const first = possible[0];
    if (!first) return null;

    if (
      possible.length === 1 &&
      (hit.positionId !== null || sources.filter((s) => s.encodedId === hit.encodedId).length === 1)
    ) {
      matched.set(hit, first);
    }

    remaining.delete(first);
  }

  return matched;
}

export function inheritanceLuck(event: InheritanceEvent, estimate: InheritanceExpectation | null) {
  if (!estimate || !event.complete) return null;

  const matched = sourceMatches(event.hits, estimate.sources);
  if (!matched) return null;
  const odds = observedRolls(
    estimate.sources.map((source) => source.probability),
    event.hits.length
  );
  const whites = estimate.sources.filter((source) => source.type >= 2 && source.type <= 4);
  const whiteIds = new Set(whites.map((source) => source.encodedId));
  const whiteHits = event.hits.filter((hit) => whiteIds.has(hit.encodedId)).length;

  return {
    matched,
    odds,
    whiteHits,
    whiteTrials: whites.length,
    whiteOdds: observedRolls(
      whites.map((source) => source.probability),
      whiteHits
    )
  };
}

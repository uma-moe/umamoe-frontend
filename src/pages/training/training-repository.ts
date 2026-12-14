import { fetchJsonResource } from '@/services/resources/json-response';
import { RequestCache } from '@/services/cache/request-cache';
import type { SupportCardData } from '@/lib/game-data/support-cards/support-card-details';
import type { TrainingRunRow } from '@/pages/companion/companion-repository';
import {
  canonicalDeckSignature,
  extractDeckWithLimitBreaks,
  interpolatePercentile,
  shortDeckHash,
  supportCardTypeToIndex,
  type TraineeGoalRace
} from './training-analysis';
import { DEFAULT_CHARA_GOAL_SCHEDULES } from './trainee-schedules';
import type {
  BenchmarksOutput,
  DeckPerformanceRow,
  DecksOutput,
  RunsFeedOutput,
  SupportCardAnalyticsRow,
  SupportCardsOutput,
  TraineesOutput,
  TrainingAnalyticsDataset,
  TrainingManifest,
  TrainingOverviewOutput,
  TrainingRunFeedRow,
  TurnPercentilePoint
} from './training-types';

const cache = new RequestCache();

function resolveTrainingBases(): readonly string[] {
  if (typeof window !== 'undefined' && /(^|\.)uma\.moe$/i.test(window.location.hostname)) {
    return ['/assets/training', 'https://data.uma.moe/training'] as const;
  }
  return ['/assets/training'] as const;
}

async function probeTrainingBase(refresh: boolean): Promise<{
  base: string;
  manifest: TrainingManifest;
} | null> {
  const init: RequestInit = { cache: refresh ? 'reload' : 'default' };
  for (const base of resolveTrainingBases()) {
    try {
      const manifest = await fetchJsonResource<TrainingManifest>(`${base}/manifest.json`, init);
      if (manifest && typeof manifest === 'object' && manifest.schema_version === 1) {
        return { base, manifest };
      }
    } catch {
      /* Try next base or fall back cleanly to preview mode without firing 8 failed requests. */
    }
  }
  return null;
}

export const trainingRepository = {
  async loadDataset(refresh = false): Promise<TrainingAnalyticsDataset> {
    return cache.get(
      'training:dataset',
      5 * 60_000,
      async () => {
        try {
          const hit = await probeTrainingBase(refresh);
          if (!hit) return buildPreviewTrainingDataset();
          const { base } = hit;
          const init: RequestInit = { cache: refresh ? 'reload' : 'default' };
          const [overview, decks, cards, benchmarks, trainees, runs] = await Promise.all([
            fetchJsonResource<TrainingOverviewOutput>(`${base}/overview.json.gz`, init),
            fetchJsonResource<DecksOutput>(`${base}/decks.json.gz`, init),
            fetchJsonResource<SupportCardsOutput>(`${base}/cards.json.gz`, init),
            fetchJsonResource<BenchmarksOutput>(`${base}/benchmarks.json.gz`, init),
            fetchJsonResource<TraineesOutput>(`${base}/trainees.json.gz`, init),
            fetchJsonResource<RunsFeedOutput>(`${base}/runs.json.gz`, init)
          ]);
          return {
            isPreview: false,
            sourceLabel: `R2 Flywheel · ${overview.dataset_version}`,
            overview,
            decks,
            cards,
            benchmarks,
            trainees,
            runs
          };
        } catch {
          return buildPreviewTrainingDataset();
        }
      },
      refresh
    );
  }
};

/** Converts user's private/own backend runs into feed rows so "Only mine" always includes their runs. */
export function mergeUserRunsIntoFeed(
  communityRuns: readonly TrainingRunFeedRow[],
  ownRuns: readonly TrainingRunRow[],
  benchmarks: BenchmarksOutput,
  communityDecks: readonly DeckPerformanceRow[] = []
): TrainingRunFeedRow[] {
  const byId = new Map<string, TrainingRunFeedRow>();
  const sigToDeckHash = new Map<string, string>();
  for (const deck of communityDecks) {
    const sig = canonicalDeckSignature(deck.cards);
    if (sig) sigToDeckHash.set(sig, deck.deck_hash);
  }
  for (const row of communityRuns) {
    byId.set(row.run_id, row);
    const sig = canonicalDeckSignature(row.deck_cards);
    if (sig && !sigToDeckHash.has(sig)) sigToDeckHash.set(sig, row.deck_hash);
  }

  const benchMap = new Map(benchmarks.scenarios.map((s) => [s.scenario_id, s]));

  for (const r of ownRuns) {
    const existing = byId.get(r.run_id);
    if (existing) {
      byId.set(r.run_id, { ...existing, is_mine: true });
      continue;
    }
    const fs = r.final_stats ?? {};
    const stats: [number, number, number, number, number] = [
      Number(fs.speed ?? 0),
      Number(fs.stamina ?? 0),
      Number(fs.power ?? 0),
      Number(fs.guts ?? 0),
      Number(fs.wit ?? fs.wiz ?? 0)
    ];
    const statSum = stats[0] + stats[1] + stats[2] + stats[3] + stats[4];
    const bench = benchMap.get(r.scenario_id);
    const score = r.rank_score ?? 0;
    const deckCards = extractDeckWithLimitBreaks(r.deck, r.summary_metrics);
    const sig = canonicalDeckSignature(deckCards);
    const deckHash = (sig && sigToDeckHash.get(sig)) || shortDeckHash(deckCards);

    byId.set(r.run_id, {
      run_id: r.run_id,
      share_id: r.share_id,
      player_label: 'You',
      card_id: r.card_id ?? 0,
      scenario_id: r.scenario_id,
      region: r.region,
      run_mode: r.run_mode,
      has_turn_log: r.has_turn_log,
      turn_count: r.turn_count,
      races_run: Number(r.summary_metrics?.races_run ?? r.summary_metrics?.total_races ?? 0),
      rank_score: score,
      parse_pct: bench ? interpolatePercentile(score, bench.score_percentiles) : 50,
      stat_sum: statSum,
      stats,
      unspent_sp: Number(r.summary_metrics?.unspent_sp ?? r.summary_metrics?.skill_points ?? 0),
      fans: Number(r.summary_metrics?.fans ?? 0),
      deck_hash: deckHash,
      deck_cards: deckCards,
      sparks_3star: Number(r.sparks?.total_3star_count ?? 0),
      white_sparks: Number(r.sparks?.white_count ?? 0),
      luck_score: r.luck_score ?? 0,
      completed_at: r.completed_at ?? r.created_at,
      is_mine: true
    });
  }

  return [...byId.values()].sort((a, b) => Date.parse(b.completed_at) - Date.parse(a.completed_at));
}

const DECK_TYPE_LABELS = ['Spd', 'Sta', 'Pow', 'Gut', 'Wit', 'Frd', 'Grp'] as const;

/**
 * Flags community decks used by the signed-in user (`has_mine: true`) and synthesizes
 * deck rows for personal decks not yet present in the latest R2 snapshot.
 */
export function mergeUserRunsIntoDecks(
  communityDecks: readonly DeckPerformanceRow[],
  mergedRuns: readonly TrainingRunFeedRow[],
  supportCards: ReadonlyMap<number, SupportCardData>
): DeckPerformanceRow[] {
  const myRuns = mergedRuns.filter((r) => r.is_mine && r.deck_cards.length > 0);
  if (myRuns.length === 0) return [...communityDecks];

  const mySigs = new Set<string>();
  const myHashes = new Set<string>();
  for (const run of myRuns) {
    const sig = canonicalDeckSignature(run.deck_cards);
    if (sig) mySigs.add(sig);
    if (run.deck_hash) myHashes.add(run.deck_hash);
  }

  const matchedSigs = new Set<string>();
  const out: DeckPerformanceRow[] = communityDecks.map((deck) => {
    const sig = canonicalDeckSignature(deck.cards);
    const mine = (sig !== '' && mySigs.has(sig)) || myHashes.has(deck.deck_hash);
    if (mine && sig) matchedSigs.add(sig);
    return mine ? { ...deck, has_mine: true } : deck;
  });

  // Group unmatched personal runs by canonical 6-card+LB signature
  const personalGroups = new Map<string, TrainingRunFeedRow[]>();
  for (const run of myRuns) {
    const sig = canonicalDeckSignature(run.deck_cards);
    if (!sig || matchedSigs.has(sig)) continue;
    const list = personalGroups.get(sig) ?? [];
    list.push(run);
    personalGroups.set(sig, list);
  }

  for (const group of personalGroups.values()) {
    const first = group[0]!;
    const cards = first.deck_cards;
    const typeCounts: [number, number, number, number, number, number, number] = [
      0, 0, 0, 0, 0, 0, 0
    ];
    for (const slot of cards) {
      const card = supportCards.get(slot.card_id);
      const idx = card ? supportCardTypeToIndex(card.type) : -1;
      if (idx >= 0 && idx < 7) typeCounts[idx]! += 1;
    }
    const typeLabel =
      typeCounts
        .map((c, idx) => (c > 0 ? `${c}${DECK_TYPE_LABELS[idx]}` : ''))
        .filter(Boolean)
        .join(' ') || `${cards.length} Cards`;

    const scores = group.map((r) => r.rank_score).sort((a, b) => a - b);
    const n = group.length;
    const p = (q: number) => scores[Math.min(n - 1, Math.max(0, Math.floor((n - 1) * q)))] ?? 0;
    const avgStats: [number, number, number, number, number] = [0, 0, 0, 0, 0];
    for (const r of group) {
      for (let i = 0; i < 5; i += 1) avgStats[i]! += r.stats[i] ?? 0;
    }
    for (let i = 0; i < 5; i += 1) avgStats[i] = Math.round(avgStats[i]! / n);

    out.push({
      deck_hash: first.deck_hash || shortDeckHash(cards),
      cards,
      type_counts: typeCounts,
      type_label: typeLabel,
      scenarios: [...new Set(group.map((r) => r.scenario_id))],
      trainees: [...new Set(group.map((r) => r.card_id).filter((id) => id > 0))],
      runs: n,
      manual_runs: group.filter((r) => r.run_mode === 'manual').length,
      independent_runs: group.filter((r) => r.run_mode === 'independent').length,
      unique_players: 1,
      best_score: scores[n - 1] ?? 0,
      avg_score: Math.round(scores.reduce((s, v) => s + v, 0) / n),
      p50_score: p(0.5),
      p90_score: p(0.9),
      score_floor: scores[0] ?? 0,
      best_stat_sum: Math.max(...group.map((r) => r.stat_sum)),
      avg_stat_sum: Math.round(group.reduce((s, r) => s + r.stat_sum, 0) / n),
      avg_stats: avgStats,
      avg_unspent_sp: Math.round(group.reduce((s, r) => s + r.unspent_sp, 0) / n),
      avg_races: Math.round((group.reduce((s, r) => s + r.races_run, 0) / n) * 10) / 10,
      best_fans: Math.max(...group.map((r) => r.fans)),
      avg_fans: Math.round(group.reduce((s, r) => s + r.fans, 0) / n),
      avg_3star_sparks: Math.round((group.reduce((s, r) => s + r.sparks_3star, 0) / n) * 100) / 100,
      avg_parse_pct: Math.round((group.reduce((s, r) => s + r.parse_pct, 0) / n) * 10) / 10,
      hinted_skill_ids: [],
      sample_run_ids: group.slice(0, 5).map((r) => r.run_id),
      has_mine: true
    });
  }

  return out;
}

/**
 * Deterministic lossless Cygames turn-log sample for preview runs tagged `has_turn_log: true`
 * so users inspecting preview runs can explore the full FFLogs trajectory, phase mix,
 * support card attribution, and turn-by-turn audit table before R2 snapshots are live.
 */
export function buildPreviewTurnLog(row: TrainingRunFeedRow): unknown[] {
  const totalTurns = Math.max(76, Math.min(78, row.turn_count >= 75 ? row.turn_count : 76));
  const baseStats: [number, number, number, number, number] = [120, 110, 110, 100, 110];
  const targetStats = row.stats;
  const deck = row.deck_cards;
  const cmdIds = [101, 105, 102, 103, 106] as const;
  // Authentic Umamusume secondary training stat per facility:
  // Speed(0)->Power(2), Stamina(1)->Guts(3), Power(2)->Stamina(1), Guts(3)->Speed(0), Wit(4)->Speed(0)
  const secondaryStat = [2, 3, 1, 0, 0] as const;
  const hintPool = [200132, 200331, 200452, 200612] as const;
  // Typical specialty facility for preview deck cards (undefined = Friend/Group roaming)
  const cardSpecialty: Readonly<Record<number, number>> = {
    30028: 0,
    30107: 0,
    30019: 0,
    30052: 1,
    30080: 2,
    30037: 4,
    30024: 4,
    30039: 4
  };

  // Deterministic pseudo-random helper seeded by run_id
  let seed = 2166136261;
  for (let i = 0; i < row.run_id.length; i += 1) {
    seed = Math.imul(seed ^ row.run_id.charCodeAt(i), 16777619);
  }
  const nextRand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };

  // Determine race schedule across the career using the trainee's real mandatory goals + Finals.
  const targetRaces = Math.max(4, Math.min(20, row.races_run || 12));
  const goalSchedule =
    DEFAULT_CHARA_GOAL_SCHEDULES.get(row.card_id) ??
    DEFAULT_CHARA_GOAL_SCHEDULES.get(Math.floor(row.card_id / 100)) ??
    [];
  const raceTurns = new Set<number>([12, 74, 76]);
  for (const goal of goalSchedule) {
    if (goal.turn >= 1 && goal.turn <= totalTurns) {
      raceTurns.add(goal.turn);
    }
  }
  const optionalPool = [16, 23, 24, 30, 36, 42, 44, 51, 56, 60, 66, 70];
  for (const t of optionalPool) {
    if (raceTurns.size >= targetRaces) break;
    if (t <= totalTurns) raceTurns.add(t);
  }
  let extraTurn = 17;
  while (raceTurns.size < targetRaces && extraTurn < totalTurns) {
    raceTurns.add(extraTurn);
    extraTurn += 3;
  }

  let energy = 100;
  const currentStats: [number, number, number, number, number] = [...baseStats];
  let currentSp = 120;
  let currentFans = 1;
  let racesCompleted = 0;
  const bonds = deck.map((_, idx) => 20 + idx * 4);
  const tips: Array<{ skill_id: number; level: number }> = [];
  const learnedSkillPool: Array<{ turn: number; skill_id: number; level: number }> = [
    { turn: 1, skill_id: 100061, level: 3 },
    { turn: 24, skill_id: 200331, level: 1 },
    { turn: 40, skill_id: 200132, level: 1 },
    { turn: 56, skill_id: 200452, level: 1 },
    { turn: 68, skill_id: 200612, level: 1 }
  ];

  const turns: unknown[] = [];
  for (let turn = 1; turn <= totalTurns; turn += 1) {
    const nextProg = Math.pow(Math.min(1, turn / (totalTurns - 1)), 1.22);
    const desiredNext: [number, number, number, number, number] = [0, 1, 2, 3, 4].map((f) =>
      Math.round(baseStats[f]! + (targetStats[f]! - baseStats[f]!) * nextProg)
    ) as [number, number, number, number, number];
    const deficits = desiredNext.map((d, f) => Math.max(0, d - currentStats[f]!));
    const maxDeficit = Math.max(...deficits);
    let chosenFac = deficits.findIndex((d) => d === maxDeficit);
    if (chosenFac < 0) chosenFac = Math.floor(nextRand() * 5);

    let action: 'train' | 'race' | 'rest' | 'recreation' = 'train';
    if (raceTurns.has(turn)) {
      action = 'race';
    } else if (energy < 34) {
      action = turn % 11 === 0 ? 'recreation' : 'rest';
    }

    // Place each support card on AT MOST ONE facility per turn (or absent ~28% of turns)
    const partnersByFac: number[][] = [[], [], [], [], []];
    for (let s = 0; s < deck.length; s += 1) {
      const roll = nextRand();
      if (roll < 0.28) continue;
      const spec = cardSpecialty[deck[s]!.card_id];
      let targetFac: number;
      if (spec !== undefined && roll < 0.62) {
        targetFac = spec;
      } else if (roll < 0.78) {
        targetFac = chosenFac;
      } else {
        targetFac = Math.floor(nextRand() * 5);
      }
      partnersByFac[targetFac]!.push(s + 1);
    }
    if (turn % 8 === 0) {
      partnersByFac[turn % 5]!.push(102);
    }

    // Build offered facilities with authentic stat pairs and unique per-turn card placements
    const totalDeficit = deficits.reduce((s, v) => s + v, 0);
    const commandInfoArray = cmdIds.map((commandId, fac) => {
      const partners = partnersByFac[fac]!;
      const isRainbowFac =
        fac === chosenFac &&
        turn >= 18 &&
        partners.some((p) => {
          const cardId = deck[p - 1]?.card_id;
          const spec = cardId !== undefined ? cardSpecialty[cardId] : undefined;
          return (bonds[p - 1] ?? 0) >= 80 && (spec === undefined || spec === fac);
        });
      const secondaryFac = secondaryStat[fac]!;
      const basePrimary =
        fac === chosenFac
          ? Math.max(18, Math.min(110, Math.round(totalDeficit * 0.68) || 28))
          : Math.round((isRainbowFac ? 40 : 20) + (turn / totalTurns) * 32);
      const baseSecondary =
        fac === chosenFac
          ? Math.max(8, Math.min(55, Math.round(totalDeficit * 0.32) || 12))
          : Math.round(basePrimary * 0.42);
      const failRate = fac === 4 ? 0 : energy < 45 ? Math.min(28, 46 - energy) : 0;
      return {
        command_id: commandId,
        failure_rate: failRate,
        training_partner_array: partners,
        params_inc_dec_info_array: [
          { target_type: fac + 1, value: basePrimary },
          { target_type: secondaryFac + 1, value: baseSecondary },
          { target_type: 10, value: fac === 4 ? 5 : -21 },
          { target_type: 30, value: isRainbowFac ? 16 : 8 }
        ]
      };
    });

    const evalArray = [
      ...bonds.map((val, idx) => ({
        target_id: idx + 1,
        evaluation: Math.min(100, Math.round(val))
      })),
      { target_id: 102, evaluation: Math.min(100, Math.round(15 + (turn / totalTurns) * 75)) }
    ];

    const estScore = Math.round(
      2400 + (row.rank_score - 2400) * Math.pow((turn - 1) / (totalTurns - 1), 1.18)
    );

    turns.push({
      turn,
      payload: {
        race_name: goalSchedule.find((goal) => goal.turn === turn)?.raceName,
        home: {
          chara_info: {
            turn,
            speed: Math.round(currentStats[0]),
            stamina: Math.round(currentStats[1]),
            power: Math.round(currentStats[2]),
            guts: Math.round(currentStats[3]),
            wiz: Math.round(currentStats[4]),
            skill_point: Math.round(currentSp),
            vital: Math.round(energy),
            max_vital: 100,
            motivation: turn < 6 ? 4 : 5,
            fans: Math.round(currentFans),
            total_races: racesCompleted,
            evaluation_value: estScore,
            evaluation_info_array: evalArray,
            chara_effect_id_array: [],
            skill_array: learnedSkillPool
              .filter((sk) => sk.turn <= turn)
              .map(({ skill_id, level }) => ({ skill_id, level })),
            skill_tips_array: [...tips],
            support_card_array: deck.map((slot, idx) => ({
              position: idx + 1,
              support_card_id: slot.card_id,
              limit_break_count: slot.limit_break
            }))
          },
          home_info: {
            command_info_array: commandInfoArray
          }
        }
      }
    });

    // Advance state smoothly along the career curve so action inference & trajectory both stay authentic
    if (action === 'race') {
      racesCompleted += 1;
      energy = Math.max(15, energy - 15);
      currentSp = Math.round(120 + (row.unspent_sp - 120) * nextProg);
      currentFans = Math.round(row.fans * Math.pow(turn / totalTurns, 1.35));
      for (let f = 0; f < 5; f += 1) {
        currentStats[f] = Math.min(targetStats[f]!, currentStats[f]! + 12);
      }
    } else if (action === 'rest') {
      energy = Math.min(100, energy + 50);
    } else if (action === 'recreation') {
      energy = Math.min(100, energy + 30);
    } else {
      const cmd = commandInfoArray[chosenFac]!;
      const secondaryFac = secondaryStat[chosenFac]!;
      const g1 = cmd.params_inc_dec_info_array[0]!.value;
      const g2 = cmd.params_inc_dec_info_array[1]!.value;
      currentStats[chosenFac] = Math.min(targetStats[chosenFac]!, currentStats[chosenFac]! + g1);
      currentStats[secondaryFac] = Math.min(
        targetStats[secondaryFac]!,
        currentStats[secondaryFac]! + g2
      );
      energy = chosenFac === 4 ? Math.min(100, energy + 5) : Math.max(12, energy - 21);
      currentSp = Math.round(120 + (row.unspent_sp - 120) * nextProg);
      for (const p of cmd.training_partner_array) {
        const idx = p - 1;
        if (idx >= 0 && idx < bonds.length) {
          bonds[idx] = Math.min(100, bonds[idx]! + (turn <= 24 ? 14 : 9));
        }
      }
      if (turn === 14 || turn === 29 || turn === 46 || turn === 61) {
        const sid = hintPool[tips.length % hintPool.length]!;
        tips.push({ skill_id: sid, level: 2 });
      }
    }
  }

  return turns;
}

/** Built-in canonical mandatory goal schedules for all Global trainees (extracted from Global master.mdb). */
export const DEFAULT_TRAINEE_GOAL_SCHEDULES: ReadonlyMap<number, readonly TraineeGoalRace[]> =
  DEFAULT_CHARA_GOAL_SCHEDULES;

function generateTurnCurves(maxStatSumP50: number, maxScoreP50: number): TurnPercentilePoint[] {
  const turns: TurnPercentilePoint[] = [];
  for (let t = 1; t <= 72; t += 3) {
    const prog = Math.pow(t / 72, 1.25);
    const s50 = Math.round(740 + (maxStatSumP50 - 740) * prog);
    const sc50 = Math.round(2400 + (maxScoreP50 - 2400) * prog);
    turns.push({
      turn: t,
      sample_count: 1400,
      stat_sum: {
        p10: Math.round(s50 * 0.8),
        p25: Math.round(s50 * 0.9),
        p50: s50,
        p75: Math.round(s50 * 1.08),
        p90: Math.round(s50 * 1.15),
        p95: Math.round(s50 * 1.2),
        p99: Math.round(s50 * 1.27)
      },
      score: {
        p10: Math.round(sc50 * 0.78),
        p25: Math.round(sc50 * 0.89),
        p50: sc50,
        p75: Math.round(sc50 * 1.09),
        p90: Math.round(sc50 * 1.16),
        p95: Math.round(sc50 * 1.21),
        p99: Math.round(sc50 * 1.28)
      },
      stats_p50: [
        Math.round(s50 * 0.28),
        Math.round(s50 * 0.17),
        Math.round(s50 * 0.22),
        Math.round(s50 * 0.13),
        Math.round(s50 * 0.2)
      ],
      stats_p90: [
        Math.round(s50 * 0.32),
        Math.round(s50 * 0.19),
        Math.round(s50 * 0.25),
        Math.round(s50 * 0.15),
        Math.round(s50 * 0.23)
      ],
      sp_p50: Math.round(120 + 2100 * prog),
      sp_p90: Math.round(150 + 2750 * prog),
      fans_p50: Math.round(1000 + 280000 * Math.pow(prog, 1.4)),
      orange_bonds_p50: Math.min(6, Math.round(prog * 14) / 2)
    });
  }
  return turns;
}

/** Synthesizes a clearly-labeled preview dataset when R2 `training/` hasn't had its first production publish yet. */
export function buildPreviewTrainingDataset(): TrainingAnalyticsDataset {
  const now = new Date().toISOString();
  const deckA = [
    { card_id: 30028, limit_break: 4 },
    { card_id: 30107, limit_break: 4 },
    { card_id: 30037, limit_break: 4 },
    { card_id: 30080, limit_break: 4 },
    { card_id: 30016, limit_break: 4 },
    { card_id: 30137, limit_break: 4 }
  ];
  const deckB = [
    { card_id: 30028, limit_break: 4 },
    { card_id: 30019, limit_break: 4 },
    { card_id: 30037, limit_break: 3 },
    { card_id: 30024, limit_break: 4 },
    { card_id: 30034, limit_break: 4 },
    { card_id: 30137, limit_break: 4 }
  ];
  const deckC = [
    { card_id: 30028, limit_break: 4 },
    { card_id: 30052, limit_break: 4 },
    { card_id: 30107, limit_break: 4 },
    { card_id: 30080, limit_break: 4 },
    { card_id: 30039, limit_break: 2 },
    { card_id: 30137, limit_break: 4 }
  ];

  const sampleRuns: TrainingRunFeedRow[] = [
    {
      run_id: 'preview-gm-1',
      share_id: null,
      player_label: 'Trainer #4a91f2',
      card_id: 100601,
      scenario_id: 5,
      region: 'global',
      run_mode: 'manual',
      has_turn_log: true,
      turn_count: 72,
      races_run: 14,
      rank_score: 24685,
      parse_pct: 99.4,
      stat_sum: 5180,
      stats: [1520, 810, 1140, 620, 1090],
      unspent_sp: 2940,
      fans: 412500,
      deck_hash: 'gm811b42',
      deck_cards: deckA,
      sparks_3star: 4,
      white_sparks: 11,
      luck_score: 94.6,
      completed_at: now
    },
    {
      run_id: 'preview-gc-2',
      share_id: null,
      player_label: 'Trainer #7c20e1',
      card_id: 102401,
      scenario_id: 3,
      region: 'global',
      run_mode: 'manual',
      has_turn_log: true,
      turn_count: 72,
      races_run: 11,
      rank_score: 23940,
      parse_pct: 96.8,
      stat_sum: 4910,
      stats: [1480, 740, 1090, 580, 1020],
      unspent_sp: 2680,
      fans: 285000,
      deck_hash: 'gc294a10',
      deck_cards: deckB,
      sparks_3star: 3,
      white_sparks: 9,
      luck_score: 82.4,
      completed_at: now
    },
    {
      run_id: 'preview-gm-3',
      share_id: null,
      player_label: 'Trainer #b91c04',
      card_id: 100401,
      scenario_id: 5,
      region: 'global',
      run_mode: 'independent',
      has_turn_log: false,
      turn_count: 0,
      races_run: 29,
      rank_score: 19420,
      parse_pct: 64.2,
      stat_sum: 4120,
      stats: [1260, 620, 910, 560, 770],
      unspent_sp: 3120,
      fans: 589200,
      deck_hash: 'gm44f91e',
      deck_cards: deckC,
      sparks_3star: 2,
      white_sparks: 8,
      luck_score: 61.2,
      completed_at: now
    },
    {
      run_id: 'preview-gm-4',
      share_id: null,
      player_label: 'Trainer #10ef3a',
      card_id: 106101,
      scenario_id: 5,
      region: 'global',
      run_mode: 'manual',
      has_turn_log: true,
      turn_count: 72,
      races_run: 16,
      rank_score: 22470,
      parse_pct: 89.1,
      stat_sum: 4790,
      stats: [1410, 790, 1040, 570, 980],
      unspent_sp: 2450,
      fans: 342000,
      deck_hash: 'gm811b42',
      deck_cards: deckA,
      sparks_3star: 3,
      white_sparks: 10,
      luck_score: 79.5,
      completed_at: now
    }
  ];

  const decks: DecksOutput = {
    schema_version: 1,
    generated_at: now,
    total_decks: 3,
    decks: [
      {
        deck_hash: 'gm811b42',
        cards: deckA,
        type_counts: [2, 0, 1, 0, 2, 0, 1],
        type_label: '2Spd 1Pow 2Wit 1Grp',
        scenarios: [5, 3],
        trainees: [100601, 106101, 100401],
        runs: 482,
        manual_runs: 310,
        independent_runs: 172,
        unique_players: 148,
        best_score: 24685,
        avg_score: 21420,
        p50_score: 21310,
        p90_score: 23450,
        score_floor: 17900,
        best_stat_sum: 5180,
        avg_stat_sum: 4680,
        avg_stats: [1390, 740, 1020, 560, 970],
        avg_unspent_sp: 2590,
        avg_races: 14.2,
        best_fans: 482000,
        avg_fans: 312000,
        avg_3star_sparks: 1.42,
        avg_parse_pct: 84.5,
        hinted_skill_ids: [200132, 200452, 200331],
        sample_run_ids: ['preview-gm-1', 'preview-gm-4']
      },
      {
        deck_hash: 'gc294a10',
        cards: deckB,
        type_counts: [3, 0, 0, 0, 2, 1, 0],
        type_label: '3Spd 2Wit 1Frd',
        scenarios: [3, 5],
        trainees: [102401, 100101, 100201],
        runs: 319,
        manual_runs: 220,
        independent_runs: 99,
        unique_players: 112,
        best_score: 23940,
        avg_score: 20780,
        p50_score: 20650,
        p90_score: 22900,
        score_floor: 17200,
        best_stat_sum: 4910,
        avg_stat_sum: 4490,
        avg_stats: [1360, 690, 960, 530, 950],
        avg_unspent_sp: 2410,
        avg_races: 12.1,
        best_fans: 365000,
        avg_fans: 245000,
        avg_3star_sparks: 1.28,
        avg_parse_pct: 78.2,
        hinted_skill_ids: [200132, 200612],
        sample_run_ids: ['preview-gc-2']
      },
      {
        deck_hash: 'gm44f91e',
        cards: deckC,
        type_counts: [2, 1, 1, 0, 1, 0, 1],
        type_label: '2Spd 1Sta 1Pow 1Wit 1Grp',
        scenarios: [5],
        trainees: [100401, 100601],
        runs: 204,
        manual_runs: 82,
        independent_runs: 122,
        unique_players: 74,
        best_score: 21150,
        avg_score: 18640,
        p50_score: 18590,
        p90_score: 20400,
        score_floor: 15100,
        best_stat_sum: 4380,
        avg_stat_sum: 3980,
        avg_stats: [1220, 650, 880, 510, 720],
        avg_unspent_sp: 3080,
        avg_races: 28.6,
        best_fans: 742000,
        avg_fans: 525000,
        avg_3star_sparks: 1.65,
        avg_parse_pct: 61.4,
        hinted_skill_ids: [200331, 200452],
        sample_run_ids: ['preview-gm-3']
      }
    ]
  };

  const baseCardRows: SupportCardAnalyticsRow[] = [
    {
      support_card_id: 30028,
      card_type: 'speed',
      scenario_id: 5,
      limit_break: -1,
      runs: 980,
      turn_log_runs: 610,
      usage_share_pct: 74.2,
      avg_score: 21340,
      p90_score: 23680,
      best_score: 24685,
      score_lift_vs_scenario: 840,
      avg_stat_sum: 4650,
      avg_races: 14.8,
      avg_appearances_per_run: 34.2,
      specialty_rate_pct: 48.6,
      rainbow_turns_per_run: 11.4,
      avg_bond_at_turn_24: 84.5,
      median_turn_to_orange_bond: 19,
      attributed_stat_gain_per_run: [345, 18, 162, 12, 24],
      attributed_sp_gain_per_run: 148,
      hint_rates: [
        {
          skill_id: 200132,
          runs_seen: 540,
          rate_pct: 88.5,
          baseline_rate_pct: 12.1,
          excess_rate_pct: 76.4,
          avg_hint_level: 2.8
        },
        {
          skill_id: 200452,
          runs_seen: 310,
          rate_pct: 50.8,
          baseline_rate_pct: 19.4,
          excess_rate_pct: 31.4,
          avg_hint_level: 2.1
        }
      ],
      top_synergies: [
        { partner_card_id: 30137, co_runs: 710, avg_score: 21780 },
        { partner_card_id: 30037, co_runs: 590, avg_score: 21490 }
      ],
      lb_breakdown: [
        {
          limit_break: 0,
          runs: 42,
          avg_score: 18900,
          p90_score: 20800,
          avg_stat_sum: 4120,
          score_lift: -1600
        },
        {
          limit_break: 1,
          runs: 64,
          avg_score: 19650,
          p90_score: 21500,
          avg_stat_sum: 4290,
          score_lift: -850
        },
        {
          limit_break: 2,
          runs: 95,
          avg_score: 20120,
          p90_score: 22100,
          avg_stat_sum: 4410,
          score_lift: -380
        },
        {
          limit_break: 3,
          runs: 220,
          avg_score: 21180,
          p90_score: 23240,
          avg_stat_sum: 4610,
          score_lift: 680
        },
        {
          limit_break: 4,
          runs: 559,
          avg_score: 21910,
          p90_score: 24120,
          avg_stat_sum: 4780,
          score_lift: 1410
        }
      ],
      top_run_ids: ['preview-gm-1', 'preview-gm-4']
    },
    {
      support_card_id: 30137,
      card_type: 'group',
      scenario_id: 5,
      limit_break: -1,
      runs: 890,
      turn_log_runs: 540,
      usage_share_pct: 67.4,
      avg_score: 21680,
      p90_score: 23990,
      best_score: 24685,
      score_lift_vs_scenario: 1180,
      avg_stat_sum: 4740,
      avg_races: 13.9,
      avg_appearances_per_run: 31.8,
      specialty_rate_pct: 0,
      rainbow_turns_per_run: 0,
      avg_bond_at_turn_24: 78.2,
      median_turn_to_orange_bond: 22,
      attributed_stat_gain_per_run: [142, 118, 124, 96, 138],
      attributed_sp_gain_per_run: 210,
      hint_rates: [
        {
          skill_id: 200331,
          runs_seen: 495,
          rate_pct: 91.7,
          baseline_rate_pct: 8.4,
          excess_rate_pct: 83.3,
          avg_hint_level: 3.1
        }
      ],
      top_synergies: [
        { partner_card_id: 30028, co_runs: 710, avg_score: 21780 },
        { partner_card_id: 30107, co_runs: 510, avg_score: 21920 }
      ],
      lb_breakdown: [
        {
          limit_break: 0,
          runs: 130,
          avg_score: 20650,
          p90_score: 22800,
          avg_stat_sum: 4520,
          score_lift: 150
        },
        {
          limit_break: 2,
          runs: 160,
          avg_score: 21240,
          p90_score: 23310,
          avg_stat_sum: 4640,
          score_lift: 740
        },
        {
          limit_break: 4,
          runs: 600,
          avg_score: 22010,
          p90_score: 24290,
          avg_stat_sum: 4810,
          score_lift: 1510
        }
      ],
      top_run_ids: ['preview-gm-1']
    },
    {
      support_card_id: 30037,
      card_type: 'wit',
      scenario_id: 5,
      limit_break: -1,
      runs: 740,
      turn_log_runs: 465,
      usage_share_pct: 56.1,
      avg_score: 21120,
      p90_score: 23380,
      best_score: 24685,
      score_lift_vs_scenario: 620,
      avg_stat_sum: 4590,
      avg_races: 14.5,
      avg_appearances_per_run: 32.6,
      specialty_rate_pct: 41.2,
      rainbow_turns_per_run: 9.8,
      avg_bond_at_turn_24: 88.1,
      median_turn_to_orange_bond: 17,
      attributed_stat_gain_per_run: [88, 12, 22, 10, 312],
      attributed_sp_gain_per_run: 164,
      hint_rates: [
        {
          skill_id: 200612,
          runs_seen: 315,
          rate_pct: 67.7,
          baseline_rate_pct: 14.2,
          excess_rate_pct: 53.5,
          avg_hint_level: 2.5
        }
      ],
      top_synergies: [{ partner_card_id: 30028, co_runs: 590, avg_score: 21490 }],
      lb_breakdown: [
        {
          limit_break: 1,
          runs: 80,
          avg_score: 19800,
          p90_score: 21700,
          avg_stat_sum: 4320,
          score_lift: -700
        },
        {
          limit_break: 3,
          runs: 210,
          avg_score: 21050,
          p90_score: 23180,
          avg_stat_sum: 4580,
          score_lift: 550
        },
        {
          limit_break: 4,
          runs: 450,
          avg_score: 21540,
          p90_score: 23760,
          avg_stat_sum: 4690,
          score_lift: 1040
        }
      ],
      top_run_ids: ['preview-gm-1', 'preview-gc-2']
    },
    {
      support_card_id: 30107,
      card_type: 'speed',
      scenario_id: 5,
      limit_break: -1,
      runs: 615,
      turn_log_runs: 410,
      usage_share_pct: 46.6,
      avg_score: 21840,
      p90_score: 24110,
      best_score: 24685,
      score_lift_vs_scenario: 1340,
      avg_stat_sum: 4780,
      avg_races: 13.6,
      avg_appearances_per_run: 33.4,
      specialty_rate_pct: 46.8,
      rainbow_turns_per_run: 10.6,
      avg_bond_at_turn_24: 81.4,
      median_turn_to_orange_bond: 20,
      attributed_stat_gain_per_run: [368, 16, 174, 15, 22],
      attributed_sp_gain_per_run: 155,
      hint_rates: [
        {
          skill_id: 200452,
          runs_seen: 290,
          rate_pct: 70.7,
          baseline_rate_pct: 16.5,
          excess_rate_pct: 54.2,
          avg_hint_level: 2.9
        }
      ],
      top_synergies: [{ partner_card_id: 30137, co_runs: 510, avg_score: 21920 }],
      lb_breakdown: [
        {
          limit_break: 2,
          runs: 115,
          avg_score: 20920,
          p90_score: 23100,
          avg_stat_sum: 4540,
          score_lift: 420
        },
        {
          limit_break: 4,
          runs: 500,
          avg_score: 22120,
          p90_score: 24380,
          avg_stat_sum: 4840,
          score_lift: 1620
        }
      ],
      top_run_ids: ['preview-gm-1']
    }
  ];

  // Mirror production compiler output: emit both all-LB (-1) and per-LB (0..4) rows.
  const expandedCards: SupportCardAnalyticsRow[] = [...baseCardRows];
  for (const base of baseCardRows) {
    for (const slice of base.lb_breakdown) {
      const ratio = base.runs > 0 ? slice.runs / base.runs : 0;
      expandedCards.push({
        ...base,
        limit_break: slice.limit_break,
        runs: slice.runs,
        turn_log_runs: Math.round(base.turn_log_runs * ratio),
        usage_share_pct: Math.round(base.usage_share_pct * ratio * 10) / 10,
        avg_score: slice.avg_score,
        p90_score: slice.p90_score,
        score_lift_vs_scenario: slice.score_lift,
        avg_stat_sum: slice.avg_stat_sum
      });
    }
  }

  const cards: SupportCardsOutput = {
    schema_version: 1,
    generated_at: now,
    total_rows: expandedCards.length,
    cards: expandedCards
  };

  const benchmarks: BenchmarksOutput = {
    schema_version: 1,
    generated_at: now,
    scenarios: [
      {
        scenario_id: 5,
        sample_runs: 1320,
        turn_log_runs: 840,
        score_percentiles: {
          p10: 16800,
          p25: 18400,
          p50: 20500,
          p75: 22100,
          p90: 23450,
          p95: 24020,
          p99: 24610
        },
        stat_sum_percentiles: {
          p10: 3680,
          p25: 4050,
          p50: 4480,
          p75: 4810,
          p90: 5040,
          p95: 5160,
          p99: 5340
        },
        turn_curves: generateTurnCurves(4480, 20500),
        phase_benchmarks: [
          {
            phase: 'Junior',
            train_pct: 74.2,
            rest_pct: 14.5,
            race_pct: 8.1,
            recreation_pct: 2.8,
            infirmary_pct: 0.4,
            rainbow_rate_pct: 6.4,
            avg_stat_gain_per_turn: 34.2
          },
          {
            phase: 'Classic',
            train_pct: 68.4,
            rest_pct: 13.8,
            race_pct: 14.2,
            recreation_pct: 3.1,
            infirmary_pct: 0.5,
            rainbow_rate_pct: 28.5,
            avg_stat_gain_per_turn: 64.8
          },
          {
            phase: 'Senior',
            train_pct: 66.1,
            rest_pct: 14.1,
            race_pct: 16.4,
            recreation_pct: 2.9,
            infirmary_pct: 0.5,
            rainbow_rate_pct: 37.2,
            avg_stat_gain_per_turn: 82.4
          },
          {
            phase: 'Finals',
            train_pct: 48.0,
            rest_pct: 8.0,
            race_pct: 44.0,
            recreation_pct: 0.0,
            infirmary_pct: 0.0,
            rainbow_rate_pct: 41.0,
            avg_stat_gain_per_turn: 76.0
          }
        ]
      },
      {
        scenario_id: 3,
        sample_runs: 2150,
        turn_log_runs: 1120,
        score_percentiles: {
          p10: 16200,
          p25: 17900,
          p50: 19850,
          p75: 21600,
          p90: 22950,
          p95: 23680,
          p99: 24310
        },
        stat_sum_percentiles: {
          p10: 3520,
          p25: 3890,
          p50: 4310,
          p75: 4650,
          p90: 4920,
          p95: 5080,
          p99: 5250
        },
        turn_curves: generateTurnCurves(4310, 19850),
        phase_benchmarks: [
          {
            phase: 'Junior',
            train_pct: 76.0,
            rest_pct: 14.0,
            race_pct: 7.0,
            recreation_pct: 2.5,
            infirmary_pct: 0.5,
            rainbow_rate_pct: 5.8,
            avg_stat_gain_per_turn: 31.5
          },
          {
            phase: 'Classic',
            train_pct: 70.1,
            rest_pct: 13.2,
            race_pct: 13.5,
            recreation_pct: 2.8,
            infirmary_pct: 0.4,
            rainbow_rate_pct: 25.4,
            avg_stat_gain_per_turn: 59.6
          },
          {
            phase: 'Senior',
            train_pct: 68.2,
            rest_pct: 13.4,
            race_pct: 15.1,
            recreation_pct: 2.9,
            infirmary_pct: 0.4,
            rainbow_rate_pct: 34.8,
            avg_stat_gain_per_turn: 77.1
          },
          {
            phase: 'Finals',
            train_pct: 50.0,
            rest_pct: 6.0,
            race_pct: 44.0,
            recreation_pct: 0.0,
            infirmary_pct: 0.0,
            rainbow_rate_pct: 38.0,
            avg_stat_gain_per_turn: 71.0
          }
        ]
      }
    ]
  };

  const benchByScenario = new Map(benchmarks.scenarios.map((s) => [s.scenario_id, s]));
  const calibratedRuns: TrainingRunFeedRow[] = sampleRuns.map((run) => {
    const bench = benchByScenario.get(run.scenario_id);
    return {
      ...run,
      parse_pct: bench
        ? interpolatePercentile(run.rank_score, bench.score_percentiles)
        : run.parse_pct
    };
  });
  const topByScore = [...calibratedRuns].sort((a, b) => b.rank_score - a.rank_score);

  const overview: TrainingOverviewOutput = {
    schema_version: 1,
    generated_at: now,
    dataset_version: 'preview',
    total_runs: 3470,
    manual_runs: 1960,
    independent_runs: 1510,
    turn_log_runs: 1960,
    turns_analyzed: 141120,
    unique_players: 418,
    unique_decks: 284,
    best_score: 24685,
    best_stat_sum: 5340,
    best_fans: 1309551,
    scenarios: benchmarks.scenarios.map((s) => ({
      scenario_id: s.scenario_id,
      total_runs: s.sample_runs,
      manual_runs: s.turn_log_runs,
      independent_runs: s.sample_runs - s.turn_log_runs,
      turn_log_runs: s.turn_log_runs,
      unique_players: Math.round(s.sample_runs * 0.24),
      unique_decks: Math.round(s.sample_runs * 0.11),
      best_score: s.scenario_id === 5 ? 24685 : 24310,
      avg_score: s.score_percentiles.p50,
      score_percentiles: s.score_percentiles,
      avg_stat_sum: s.stat_sum_percentiles.p50,
      avg_unspent_sp: 2520,
      avg_races: 14.4,
      best_fans: s.scenario_id === 5 ? 920400 : 1309551
    })),
    latest_runs: calibratedRuns,
    top_runs_30d: topByScore
  };

  const trainees: TraineesOutput = {
    schema_version: 1,
    generated_at: now,
    trainees: [
      {
        card_id: 100601,
        scenario_id: 5,
        runs: 284,
        unique_players: 112,
        best_score: 24685,
        avg_score: 21410,
        p50_score: 21320,
        p90_score: 23540,
        avg_stat_sum: 4680,
        avg_stats: [1390, 740, 1020, 560, 970],
        avg_races: 14.5,
        avg_fans: 324000,
        spark_3star_rate_pct: 14.8,
        top_deck_hashes: ['gm811b42'],
        top_card_ids: [30028, 30137, 30037, 30107],
        top_hinted_skills: [
          [200132, 84.2],
          [200452, 58.1]
        ]
      }
    ]
  };

  return {
    isPreview: true,
    sourceLabel: 'Preview Mode (awaiting first R2 training analytics publish)',
    overview,
    decks,
    cards,
    benchmarks,
    trainees,
    runs: {
      schema_version: 1,
      generated_at: now,
      total_runs: calibratedRuns.length,
      runs: calibratedRuns
    }
  };
}

import type { CompetitionRegion } from '@/lib/game-data/profile/profile-catalog';
import { readTraineeLevel, readTraineeUpgrades } from '@/lib/game-data/cards/trainee-upgrades';
import { readFields, type Field } from '../results/race-fields';
type Fields = Record<string, unknown>;

export function fields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function number(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

function rows(value: unknown): Fields[] {
  if (!Array.isArray(value) || !value.every(fields)) throw new Error('Invalid trainer records.');
  return value;
}

function ids(value: unknown) {
  if (!Array.isArray(value)) return [];
  return [
    ...new Set(
      value.filter(
        (id): id is number => typeof id === 'number' && Number.isSafeInteger(id) && id > 0
      )
    )
  ];
}

export interface Award {
  id: number;
  kind: 'title' | 'trophy';
  step: number | null;
  date: string;
  winners: number[];
}

export function readAwards(value: unknown) {
  const awards: Award[] = [];
  for (const row of rows(value)) {
    const id = number(row.item_id);
    if (!id || (row.kind !== 'title' && row.kind !== 'trophy')) continue;

    const meta = fields(row.meta_json) ? row.meta_json : {};
    awards.push({
      id,
      kind: row.kind,
      step: number(meta.step),
      date: text(row.unlocked_at),
      winners: ids(meta.chara_ids)
    });
  }

  return awards;
}

export interface Round {
  region?: CompetitionRegion;
  id: number;
  round: number;
  league: string;
  group: string;
  wins: number | null;
  losses: number | null;
  final: number | null;
  date: string;
  updated?: string;
  team: number[];
  fields?: Field[];
}

export function readRounds(value: unknown) {
  const rounds: Round[] = [];
  for (const row of rows(value)) {
    const id = number(row.cm_id);
    const round = number(row.round_no);
    if (!id || round === null) continue;

    rounds.push({
      id,
      round,
      region: row.region === 'jp' || row.region === 'global' ? row.region : undefined,
      league: text(row.league),
      group: text(row.group_id),
      wins: number(row.wins),
      losses: number(row.losses),
      final: number(row.final_rank),
      date: text(row.recorded_at),
      updated: text(row.updated_at),
      team: ids(fields(row.team_json) ? row.team_json.team : row.team_json),
      fields: readFields(row.team_json, text(row.account_id)).map((r) => ({
        ...r,
        round: r.round ?? round
      }))
    });
  }

  return rounds;
}

function leagueFinalRank(info: unknown) {
  if (!fields(info)) return null;

  const rank = info.final_rank;
  if (typeof rank === 'string' && /^[1-9]\d{0,3}$/.test(rank)) return Number(rank);
  return number(rank);
}

export function readLeagues(value: unknown) {
  return rows(value).flatMap((row) => {
    const id = number(row.heroes_id);
    if (!id) return [];

    return [
      {
        id,
        team: text(row.team_name),
        region: text(row.region),
        rank: number(row.ranking),
        finalRank: leagueFinalRank(row.final_info_json),
        score: number(row.league_score),
        leagueRank: number(row.league_rank),
        perfect: number(row.perfect_league_score),
        wins: number(row.wins),
        losses: number(row.losses),
        fields: readFields(row.final_info_json, text(row.account_id)),
        updated: text(row.updated_at),
        stage: number(row.stage),
        stageStep: number(row.stage_step),
        gauge: number(row.hero_gauge),
        honor: number(row.honor_chara_id)
      }
    ];
  });
}

export type League = ReturnType<typeof readLeagues>[number];

export function readRunners(value: unknown, mode: 'cm' | 'loh') {
  return rows(value).flatMap((row) => {
    const event = number(mode === 'cm' ? row.cm_id : row.heroes_id);
    const veteran = number(row.trained_chara_id);
    if (!event || !veteran) return [];

    const wins = number(mode === 'cm' ? row.win_count : row.rank_count_1) ?? 0;
    const second = number(mode === 'cm' ? row.second_count : row.rank_count_2) ?? 0;
    const third = number(mode === 'cm' ? row.third_count : row.rank_count_3) ?? 0;
    const races =
      mode === 'cm'
        ? number(row.race_count)
        : wins + second + third + (number(row.rank_count_unplaced) ?? 0);

    const raw = mode === 'cm' ? row.history_json : row.race_history_json;
    const finishes = Array.isArray(raw)
      ? raw.flatMap((item) => {
          const rank = fields(item)
            ? number(item.rank ?? item.finish_order ?? item.result_rank)
            : number(item);
          return rank !== null && Number.isInteger(rank) && rank > 0 && rank <= 18 ? [rank] : [];
        })
      : [];
    return [
      {
        event,
        veteran,
        card: number(row.card_id),
        wins,
        second,
        third,
        races,
        finishes,
        fields: readFields(raw, text(row.account_id)),
        style: number(row.running_style)
      }
    ];
  });
}

export type Runner = ReturnType<typeof readRunners>[number];

export function readEvents(value: unknown) {
  return rows(value).flatMap((row) => {
    const id = number(row.event_id);
    const type = text(row.event_type);
    if (!id || !type) return [];

    return [
      {
        id,
        type,
        score: number(row.score),
        rank: number(row.rank),
        wins: number(row.win_count),
        clears: number(row.clear_count),
        date: text(row.updated_at)
      }
    ];
  });
}

export function readTraining(value: unknown) {
  if (!fields(value)) return null;
  return {
    manual: number(value.manual_runs),
    independent: number(value.independent_runs),
    best: number(value.best_manual_rank_score),
    sparks: number(value.total_sparks_3star)
  };
}

export function readHighlights(profile: Fields) {
  return {
    awards: readAwards(profile.achievements ?? []),
    meetings: readRounds(profile.cm_results ?? []),
    leagues: readLeagues(profile.loh_results ?? []),
    training: readTraining(profile.companion_summary)
  };
}

export type ProfileHighlights = ReturnType<typeof readHighlights>;

export function readTrainees(value: unknown) {
  return rows(value).flatMap((row) => {
    const id = number(row.card_id);
    if (id === null || !Number.isSafeInteger(id) || id <= 0) return [];

    const { rarity, hint_levels } = readTraineeUpgrades(row);
    const hints = hint_levels?.map(({ skill_id, level }) => ({ skillId: skill_id, level })) ?? null;

    return [
      {
        id,
        potentialLevel: readTraineeLevel(row.talent_level) ?? null,
        stars: rarity ?? null,
        hints
      }
    ];
  });
}

export function readScouts(value: unknown) {
  if (!fields(value) || !fields(value.summary)) throw new Error('Invalid scout history.');

  const summary = value.summary;
  const pulls = rows(value.pulls).map((row) => ({
    uid: text(row.pull_uid),
    type: text(row.gacha_type),
    id: number(row.item_id),
    banner: number(row.banner_id),
    rarity: number(row.rarity),
    pickup: row.is_pickup === true,
    free: row.is_free === true,
    pity: number(row.pity_count),
    date: text(row.pulled_at)
  }));
  return {
    total: number(summary.total_pulls) ?? pulls.length,
    rare: number(summary.ssr_or_3star_pulls),
    second: number(summary.sr_or_2star_pulls),
    pickup: number(summary.pickup_pulls),
    free: number(summary.free_pulls),
    pulls
  };
}

export function recordDate(date: string, format: 'full' | 'short' = 'full') {
  if (!date || !Number.isFinite(Date.parse(date))) return '-';

  return new Date(date).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: format === 'full' ? 'numeric' : undefined
  });
}

export function percent(numerator: number, denominator: number | null) {
  if (!denominator) return '-';
  return Math.round((numerator * 1000) / denominator) / 10 + '%';
}

export function recordLabel(text: string) {
  return text.replaceAll('_', ' ').replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

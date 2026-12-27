import { validateDetailedReplay } from '@/lib/race/capture/race-diagnostics';
import { validateReport } from './reports/simulation-report';
import { MAX_MONTE_CARLO_RUNS } from './requests/run-limits';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function numbers(value: unknown): value is number[] {
  return Array.isArray(value) && value.every(Number.isFinite);
}

function matrix(value: unknown, runs: number, count: number): value is number[][] {
  return (
    Array.isArray(value) &&
    value.length === runs &&
    value.every((row) => numbers(row) && row.length === count)
  );
}

function rankings(value: unknown, runs: number, count: number): value is number[][] {
  return (
    matrix(value, runs, count) &&
    value.every(
      (order) =>
        new Set(order).size === count &&
        order.every((source) => Number.isInteger(source) && source >= 0 && source < count)
    )
  );
}

function skillTraces(value: unknown, runs: number, count: number): boolean {
  if (!Array.isArray(value) || value.length !== runs) return false;
  return value.every((trace) => {
    if (!isRecord(trace) || !Array.isArray(trace.effects) || !Array.isArray(trace.activations))
      return false;
    const effects = trace.effects;
    if (!effects.every((effect) => numbers(effect) && effect.length === 4)) return false;
    return trace.activations.every((proc) => {
      if (!numbers(proc) || proc.length !== 10) return false;
      const [source, skillId, , , time, distance, , flags, offset, length] = proc;
      return (
        Number.isInteger(source) &&
        source !== undefined &&
        source >= 0 &&
        source < count &&
        Number.isInteger(skillId) &&
        skillId !== undefined &&
        skillId > 0 &&
        time !== undefined &&
        time >= 0 &&
        distance !== undefined &&
        distance >= 0 &&
        Number.isInteger(flags) &&
        flags !== undefined &&
        flags >= 0 &&
        Number.isInteger(offset) &&
        offset !== undefined &&
        offset >= 0 &&
        Number.isInteger(length) &&
        length !== undefined &&
        length >= 0 &&
        offset + length <= effects.length
      );
    });
  });
}

function monteCarlo(value: Record<string, unknown>, body: Record<string, unknown>): boolean {
  const runs = Number(value.runs);
  const validRuns = Number.isInteger(runs) && runs >= 1 && runs <= MAX_MONTE_CARLO_RUNS;
  if (!validRuns || value.schema_version !== 5) return false;
  if (
    typeof value.engine_build !== 'string' ||
    !numbers(value.seeds) ||
    value.seeds.length !== runs
  )
    return false;
  if (body.seeds === undefined && body.runs !== undefined && runs !== body.runs) return false;
  if (body.seeds !== undefined) {
    const seeds = value.seeds;
    if (
      !numbers(body.seeds) ||
      body.seeds.length !== runs ||
      !body.seeds.every((seed, index) => seed === seeds[index])
    )
      return false;
  }

  const firstOrder = Array.isArray(value.finish_order) ? value.finish_order[0] : undefined;
  const count = Array.isArray(firstOrder) ? firstOrder.length : 0;
  const inputCount =
    isRecord(body.input) && Array.isArray(body.input.runners)
      ? body.input.runners.length
      : undefined;

  if (count < 2 || count > 18 || (inputCount !== undefined && count !== inputCount)) return false;
  if (!rankings(value.finish_order, runs, count) || !matrix(value.finish_times, runs, count))
    return false;

  // A large batch carries per-race detail (procs, the report and what hangs on them) for its first races only.
  const detailedRuns = detailRuns(value, runs);
  if (detailedRuns === undefined) return false;

  for (const key of ['final_hp', 'last_spurt_decisions', 'hp_deficit']) {
    if (value[key] != null && !matrix(value[key], runs, count)) return false;
  }

  if (value.max_hp != null && !matrix(value.max_hp, detailedRuns, count)) return false;

  for (const key of [
    'spurt_calculation_times',
    'spurt_calculation_distances',
    'check_hp',
    'full_spurt_need_hp',
    'spurt_calculation_results'
  ]) {
    const observations = value[key];
    if (observations == null) continue;
    if (!Array.isArray(observations) || observations.length !== runs) return false;
    if (
      !observations.every((row) => Array.isArray(row) && row.length === count && row.every(numbers))
    )
      return false;
  }

  if (value.skills != null) {
    if (
      !Array.isArray(value.skills) ||
      !value.skills.every((skill) => {
        if (!isRecord(skill)) return false;
        const source = skill.source_input_index;
        return (
          typeof source === 'number' &&
          Number.isInteger(source) &&
          source >= 0 &&
          source < count &&
          ['skill_id', 'runs_triggered', 'trigger_probability', 'total_activations'].every((key) =>
            Number.isFinite(skill[key])
          ) &&
          (skill.mean_activation_distance_m == null ||
            Number.isFinite(skill.mean_activation_distance_m))
        );
      })
    )
      return false;
  }

  if (value.skill_procs != null && !skillTraces(value.skill_procs, detailedRuns, count))
    return false;
  if (value.report == null) return true;
  if (!validateReport(value.report, detailedRuns, count)) return false;
  if (value.report.version !== 2) return true;
  return (
    matrix(value.max_hp, detailedRuns, count) &&
    value.max_hp.every((row) => row.every((hp) => hp > 0))
  );
}

/** The races a response's per-race detail covers, or undefined when its parts disagree or exceed the batch. */
function detailRuns(value: Record<string, unknown>, runs: number): number | undefined {
  const reported = isRecord(value.report) ? value.report.samples : undefined;
  const traced = Array.isArray(value.skill_procs) ? value.skill_procs.length : undefined;
  const detailed = reported ?? traced ?? runs;

  if (typeof detailed !== 'number' || !Number.isInteger(detailed)) return undefined;
  if (detailed < 1 || detailed > runs) return undefined;
  if (traced !== undefined && traced !== detailed) return undefined;

  return detailed;
}

function comparison(value: Record<string, unknown>, body: Record<string, unknown>): boolean {
  if (!numbers(body.seeds) || !isRecord(body.input) || !Array.isArray(body.input.runners))
    return false;
  const seeds = body.seeds;
  const count = body.input.runners.length;
  if (value.version !== 1 || value.source_input_index !== body.source_input_index) return false;
  if (
    !Array.isArray(value.alternatives) ||
    value.alternatives.length < 1 ||
    value.alternatives.length > 4
  )
    return false;
  return value.alternatives.every((alternative) => {
    if (!Array.isArray(alternative) || alternative.length !== 2) return false;
    const [name, result] = alternative;
    if (typeof name !== 'string' || !isRecord(result)) return false;
    if (
      result.schema_version !== 5 ||
      result.runs !== seeds.length ||
      typeof result.engine_build !== 'string'
    )
      return false;
    if (
      !numbers(result.seeds) ||
      result.seeds.length !== seeds.length ||
      !result.seeds.every((seed, index) => seed === seeds[index])
    )
      return false;
    return (
      matrix(result.finish_times, seeds.length, count) &&
      rankings(result.finish_order, seeds.length, count) &&
      matrix(result.last_spurt_decisions, seeds.length, count)
    );
  });
}

function careerPreRace(value: Record<string, unknown>, body: Record<string, unknown>): boolean {
  if (value.schema_version !== 1 || typeof value.engine_build !== 'string') return false;
  const runs = Number(value.runs);
  if (!Number.isInteger(runs) || runs < 1 || runs > MAX_MONTE_CARLO_RUNS) return false;
  if (!numbers(value.seeds) || value.seeds.length !== runs) return false;
  if (
    !isRecord(value.baseline) ||
    !Array.isArray(value.styles) ||
    !Array.isArray(value.skills) ||
    !Array.isArray(value.combos) ||
    typeof value.short_circuit !== 'string'
  )
    return false;
  if (value.baseline_result === undefined) return true;
  if (!isRecord(value.baseline_result)) return false;
  return monteCarlo(value.baseline_result, {
    input: body.input,
    runs,
    seeds: value.seeds
  });
}

function skillHp(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.every(
      (entry) => isRecord(entry) && Number.isInteger(entry.skill_id) && Number.isFinite(entry.hp)
    )
  );
}

const numbersOrNull = (value: unknown, length: number) =>
  Array.isArray(value) &&
  value.length === length &&
  value.every((entry) => entry === null || Number.isFinite(entry));

/** What only a simulated field reports: how each race went on a full spurt, and the modes of her races. */
function simulatedField(value: Record<string, unknown>): boolean {
  const distribution = value.distribution;
  if (!isRecord(distribution) || !Array.isArray(distribution.seeds)) return false;

  const races = distribution.seeds.length;
  if (!numbersOrNull(distribution.full_spurt_margin_hp, races)) return false;
  if (!numbersOrNull(distribution.needed_max_hp, races)) return false;
  if (!numbers(distribution.hp_loss_seconds) || distribution.hp_loss_seconds.length !== races) {
    return false;
  }

  return (
    isRecord(value.mode_seconds) &&
    isRecord(value.mode_races) &&
    isRecord(value.skill_races) &&
    numbers(Object.values(value.skill_races)) &&
    Object.values(value.mode_seconds).every(numbers) &&
    numbers(Object.values(value.mode_races))
  );
}

function stamina(value: Record<string, unknown>): boolean {
  if (
    typeof value.model !== 'string' ||
    typeof value.survived !== 'boolean' ||
    typeof value.full_spurt !== 'boolean'
  )
    return false;
  const fields = [
    'course_id',
    'seed',
    'max_hp',
    'remaining_hp',
    'hp_deficit',
    'minimum_hp',
    'consumed_hp',
    'recovered_hp',
    'debuff_hp_loss',
    'wasted_recovery_hp',
    'effects_applied',
    'finish_time_seconds',
    'last_spurt_decision'
  ];

  if (!fields.every((key) => Number.isFinite(value[key]))) return false;
  const checkHp = value.check_hp;
  if (!numbers(checkHp)) return false;
  const columns = [
    'spurt_calculation_times',
    'spurt_calculation_distances',
    'full_spurt_need_hp',
    'spurt_calculation_results'
  ];

  if (!columns.every((key) => numbers(value[key]) && value[key].length === checkHp.length))
    return false;
  if (
    value.last_spurt_start_distance_m !== null &&
    !Number.isFinite(value.last_spurt_start_distance_m)
  )
    return false;
  if (value.skill_hp !== undefined && !skillHp(value.skill_hp)) return false;
  if (value.model === 'simulated_field' && !simulatedField(value)) return false;
  if (value.exhausted_at === null) return true;
  return (
    isRecord(value.exhausted_at) &&
    Number.isFinite(value.exhausted_at.time_seconds) &&
    Number.isFinite(value.exhausted_at.distance_m)
  );
}

function field(value: Record<string, unknown>): boolean {
  if (value.schema_version !== 1) return false;
  const source = value.source;
  const layout = value.layout;
  if (!isRecord(source) || (source.kind !== 'rooms' && source.kind !== 'pack')) return false;
  if (!isRecord(layout)) return false;
  if (
    !Number.isInteger(layout.teams) ||
    !Number.isInteger(layout.team_size) ||
    !Number.isInteger(layout.mobs) ||
    !Number.isInteger(layout.mob_team_size)
  )
    return false;

  const teams = value.teams;
  if (!Array.isArray(teams) || !teams.length) return false;
  const teamIds = new Set<number>();
  let runners = 0;
  for (const team of teams) {
    if (!isRecord(team) || !Number.isInteger(team.team_id) || !Array.isArray(team.runners))
      return false;
    if (team.kind !== 'player' && team.kind !== 'mob') return false;
    if (teamIds.has(Number(team.team_id))) return false;
    teamIds.add(Number(team.team_id));
    for (const runner of team.runners) {
      if (!isRecord(runner) || !isRecord(runner.stats) || !isRecord(runner.aptitudes)) return false;
      if (runner.team_id !== team.team_id || typeof runner.is_mob !== 'boolean') return false;
      if (!Number.isInteger(runner.frame_order) || !Array.isArray(runner.skills)) return false;
      if (
        !numbers([
          runner.stats.speed,
          runner.stats.stamina,
          runner.stats.power,
          runner.stats.guts,
          runner.stats.wisdom
        ])
      )
        return false;
      const aptitude = (value: unknown, length: number) =>
        numbers(value) &&
        value.length === length &&
        value.every((grade) => grade >= 1 && grade <= 8);
      if (
        !aptitude(runner.aptitudes.distance, 4) ||
        !aptitude(runner.aptitudes.running_style, 4) ||
        !aptitude(runner.aptitudes.ground, 2)
      )
        return false;
      if (
        !runner.skills.every(
          (skill) =>
            isRecord(skill) && Number.isInteger(skill.skill_id) && Number.isInteger(skill.level)
        )
      )
        return false;

      const refit = runner.refit;
      const refitValid =
        refit === undefined || (isRecord(refit) && numbers(refit.removed) && numbers(refit.added));
      if (!refitValid) return false;

      runners += 1;
    }
  }

  return runners >= 2 && runners <= 18;
}

function roomEstimate(value: unknown): boolean {
  return (
    isRecord(value) &&
    Number.isInteger(value.samples) &&
    Number.isFinite(value.mean) &&
    Number.isFinite(value.standard_error)
  );
}

function rangedRoomEstimate(value: unknown): boolean {
  return roomEstimate(value) && isRecord(value) && numbers(value.ci) && value.ci.length === 2;
}

const MEASURED_RACE_FIELDS = [
  'place',
  'finish_time',
  'lengths_behind',
  'max_hp',
  'final_hp',
  'spurt',
  'rushed_seconds',
  'start_delay'
] as const;

const OPTIONAL_RACE_FIELDS = [
  'exhausted_at',
  'spurt_start',
  'check_distance',
  'check_hp',
  'need_hp',
  'check_result'
] as const;

function hpEvent(value: unknown): boolean {
  return (
    isRecord(value) &&
    Number.isInteger(value.skill_id) &&
    Number.isFinite(value.hp) &&
    typeof value.late === 'boolean'
  );
}

/** A runner's race in every room: each field lists one entry a room. */
function comparedRaces(value: unknown, rooms: number): boolean {
  if (!isRecord(value)) return false;

  const everyRoom = (field: unknown): field is unknown[] =>
    Array.isArray(field) && field.length === rooms;
  const measured = MEASURED_RACE_FIELDS.every(
    (key) => everyRoom(value[key]) && numbers(value[key])
  );
  const optional = OPTIONAL_RACE_FIELDS.every((key) => {
    const field = value[key];

    return everyRoom(field) && field.every((entry) => entry === null || Number.isFinite(entry));
  });
  const lateStarts =
    everyRoom(value.late_start) && value.late_start.every((late) => typeof late === 'boolean');
  const hpEvents =
    everyRoom(value.hp_events) &&
    value.hp_events.every((events) => Array.isArray(events) && events.every(hpEvent));

  return measured && optional && lateStarts && hpEvents && typeof value.hp_curve === 'string';
}

/** Every team sent comes back in order with its three runners, and every pair of teams is compared once. */
function teamComparison(value: Record<string, unknown>, body: Record<string, unknown>): boolean {
  const sent = Array.isArray(body.teams) ? body.teams.length : 0;
  if (value.schema_version !== 1 || !isRecord(value.source)) return false;
  if (!Number.isInteger(value.source.course_id) || !Number.isInteger(value.source.distinct_rooms))
    return false;

  const rooms = value.rooms;
  if (!Number.isInteger(rooms) || !Number.isInteger(value.hp_curve_points)) return false;

  const teams = value.teams;
  if (!Array.isArray(teams) || teams.length !== sent) return false;
  const teamsValid = teams.every(
    (team) =>
      isRecord(team) &&
      typeof team.name === 'string' &&
      rangedRoomEstimate(team.win_rate) &&
      Array.isArray(team.members) &&
      team.members.length === 3 &&
      team.members.every(
        (member) =>
          isRecord(member) &&
          rangedRoomEstimate(member.win_rate) &&
          roomEstimate(member.place) &&
          roomEstimate(member.seconds_behind) &&
          roomEstimate(member.finish_time) &&
          roomEstimate(member.lengths_behind) &&
          comparedRaces(member.races, Number(rooms)) &&
          Array.isArray(member.skills) &&
          member.skills.every(
            (skill) =>
              isRecord(skill) &&
              Number.isInteger(skill.skill_id) &&
              Number.isFinite(skill.proc_rate) &&
              (skill.mean_distance === null || Number.isFinite(skill.mean_distance))
          )
      )
  );

  if (!teamsValid) return false;
  const differences = value.differences;
  if (!Array.isArray(differences) || differences.length !== (sent * (sent - 1)) / 2) return false;
  return differences.every(
    (difference) =>
      isRecord(difference) &&
      Number.isInteger(difference.team) &&
      Number.isInteger(difference.against) &&
      Number(difference.team) < sent &&
      Number(difference.against) < sent &&
      rangedRoomEstimate(difference.win_rate) &&
      Array.isArray(difference.members) &&
      difference.members.length === 3 &&
      difference.members.every((member) => isRecord(member) && rangedRoomEstimate(member.lengths))
  );
}

export function validateSimulatorResponse(
  path: string,
  body: Record<string, unknown>,
  result: unknown
): void {
  const incompatible = 'The simulator returned incomplete or incompatible results.';
  if (!isRecord(result)) throw new Error(incompatible);
  let valid = true;
  if (path.endsWith('/monte-carlo')) valid = monteCarlo(result, body);
  else if (path.endsWith('/comparison')) valid = comparison(result, body);
  else if (path.endsWith('/career-pre-race')) valid = careerPreRace(result, body);
  else if (path.endsWith('/race')) {
    const input = body.input;
    if (!isRecord(input) || !Array.isArray(input.runners)) throw new Error(incompatible);
    validateDetailedReplay(result, input.runners.length);
  } else if (path.endsWith('/stamina')) valid = stamina(result);
  else if (path.endsWith('/field')) valid = field(result);
  else if (path.endsWith('/teams')) valid = teamComparison(result, body);
  else if (path.endsWith('/optimize'))
    valid =
      typeof result.mode === 'string' &&
      isRecord(result.report) &&
      Array.isArray(result.report.finalists);
  else if (path.endsWith('/batch'))
    valid = result.schema_version === 3 && Array.isArray(result.results);
  if (!valid) throw new Error(incompatible);
}

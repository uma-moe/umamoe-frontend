interface Entrant {
  card: number;
  rank: number | null;
  team: number;
  own: boolean;
}

export interface Field {
  number: number;
  round: number | null;
  entrants: Entrant[];
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function positive(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null;
}

export function readFields(value: unknown, account?: string) {
  const races = object(value) ? value.races : value;
  const fields: Field[] = [];
  if (!Array.isArray(races)) return fields;

  for (const race of races) {
    if (!object(race) || !Array.isArray(race.runners)) continue;
    const number = positive(race.race_num);
    if (!number) continue;
    const entrants: Entrant[] = [];
    for (const entry of race.runners.slice(0, 18)) {
      if (!object(entry)) continue;
      const card = positive(entry.card_id);
      const team = entry.team_id;
      if (!card || typeof team !== 'number' || !Number.isSafeInteger(team) || team < 0) continue;
      const rank = positive(entry.rank ?? entry.finish_order);
      entrants.push({
        card,
        rank: rank !== null && rank <= 18 ? rank : null,
        team,
        own: entry.is_self === true || Boolean(account && String(entry.trainer_id) === account)
      });
    }
    if (!entrants.length) continue;
    const ownTeam = entrants.find((e) => e.own)?.team;
    for (const entrant of entrants) entrant.own = entrant.team === ownTeam;
    entrants.sort(
      (a, b) => Number(b.own) - Number(a.own) || a.team - b.team || (a.rank ?? 99) - (b.rank ?? 99)
    );
    fields.push({ number, round: positive(race.round_no), entrants });
  }
  return fields;
}

export function mergeFields(groups: Field[][]) {
  const seen = new Set<string>();
  const result: Field[] = [];
  for (const group of groups) {
    for (const field of group) {
      const fingerprint = JSON.stringify(field);
      if (seen.has(fingerprint)) continue;
      seen.add(fingerprint);
      result.push(field);
    }
  }
  return result.sort((a, b) => (a.round ?? 0) - (b.round ?? 0) || a.number - b.number);
}

export function readArchive(data: unknown, meeting: number, account: string) {
  const payload = object(data) && object(data.payload) ? data.payload : data;
  if (!object(payload) || payload.cm_id !== meeting)
    throw new Error('Choose race-history.json for this meeting.');
  const fields = readFields(payload, account).filter((f) => f.entrants.some((e) => e.own));
  if (!fields.length) throw new Error('No races for this trainer were found in the file.');
  return fields;
}

export function fieldRounds(races: Field[], finalRound: number | undefined) {
  const groups = new Map<
    number | null,
    { label: string; entries: { index: number; number: number; best: number | null }[] }
  >();
  for (const [index, race] of races.entries()) {
    let label = 'Races';
    if (race.round !== null) label = race.round === finalRound ? 'Final' : 'Round ' + race.round;
    let group = groups.get(race.round);
    if (!group) {
      group = { label, entries: [] };
      groups.set(race.round, group);
    }
    const finish = race.entrants.reduce<number | null>((best, runner) => {
      if (!runner.own || runner.rank === null) return best;
      return best === null ? runner.rank : Math.min(best, runner.rank);
    }, null);
    group.entries.push({ index, number: race.number, best: finish });
  }
  return Array.from(groups.values());
}

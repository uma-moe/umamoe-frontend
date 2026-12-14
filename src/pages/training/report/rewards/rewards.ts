import data from './global.json';

const aliases: Record<string, string> = {
  'Make Debut': 'Junior Make Debut',
  'Finale Qualifiers': 'URA Finale Qualifier',
  'Finale Semifinals': 'URA Finale Semifinal',
  'Finale Finals': 'URA Finale Finals'
};
const byRace = new Map(
  data.races.flatMap((group) => group.names.map((name) => [name, group] as const))
);

export function raceRewards(name: string) {
  return byRace.get(aliases[name] ?? name);
}

export const programNames: Readonly<Record<number, string>> = data.programs;
export const itemNames: Readonly<Record<number, string>> = data.items;
export const { records, classes, ranks, boxes, champions, races } = data;

export function teamRewards(tier: number, type: number) {
  return classes.find((row) => row.tier === tier && row.type === type)?.items ?? [];
}

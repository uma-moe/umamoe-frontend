import { loadReleasedCharacters } from '@/lib/game-data/characters';
import { createSimulatorUma, restoreSimulatorUma, type SimulatorUma } from '../../simulator-uma';
import { DEFAULT_ROOMS, MAX_TEAMS, TEAM_SIZE } from '../../requests/teams-request';

/** A team the Team compare tab races: up to three runners while it is being built. */
export interface TeamLineup {
  id: string;
  name: string;
  umas: SimulatorUma[];
}

/** The Team compare form. `source` is the CM course id whose rooms the teams race, empty for the closest one. */
export interface TeamCompareForm {
  teams: TeamLineup[];
  rooms: string;
  source: string;
}

const STORAGE_KEY = 'uma.simulator.teams.v1';

export const teamCompare = $state<TeamCompareForm>(restore());

const characterGroup = (cardId?: number) => Math.floor((cardId ?? 0) / 100);

function emptyTeam(name: string): TeamLineup {
  return { id: crypto.randomUUID(), name, umas: [] };
}

/** The lowest `Team N` no team is called yet, so names stay apart as teams come and go. */
function nextTeamName(): string {
  const used = new Set(teamCompare.teams.map((team) => team.name));
  let number = teamCompare.teams.length + 1;
  while (used.has('Team ' + number)) number++;
  return 'Team ' + number;
}

export function addTeam(): void {
  if (teamCompare.teams.length >= MAX_TEAMS) return;
  teamCompare.teams.push(emptyTeam(nextTeamName()));
}

function isUntouchedEmptyTeam(team: TeamLineup): boolean {
  return team.umas.length === 0 && /^Team \d+$/.test(team.name);
}

/** How many variants can be added from `team`, counting an untouched default empty slot beside it. */
export function variantSlotsFor(team: TeamLineup): number {
  const index = teamCompare.teams.findIndex((item) => item.id === team.id);
  const nextTeam = index >= 0 ? teamCompare.teams[index + 1] : undefined;
  const replaceable = nextTeam !== undefined && isUntouchedEmptyTeam(nextTeam) ? 1 : 0;
  return Math.max(0, MAX_TEAMS - teamCompare.teams.length + replaceable);
}

/** A copy beside the original, to change one thing and compare. */
export function duplicateTeam(team: TeamLineup): void {
  if (variantSlotsFor(team) <= 0) return;

  const copy = structuredClone($state.snapshot(team));
  copy.id = crypto.randomUUID();
  copy.name = team.name + ' copy';
  for (const uma of copy.umas) uma.id = crypto.randomUUID();

  addTeamVariants(team, [copy]);
}

/** Clones a team with fresh ids and one runner replaced, ready to insert as a what-if variant. */
export function buildVariantTeam(
  source: TeamLineup,
  targetUmaId: string,
  updatedUma: SimulatorUma,
  name: string
): TeamLineup {
  const clone = structuredClone($state.snapshot(source));
  clone.id = crypto.randomUUID();
  clone.name = name;
  clone.umas = clone.umas.map((item) =>
    item.id === targetUmaId
      ? { ...structuredClone($state.snapshot(updatedUma)), id: crypto.randomUUID() }
      : { ...item, id: crypto.randomUUID() }
  );

  return clone;
}

/** Inserts one or more variant teams directly after `afterTeam`, replacing an untouched empty default slot. */
export function addTeamVariants(afterTeam: TeamLineup, variants: TeamLineup[]): number {
  const index = teamCompare.teams.findIndex((item) => item.id === afterTeam.id);
  const nextTeam = index >= 0 ? teamCompare.teams[index + 1] : undefined;
  const replaceNext = nextTeam !== undefined && isUntouchedEmptyTeam(nextTeam);
  const room = MAX_TEAMS - teamCompare.teams.length + (replaceNext ? 1 : 0);
  if (room <= 0 || variants.length === 0) return 0;

  const added = variants.slice(0, room);
  const insertAt = index >= 0 ? index + 1 : teamCompare.teams.length;
  teamCompare.teams.splice(insertAt, replaceNext ? 1 : 0, ...added);
  return added.length;
}

export function removeTeam(team: TeamLineup): void {
  teamCompare.teams = teamCompare.teams.filter((item) => item.id !== team.id);
}

export function clearTeams(): void {
  teamCompare.teams = [];
}

/** Results compare every team with the first, so this team goes first. */
export function makeBaseline(team: TeamLineup): void {
  teamCompare.teams = [team, ...teamCompare.teams.filter((item) => item.id !== team.id)];
}

/** A new runner for the team, on a character none of its runners is. */
export async function createTeamUma(team: TeamLineup): Promise<SimulatorUma> {
  const used = new Set(team.umas.map((uma) => characterGroup(uma.cardId)));
  const characters = await loadReleasedCharacters().catch(() => []);
  const character = characters.find((candidate) => !used.has(characterGroup(Number(candidate.id))));

  return {
    ...createSimulatorUma(character?.name ?? 'Uma ' + (team.umas.length + 1)),
    cardId: character ? Number(character.id) : undefined
  };
}

/** Saves a runner from the editor: in her place when she is on the team, otherwise added while there is room. */
export function saveTeamRunner(team: TeamLineup, uma: SimulatorUma): void {
  const placed = team.umas.some((item) => item.id === uma.id);
  if (placed) team.umas = team.umas.map((item) => (item.id === uma.id ? uma : item));
  else if (team.umas.length < TEAM_SIZE) team.umas.push(uma);
}

/** Adds imported runners to the team's free places; returns why they don't fit. */
export function addTeamRunners(team: TeamLineup, umas: SimulatorUma[]): string | undefined {
  const room = TEAM_SIZE - team.umas.length;
  if (umas.length > room)
    return room
      ? team.name + ' has room for ' + room + ' more ' + (room === 1 ? 'runner.' : 'runners.')
      : team.name + ' already has three runners. Remove one first.';

  team.umas.push(...umas.map((uma) => ({ ...uma, id: crypto.randomUUID(), teamId: undefined })));
  return undefined;
}

export function removeTeamRunner(team: TeamLineup, uma: SimulatorUma): void {
  team.umas = team.umas.filter((item) => item.id !== uma.id);
}

/** Loads teams handed off from CM Data, replacing untouched empty placeholders and keeping within MAX_TEAMS. */
export function importCmTeamsIntoCompare(
  incoming: Array<{ name: string; umas: SimulatorUma[] }>
): void {
  const prepared = incoming
    .filter((entry) => entry.umas.length > 0)
    .slice(0, MAX_TEAMS)
    .map((entry, index) => ({
      id: crypto.randomUUID(),
      name: entry.name.trim() || 'CM Team ' + (index + 1),
      umas: entry.umas.slice(0, TEAM_SIZE).map((uma) => ({
        ...structuredClone($state.snapshot(uma)),
        id: crypto.randomUUID(),
        teamId: undefined
      }))
    }));

  if (prepared.length === 0) return;

  const kept = teamCompare.teams.filter((team) => !isUntouchedEmptyTeam(team));
  const roomForKept = Math.max(0, MAX_TEAMS - prepared.length);
  teamCompare.teams = [...kept.slice(0, roomForKept), ...prepared];
  saveTeamCompare();
}

/** Why the team can't race yet, or nothing when it can. */
export function teamProblem(team: TeamLineup): string | undefined {
  const missing = TEAM_SIZE - team.umas.length;
  if (missing > 0)
    return team.name + ' needs ' + missing + (missing === 1 ? ' more runner.' : ' more runners.');

  const characters = new Set(team.umas.map((uma) => characterGroup(uma.cardId)));
  if (characters.size < TEAM_SIZE && !characters.has(0))
    return team.name + ' enters one character twice. A CM team takes three different characters.';

  return undefined;
}

/** Run it in an effect so every change is kept in this browser. */
export function saveTeamCompare(): void {
  const data = JSON.stringify($state.snapshot(teamCompare));
  try {
    localStorage.setItem(STORAGE_KEY, data);
  } catch {
    /* Storage can be full or disabled; the teams still work for this visit. */
  }
}

/** Reads saved teams without trusting their shape: runners go through the simulator's own restore. */
export function restoreTeamCompare(saved: unknown): TeamCompareForm {
  const fresh = {
    teams: [emptyTeam('Team 1'), emptyTeam('Team 2')],
    rooms: String(DEFAULT_ROOMS),
    source: ''
  };
  if (!saved || typeof saved !== 'object' || !('teams' in saved) || !Array.isArray(saved.teams))
    return fresh;

  const teams = saved.teams.slice(0, MAX_TEAMS).flatMap((value: unknown, index: number) => {
    if (!value || typeof value !== 'object') return [];

    const name = 'name' in value && typeof value.name === 'string' ? value.name : '';
    const umas = 'umas' in value && Array.isArray(value.umas) ? value.umas : [];
    const team = emptyTeam(name || 'Team ' + (index + 1));
    const runners = umas.flatMap((saved: unknown) => {
      const fallback = createSimulatorUma();
      const uma = restoreSimulatorUma(saved, fallback);
      return uma === fallback ? [] : [{ ...uma, id: crypto.randomUUID() }];
    });

    team.umas = runners.slice(0, TEAM_SIZE);

    return [team];
  });

  const rooms = 'rooms' in saved && typeof saved.rooms === 'string' ? saved.rooms : fresh.rooms;
  const source =
    'source' in saved && typeof saved.source === 'string' && /^\d+$/.test(saved.source)
      ? saved.source
      : fresh.source;

  // An empty team list was cleared on purpose, so it stays empty across reloads.
  if (saved.teams.length === 0) return { teams: [], rooms, source };

  return teams.length ? { teams, rooms, source } : fresh;
}

function restore(): TeamCompareForm {
  try {
    return restoreTeamCompare(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null'));
  } catch {
    return restoreTeamCompare(null);
  }
}

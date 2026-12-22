import type { CharacterData } from '@/lib/game-data/characters';
import type { RaceRunner } from '@/lib/race/capture/race-capture-parser';
import type { MatchupUpload } from './meetings/matchup-input';
import { runnerName } from '@/pages/competitive/race-analysis/race-character-display';
import { loadReplayCourses } from '@/pages/competitive/race-analysis/replay/replay-course';
import { runnerTeamId } from '@/pages/competitive/sessions/team/session-team-focus';
import { readMeetingReplay, type MeetingReplayRef } from './meetings/meeting-replay';
import type { Entrant, Field } from './race-fields';

interface RaceSource {
  race: Field;
  accountId: string;
  characters: ReadonlyMap<number, CharacterData>;
}

function compatible(entry: Entrant, runner: RaceRunner) {
  if (entry.card !== runner.cardId) return false;

  const gate = runner.raw.frame_order ?? runner.raw.frameOrder;
  if (gate != null && entry.gate != null && Number(gate) !== entry.gate) return false;

  const team = runner.raw.team_id ?? runner.raw.teamId;
  if (team === 0 || team === '0') return entry.team === 0;
  if (team != null && runnerTeamId(runner) !== entry.team) return false;

  return true;
}

export function matchRaceRunner(entry: Entrant, entrants: Entrant[], runners: RaceRunner[]) {
  // A replay's finishing order can change when reconstructed. Match only the starting lineup.
  const [runner, duplicate] = runners.filter((item) => compatible(entry, item));
  if (!runner || duplicate) return undefined;
  if (entrants.filter((item) => compatible(item, runner)).length !== 1) return undefined;

  const hasStats = Object.values(runner.stats).some(Number.isFinite);
  return hasStats || runner.skillIds.length ? runner : undefined;
}

function availableReplay(race: Field) {
  const ref = race.replay;
  if (!ref || ref.race !== race.number) return undefined;
  if (race.round != null && ref.round !== race.round) return undefined;
  if (!ref.canReconstruct && !ref.replayId && !ref.localCapture && ref.localPayload == null)
    return undefined;

  return ref;
}

async function readLineup(source: MatchupUpload, characters: RaceSource['characters']) {
  const { parseRaceCapture } = await import('@/lib/race/capture/race-capture-parser');
  const capture = parseRaceCapture(
    { race_horse_data_array: source.runners, course_id: source.courseId },
    'CM.json',
    { allowUndecodableScenario: true }
  );
  const runners = capture.runners.map((runner) => ({
    ...runner,
    name: runnerName(runner, characters)
  }));

  return { capture: { ...capture, runners } };
}

async function loadBuilds(
  source: MeetingReplayRef | MatchupUpload,
  { accountId, characters }: RaceSource,
  signal: AbortSignal
) {
  const [{ capture }, details, courses] = await Promise.all([
    'runners' in source
      ? readLineup(source, characters)
      : readMeetingReplay({ source, accountId, characters, signal }),
    import('@/pages/competitive/runners/RunnerBuildDetails.svelte'),
    loadReplayCourses().catch(() => undefined)
  ]);
  signal.throwIfAborted();

  const course = courses?.courses[capture.courseId ?? ''];
  const raceContext = {
    surface: course?.surface,
    distance: course?.distance ?? capture.raceDistance
  };
  return { Details: details.default, runners: capture.runners, raceContext };
}

export function raceBuilds(input: RaceSource) {
  const source = input.race.matchup ?? availableReplay(input.race);
  if (!source) return undefined;

  // Keep the loaded field only while its race is selected, never per runner or across accounts.
  let loaded: Awaited<ReturnType<typeof loadBuilds>> | undefined;
  return async (signal: AbortSignal) => {
    loaded ??= await loadBuilds(source, input, signal);
    return loaded;
  };
}

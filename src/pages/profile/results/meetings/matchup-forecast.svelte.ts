import { untrack } from 'svelte';
import { HttpError } from '@/services/http/http-client';
import { percent } from '../../records/records-data';
import type { SessionKpi } from '@/pages/competitive/sessions/session-kpis';
import { readFields } from '../race-fields';
import type { LiveLineup } from './lineup-stream';
import { forecastMatchup } from './meeting-repository';
import type { MatchupUpload } from './matchup-input';
import type { UpcomingRace } from './race-forecast';
import { drawsPerRace, sameLobby } from './win-rates';

type Status =
  | { kind: 'idle' }
  | { kind: 'invalid' }
  | { kind: 'reading' }
  | { kind: 'running' }
  | { kind: 'ready'; wins: number }
  | { kind: 'failed'; message: string; input: MatchupUpload };

function failure(error: unknown) {
  if (error instanceof HttpError) {
    if (error.status === 429) return 'Simulation limit reached. Try again in a minute.';
    if (error.status === 403) return 'Only the trainer who owns this lineup can run a forecast.';
    if (error.status === 400 || error.status === 422)
      return 'Check the lineup and race conditions.';
  }

  return 'Could not simulate this matchup. Showing the cup estimate.';
}

function upcomingField(input: MatchupUpload) {
  const runners = input.runners.map((runner) => ({
    ...runner,
    is_self: input.own_gates.includes(runner.frame_order)
  }));
  const [field] = readFields([{ race_num: input.race_num, round_no: input.round_no, runners }]);
  if (!field) return undefined;

  return { ...field, matchup: input };
}

interface RoomForecast {
  race: number;
  wins?: number;
  dismissed?: boolean;
}

// Refreshing the results can remount the board while Companion still has the same room.
const rooms = new Map<string, RoomForecast>();

function forecastForRoom(snapshot: LiveLineup, target: UpcomingRace) {
  const key = [target.account, target.region, target.meeting, target.round, snapshot.roomId].join(
    '/'
  );
  const previous = rooms.get(key);
  if (previous) return previous;

  const room: RoomForecast = { race: target.race };
  rooms.set(key, room);
  setTimeout(() => rooms.delete(key), snapshot.expiresAt - Date.now());
  return room;
}

export function createMatchupForecast(target: () => UpcomingRace | undefined) {
  let dialog = $state(false);
  let connected = $state(false);
  let status = $state.raw<Status>({ kind: 'idle' });
  let input = $state.raw<MatchupUpload>();
  let controller: AbortController | undefined;
  let live: RoomForecast | undefined;
  const field = $derived(input && upcomingField(input));
  const roundKey = $derived.by(() => {
    const race = target();
    if (!race) return undefined;

    return [race.account, race.region, race.meeting, race.round].join('/');
  });
  const raceNumber = $derived(target()?.race);

  function clear() {
    controller?.abort();
    controller = undefined;
    input = undefined;
    dialog = false;
    live = undefined;
    status = { kind: 'idle' };
  }

  function dismiss() {
    if (live) live.dismissed = true;
    clear();
  }

  async function simulate(lineup: MatchupUpload, room?: RoomForecast) {
    const race = target();
    const lobby = { meeting: lineup.cm_id, round: lineup.round_no, race: lineup.race_num };
    if (!race || !sameLobby(race, lobby)) return;

    clear();
    live = room;
    input = lineup;
    if (room?.wins != null) {
      status = { kind: 'ready', wins: room.wins };
      return;
    }

    controller = new AbortController();
    const { signal } = controller;
    status = { kind: 'running' };

    try {
      const wins = await forecastMatchup(race.account, lineup, signal);
      if (signal.aborted) return;

      if (room) room.wins = wins;
      status = { kind: 'ready', wins };
    } catch (error) {
      if (!signal.aborted) status = { kind: 'failed', message: failure(error), input: lineup };
    } finally {
      if (!signal.aborted) controller = undefined;
    }
  }

  async function fromCompanion(snapshot: LiveLineup, race: UpcomingRace, room: RoomForecast) {
    clear();
    live = room;
    controller = new AbortController();
    const { signal } = controller;
    status = { kind: 'reading' };

    try {
      const [{ companionMatchup }, { resolveRaceCourseIds }] = await Promise.all([
        import('./matchup-input'),
        import('@/pages/competitive/race-analysis/replay/replay-course')
      ]);
      if (signal.aborted) return;

      const lineup = await companionMatchup(snapshot.lineup, { ...race, resolveRaceCourseIds });
      if (signal.aborted) return;
      if (Date.now() >= snapshot.expiresAt) return clear();

      await simulate(lineup, room);
    } catch {
      if (!signal.aborted) status = { kind: 'invalid' };
    }
  }

  function tile(history: SessionKpi): SessionKpi {
    if (!target()) return history;

    if (status.kind === 'running' || status.kind === 'reading') {
      return {
        ...history,
        detail: status.kind === 'reading' ? 'Reading lineup...' : 'Simulating...',
        action: { label: 'Cancel', icon: 'close', onselect: dismiss }
      };
    }

    if (status.kind === 'ready') {
      return {
        id: history.id,
        label: 'Matchup WR',
        value: percent(status.wins, drawsPerRace),
        detail: status.wins + ' / 1,000 wins',
        description:
          'Simulated with all nine runners, their gates and race-day moods. Cup history alone predicted ' +
          history.value +
          '. This forecast stays separate from your results.',
        action: { label: 'Clear', icon: 'close', onselect: dismiss }
      };
    }

    if (connected && status.kind === 'idle') {
      return {
        ...history,
        detail: 'Waiting for lineup',
        description:
          history.description +
          ' Companion is connected. The matchup estimate replaces this rate when all nine builds arrive at race start.'
      };
    }

    return {
      ...history,
      description:
        history.description +
        ' Open Companion on this device to pick up the lineup automatically, or load a file.',
      action: { label: 'Load lineup', icon: 'upload', onselect: () => (dialog = true) }
    };
  }

  $effect(() => {
    // The slot can advance before the previous room disappears from Companion.
    raceNumber;
    return clear;
  });

  $effect(() => {
    if (!roundKey) return;
    const race = untrack(target);
    if (!race) return;

    let disposed = false;
    let stop: (() => void) | undefined;

    function receive(snapshot: LiveLineup | null) {
      if (disposed) return;
      if (!snapshot) {
        if (live) clear();
        return;
      }

      const next = target();
      if (!next) return;

      const room = forecastForRoom(snapshot, next);
      if (room.race !== next.race || room.dismissed) return;

      void fromCompanion(snapshot, next, room);
    }

    import('./lineup-stream').then(
      ({ watchLineup }) => {
        if (disposed) return;

        stop = watchLineup(race, receive, (state) => (connected = state === 'connected'));
      },
      () => {
        if (!disposed) connected = false;
      }
    );

    return () => {
      disposed = true;
      stop?.();
      connected = false;
      clear();
    };
  });

  return {
    tile,
    simulate,
    get status() {
      return status;
    },
    get field() {
      return field;
    },
    get dialog() {
      return dialog;
    },
    retry() {
      if (status.kind === 'failed') void simulate(status.input, live);
    },
    close() {
      dialog = false;
    }
  };
}

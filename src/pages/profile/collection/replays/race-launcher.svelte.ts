import {
  openRaceAnalysis,
  PopupBlocked,
  type RaceFocus,
  type LoadRecording
} from '@/pages/competitive/race-analysis/race-handoff';
import type { CharacterData } from '@/lib/game-data/characters';
import { recordsRepository } from '../../records/records-repository';
import { readMeetingReplay, type ReplaySource } from '../../results/meetings/meeting-replay';

export class RaceLauncher {
  error = $state('');
  loadingId = $state<string>();

  async open(load: LoadRecording, focus?: RaceFocus) {
    this.error = '';

    try {
      await openRaceAnalysis(load, focus);
    } catch (error) {
      this.error =
        error instanceof PopupBlocked
          ? error.message
          : 'Replay unavailable. Check the recording and try again.';
    }
  }

  meeting(source: ReplaySource, accountId: string, characters: ReadonlyMap<number, CharacterData>) {
    return this.open(async (signal) => {
      const playback = await readMeetingReplay({ source, accountId, characters, signal });
      return playback.capture;
    });
  }

  async recorded(accountId: string, id: string, title: string) {
    this.loadingId = id;
    try {
      await this.open(async (signal) => {
        const [payload, parser] = await Promise.all([
          recordsRepository.replay(accountId, id, signal),
          import('@/lib/race/capture/race-capture-parser')
        ]);
        signal.throwIfAborted();

        return parser.parseRaceCaptures(payload, title + '.json');
      });
    } finally {
      if (this.loadingId === id) this.loadingId = undefined;
    }
  }
}

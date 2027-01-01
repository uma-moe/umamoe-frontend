import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import type { Toast } from '@/components/feedback/ToastRegion.svelte';
import { copyText } from '@/lib/clipboard';
import { HttpError } from '@/services/http/http-client';
import {
  careerRaceShareLink,
  updateCareerRaceSetShare,
  type CareerRaceShareResponse,
  type CareerRaceVisibility
} from './career-races';

export interface CareerRaceShareTarget {
  setId: string;
  title: string;
  visibility: CareerRaceVisibility;
  redactTrainer: boolean;
  packed: boolean;
}

export type CareerRaceSharePrompt =
  | {
      kind: 'options';
      setId: string;
      title: string;
      visibility: CareerRaceVisibility;
      showTrainer: boolean;
      copyReplayId?: string;
      error?: string;
    }
  | {
      kind: 'copy';
      setId: string;
      title: string;
      link: string;
    };

export class CareerRaceSharing {
  readonly changes = new SvelteMap<string, CareerRaceShareResponse>();
  readonly pending = new SvelteSet<string>();
  prompt = $state<CareerRaceSharePrompt>();
  notice = $state<Toast>();

  constructor(private readonly accountId: string) {}

  private notify(title: string, tone: Toast['tone'] = 'success', message?: string) {
    this.notice = { id: crypto.randomUUID(), title, tone, message };
  }

  effective(set: {
    set_id: string;
    visibility: CareerRaceVisibility;
    redact_trainer: boolean;
  }): CareerRaceShareResponse {
    return (
      this.changes.get(set.set_id) ?? {
        set_id: set.set_id,
        visibility: set.visibility,
        redact_trainer: set.redact_trainer
      }
    );
  }

  openOptions(target: CareerRaceShareTarget, copyReplayId?: string) {
    if (!target.packed) {
      this.notify(
        'Packing in progress',
        'warning',
        'Sharing becomes available once this career race set is packed.'
      );
      return;
    }

    const current = this.effective({
      set_id: target.setId,
      visibility: target.visibility,
      redact_trainer: target.redactTrainer
    });
    const nextVisibility: CareerRaceVisibility =
      copyReplayId && current.visibility === 'private' ? 'unlisted' : current.visibility;
    const showTrainer =
      current.visibility === 'private' ? nextVisibility === 'public' : !current.redact_trainer;

    this.prompt = {
      kind: 'options',
      setId: target.setId,
      title: target.title,
      visibility: nextVisibility,
      showTrainer,
      copyReplayId
    };
  }

  async copyLink(setId: string, title: string, link: string) {
    if (await copyText(link)) {
      this.notify('Career race link copied');
      if (this.prompt?.setId === setId) this.prompt = undefined;
    } else {
      this.prompt = { kind: 'copy', setId, title, link };
    }
  }

  async copyRaceLink(setId: string, replayId: string, title: string) {
    const link = careerRaceShareLink(setId, replayId);
    if (!link) {
      this.notify('Could not build share link', 'danger');
      return;
    }

    await this.copyLink(setId, title, link);
  }

  async changeVisibility(target: CareerRaceShareTarget, visibility: CareerRaceVisibility) {
    if (!target.packed) {
      this.notify(
        'Packing in progress',
        'warning',
        'Sharing becomes available once this career race set is packed.'
      );
      return;
    }

    const current = this.effective({
      set_id: target.setId,
      visibility: target.visibility,
      redact_trainer: target.redactTrainer
    });
    const redactTrainer =
      visibility === 'private'
        ? true
        : current.visibility === 'private'
          ? visibility !== 'public'
          : current.redact_trainer;

    await this.save({
      setId: target.setId,
      title: target.title,
      visibility,
      redactTrainer
    });
  }

  async savePrompt() {
    const current = this.prompt;
    if (!current || current.kind !== 'options') return;

    const redactTrainer = current.visibility === 'private' ? true : !current.showTrainer;
    await this.save({
      setId: current.setId,
      title: current.title,
      visibility: current.visibility,
      redactTrainer,
      copyReplayId: current.visibility !== 'private' ? current.copyReplayId : undefined
    });
  }

  private async save(options: {
    setId: string;
    title: string;
    visibility: CareerRaceVisibility;
    redactTrainer: boolean;
    copyReplayId?: string;
  }) {
    const { setId, title, visibility, redactTrainer, copyReplayId } = options;
    if (this.pending.has(setId)) return;

    this.pending.add(setId);

    try {
      const result = await updateCareerRaceSetShare(this.accountId, setId, {
        visibility,
        redact_trainer: redactTrainer
      });
      this.changes.set(setId, result);

      if (copyReplayId && result.visibility !== 'private') {
        await this.copyRaceLink(setId, copyReplayId, title);
        return;
      }

      if (this.prompt?.setId === setId) this.prompt = undefined;

      if (result.visibility === 'private') {
        this.notify('Career race set is private');
      } else if (result.visibility === 'public') {
        this.notify(
          'Career race set is public',
          'success',
          result.redact_trainer ? 'Trainer profile is hidden on shared links.' : undefined
        );
      } else {
        this.notify(
          'Career race set is unlisted',
          'success',
          result.redact_trainer ? 'Trainer profile is hidden on shared links.' : undefined
        );
      }
    } catch (reason) {
      const notPacked = reason instanceof HttpError && reason.status === 404;
      const error = notPacked
        ? 'This career race set is still being packed. Sharing will be available once packing finishes.'
        : 'Could not save sharing settings. Check your connection and try again.';

      if (this.prompt?.kind === 'options' && this.prompt.setId === setId) {
        this.prompt = { ...this.prompt, error };
      } else {
        this.notify(error, 'danger');
      }
    } finally {
      this.pending.delete(setId);
    }
  }
}

import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import type { Toast } from '@/components/feedback/ToastRegion.svelte';
import { HttpError } from '@/services/http/http-client';
import { copyText } from '@/lib/clipboard';
import {
  replayLink,
  setReplayVisibility,
  type ReplayAccess,
  type ReplayVisibility
} from './replay-sharing';

interface Target {
  id: string;
  title: string;
}

interface AccessChange extends Target {
  visibility: ReplayVisibility;
  copyLink?: boolean;
}

type SharePrompt = Target & ({ kind: 'enable'; error?: string } | { kind: 'copy'; link: string });

export class ReplaySharing {
  readonly changes = new SvelteMap<string, ReplayAccess>();
  readonly pending = new SvelteSet<string>();
  prompt = $state<SharePrompt>();
  notice = $state<Toast>();

  constructor(private readonly accountId: string) {}

  private notify(title: string, tone: Toast['tone'] = 'success') {
    this.notice = { id: crypto.randomUUID(), title, tone };
  }

  async copy(target: Target, link: string) {
    if (await copyText(link)) {
      this.notify('Replay link copied');
      this.prompt = undefined;
    } else {
      this.prompt = { id: target.id, title: target.title, kind: 'copy', link };
    }
  }

  async change(target: AccessChange) {
    const { id, visibility } = target;
    if (this.pending.has(id)) return;

    this.pending.add(id);

    try {
      const result = await setReplayVisibility({
        accountId: this.accountId,
        replayId: id,
        visibility
      });
      this.changes.set(id, result);

      const link = replayLink(result.shareId ?? id);
      if (target.copyLink && link && this.prompt?.id === id) {
        await this.copy(target, link);
      } else if (result.visibility === 'private') {
        this.notify('Replay is private');
      } else {
        this.notify(result.visibility === 'public' ? 'Replay is public' : 'Replay is unlisted');
      }
    } catch (reason) {
      const unavailable = reason instanceof HttpError && [400, 404].includes(reason.status);
      const error = unavailable
        ? 'No playable recording is available to share.'
        : 'Could not confirm visibility. Refresh to check access.';
      if (this.prompt?.kind === 'enable' && this.prompt.id === id) {
        this.prompt = { id, title: target.title, kind: 'enable', error };
      } else {
        this.notify(error, 'danger');
      }
    } finally {
      this.pending.delete(id);
    }
  }
}

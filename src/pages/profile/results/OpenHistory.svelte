<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import { readArchive, readTrainerArchive, type Field } from './race-fields';

  interface Props {
    accountId: string;
    meeting?: number;
    onopen: (data: { meeting: number | null; fields: Field[] }) => void;
  }

  let { accountId, meeting, onopen }: Props = $props();

  let file = $state<HTMLInputElement>();
  let busy = $state(false);
  let error = $state('');

  async function open() {
    const input = file;
    const source = input?.files?.[0];
    if (!input || !source || busy) return;

    const account = accountId;
    const cup = meeting;
    error = '';
    busy = true;

    try {
      if (source.size > 5_000_000) throw new Error('Choose a file smaller than 5 MB.');

      const text = await source.text();
      if (input !== file || account !== accountId || cup !== meeting) return;

      const data: unknown = JSON.parse(text);
      if (cup === undefined) {
        onopen(readTrainerArchive(data, account));
      } else {
        onopen({ meeting: cup, fields: readArchive(data, cup, account) });
      }
    } catch (reason) {
      error =
        reason instanceof Error && !(reason instanceof SyntaxError)
          ? reason.message
          : 'Could not read the race archive.';
    } finally {
      busy = false;
      input.value = '';
    }
  }
</script>

<input
  type="file"
  hidden
  accept=".json,application/json"
  bind:this={file}
  onchange={open}
/>
<Button
  size="sm"
  variant="secondary"
  icon="folder-open"
  loading={busy}
  title="Open race-history.json from Companion. The file stays in your browser."
  onclick={() => file?.click()}
>
  Open history
</Button>
{#if error}
  <p role="alert">{error}</p>
{/if}

<style>
  p {
    flex-basis: 100%;
    margin: 0;
    font-size: var(--font-xs);
    line-height: 1.5;
    color: var(--accent-error);
  }
</style>

<script lang="ts">
  import type { RaceTrainer } from './race-fields';

  let { trainer, name }: { trainer: RaceTrainer; name: string } = $props();
</script>

<span
  class="identity"
  title={name}
>
  {#if trainer.hasProfile}
    <a
      href={'/profile/' + trainer.id}
      aria-label={'Open profile for ' + name}
    >
      {name}
    </a>
  {:else}
    <strong>{name}</strong>
  {/if}
</span>

<style>
  .identity {
    display: grid;
    min-width: 0;
    font-size: var(--font-sm);
    line-height: 1.35;
    text-align: left;
    text-transform: none;
    letter-spacing: normal;
    color: var(--text-primary);
  }
  a,
  strong {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  a {
    font-weight: 600;
    color: var(--accent-primary);
    text-underline-offset: 2px;
  }
</style>

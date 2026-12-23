<script lang="ts">
  import Menu, { type MenuItem } from '@/components/navigation/Menu.svelte';

  const choices = {
    private: { id: 'private', label: 'Private', icon: 'lock' },
    unlisted: { id: 'unlisted', label: 'Unlisted', icon: 'eye-off' },
    public: { id: 'public', label: 'Public', icon: 'eye' }
  } as const;

  type Visibility = keyof typeof choices;

  interface Props {
    title: string;
    visibility: Visibility;
    pending: boolean;
    change: (value: Visibility) => void;
    options?: () => void;
  }

  let { title, visibility, pending, change, options }: Props = $props();

  const current = $derived(choices[visibility]);
  const items = $derived.by(() => {
    const entries: MenuItem[] = Object.values(choices).map((choice) => ({
      ...choice,
      checked: choice.id === visibility,
      disabled: pending
    }));

    if (options) {
      entries.push({
        id: 'options',
        label: 'Sharing options',
        icon: 'tune',
        separator: true,
        disabled: pending
      });
    }

    return entries;
  });

  function select(id: string) {
    if (pending || id === visibility) return;
    if (id === 'options') return options?.();

    const choice = Object.values(choices).find((item) => item.id === id);
    if (choice) change(choice.id);
  }
</script>

<div class="access">
  <Menu
    label={pending ? 'Saving' : current.label}
    icon={pending ? 'hourglass' : current.icon}
    ariaLabel={'Visibility for ' + title + ', ' + current.label}
    {items}
    onselect={select}
  />
</div>

<style>
  .access {
    display: flex;
    align-items: center;
    width: 116px;
    max-width: 100%;
    --menu-width: 100%;
  }
  .access :global(.trigger) {
    padding-inline: var(--space-2);
    gap: var(--space-1);
    font-size: var(--font-xs);
  }
  @container (max-width: 925px) {
    .access {
      width: 46px;
      margin-inline: auto;
    }
    .access :global(.trigger) {
      padding-inline: var(--space-1);
      justify-content: center;
    }
    .access :global(.trigger > span) {
      display: none;
    }
  }
</style>

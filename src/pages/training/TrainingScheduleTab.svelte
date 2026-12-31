<script lang="ts">
  import { fuzzySearch } from '@/lib/fuzzy-search';
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import { umaOutfitIcon } from '@/lib/game-assets/art-links';
  import type { CharacterData } from '@/lib/game-data/characters';
  import { compareCareerSchedules, type TraineeGoalRace } from './training-analysis';
  import { DEFAULT_TRAINEE_GOAL_SCHEDULES } from './training-repository';

  interface Props {
    characters: ReadonlyMap<number, CharacterData>;
    goalsByCardId?: ReadonlyMap<number, readonly TraineeGoalRace[]>;
  }

  let { characters, goalsByCardId = DEFAULT_TRAINEE_GOAL_SCHEDULES }: Props = $props();

  interface SavedSchedulePreset {
    id: string;
    name: string;
    slots: Array<number | null>;
  }

  const PRESETS_STORAGE_KEY = 'uma:training-schedule-presets-v1';

  function loadPresets(): SavedSchedulePreset[] {
    if (typeof localStorage === 'undefined') return [];
    try {
      const raw = localStorage.getItem(PRESETS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function persistPresets(list: SavedSchedulePreset[]): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(list));
    } catch {
      /* ignore quota errors */
    }
  }

  let slots = $state<Array<number | null>>([100601, 100401, null, null, null, null]);
  let activeSlotIdx = $state<number>(2);
  let pickerSearch = $state('');
  let presetName = $state('');
  let presets = $state<SavedSchedulePreset[]>(loadPresets());

  const allScheduleTrainees = $derived.by(() => {
    const byChara = new Map<number, { id: number; name: string }>();
    const sortedChars = [...characters.values()].sort((a, b) => Number(a.id) - Number(b.id));
    for (const ch of sortedChars) {
      const cardId = Number(ch.id);
      const charaId = Math.floor(cardId / 100);
      if (!goalsByCardId.has(cardId) && !goalsByCardId.has(charaId)) continue;
      // Deduplicate outfits that share the same chara_id schedule unless an outfit-specific schedule exists.
      const dedupeKey = goalsByCardId.has(cardId) ? cardId : charaId;
      if (!byChara.has(dedupeKey)) {
        byChara.set(dedupeKey, { id: cardId, name: ch.name });
      }
    }
    if (byChara.size === 0) {
      for (const rawId of goalsByCardId.keys()) {
        const cardId = rawId >= 100_000 ? rawId : rawId * 100 + 1;
        byChara.set(rawId, {
          id: cardId,
          name: characters.get(cardId)?.name ?? `Trainee #${cardId}`
        });
      }
    }
    return [...byChara.values()].sort((a, b) => a.name.localeCompare(b.name));
  });

  const availableTrainees = $derived.by(() => {
    const matches = fuzzySearch(allScheduleTrainees, pickerSearch, (trainee) => ({
      label: trainee.name,
      keywords: String(trainee.id)
    }));
    return matches.slice(0, pickerSearch.trim() ? 32 : 20);
  });

  const cells = $derived(compareCareerSchedules(slots, goalsByCardId));
  const years = ['Junior', 'Classic', 'Senior'] as const;
  const conflictCount = $derived(cells.filter((c) => c.state === 'conflict').length);
  const compatibleCount = $derived(cells.filter((c) => c.state === 'compatible').length);

  function traineeName(id: number): string {
    return characters.get(id)?.name ?? `Trainee #${id}`;
  }

  function assignTrainee(cardId: number): void {
    const next = [...slots];
    next[activeSlotIdx] = cardId;
    slots = next;
    const nextEmpty = next.findIndex((s) => s === null);
    if (nextEmpty !== -1) activeSlotIdx = nextEmpty;
  }

  function clearSlot(idx: number): void {
    const next = [...slots];
    next[idx] = null;
    slots = next;
    activeSlotIdx = idx;
  }

  function savePreset(): void {
    const name = presetName.trim() || `Loop Schedule ${presets.length + 1}`;
    const next: SavedSchedulePreset[] = [
      ...presets,
      { id: `${Date.now()}`, name, slots: [...slots] }
    ];
    presets = next;
    persistPresets(next);
    presetName = '';
  }

  function deletePreset(id: string): void {
    const next = presets.filter((p) => p.id !== id);
    presets = next;
    persistPresets(next);
  }
</script>

<div class="training-stack">
  <section class="training-card">
    <div class="training-card-head">
      <div>
        <h2>Career Schedule Comparator (Up to 6 Trainees)</h2>
        <p class="training-muted">
          Compare mandatory goal races across parent loop candidates. Green = shared/compatible
          turn, Red = race conflict, Gold tint = Summer Camp.
        </p>
      </div>
      <div class="chip-row">
        <Badge tone="neutral">{allScheduleTrainees.length} trainees</Badge>
        <Badge tone="success">{compatibleCount} aligned turns</Badge>
        <Badge tone={conflictCount > 0 ? 'danger' : 'neutral'}>{conflictCount} conflicts</Badge>
      </div>
    </div>

    <div
      class="schedule-slots"
      aria-label="Selected trainee slots"
    >
      {#each slots as cardId, idx (idx)}
        <div
          class="schedule-slot"
          class:is-priority={idx === activeSlotIdx}
          role="button"
          tabindex="0"
          onclick={() => (activeSlotIdx = idx)}
          onkeydown={(e) => e.key === 'Enter' && (activeSlotIdx = idx)}
        >
          <Badge tone={idx === 0 ? 'success' : 'neutral'}>{idx === 0 ? 'P1' : `#${idx + 1}`}</Badge>
          {#if cardId}
            <img
              src={umaOutfitIcon(cardId, 'normal')}
              alt={traineeName(cardId)}
              width="28"
              height="28"
              style="border-radius:6px;object-fit:cover;"
            />
            <span style="flex:1;font-size:var(--font-xs);font-weight:600;">
              {traineeName(cardId)}
            </span>
            <button
              type="button"
              class="filter-pill"
              aria-label={`Remove ${traineeName(cardId)}`}
              onclick={(e) => {
                e.stopPropagation();
                clearSlot(idx);
              }}
            >
              ×
            </button>
          {:else}
            <span
              class="training-muted"
              style="font-size:var(--font-xs);"
            >
              {idx === activeSlotIdx ? 'Pick trainee below →' : 'Empty slot'}
            </span>
          {/if}
        </div>
      {/each}
    </div>

    <div class="filter-row">
      <span class="filter-label">Add to Slot #{activeSlotIdx + 1}</span>
      <input
        type="search"
        class="inline-input"
        placeholder={`Search ${allScheduleTrainees.length} trainees...`}
        bind:value={pickerSearch}
      />
      <div class="chip-row">
        {#each availableTrainees as t (t.id)}
          <button
            type="button"
            class="filter-pill"
            class:is-active={slots.includes(t.id)}
            onclick={() => assignTrainee(t.id)}
          >
            {t.name}
          </button>
        {/each}
      </div>
    </div>

    <div class="filter-row">
      <span class="filter-label">Presets</span>
      <input
        type="text"
        class="inline-input"
        placeholder="Preset name..."
        bind:value={presetName}
      />
      <Button
        variant="secondary"
        size="sm"
        onclick={savePreset}
      >
        Save Preset
      </Button>
      {#each presets as p (p.id)}
        <span class="chip-row">
          <button
            type="button"
            class="filter-pill"
            onclick={() => (slots = [...p.slots])}
          >
            {p.name}
          </button>
          <button
            type="button"
            class="filter-pill is-exclude"
            aria-label={`Delete preset ${p.name}`}
            onclick={() => deletePreset(p.id)}
          >
            ×
          </button>
        </span>
      {/each}
    </div>
  </section>

  {#each years as year (year)}
    <section class="training-card">
      <div class="training-card-head">
        <h3>{year} Year</h3>
      </div>
      <div class="schedule-year-grid">
        {#each cells.filter((c) => c.year === year) as cell (cell.turn)}
          <div
            class={`schedule-cell state-${cell.state}`}
            class:is-summer={cell.isSummerCamp}
            title={cell.entries.map((e) => `${traineeName(e.cardId)}: ${e.raceName}`).join('\n')}
          >
            <div class="schedule-cell-turn">
              <span>{cell.label}</span>
              <span>T{cell.turn}</span>
            </div>
            {#if cell.entries.length > 0}
              {#each cell.entries as entry (`${entry.slotIndex}-${entry.cardId}`)}
                <div style="font-weight:600;line-height:1.2;">
                  <span style="color:var(--color-text-muted);">#{entry.slotIndex + 1}</span>
                  {entry.raceName}
                </div>
              {/each}
            {:else if cell.isSummerCamp}
              <span
                class="training-muted"
                style="font-size:10px;"
              >
                Summer Camp
              </span>
            {/if}
          </div>
        {/each}
      </div>
    </section>
  {/each}
</div>

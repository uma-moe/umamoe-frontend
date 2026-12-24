<script lang="ts">
  import Card from '@/components/cards/Card.svelte';
  import Button from '@/components/controls/Button.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { umaPortrait } from '@/lib/game-assets/art-links';
  import { ordinalPlace } from '@/lib/race/replay/race-display';
  import type { Runner } from '../../records/records-data';
  import RunningStyle from '../RunningStyle.svelte';
  import { leagueRaces, leagueTier, placementPoints } from './league-score';

  interface Props {
    runners: Runner[];
    runnerName: (runner: Runner) => string;
    runnerCard: (runner: Runner) => number | undefined;
  }

  let { runners, runnerName, runnerCard }: Props = $props();

  let selection = $state<string>();
  const races = $derived(leagueRaces(runners));
  const groups = $derived.by(() => {
    const byTier = new Map<number, typeof races>();
    for (const race of races) {
      const group = byTier.get(race.tier) ?? [];
      group.push(race);
      byTier.set(race.tier, group);
    }

    return byTier;
  });
  const active = $derived(races.find((race) => race.key === selection) ?? races.at(-1));
  const perfect = $derived(races.filter((race) => race.points === 200).length);
  const average = $derived(races.reduce((sum, race) => sum + race.points, 0) / races.length);
</script>

{#if active}
  <Card padding="sm">
    <section
      class="history"
      aria-label="Main stage races"
    >
      <header>
        <h3>Main stage races</h3>
        <InspectPopover label="How placement points work">
          {#snippet trigger()}<InfoIcon />{/snippet}
          <div class="help">
            Each race counts all three finishes. First earns 100 points, second 60, third 40, fourth
            30, fifth 20 and each remaining place 10. Only complete team results are shown. League
            score caps can reduce the points credited.
          </div>
        </InspectPopover>
        <span>{races.length} recorded</span>
        <span>
          Perfect <strong>{perfect}/{races.length}</strong>
        </span>
        <span>
          Avg. points <strong>{average.toFixed(1)} / 200</strong>
        </span>
      </header>
      {#each groups as [tier, group] (tier)}
        <div class="tier">
          <h4>{leagueTier(tier)}</h4>
          <div class="races">
            {#each group as race (race.key)}
              {@const label =
                leagueTier(tier) + ' / Race ' + race.number + ' / ' + race.points + ' points'}
              <div
                class="race"
                class:perfect={race.points === 200}
              >
                <Button
                  size="sm"
                  variant="secondary"
                  title={label}
                  ariaLabel={label}
                  ariaPressed={race === active}
                  onclick={() => (selection = race.key)}
                >
                  <span class="outcome">#{race.number}</span>
                  <strong>{race.points}</strong>
                </Button>
              </div>
            {/each}
          </div>
        </div>
      {/each}
      <div
        class="details"
        aria-live="polite"
      >
        <h4>
          {leagueTier(active.tier)} / Race {active.number}
          <strong>{active.points} pts</strong>
        </h4>
        {#each active.finishes as finish (finish.runner.veteran)}
          {@const card = runnerCard(finish.runner)}
          <div class="finish">
            <strong
              class:first={finish.rank === 1}
              class:podium={finish.rank === 2 || finish.rank === 3}
            >
              {ordinalPlace(finish.rank)}
            </strong>
            {#if card}
              <Artwork
                src={umaPortrait(card)}
                alt=""
                size="xs"
                shape="circle"
              />
            {/if}
            <strong
              class="name"
              title={runnerName(finish.runner)}
            >
              {runnerName(finish.runner)}
            </strong>
            {#if finish.runner.style}
              <RunningStyle style={finish.runner.style} />
            {/if}
            <b>+{placementPoints(finish.rank)}</b>
          </div>
        {/each}
      </div>
    </section>
  </Card>
{/if}

<style>
  @import '../race-grid.css';
  @import './league-races.css';
</style>

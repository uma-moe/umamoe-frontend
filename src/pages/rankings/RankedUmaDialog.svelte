<script lang="ts">
  import type { CharacterData } from '@/lib/game-data/characters';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import type { PlannerAffinity } from '@/lib/lineage/planner';
  import { plannerNodeAffinity } from '@/lib/lineage/planner';
  import { veteranDisplay } from '@/lib/profile/veterans/profile-veterans';
  import type { ProfileVeteran } from '@/pages/profile/profile-repository';
  import ProfileVeteranDialog from '@/pages/profile/veterans/details/ProfileVeteranDialog.svelte';
  import { veteranLineage, veteranSummary } from '@/pages/profile/veterans/roster/roster-records';

  interface Props {
    uma: ProfileVeteran;
    characters: Map<number, CharacterData>;
    skillCatalog: Map<number, SkillData>;
    /** Missing while the affinity data or her grandparents are unknown. */
    affinity?: PlannerAffinity;
    open: boolean;
  }

  let { uma, characters, skillCatalog, affinity, open = $bindable() }: Props = $props();

  const summary = $derived({
    ...veteranSummary(veteranDisplay(uma, characters), {
      characters,
      affinity: affinity && {
        main: affinity.total,
        p1: plannerNodeAffinity(affinity, 'p1'),
        p2: plannerNodeAffinity(affinity, 'p2'),
        race: affinity.race.total,
        recorded: false
      }
    }),
    affinityNote:
      'Affinity of her own training: parents, grandparents and shared G1 wins. ' +
      'Each parent includes the affinity between P1 and P2, which counts once in the total.'
  });
</script>

<ProfileVeteranDialog
  veteran={uma}
  {summary}
  family={veteranLineage(uma, characters, undefined)}
  {skillCatalog}
  showInherited
  bind:open
/>

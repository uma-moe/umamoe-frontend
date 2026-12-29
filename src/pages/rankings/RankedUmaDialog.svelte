<script lang="ts">
  import type { CharacterData } from '@/lib/game-data/characters';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import { veteranDisplay } from '@/lib/profile/veterans/profile-veterans';
  import type { ProfileVeteran } from '@/pages/profile/profile-repository';
  import ProfileVeteranDialog from '@/pages/profile/veterans/details/ProfileVeteranDialog.svelte';
  import { veteranLineage, veteranSummary } from '@/pages/profile/veterans/roster/roster-records';

  interface Props {
    uma: ProfileVeteran;
    characters: Map<number, CharacterData>;
    skillCatalog: Map<number, SkillData>;
    open: boolean;
  }

  let { uma, characters, skillCatalog, open = $bindable() }: Props = $props();
</script>

<ProfileVeteranDialog
  veteran={uma}
  summary={veteranSummary(veteranDisplay(uma, characters), { characters })}
  family={veteranLineage(uma, characters, undefined)}
  {skillCatalog}
  bind:open
/>

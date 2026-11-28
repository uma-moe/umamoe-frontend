<script lang="ts">
  import SelectField, { type SelectOption } from '@/components/controls/SelectField.svelte';
  import { runningStyleName } from '@/lib/race/replay/race-display';
  import { percent, portrait } from '../../analysis-view';
  import {
    ALL_UPLOADED_TEAMS,
    type FocusedTeamOption,
    type SessionTeamContext
  } from './session-team-focus';

  interface Props {
    context: SessionTeamContext;
    value: string;
    onchange?: (value: string) => void;
  }

  let { context, value = $bindable(ALL_UPLOADED_TEAMS), onchange }: Props = $props();

  const id = $props.id();

  function teamOption(team: FocusedTeamOption): SelectOption {
    const styles = team.members
      .map((member) => runningStyleName(member.result?.runningStyle, true))
      .join(' / ');
    const record = `${percent(team.wins, team.races.length)} (${team.wins}/${team.races.length})`;
    const label = team.isPlayer ? `${team.trainer} (Your team)` : team.trainer;
    return {
      value: team.id,
      label,
      image: portrait(team.members[0]?.cardId),
      description: `${styles}, ${record}`
    };
  }

  const options = $derived<SelectOption[]>([
    {
      value: ALL_UPLOADED_TEAMS,
      label: `All uploaded teams (${context.captures.length})`,
      icon: 'users',
      description: `${context.teams.length} ${context.teams.length === 1 ? 'team' : 'teams'} in session`
    },
    ...context.playerTeams.map(teamOption),
    ...context.otherTeams.map(teamOption)
  ]);
</script>

<div class="team-picker">
  <SelectField
    {id}
    label="Team filter"
    hideLabel
    {options}
    disabled={context.teams.length === 0}
    bind:value
    {onchange}
  />
</div>

<style>
  .team-picker {
    width: 240px;
    max-width: 100%;
    --control-height: 30px;
  }
</style>

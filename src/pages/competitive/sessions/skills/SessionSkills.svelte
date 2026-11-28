<script lang="ts">
  import type { MultiRaceAnalysis } from '@/lib/race/multi-race-analysis';
  import { runningStyleName } from '@/lib/race/replay/race-display';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import TrackRangeInput from '@/components/controls/track-range/TrackRangeInput.svelte';
  import CmSkillComparison from '../../champions-meeting/skills/CmSkillComparison.svelte';
  import CmSkillTable from '../../champions-meeting/skills/CmSkillTable.svelte';
  import { number, styleColors, styleNames, styleOrder } from '../../champions-meeting/cm-data';
  import { skillRows } from '../../champions-meeting/skills/cm-skill-rows';
  import {
    loadRaceCourse,
    loadReplayCourses,
    type Course
  } from '../../race-analysis/replay/replay-course';
  import SessionKpis from '../SessionKpis.svelte';
  import { portrait, rate } from '../../analysis-view';
  import type { SessionKpi } from '../session-kpis';
  import { formatRate, isSmallSample, SMALL_SAMPLE } from '../session-insights';
  import type { FocusedRace } from '../team/session-team-focus';
  import type { UmaRecord } from '../umas/session-uma-records';
  import { focusedSkillEntries } from './session-skill-analysis';
  import { sessionSkillData, skillUseSummaries } from './session-skill-data';
  import { SessionSkillDetails } from './session-skill-details';

  interface Props {
    analysis: MultiRaceAnalysis;
    playerRaces: FocusedRace[];
    umas: UmaRecord[];
    runners?: string;
    style?: string;
    selectedUma?: string;
    skillNames: Map<number, string>;
    courseId?: number;
    raceInstanceId?: number;
  }

  let {
    analysis,
    playerRaces,
    umas,
    runners = $bindable('all'),
    style = $bindable('all'),
    selectedUma = $bindable('all'),
    skillNames,
    courseId,
    raceInstanceId
  }: Props = $props();

  const RELIABILITY_SAMPLE = SMALL_SAMPLE * 2;
  const NOTABLE_GAP = 2;

  let search = $state('');
  let minDistance = $state<number | undefined>(undefined);
  let maxDistance = $state<number | undefined>(undefined);
  let selected = $state<number[]>([]);
  let inspected = $state<number>();
  let sortKey = $state('procs');
  let course = $state.raw<Course>();
  let comparison = $state<HTMLElement>();
  let tableSection = $state<HTMLElement>();

  const hasPlayer = $derived(playerRaces.length > 0);
  const effectiveRunners = $derived(hasPlayer ? runners : 'all');

  const styleOptions = $derived(
    styleOrder.filter((styleId) => analysis.entries.some((entry) => entry.strategy === styleId))
  );

  const umaOptions = $derived.by(() => {
    if (effectiveRunners === 'own') {
      return [
        { value: 'all', label: 'All your Umas' },
        ...umas.map((uma) => ({
          value: uma.key,
          label: uma.name,
          image: portrait(uma.cardId),
          description: `${runningStyleName(uma.style, true)}, ${uma.runs.length} ${uma.runs.length === 1 ? 'run' : 'runs'}`
        }))
      ];
    }

    return [
      { value: 'all', label: 'All Umas' },
      ...[...analysis.characters]
        .sort((left, right) => right.races - left.races || left.name.localeCompare(right.name))
        .map((chara) => ({
          value: chara.key,
          label: chara.name,
          image: portrait(chara.cardId),
          description: `${chara.races} ${chara.races === 1 ? 'entry' : 'entries'}`
        }))
    ];
  });

  $effect(() => {
    if (selectedUma !== 'all' && !umaOptions.some((option) => option.value === selectedUma)) {
      selectedUma = 'all';
    }
  });

  const scopedEntries = $derived.by(() => {
    if (effectiveRunners === 'own') {
      return focusedSkillEntries(playerRaces, selectedUma);
    }

    return selectedUma === 'all'
      ? analysis.entries
      : analysis.entries.filter((entry) => entry.charaKey === selectedUma);
  });

  const data = $derived(sessionSkillData(scopedEntries));
  const overview = $derived(data.overview);
  const details = $derived(new SessionSkillDetails(data.details));
  const courseMatch = $derived(course?.distance === overview.courseDistance ? course : undefined);

  const skills = $derived(skillRows(overview, style, skillName, { details: details.values }));

  const rows = $derived(
    skills.filter((row) => {
      const query = search.trim().toLowerCase();
      if (query && !row.name.toLowerCase().includes(query) && !String(row.id).includes(query)) {
        return false;
      }

      if (minDistance !== undefined || maxDistance !== undefined) {
        const mean = typeof row.meanDistance === 'number' ? row.meanDistance : Number.NaN;
        if (!Number.isFinite(mean)) return false;
        if (minDistance !== undefined && mean < minDistance) return false;
        if (maxDistance !== undefined && mean > maxDistance) return false;
      }

      return true;
    })
  );

  const kpis = $derived.by(() => {
    const { skills: uses, population } = skillUseSummaries(overview, style);
    const learned = uses.reduce((total, use) => total + use.owned, 0);
    const activated = uses.reduce((total, use) => total + use.activated, 0);
    const list: SessionKpi[] = [];
    if (!learned) return list;

    list.push({
      id: 'activation',
      label: 'Learned skills that activated',
      value: formatRate(rate(activated, learned)),
      detail: number(activated) + ' of ' + number(learned) + ' carried'
    });

    const unreliable = uses
      .filter((use) => use.owned >= RELIABILITY_SAMPLE && use.activated < use.owned)
      .sort((a, b) => rate(a.activated, a.owned) - rate(b.activated, b.owned))[0];

    if (unreliable)
      list.push({
        id: 'unreliable',
        label: 'Least reliable skill',
        value: formatRate(rate(unreliable.activated, unreliable.owned)),
        subjects: [{ text: skillName(unreliable.skillId) }],
        detail: unreliable.activated + ' of ' + unreliable.owned + ' learners activated it',
        action: { label: 'Show', icon: 'eye', onselect: () => showSkill(unreliable.skillId) }
      });

    const gaps = uses.flatMap((use) => {
      const without = population.entries - use.owned;
      if (isSmallSample(use.owned) || isSmallSample(without)) return [];

      const gap =
        rate(use.learnerWins, use.owned) - rate(population.wins - use.learnerWins, without);
      return gap >= NOTABLE_GAP ? [{ skillId: use.skillId, gap }] : [];
    });
    const correlated = gaps.sort((a, b) => b.gap - a.gap)[0];

    if (correlated)
      list.push({
        id: 'correlated',
        label: 'Learners won more with',
        value: '+' + correlated.gap.toFixed(1) + ' pts',
        subjects: [{ text: skillName(correlated.skillId) }],
        detail: 'than runners without it',
        action: { label: 'Show', icon: 'eye', onselect: () => showSkill(correlated.skillId) }
      });

    const repeated = [...uses].sort((a, b) => b.repeat - a.repeat)[0];
    if (repeated && repeated.repeat > 0)
      list.push({
        id: 'double',
        label: 'Most double procs',
        value: String(repeated.repeat),
        subjects: [{ text: skillName(repeated.skillId) }],
        detail: 'runners activated it twice or more',
        action: { label: 'Show', icon: 'eye', onselect: () => showSkill(repeated.skillId) }
      });

    return list;
  });

  function skillName(skillId: number) {
    return skillNames.get(skillId) ?? 'Skill ' + skillId;
  }

  function showSkill(skillId: number) {
    search = skillName(skillId);
    inspected = skillId;
    tableSection?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }

  function countRunners(scope: string) {
    runners = scope;
    selectedUma = 'all';
    selected = selected.filter((skillId) => data.details[skillId]);
    if (inspected !== undefined && !data.details[inspected]) inspected = undefined;
  }

  function resetFilters() {
    search = '';
    style = 'all';
    selectedUma = 'all';
    minDistance = undefined;
    maxDistance = undefined;
  }

  $effect(() => {
    const distance = overview.courseDistance;
    if (distance <= 0) {
      minDistance = undefined;
      maxDistance = undefined;
      return;
    }

    if (minDistance !== undefined && minDistance > distance) minDistance = undefined;
    if (maxDistance !== undefined && maxDistance > distance) maxDistance = undefined;
  });

  $effect(() => {
    const resolvedCourseId = courseId;
    const instance = raceInstanceId;
    course = undefined;
    let current = true;

    const load = async (): Promise<Course | undefined> => {
      if (resolvedCourseId !== undefined) {
        const catalog = await loadReplayCourses();
        const found = catalog.courses[String(resolvedCourseId)];
        if (found) return found;
      }

      return loadRaceCourse(instance);
    };

    void load()
      .then((value) => {
        if (current) course = value;
      })
      .catch(() => {});

    return () => {
      current = false;
    };
  });
</script>

<div class="skills">
  <SessionKpis
    label="Skills at a glance"
    {kpis}
  />
  <div class="toolbar">
    <TextField
      id="session-skill-search"
      type="search"
      label="Search skills"
      bind:value={search}
      placeholder="Skill name"
      prefixIcon="search"
    />
    <SelectField
      id="session-skill-style"
      label="Running style"
      bind:value={style}
      options={[
        { value: 'all', label: 'All styles' },
        ...styleOptions.map((styleId) => ({ value: String(styleId), label: styleNames[styleId]! }))
      ]}
    />
    <SelectField
      id="session-skill-uma"
      label="Uma"
      bind:value={selectedUma}
      options={umaOptions}
    />
    {#if hasPlayer}
      <SegmentedControl
        compact
        label="Runners counted"
        options={[
          { value: 'all', label: 'All runners' },
          { value: 'own', label: 'Own Umas' }
        ]}
        bind:value={() => effectiveRunners, countRunners}
      />
    {/if}
    <p>{number(overview.players)} players across {number(overview.races)} races</p>
  </div>
  {#if overview.courseDistance > 0}
    <TrackRangeInput
      id="session-skill-distance"
      label="Mean activation distance"
      distance={overview.courseDistance}
      course={courseMatch}
      bind:start={minDistance}
      bind:end={maxDistance}
      nullable
      startLabel="Min"
      endLabel="Max"
    />
  {/if}
  <section
    class="skill-list"
    bind:this={tableSection}
  >
    <header>
      <h2>
        Skill procs <span>{rows.length} skills</span>
      </h2>
      {#if selected.length}
        <Button
          variant="secondary"
          size="sm"
          icon="chevron"
          onclick={() => comparison?.scrollIntoView({ block: 'nearest', behavior: 'instant' })}
        >
          Compare {selected.length}
          {selected.length === 1 ? 'skill' : 'skills'}
        </Button>
      {/if}
    </header>
    <CmSkillTable
      {overview}
      {rows}
      {style}
      {details}
      colors={styleColors}
      {skillName}
      caption="Session skill procs"
      course={courseMatch}
      columnHelp={{
        Players: 'Distinct trainers in this session with a runner that learned this skill.',
        Activations:
          'All activation events, including repeats. The percentage counts learned runners with at least one activation. Select a skill to inspect exact counts.',
        'Mean distance':
          'Mean activation distance, measured in 1% sections of the course. The race replays hold exact positions.',
        'Median distance':
          'Median activation distance, measured in 1% sections of the course. The race replays hold exact positions.'
      }}
      bind:selected
      bind:inspected
      bind:sortKey
    />
    {#if !rows.length}
      <Button
        variant="secondary"
        size="sm"
        icon="refresh"
        onclick={resetFilters}
      >
        Reset skill filters
      </Button>
    {/if}
  </section>
  <CmSkillComparison
    {overview}
    {style}
    {skills}
    {details}
    colors={styleColors}
    {skillName}
    course={courseMatch}
    bind:selected
    bind:element={comparison}
  />
</div>

<style>
  @import '../../champions-meeting/skills/skill-sections.css';
  @import '../../champions-meeting/skills/skill-view.css';
  @import './session-skills.css';
</style>

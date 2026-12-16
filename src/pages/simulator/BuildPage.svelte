<script lang="ts">
  import { onMount } from 'svelte';
  import { loadCharacters, type CharacterData } from '@/lib/game-data/characters';
  import { loadReleasedSkillIds, loadSkills, type SkillData } from '@/lib/game-data/skills/skills';
  import { resourceCache } from '@/services/resources/resource-cache';
  import { buildOptimizeRequest, type OptimizeBody } from './requests/optimize-request';
  import { simulatorRepository, type OptimizeResult } from './simulator-repository';
  import { buildRaces, fieldWhere, teamTrialsFieldWhere } from './setup/build/build-races';
  import RunnerInput from './setup/runner/RunnerInput.svelte';
  import SkillOffers from './setup/build/SkillOffers.svelte';
  import BuildCodeDialog from './setup/build/code/BuildCodeDialog.svelte';
  import type { BuildCodeImport } from './setup/build/code/build-code-review.svelte';
  import JsonImportDialog from './setup/json-import/JsonImportDialog.svelte';
  import ScreenshotImportDialog from './setup/screenshot-import/ScreenshotImportDialog.svelte';
  import BuildGoal from './setup/build/BuildGoal.svelte';
  import BuildSearchBar from './setup/build/BuildSearchBar.svelte';
  import { explainBuildError, formNumber } from './setup/build/build-run';
  import {
    poolProblem,
    poolWeights,
    teamTrialsPool,
    type TeamTrialsMode
  } from './setup/build/track-pool';
  import {
    BUILD_CODE_VERSION,
    buildCodeConditions,
    buildCodeGoal,
    buildCodeOffers,
    buildCodeRunner,
    buildCodeUma,
    codePage,
    decodeBuildCode,
    type BuildCode,
    type BuildCodePage
  } from './setup/build/code/build-code';
  import {
    buildSearch,
    restoreBuildSearch,
    saveBuildSearch
  } from './setup/build/build-search.svelte';
  import {
    runnerFromSetup,
    saveSimulatorRunner,
    simulatorRunner
  } from './setup/runner/simulator-runner.svelte';
  import {
    offerPurchases,
    offersWithEvolutions,
    type PricedOffer
  } from './setup/build/skill-offers';
  import BuildResult from './reports/outcomes/build/BuildResult.svelte';
  import { theorizedResult, type TheorizedBuild } from './reports/outcomes/build/build-result';
  import { buildRunner } from './setup/build/build-runner';
  import { importSimulatorUmas } from './simulator-roster.svelte';
  import { router } from '@/routes/router';
  import SimulatorShell from './shell/SimulatorShell.svelte';
  import {
    ensureSimulatorCourses,
    selectedRaceInstanceId,
    selectedCourse,
    simulatorCourseData,
    simulatorSession
  } from './simulator-session.svelte';

  /** Team Trials races carry race type 14. */
  const TEAM_TRIALS_RACE_TYPE = 14;

  let skillLookup = $state.raw(new Map<number, SkillData>());
  /** Skills out on Global; only these can be added to the offer. */
  let released = $state.raw<ReadonlySet<number>>(new Set());
  let run = $state<{
    result: OptimizeResult;
    offers: PricedOffer[];
    purchases: OptimizeBody['purchases'];
    budget: number;
    key: string;
    where: string[];
  } | null>(null);

  let raceError = $state('');
  /** Indices of the result's builds already in the field. */
  let raced = $state.raw<number[]>([]);
  let error = $state('');
  let busy = $state(false);
  /** The Setup row has room for her SP and fans, so the skills on offer leave them out. */
  let budgetInSetup = $state(false);
  let codeOpen = $state(false);
  let jsonOpen = $state(false);
  let screenshotOpen = $state(false);

  // Keep the setup and the runner in this browser as they change.
  $effect(saveBuildSearch);
  $effect(saveSimulatorRunner);

  /**
   * A link can carry a build code as `?build=`. It decodes and applies the build directly without
   * opening the import dialog, and strips the query parameter so a reload does not re-apply it.
   */
  async function applyLinkedCode(raw: string, isActive: () => boolean): Promise<void> {
    let code: BuildCode;
    try {
      code = await decodeBuildCode(raw);
    } catch (reason: unknown) {
      if (isActive()) {
        error = reason instanceof Error ? reason.message : 'Build link could not be read.';
      }
      return;
    }

    const [, charsRes, skillsRes] = await Promise.allSettled([
      ensureSimulatorCourses(),
      loadCharacters(),
      loadSkills()
    ]);
    if (!isActive()) return;

    const characters: ReadonlyMap<number, CharacterData> =
      charsRes.status === 'fulfilled' ? charsRes.value : new Map();
    const loadedSkills: ReadonlyMap<number, SkillData> =
      skillsRes.status === 'fulfilled' ? skillsRes.value : skillLookup;
    const knownSkill = (id: number) => loadedSkills.size === 0 || loadedSkills.has(id);

    const before = {
      courseId: simulatorSession.courseId,
      ground: simulatorSession.ground,
      weather: simulatorSession.weather,
      season: simulatorSession.season,
      startTime: simulatorSession.startTime
    };

    const linkedCourse = code.courseId
      ? simulatorCourseData.courses.get(Number(code.courseId))
      : undefined;
    const conditions = buildCodeConditions(code.racedef);
    if (linkedCourse) {
      simulatorSession.courseId = String(linkedCourse.course_id);
    } else if (Number.isInteger(code.courseId) && Number(code.courseId) > 0) {
      simulatorSession.courseId = String(code.courseId);
    }
    if (conditions.ground) simulatorSession.ground = conditions.ground;
    if (conditions.weather) simulatorSession.weather = conditions.weather;
    if (conditions.season) simulatorSession.season = conditions.season;
    if (conditions.startTime) simulatorSession.startTime = conditions.startTime;

    const linkedPage = codePage(code, 'build');
    let message: string | void = undefined;
    if (linkedPage) {
      message = restoreTab(linkedPage);
    } else if (code.uma1) {
      const card = Number(code.uma1.outfitId);
      const runner = buildCodeUma(code.uma1, {
        name: characters.get(card)?.name ?? (card ? `Uma ${card}` : 'Imported runner'),
        course: linkedCourse,
        knownSkill
      });
      const owned = runner.uma.skills.map((skill) => skill.skillId);
      importBuild({
        umas: [runner.uma],
        offers: buildCodeOffers(code, owned, knownSkill),
        goal: buildCodeGoal(code)
      });
    } else {
      message = 'This build link has no runner to import.';
    }

    if (message) {
      Object.assign(simulatorSession, before);
      error = message;
      return;
    }

    error = '';
    run = null;
    raced = [];
  }

  function openLinkedCode(isActive: () => boolean): void {
    const url = new URL(location.href);
    const linked = url.searchParams.get('build');
    if (linked === null) return;

    url.searchParams.delete('build');
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);

    // An unescaped `+` in base64 arrives as a space.
    const normalized = linked.trim().replace(/ /g, '+');
    if (!normalized) return;
    void applyLinkedCode(normalized, isActive);
  }

  onMount(() => {
    let active = true;
    openLinkedCode(() => active);
    const refreshSkillCatalog = () => {
      void Promise.all([loadSkills(), loadReleasedSkillIds()])
        .then(([value, ids]) => {
          if (!active) return;
          skillLookup = value;
          released = ids;
        })
        .catch((reason: unknown) => {
          if (active)
            error = reason instanceof Error ? reason.message : 'Skill data could not be loaded.';
        });
    };

    refreshSkillCatalog();
    const stopUpdates = resourceCache.onUpdate((name) => {
      if (name === 'skills' || name === 'simulator_skills') refreshSkillCatalog();
    });

    return () => {
      active = false;
      stopUpdates();
    };
  });

  const teamTrials = $derived(buildSearch.mode !== 'cm');
  /** Team Trials draws its course per race; these are the courses she races, one per race. */
  const pool = $derived(
    teamTrials
      ? teamTrialsPool(
          simulatorCourseData.courses,
          buildSearch.mode as TeamTrialsMode,
          buildSearch.tracks[buildSearch.mode as TeamTrialsMode]
        )
      : []
  );

  /** The course she races on; in Team Trials the first of the pool stands for the distance. */
  const course = $derived(teamTrials ? pool[0] : selectedCourse());
  const owned = $derived(simulatorRunner.uma.skills.map((skill) => skill.skillId));
  const availableOffers = $derived(
    offersWithEvolutions({
      offers: buildSearch.offers,
      owned,
      skillLookup,
      released,
      cardId: simulatorRunner.uma.cardId
    })
  );
  const offers = $derived(
    offerPurchases(availableOffers, owned, skillLookup, buildSearch.fastLearner)
  );
  const chartSkills = $derived(availableOffers.map((offer) => String(offer.skillId)));

  // Why the search cannot run yet, said next to its button.
  const blocked = $derived.by(() => {
    if (teamTrials && poolProblem(pool)) {
      return poolProblem(pool);
    }

    if (!course) {
      return 'Pick a track and course first.';
    }

    if (!offers.purchases.length) {
      return 'Add the skills she can buy first.';
    }

    if (offers.lockedCost > formNumber(buildSearch.budget)) {
      return 'The locked skills cost more than the SP available.';
    }

    return '';
  });

  /** The result as the theory valued it, its builds the most worth first: the pick, in the result and the run bar. */
  const theorized = $derived(
    run ? theorizedResult({ result: run.result, offers: run.offers }) : undefined
  );

  // What a search would plan with, said in the run bar beside its button.
  const planSetup = $derived(
    offers.purchases.length +
      (offers.purchases.length === 1 ? ' skill' : ' skills') +
      ' on offer within ' +
      formNumber(buildSearch.budget).toLocaleString('en-US') +
      ' SP'
  );

  // Everything the search depends on, so the result can say when it no longer matches.
  // Team Trials draws season, weather and going per race, so the CM condition pickers do not invalidate it.
  const inputKey = $derived(
    JSON.stringify([
      course?.course_id,
      pool.map((entry) => entry.course_id),
      selectedRaceInstanceId(),
      ...(teamTrials
        ? []
        : [
            simulatorSession.ground,
            simulatorSession.weather,
            simulatorSession.season,
            simulatorSession.startTime
          ]),
      simulatorRunner.uma,
      chartSkills,
      buildSearch
    ])
  );

  const current = $derived(run !== null && run.key === inputKey);
  /** The setup as a build code. */
  function currentCode(): BuildCode {
    return {
      version: BUILD_CODE_VERSION,
      ...(course ? { courseId: course.course_id } : {}),
      racedef: {
        ground: Number(simulatorSession.ground),
        weather: Number(simulatorSession.weather),
        season: Number(simulatorSession.season),
        time: Number(simulatorSession.startTime)
      },
      seed: formNumber(buildSearch.seed),
      mode: buildSearch.mode,
      ...(teamTrials ? { ttGoal: buildSearch.ttGoal } : {}),
      ...(teamTrials && pool.length ? { tracks: pool.map((entry) => entry.course_id) } : {}),
      uma1: buildCodeRunner($state.snapshot(simulatorRunner.uma), course, {
        sp: formNumber(buildSearch.budget),
        fastLearner: buildSearch.fastLearner
      }),
      chartSkills,
      hintLevels: Object.fromEntries(
        buildSearch.offers
          .filter((offer) => offer.hint > 0)
          .map((offer) => [String(offer.skillId), offer.hint])
      ),
      page: {
        tab: 'build',
        setup: { ...$state.snapshot(buildSearch), uma: $state.snapshot(simulatorRunner.uma) }
      }
    };
  }

  /** Loads the whole Build optimizer from a code copied from it. */
  /** An imported build replaces her, what she can buy and whatever of the goal it carries. */
  function importBuild({ umas, offers, goal }: BuildCodeImport): void {
    simulatorRunner.uma = umas[0]!;
    buildSearch.offers = offers;
    if (goal.sp !== undefined) buildSearch.budget = String(goal.sp);
    if (goal.fastLearner !== undefined) buildSearch.fastLearner = goal.fastLearner;
    if (goal.mode) buildSearch.mode = goal.mode;
    if (goal.ttGoal) buildSearch.ttGoal = goal.ttGoal;
    if (goal.tracks && goal.mode && goal.mode !== 'cm') buildSearch.tracks[goal.mode] = goal.tracks;
    if (goal.seed !== undefined) buildSearch.seed = String(goal.seed);
  }

  function restoreTab(page: BuildCodePage): string | void {
    if (page.tab !== 'build') return 'This code was copied from another tab.';

    Object.assign(buildSearch, restoreBuildSearch(page.setup));
    const runner = runnerFromSetup(page.setup);
    if (runner) simulatorRunner.uma = runner;
  }

  async function send(): Promise<void> {
    if (busy || blocked || !course) return;
    error = '';
    busy = true;
    const key = inputKey,
      priced = offers.priced,
      budget = formNumber(buildSearch.budget),
      isTeamTrials = teamTrials,
      ttGoal = buildSearch.ttGoal,
      trackCount = pool.length;

    const races = buildRaces({
      her: $state.snapshot(simulatorRunner.uma),
      seed: formNumber(buildSearch.seed),
      course: $state.snapshot(course),
      pool: teamTrials ? pool : undefined,
      weights: teamTrials ? poolWeights(pool, buildSearch.mode as TeamTrialsMode) : undefined,
      ttGoal: teamTrials ? buildSearch.ttGoal : undefined,
      setup: {
        raceInstanceId: selectedRaceInstanceId(),
        raceType: teamTrials ? TEAM_TRIALS_RACE_TYPE : 0,
        // Team Trials draws season, weather and ground per race on the simulator; send neutral placeholders.
        season: teamTrials ? 1 : Number(simulatorSession.season),
        weather: teamTrials ? 1 : Number(simulatorSession.weather),
        ground: teamTrials ? 1 : Number(simulatorSession.ground),
        startTimeType: teamTrials ? 2 : Number(simulatorSession.startTime)
      }
    });

    if (!races) {
      error = 'Pick a course first.';
      busy = false;
      return;
    }

    try {
      const body = buildOptimizeRequest({
        mode: buildSearch.mode,
        targetSourceInputIndex: 0,
        spBudget: budget,
        purchases: offers.purchases,
        locked: offers.locked,
        scenarios: races.scenarios,
        seed: formNumber(buildSearch.seed),
        debuffs: {
          count: Number(buildSearch.debuffs.count),
          percent: Number(buildSearch.debuffs.percent)
        },
        ttGoal: teamTrials ? buildSearch.ttGoal : undefined
      });

      const response = await simulatorRepository.optimize({ body: { ...body } });
      raceError = '';
      raced = [];
      run = {
        result: response.result,
        offers: priced,
        purchases: body.purchases,
        budget,
        key,
        // Against the course this search raced on, not whatever is picked once it answers.
        where: response.result.fields
          ? isTeamTrials
            ? teamTrialsFieldWhere(response.result.fields, trackCount, ttGoal)
            : fieldWhere(response.result.fields, races.course, simulatorCourseData.courses)
          : races.where
      };
    } catch (reason) {
      error = explainBuildError(
        reason instanceof Error ? reason.message : 'The request failed.',
        skillLookup
      );
    } finally {
      busy = false;
    }
  }

  function raceBuilds(builds: TheorizedBuild[]): void {
    if (!run || !current || !builds.length) return;
    raceError = '';

    const all = theorized?.builds ?? [];
    const { offers, purchases } = run;
    const uma = $state.snapshot(simulatorRunner.uma);
    const runners = builds.map((build) =>
      buildRunner({
        uma,
        offers,
        purchases,
        held: build.finalist.build.purchases,
        label: all[0] === build ? 'Pick' : 'Runner-up'
      })
    );

    try {
      importSimulatorUmas(runners);
      raced = [...raced, ...builds.map((build) => all.indexOf(build)).filter((i) => i >= 0)];
    } catch (reason) {
      raceError =
        reason instanceof Error ? reason.message : 'Could not add her to the Race sim field.';
      return;
    }

    openRaceSim();
  }

  function raceMissing(): void {
    const all = theorized?.builds ?? [];
    raceBuilds(all.filter((_, index) => !raced.includes(index)));
  }

  const openRaceSim = () => void router.navigate('/simulator/race');

  /** Head-to-head lineup of the base build and top optimizer finalists for inline stacked race display. */
  const watchBuildsUmas = $derived.by(() => {
    if (!run || !theorized || teamTrials || !course) return [];
    const finalists = theorized.builds.slice(0, 5);
    if (finalists.length === 0) return [];

    const base = $state.snapshot(simulatorRunner.uma);
    const { offers, purchases } = run;
    const builtFinalists = finalists.map((build, idx) =>
      buildRunner({
        uma: base,
        offers,
        purchases,
        held: build.finalist.build.purchases,
        label: idx === 0 ? 'Pick' : `Build #${idx + 1}`
      })
    );

    return [{ ...base, name: `${base.name} (Base)` }, ...builtFinalists];
  });

  const watchBuildsSetup = $derived({
    raceInstanceId: selectedRaceInstanceId(),
    raceType: 0 as const,
    season: Number(simulatorSession.season) || 1,
    weather: Number(simulatorSession.weather) || 1,
    ground: Number(simulatorSession.ground) || 1,
    startTimeType: Number(simulatorSession.startTime) || 1
  });

  const raceBlocked = $derived(
    !current ? 'Search again first: the setup changed since this result.' : ''
  );
</script>

<SimulatorShell
  mode="build"
  showUma={false}
>
  <div class="build-search">
    <div
      class="build-form"
      role="group"
      aria-label="Build optimizer input"
    >
      <RunnerInput
        bind:uma={simulatorRunner.uma}
        {course}
        note="Her stats at the end of the career"
        oncode={() => (codeOpen = true)}
        onjson={() => (jsonOpen = true)}
        onscreenshot={() => (screenshotOpen = true)}
      />
      <BuildGoal
        {teamTrials}
        bind:budgetHere={budgetInSetup}
      />
      <SkillOffers
        number={3}
        {skillLookup}
        {released}
        {owned}
        {offers}
        courseContext={{
          course,
          runningStyle: simulatorRunner.uma.trainee.runningStyle,
          teamTrials,
          ground: Number(simulatorSession.ground) || 1,
          weather: Number(simulatorSession.weather) || 1,
          season: Number(simulatorSession.season) || 1
        }}
        showBudget={!budgetInSetup}
      />
    </div>
    <BuildSearchBar
      {blocked}
      {busy}
      {error}
      result={run?.result}
      pick={theorized?.builds[0]}
      {current}
      setup={planSetup}
      onsend={send}
    />
    <aside
      class="build-side"
      aria-label="Build optimizer result"
    >
      <h2 class="sr-only">Build optimizer result</h2>
      <BuildResult
        result={run?.result}
        {theorized}
        offers={run?.offers}
        budget={run?.budget}
        where={run?.where}
        {busy}
        {error}
        stale={!!run && !current}
        onretry={blocked ? undefined : send}
        onrace={(build) => raceBuilds([build])}
        onraceall={raceMissing}
        {raced}
        onopenrace={openRaceSim}
        {raceError}
        {raceBlocked}
        watchUmas={watchBuildsUmas}
        watchCourse={!teamTrials ? course : undefined}
        watchSetup={watchBuildsSetup}
      />
    </aside>
  </div>
</SimulatorShell>

<BuildCodeDialog
  bind:open={codeOpen}
  target="build"
  current={currentCode}
  onrestore={restoreTab}
  onimport={importBuild}
/>
<JsonImportDialog
  bind:open={jsonOpen}
  target="build"
  onimport={importBuild}
/>
<ScreenshotImportDialog
  bind:open={screenshotOpen}
  target="build"
  onimport={importBuild}
/>

<style>
  /* The form, its run bar, then the result at full width; the bar stays in reach while the form scrolls. */
  .build-search {
    --setup-control-height: 36px;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
    align-items: start;
    min-width: 0;
  }
  .build-form {
    min-width: 0;
    padding: 12px 18px;
    container: build-form sim-form / inline-size;
    background: var(--surface-1);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-lg);
  }
  .build-side {
    display: grid;
    gap: 10px;
    min-width: 0;
    scroll-margin-top: calc(var(--app-header-height, 64px) + 12px);
  }
  /* A phone: the design system's denser controls, as on the database filters, and a tighter panel. */
  @media (max-width: 767px) {
    .build-search {
      --setup-control-height: var(--control-height);
      gap: 10px;
    }
    .build-form {
      padding: 10px 12px;
    }
  }
</style>

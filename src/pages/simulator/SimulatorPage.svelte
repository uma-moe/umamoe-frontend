<script lang="ts">
  import { onMount } from 'svelte';
  import type { RaceCourse } from '@/lib/game-data/racing/courses';
  import {
    loadSkillEffects,
    type SkillEffectAlternative
  } from '@/lib/game-data/skills/skill-effects';
  import { loadSkills, type SkillData } from '@/lib/game-data/skills/skills';
  import {
    loadReplayCourses,
    type Course
  } from '@/pages/competitive/race-analysis/replay/replay-course';
  import SimulatorShell from './shell/SimulatorShell.svelte';
  import RunnerInput from './setup/runner/RunnerInput.svelte';
  import BuildCodeDialog from './setup/build/code/BuildCodeDialog.svelte';
  import type { BuildCodeImport } from './setup/build/code/build-code-review.svelte';
  import JsonImportDialog from './setup/json-import/JsonImportDialog.svelte';
  import ScreenshotImportDialog from './setup/screenshot-import/ScreenshotImportDialog.svelte';
  import {
    BUILD_CODE_VERSION,
    buildCodeRunner,
    type BuildCode,
    type BuildCodePage
  } from './setup/build/code/build-code';
  import HpRaceSection from './setup/hp/HpRaceSection.svelte';
  import HpDebuffs from './setup/hp/HpDebuffs.svelte';
  import HpSkillCounts from './setup/hp/HpSkillCounts.svelte';
  import HpCalcBar from './setup/hp/HpCalcBar.svelte';
  import { explainStaminaError, traineeGrades } from './setup/hp/hp-run';
  import StaminaResultPanel from './reports/outcomes/hp/StaminaResult.svelte';
  import {
    hpCalculator,
    restoreHpCalculator,
    saveHpCalculator
  } from './setup/hp/hp-calculator.svelte';
  import {
    runnerFromSetup,
    saveSimulatorRunner,
    simulatorRunner
  } from './setup/runner/simulator-runner.svelte';
  import {
    broughtDebuffs,
    courseDebuffs,
    landedDebuffs,
    type CountedDebuff
  } from './setup/hp/hp-debuffs';
  import { planEvents, planStats, type HpPlan, type PlanMarker } from './setup/hp/hp-plan';
  import type { SimulatorUma } from './simulator-uma';
  import { nextForced, withoutForced, type ForcedMode } from './reports/outcomes/hp/hp-forced';
  import { hpSpread, hpVerdict } from './reports/outcomes/hp/hp-needed';
  import { staminaForRate, TARGET_RATE } from './reports/outcomes/hp/hp-targets';
  import { runningStyleValue, type HpRaceFacts } from './reports/outcomes/hp/hp-untriggered';
  import { racedStamina, racedStyle } from './reports/outcomes/stamina-report';
  import { traineeMotivation, traineeRunningStyle, traineeStats } from './setup/trainee';
  import {
    buildStaminaRequest,
    type ForcedModes,
    type StaminaForm
  } from './requests/stamina-request';
  import {
    simulatorRepository,
    type SimulatorRun,
    type StaminaResult
  } from './simulator-repository';
  import {
    selectedRaceInstanceId,
    selectedCourse,
    simulatorSession
  } from './simulator-session.svelte';

  /**
   * Races sampled per calculation, on seeds from one fixed start so the same setup gives the same answer. Each race
   * draws its own rivals and rolls everything a race rolls.
   */
  const SEED = 1,
    SAMPLES = 1000;

  /** Longer settle delay so users can tweak several inputs and click Recalculate themselves. */
  const SETTLE_MS = 3000;

  let run = $state<
    | (SimulatorRun<StaminaResult> & {
        course: RaceCourse;
        /** Stamina she raced with, her own and counted green skills included, and `base` without them. */
        runner: {
          stamina: number;
          base: number;
          style: string;
          motivation: number;
          speed: number;
          guts: number;
          /** The wit her skills rolled against, before mood. */
          wit: number;
          distanceAptitude: string;
          distance: number;
        };
        conditions: { ground: number; weather: number; season: number };
        markers: PlanMarker[];
        debuffs: CountedDebuff[];
        umaSkills: SimulatorUma['skills'];
        plan: HpPlan;
        forced: ForcedModes;
        key: string;
      })
    | null
  >(null);

  let forced = $state.raw<ForcedModes>({});
  let error = $state('');
  let busy = $state(false);
  // After the first calculation the result follows every change; until then nothing is sent on its own.
  let live = $state(false);
  // Inputs whose calculation failed, so a failure is not retried until something changes.
  let failedKey = $state('');
  let courses = $state.raw<Record<string, Course>>({});
  /** Every skill and what it does, for the HP debuffs rivals can use; until they load there are none to count. */
  let skillData = $state.raw<[Map<number, SkillData>, Map<number, SkillEffectAlternative[]>]>();

  // Keep the setup and the runner in this browser as they change.
  $effect(saveHpCalculator);
  $effect(saveSimulatorRunner);

  onMount(() => {
    let active = true;
    void loadReplayCourses()
      .then((value) => {
        if (active) courses = value.courses;
      })
      .catch((reason: unknown) => {
        if (active)
          error = reason instanceof Error ? reason.message : 'Course details could not be loaded.';
      });
    void Promise.all([loadSkills(), loadSkillEffects()])
      .then((value) => {
        if (active) skillData = value;
      })
      .catch(() => {
        /* The HP debuff counters stay off; everything else calculates without them. */
      });

    return () => {
      active = false;
    };
  });

  const course = $derived(selectedCourse());
  const geometry = $derived(
    (course && courses[course.course_id]) ?? { distance: course?.distance ?? 2000 }
  );

  const trainee = $derived(simulatorRunner.uma.trainee);
  const runningStyle = $derived(traineeRunningStyle(trainee));
  const stats = $derived(planStats(traineeStats(trainee), hpCalculator.plan));
  /** What the race settles before the start, numbered as skill conditions number it. */
  const raceFacts = $derived<HpRaceFacts | undefined>(
    course && {
      runningStyle: runningStyleValue(runningStyle),
      distanceType: course.distance_type,
      surface: course.surface,
      rotation: course.turn,
      ground: Number(simulatorSession.ground),
      weather: Number(simulatorSession.weather),
      season: Number(simulatorSession.season),
      trackId: course.race_track_id,
      distance: course.distance
    }
  );
  const debuffs = $derived(skillData && raceFacts ? courseDebuffs(...skillData, raceFacts) : []);
  const brought = $derived(
    broughtDebuffs(debuffs, raceFacts?.distanceType ?? 0, hpCalculator.plan)
  );
  // What the counts become on this course; the course strip shows it before calculating too.
  const events = $derived(planEvents(hpCalculator.plan, geometry));
  const canRun = $derived(Boolean(course));
  const spread = $derived(run ? hpSpread(run.result, run.runner) : undefined);
  /** Only runners who lead can fight for the position. */
  const forcedHere = $derived.by((): ForcedModes => {
    if (['Nige', 'Oonige'].includes(runningStyle)) return forced;

    return forced.rushed === undefined ? {} : { rushed: forced.rushed };
  });
  // Everything the calculation depends on, so the result can follow the inputs.
  const inputKey = $derived(
    JSON.stringify([
      course?.course_id,
      selectedRaceInstanceId(),
      hpCalculator.raceType,
      simulatorSession.ground,
      trainee,
      simulatorRunner.uma.skills,
      hpCalculator.plan,
      brought,
      forcedHere
    ])
  );

  // Inputs differ from the shown result and await either clicking Recalculate or the settle timer.
  const dirty = $derived(
    live && run !== null && run.key !== inputKey && failedKey !== inputKey && !busy
  );
  // The result is on its way to the current inputs.
  const pending = $derived(busy || dirty);

  const verdict = $derived(spread ? hpVerdict(spread) : undefined);
  let resultPanel = $state<HTMLElement>();
  let codeOpen = $state(false),
    jsonOpen = $state(false),
    screenshotOpen = $state(false);

  // Once she has a result, it follows the form a moment after each change.
  $effect(() => {
    const key = inputKey;
    if (error && run?.key === key) {
      error = '';
      failedKey = '';
      return;
    }

    if (!live || !canRun || busy || run?.key === key || failedKey === key) return;
    const timer = setTimeout(() => void send(), SETTLE_MS);
    return () => clearTimeout(timer);
  });

  /** Enter in any number field calculates at once, as a form would; menus and buttons keep their own Enter. */
  function submitOnEnter(node: HTMLElement) {
    const listener = (event: KeyboardEvent) => {
      const target = event.target;
      if (event.key === 'Enter' && target instanceof HTMLInputElement && target.type === 'number') {
        event.preventDefault();
        void send();
      }
    };

    node.addEventListener('keydown', listener);
    return { destroy: () => node.removeEventListener('keydown', listener) };
  }

  async function send(): Promise<void> {
    if (busy || !canRun || !course) return;
    live = true;
    busy = true;
    const key = inputKey,
      target = $state.snapshot(course),
      plan = events,
      hitHer = hpCalculator.plan.debuffsHitHer,
      rivalDebuffs = $state.snapshot(brought);

    try {
      const form: StaminaForm = {
        courseId: target.course_id,
        raceInstanceId: selectedRaceInstanceId(),
        raceType: Number(hpCalculator.raceType),
        seed: SEED,
        samples: SAMPLES,
        ground: Number(simulatorSession.ground),
        weather: Number(simulatorSession.weather),
        season: Number(simulatorSession.season),
        startTimeType: Number(simulatorSession.startTime),
        stats,
        runningStyle: traineeRunningStyle(trainee),
        motivation: traineeMotivation(trainee),
        distanceAptitudes: traineeGrades(trainee.distanceAptitudes),
        styleAptitudes: traineeGrades(trainee.styleAptitudes),
        groundAptitudes: traineeGrades(trainee.groundAptitudes),
        skills: $state.snapshot(simulatorRunner.uma.skills),
        courseDistanceM: target.distance,
        effects: hitHer
          ? [...plan.effects, ...landedDebuffs(rivalDebuffs, target.distance)]
          : plan.effects,
        extraSkills: plan.extraSkills,
        rivalDebuffs: hitHer ? [] : rivalDebuffs,
        forcedModes: forcedHere
      };

      const distAptitude =
        form.distanceAptitudes[Math.max(0, (target.distance_type ?? 3) - 1)] ?? 'A';

      const response = await simulatorRepository.stamina({ body: buildStaminaRequest(form) });
      const style = racedStyle(form.runningStyle, form.skills);
      run = {
        ...response,
        course: target,
        runner: {
          stamina:
            racedStamina(response.result.max_hp, target.distance, style, form.motivation) ??
            stats.stamina,
          base: traineeStats(trainee).stamina,
          style,
          motivation: form.motivation,
          speed: stats.speed,
          guts: stats.guts,
          wit: stats.wisdom,
          distanceAptitude: distAptitude,
          distance: target.distance
        },
        conditions: { ground: form.ground, weather: form.weather, season: form.season },
        markers: plan.markers,
        debuffs: rivalDebuffs,
        umaSkills: form.skills ?? [],
        plan: structuredClone($state.snapshot(hpCalculator.plan)),
        forced: form.forcedModes ?? {},
        key
      };

      error = '';
      failedKey = '';
    } catch (reason) {
      error = explainStaminaError(reason instanceof Error ? reason.message : 'The request failed.');
      failedKey = key;
    } finally {
      busy = false;
    }
  }

  function force(mode: ForcedMode, keep = true) {
    forced = keep ? nextForced(forced, mode) : withoutForced(forced, mode);
    void send();
  }

  function showResult() {
    resultPanel?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  /** From the bar: calculates her the first time (or retries after an error), then shows the result. */
  async function calculate() {
    if ((!run || error) && !busy) await send();
    showResult();
  }

  function currentCode(): BuildCode {
    const uma = $state.snapshot(simulatorRunner.uma);

    return {
      version: BUILD_CODE_VERSION,
      ...(course ? { courseId: course.course_id } : {}),
      racedef: {
        ground: Number(simulatorSession.ground),
        weather: Number(simulatorSession.weather),
        season: Number(simulatorSession.season),
        time: Number(simulatorSession.startTime)
      },
      uma1: buildCodeRunner(uma, course),
      page: {
        tab: 'stamina',
        setup: { ...$state.snapshot(hpCalculator), uma }
      }
    };
  }

  /** The HP calculator takes one runner: the build's first. */
  function importRunner({ umas: [uma] }: BuildCodeImport): void {
    if (uma) simulatorRunner.uma = uma;
  }

  /** Loads the whole HP calculator from a code copied from it: her build, the HP plan and its race options. */
  function restoreTab(page: BuildCodePage): string | void {
    if (page.tab !== 'stamina') return 'This code was copied from another tab.';

    Object.assign(hpCalculator, restoreHpCalculator(page.setup));
    const runner = runnerFromSetup(page.setup);
    if (runner) simulatorRunner.uma = runner;
  }
</script>

<SimulatorShell
  mode="stamina"
  showUma={false}
>
  <div class="hp-calculator">
    <div
      class="hp-form"
      role="group"
      aria-label="HP calculator input"
      use:submitOnEnter
    >
      <RunnerInput
        bind:uma={simulatorRunner.uma}
        green={hpCalculator.plan.green}
        {course}
        {currentCode}
        oncode={() => (codeOpen = true)}
        onjson={() => (jsonOpen = true)}
        onscreenshot={() => (screenshotOpen = true)}
      />
      <HpRaceSection />
      <div class="pair">
        <HpSkillCounts skillCount={simulatorRunner.uma.skills.length} />
        <HpDebuffs
          {debuffs}
          distanceType={raceFacts?.distanceType ?? 0}
        />
      </div>
    </div>
    <HpCalcBar
      hasCourse={!!course}
      hasRun={!!run}
      {spread}
      {verdict}
      stamina={run ? staminaForRate(run.result, run.runner, TARGET_RATE) : undefined}
      {error}
      {busy}
      {pending}
      {dirty}
      {canRun}
      oncalculate={calculate}
      onrecalculate={send}
    />
    <aside
      class="hp-result"
      aria-label="HP result"
      bind:this={resultPanel}
    >
      <StaminaResultPanel
        result={run?.result}
        raw={run?.raw}
        {busy}
        {pending}
        {dirty}
        {error}
        onretry={canRun ? send : undefined}
        onrecalculate={canRun ? send : undefined}
        blocked={course ? '' : 'Pick a track and course first.'}
        runner={run?.runner}
        umaSkills={run ? run.umaSkills : simulatorRunner.uma.skills}
        plan={run ? run.plan : hpCalculator.plan}
        markers={run ? run.markers : events.markers}
        debuffs={run ? run.debuffs : brought}
        course={run ? run.course : course}
        conditions={run?.conditions}
        distance={run ? run.course.distance : geometry.distance}
        forced={run?.forced}
        onforce={force}
      />
    </aside>
  </div>
</SimulatorShell>

<BuildCodeDialog
  bind:open={codeOpen}
  target="stamina"
  onrestore={restoreTab}
  onimport={importRunner}
/>
<JsonImportDialog
  bind:open={jsonOpen}
  target="stamina"
  onimport={importRunner}
/>
<ScreenshotImportDialog
  bind:open={screenshotOpen}
  target="stamina"
  onimport={importRunner}
/>

<style>
  /* The form, its run bar, then the result at full width, as on the other tabs; the bar stays in reach while the
     form scrolls. */
  .hp-calculator {
    --setup-control-height: 36px;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
    align-items: start;
    min-width: 0;
  }
  .hp-form,
  .hp-result {
    min-width: 0;
    padding: 12px 18px;
    background: var(--surface-1);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-lg);
  }
  /* Its sections keep SimSection's own spacing, as the Build optimizer's form does. */
  .hp-form {
    container: sim-form / inline-size;
  }
  /* Her extra skills and her rivals' debuffs side by side, as one band of the form, spaced as SimSection spaces the
     bands above it. */
  .pair {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 0 20px;
    padding-top: 12px;
    border-top: 1px solid var(--border-subtle);
  }
  .pair > :global(.hp-section) {
    align-content: start;
    padding: 0;
    border-top: 0;
  }
  /* A narrow form: the two one above the other. */
  @container sim-form (max-width: 990px) {
    .pair {
      grid-template-columns: minmax(0, 1fr);
      gap: 12px;
    }
  }
  .hp-result {
    container: hp-result / inline-size;
    scroll-margin-top: calc(var(--app-header-height, 64px) + 12px);
  }
  /* A phone: the design system's denser controls, as on the database filters, and tighter panels. */
  @media (max-width: 767px) {
    .hp-calculator {
      --setup-control-height: var(--control-height);
      gap: 10px;
    }
    .hp-form,
    .hp-result {
      padding: 8px;
    }
    .pair {
      padding-top: 10px;
    }
  }
</style>

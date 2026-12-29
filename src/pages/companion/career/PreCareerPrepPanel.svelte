<script lang="ts">
  import { skillTier } from '@/lib/game-data/skills/skill-priorities';
  import { onMount } from 'svelte';
  import type { IconName } from '@/components/icon-types';
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SkillPreview from './setup/SkillPreview.svelte';
  import SkillSources from './setup/coverage/SkillSources.svelte';
  import { planSkillSources } from './setup/setup-coverage';
  import CareerStart from './setup/CareerStart.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import ParentSummary from './parents/ParentSummary.svelte';
  import { pinnedSparkMatches } from './parents/parent-pins';
  import { suggestWhiteSparks } from './setup/skill-sparks';
  import Menu, { type MenuItem } from '@/components/navigation/Menu.svelte';
  import type { SupportCardPickerOption } from '@/components/pickers/picker-types';
  import { copyText } from '@/lib/clipboard';
  import { scenarioLogo, supportCardHalf, umaPortrait } from '@/lib/game-assets/art-links';
  import { loadCharacters, type CharacterData } from '@/lib/game-data/characters';
  import { factorOptions, loadFactors, watchFactors } from '@/lib/game-data/factors/factors';
  import { scenarioLabel, scenarios } from '@/lib/game-data/scenarios';
  import { loadSkills, type SkillData } from '@/lib/game-data/skills/skills';
  import {
    supportTypeName,
    type SupportCardData
  } from '@/lib/game-data/support-cards/support-card-details';
  import { loadSupportCards } from '@/lib/game-data/support-cards/support-cards';
  import { accountParent } from '@/lib/veterans/parents/parent-picker';
  import { profileRepository } from '@/pages/profile/profile-repository';
  import type { CompanionBridgeSession } from '../companion-bridge.svelte';
  import { normalizeRegion } from '../companion-live-state';
  import { companionRepository, type SupportRosterEntry } from '../companion-repository';
  import {
    loadSetupCatalog,
    loadSupportCardSkills,
    supportEventSkills,
    type SetupCatalog
  } from './setup/setup-catalog';
  import { USER_SPARK_PRESETS_UPDATED_EVENT } from './spark-presets';
  import { careerStyleLabel } from './setup/career-setup-state';
  import {
    ACTIVE_CAREER_SETUP_UPDATED_EVENT,
    PRE_CAREER_PIN_UPDATED_EVENT,
    SETUP_LIBRARY_UPDATED_EVENT,
    armUmaSetupForCareerHelper,
    saveSetupLibrary,
    loadActiveCareerSetup,
    loadPreCareerPinState,
    loadSetupLibrary,
    loadSkillListLibrary,
    resolveSlot,
    savePreCareerPinState,
    type ActiveCareerSetupSnapshot,
    type PreCareerPinSlot,
    type PreCareerPinState,
    type SetupDeckData,
    type SetupLibraryState,
    type SetupRunGoal,
    type SetupSkillListRecord,
    type SetupStepId,
    type SetupUmaRecord
  } from './setup/setup-library';
  import { summarizeParentBranch, type LineageBranchSummary } from './setup/setup-parent-lineage';
  import type { DemoLaunchTarget } from './career-demo';
  import IdleTrainingCard from './IdleTrainingCard.svelte';
  import PreCareerDeckCheck from './PreCareerDeckCheck.svelte';
  import './setup/career-setup-binder.css';

  interface Props {
    session: CompanionBridgeSession;
    accountId: string;
    onOpenCareerSetup?: (step?: SetupStepId, draft?: SetupUmaRecord) => void;
    onOpenSettings?: () => void;
    onLaunchDemo: (target: DemoLaunchTarget) => void;
  }

  let { session, accountId, onOpenCareerSetup, onOpenSettings, onLaunchDemo }: Props = $props();

  interface ParsedSparkChip {
    name: string;
    stars: number;
  }

  interface PlanLink {
    step: SetupStepId;
    label: string;
    icon: IconName;
    summary: string;
    detail?: string;
  }

  let creating = $state(false);
  let library = $state<SetupLibraryState>(loadSetupLibrary());
  let skillLists = $state<SetupSkillListRecord[]>(loadSkillListLibrary());
  let activeSetup = $derived<ActiveCareerSetupSnapshot | null>(loadActiveCareerSetup(accountId));
  let pinState = $derived<PreCareerPinState>(loadPreCareerPinState(accountId));

  let baseCharacters = $state.raw<ReadonlyMap<number, CharacterData>>(new Map());
  let baseSupportCards = $state.raw<ReadonlyMap<number, SupportCardData>>(new Map());
  let baseSkills = $state.raw<ReadonlyMap<number, SkillData>>(new Map());
  let catalog = $state.raw<SetupCatalog | null>(null);
  let supportCardSkills = $state.raw<ReadonlyMap<number, number[]> | null>(null);
  let roster = $state.raw<SupportRosterEntry[]>([]);
  let accountBranchesByCharaId = $state.raw<ReadonlyMap<number, LineageBranchSummary>>(new Map());
  let copiedViewerId = $state<string | null>(null);
  let lastHighlightSignature = '';

  const armedUma = $derived(
    activeSetup?.umaId
      ? (library.umas.find((item) => item.id === activeSetup?.umaId) ?? null)
      : null
  );

  const region = $derived(
    normalizeRegion(session.livePacket?.region ?? session.liveTurn?.region ?? armedUma?.region)
  );

  const quickStart = $derived(creating || !activeSetup);
  const effectiveGoal = $derived<SetupRunGoal>(armedUma?.runGoal ?? activeSetup?.runGoal ?? 'run');
  const effectiveScenarioId = $derived<number | null>(
    armedUma?.scenarioId ?? activeSetup?.scenarioId ?? null
  );
  const effectiveCardId = $derived<number | null>(
    session.livePreCareer?.selectedCardId ?? armedUma?.cardId ?? activeSetup?.cardId ?? null
  );
  const effectiveStyle = $derived(armedUma?.style ?? activeSetup?.style ?? null);

  const effectiveDeck = $derived.by<{ name: string | null; data: SetupDeckData | null }>(() => {
    if (armedUma?.deck) {
      const resolved = resolveSlot(armedUma.deck, library.decks);
      if (resolved?.data) return { name: resolved.label, data: resolved.data };
    }
    if (activeSetup?.deckId) {
      const standalone = library.decks.find((item) => item.id === activeSetup?.deckId);
      if (standalone) return { name: standalone.name, data: standalone };
    }
    return { name: null, data: null };
  });

  const resolvedSkills = $derived(
    armedUma?.skills ? resolveSlot(armedUma.skills, skillLists) : null
  );
  const resolvedParents = $derived(
    armedUma?.parents ? resolveSlot(armedUma.parents, library.parents) : null
  );
  const resolvedSchedule = $derived(
    armedUma?.schedule ? resolveSlot(armedUma.schedule, library.schedules) : null
  );

  const local = $derived(catalog?.local);
  const characters = $derived(local?.characters.size ? local.characters : baseCharacters);
  const supportCards = $derived(local?.supportCards.size ? local.supportCards : baseSupportCards);
  const skillsCatalog = $derived(local?.skills.size ? local.skills : baseSkills);
  const localSupportHints = $derived(catalog?.supports?.supportCardHintSkills ?? null);
  const localSupportEvents = $derived(supportEventSkills(supportCardSkills, localSupportHints));
  const localSupportEffects = $derived(catalog?.supports?.supportCardEffects ?? null);
  const localSupportLevels = $derived(catalog?.supports?.supportCardLevels ?? null);

  const supportCardOptions = $derived<SupportCardPickerOption[]>(
    [...supportCards.values()].map((card) => ({
      id: String(card.id),
      title: card.cardFullName ?? card.cardName ?? card.name,
      character: card.name,
      type: supportTypeName(card.type),
      rarity: card.rarity >= 3 ? 'SSR' : card.rarity === 2 ? 'SR' : 'R',
      image: supportCardHalf(card.id)
    }))
  );

  const filledDeckCount = $derived(
    (effectiveDeck.data?.slots ?? []).filter((slot) => slot.supportCardId !== null).length
  );

  const skillData = $derived(
    resolvedSkills?.data ?? skillLists.find((item) => item.id === activeSetup?.skillsPresetId)
  );
  const sparkData = $derived(
    resolvedParents?.data ?? library.parents.find((item) => item.id === activeSetup?.parentsId)
  );

  const coverage = $derived(
    planSkillSources({
      skills: skillData,
      parents: sparkData,
      deck: effectiveDeck.data,
      pins: pinState,
      hints: localSupportHints,
      events: localSupportEvents,
      catalog: skillsCatalog
    })
  );

  const skillSummary = $derived.by(() => {
    const parts: string[] = [];
    if (skillData?.core.length) parts.push(`${skillData.core.length} ${skillTier.core}`);
    if (skillData?.bonus.length) parts.push(`${skillData.bonus.length} ${skillTier.bonus}`);
    if (skillData?.block.length) parts.push(`${skillData.block.length} ${skillTier.block}`);

    return parts.join(' / ');
  });

  const sparkSummary = $derived.by(() => {
    if (!sparkData) return '';

    const count =
      sparkData.blue.length +
      sparkData.pink.length +
      sparkData.white.length +
      (sparkData.green?.length ?? 0);
    if (!count) return '';

    return count + (count === 1 ? ' spark target' : ' spark targets');
  });

  const scheduleEntries = $derived(
    resolvedSchedule?.data?.entries ?? activeSetup?.scheduleEntries ?? []
  );
  const scheduleRaceCount = $derived(scheduleEntries.length);

  const connected = $derived(session.connectionState === 'connected');
  const liveScreen = $derived.by(() => {
    if (!connected) return '';

    switch (session.livePreCareer?.screen) {
      case 'legacy':
        return 'Choosing legacies';
      case 'support':
        return 'Choosing support cards';
      case 'chara':
        return 'Choosing a trainee';
      case 'scenario':
        return 'Choosing a scenario';
      default:
        return 'Waiting for Turn 1';
    }
  });

  const slot1MatchedInGame = $derived(
    Boolean(
      pinState.slot1?.trainedCharaId &&
      session.livePreCareer?.selectedP1TrainedCharaId === pinState.slot1.trainedCharaId
    )
  );

  const slot2MatchedInGame = $derived(
    Boolean(
      pinState.slot2 &&
      ((pinState.slot2.trainedCharaId &&
        session.livePreCareer?.selectedP2TrainedCharaId === pinState.slot2.trainedCharaId) ||
        (pinState.slot2.viewerId &&
          session.livePreCareer?.selectedP2ViewerId === pinState.slot2.viewerId))
    )
  );

  const pinnedCount = $derived(Number(Boolean(pinState.slot1)) + Number(Boolean(pinState.slot2)));
  const hasPinnedSlot = $derived(pinnedCount > 0);
  const racePreview = $derived(
    scheduleEntries.map((entry) => entry.name || `Race ${entry.program_id}`).join(', ')
  );

  const statTargetsSummary = $derived.by(() => {
    const stats = armedUma?.statTargets ?? activeSetup?.statTargets;
    if (!stats) return '';

    return [
      stats.min_speed,
      stats.min_stamina,
      stats.min_power,
      stats.min_guts,
      stats.min_wiz
    ].join(' / ');
  });

  const traineeSummary = $derived(
    [
      effectiveCardId ? characterName(effectiveCardId) : '',
      effectiveStyle ? careerStyleLabel(effectiveStyle) : ''
    ]
      .filter(Boolean)
      .join(' / ')
  );

  const goalSummary = $derived(
    [
      effectiveGoal === 'loop' ? 'Parent loop' : 'Ace run',
      effectiveScenarioId
        ? (scenarioLabel(effectiveScenarioId) ?? `Scenario ${effectiveScenarioId}`)
        : 'Any scenario'
    ].join(' / ')
  );

  const toolsMenuItems = $derived<MenuItem[]>([
    { id: 'demo-turn', label: 'Demo: Mid-Career', icon: 'play' },
    { id: 'demo-pre-race', label: 'Demo: Pre-Race Sim', icon: 'race' },
    { id: 'demo-finish', label: 'Demo: Career Finish', icon: 'trophy' },
    { id: 'demo-sparks', label: 'Demo: Spark Reroll', icon: 'star' },
    ...(connected
      ? [{ id: 'snapshot', label: 'Request snapshot', icon: 'refresh' as const, separator: true }]
      : [])
  ]);

  function isRawFactorFallback(name: string | null | undefined): boolean {
    return Boolean(name && /^Factor\s+\d+$/i.test(name.trim()));
  }

  function shortSparkName(name: string): string {
    return name
      .replace(/^Speed$/i, 'Spd')
      .replace(/^Stamina$/i, 'Stam')
      .replace(/^Power$/i, 'Pow')
      .replace(/^Front Runner$/i, 'Front')
      .replace(/^Pace Chaser$/i, 'Pace')
      .replace(/^Late Surger$/i, 'Late')
      .replace(/^End Closer$/i, 'End')
      .replace(/^Medium$/i, 'Med');
  }

  function parseSparkLabel(label: string | null | undefined): ParsedSparkChip | null {
    if (!label) return null;
    const match = /^(\d+)\s*[★*]\s*(.+)$/.exec(label.trim());
    if (!match) return null;
    const stars = Number(match[1]);
    const name = match[2]?.trim();
    if (!Number.isFinite(stars) || stars <= 0 || !name || isRawFactorFallback(name)) return null;
    return { stars, name: shortSparkName(name) };
  }

  function characterName(cardId: number): string {
    return characters.get(cardId)?.name ?? `Trainee ${cardId}`;
  }

  function supportCardName(supportCardId: number): string {
    const card = supportCards.get(supportCardId);
    return card?.cardFullName ?? card?.cardName ?? card?.name ?? `Support ${supportCardId}`;
  }

  function hydratePinSlot(slot: PreCareerPinSlot | null): PreCareerPinSlot | null {
    if (!slot) return null;
    const liveBranch = slot.trainedCharaId
      ? accountBranchesByCharaId.get(slot.trainedCharaId)
      : null;

    const blue: ParsedSparkChip | null =
      slot.ownBlueName && slot.ownBlueStars && !isRawFactorFallback(slot.ownBlueName)
        ? { name: shortSparkName(slot.ownBlueName), stars: slot.ownBlueStars }
        : (parseSparkLabel(slot.ownBlueLabel) ??
          (liveBranch?.self.ownBlue
            ? {
                name: shortSparkName(liveBranch.self.ownBlue.name),
                stars: liveBranch.self.ownBlue.stars
              }
            : null));

    const pink: ParsedSparkChip | null =
      slot.ownPinkName && slot.ownPinkStars && !isRawFactorFallback(slot.ownPinkName)
        ? { name: shortSparkName(slot.ownPinkName), stars: slot.ownPinkStars }
        : (parseSparkLabel(slot.ownPinkLabel) ??
          (liveBranch?.self.ownPink
            ? {
                name: shortSparkName(liveBranch.self.ownPink.name),
                stars: liveBranch.self.ownPink.stars
              }
            : null));

    const whiteCount =
      typeof slot.ownWhiteCount === 'number'
        ? slot.ownWhiteCount
        : (liveBranch?.self.whiteCount ?? null);

    return {
      ...slot,
      ownBlueName: blue?.name,
      ownBlueStars: blue?.stars,
      ownPinkName: pink?.name,
      ownPinkStars: pink?.stars,
      ownGreenFactorIds:
        slot.ownGreenFactorIds ??
        (liveBranch ? [...liveBranch.ownGreenByFactor.keys()] : undefined),
      ancestorWhiteFactorIds:
        slot.ancestorWhiteFactorIds ??
        (liveBranch ? [...liveBranch.whiteByFactor.keys()] : undefined),
      ownWhiteCount: whiteCount
    };
  }

  const hydratedPins = $derived([
    {
      tag: 'P1' as const,
      view: hydratePinSlot(pinState.slot1),
      matched: slot1MatchedInGame
    },
    {
      tag: 'P2' as const,
      view: hydratePinSlot(pinState.slot2),
      matched: slot2MatchedInGame
    }
  ]);

  const pinnedMatches = $derived.by(() => {
    if (!hasPinnedSlot) return '';
    const explicit = sparkData?.white ?? [];
    const fromSkills = suggestWhiteSparks({
      skillIds: skillData ? [...skillData.core, ...skillData.bonus] : [],
      factors: factorOptions(),
      skills: skillsCatalog,
      selected: explicit
    });

    return pinnedSparkMatches(
      hydratedPins.map((entry) => entry.view),
      {
        white: [...explicit, ...fromSkills.map((item) => item.id)],
        green: sparkData?.green
      }
    );
  });

  function useNewCareer(plan: SetupUmaRecord): void {
    library = { ...library, umas: [plan, ...library.umas] };
    saveSetupLibrary(library);
    activeSetup = armUmaSetupForCareerHelper({
      accountId,
      uma: plan,
      decks: library.decks,
      skillLists,
      parents: library.parents,
      schedules: library.schedules
    });
    creating = false;
  }

  function toggleHighlight(): void {
    const next: PreCareerPinState = {
      ...pinState,
      highlightEnabled: !pinState.highlightEnabled,
      updatedAt: new Date().toISOString()
    };
    pinState = next;
    savePreCareerPinState(next, accountId);
  }

  function clearPins(): void {
    const next: PreCareerPinState = {
      ...pinState,
      slot1: null,
      slot2: null,
      updatedAt: new Date().toISOString()
    };
    pinState = next;
    savePreCareerPinState(next, accountId);
  }

  async function handleCopyViewerId(viewerId: string): Promise<void> {
    const ok = await copyText(viewerId);
    if (!ok) return;
    copiedViewerId = viewerId;
    setTimeout(() => {
      if (copiedViewerId === viewerId) copiedViewerId = null;
    }, 1800);
  }

  function handleToolsSelect(id: string): void {
    if (id === 'demo-turn') onLaunchDemo('turn');
    else if (id === 'demo-pre-race') onLaunchDemo('pre-race');
    else if (id === 'demo-finish') onLaunchDemo('finish');
    else if (id === 'demo-sparks') onLaunchDemo('sparks');
    else if (id === 'snapshot') session.requestSnapshot();
  }

  $effect(() => {
    if (session.connectionState !== 'connected') {
      lastHighlightSignature = '';
      return;
    }
    const toTarget = (slot: PreCareerPinSlot | null) =>
      slot
        ? {
            trainedCharaId: slot.trainedCharaId,
            viewerId: slot.viewerId,
            cardId: slot.cardId,
            label: slot.label,
            isFriend: slot.isFriend
          }
        : null;
    const payload = {
      active: Boolean(pinState.highlightEnabled && (pinState.slot1 || pinState.slot2)),
      slot1: toTarget(pinState.slot1),
      slot2: toTarget(pinState.slot2)
    };
    const sig = JSON.stringify(payload);
    if (sig === lastHighlightSignature) return;
    lastHighlightSignature = sig;
    session.sendPreCareerHighlight(payload);
  });

  $effect(() => {
    let cancelled = false;
    catalog = null;
    void loadSetupCatalog(session.companionHttpOrigin, region).then((loaded) => {
      if (!cancelled) catalog = loaded;
    });

    return () => {
      cancelled = true;
    };
  });

  $effect(() => {
    const target = accountId;
    const rosterRegion = region;
    if (!target) {
      roster = [];
      return;
    }
    let cancelled = false;
    void companionRepository
      .getSupportRoster(target, rosterRegion)
      .then((entries) => {
        if (!cancelled) roster = entries;
      })
      .catch(() => {
        if (!cancelled) roster = [];
      });
    return () => {
      cancelled = true;
    };
  });

  $effect(() => {
    const target = accountId;
    const needsHydration = [pinState.slot1, pinState.slot2].some(
      (slot) => slot?.trainedCharaId && typeof slot.ownWhiteCount !== 'number'
    );
    if (!target || !needsHydration) return;
    let cancelled = false;
    void Promise.all([loadFactors().catch(() => undefined), profileRepository.load(target, false)])
      .then(([, result]) => {
        if (cancelled) return;
        const map = new Map<number, LineageBranchSummary>();
        for (const vet of result.veterans ?? []) {
          const parent = accountParent(vet, target);
          const branch = summarizeParentBranch(parent);
          if (branch?.trainedCharaId) {
            map.set(branch.trainedCharaId, branch);
          }
        }
        accountBranchesByCharaId = map;
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  });

  onMount(() => {
    let active = true;
    const stopFactors = watchFactors();
    const syncLibrary = () => {
      library = loadSetupLibrary();
      activeSetup = loadActiveCareerSetup(accountId);
    };
    const syncSkills = () => {
      skillLists = loadSkillListLibrary();
    };
    const syncPins = () => {
      pinState = loadPreCareerPinState(accountId);
    };
    window.addEventListener(SETUP_LIBRARY_UPDATED_EVENT, syncLibrary);
    window.addEventListener(ACTIVE_CAREER_SETUP_UPDATED_EVENT, syncLibrary);
    window.addEventListener(USER_SPARK_PRESETS_UPDATED_EVENT, syncSkills);
    window.addEventListener(PRE_CAREER_PIN_UPDATED_EVENT, syncPins);

    void loadCharacters()
      .then((loaded) => {
        if (active) baseCharacters = loaded;
      })
      .catch(() => undefined);
    void loadSupportCardSkills()
      .then((loaded) => {
        if (active) supportCardSkills = loaded;
      })
      .catch(() => undefined);
    void loadSupportCards()
      .then((loaded) => {
        if (active) {
          baseSupportCards = new Map(loaded.map((card) => [Number(card.id), card]));
        }
      })
      .catch(() => undefined);
    void loadSkills()
      .then((loaded) => {
        if (active) baseSkills = loaded;
      })
      .catch(() => undefined);

    return () => {
      active = false;
      stopFactors();
      window.removeEventListener(SETUP_LIBRARY_UPDATED_EVENT, syncLibrary);
      window.removeEventListener(ACTIVE_CAREER_SETUP_UPDATED_EVENT, syncLibrary);
      window.removeEventListener(USER_SPARK_PRESETS_UPDATED_EVENT, syncSkills);
      window.removeEventListener(PRE_CAREER_PIN_UPDATED_EVENT, syncPins);
    };
  });
</script>

{#snippet planLink(link: PlanLink)}
  <div class="plan-row">
    <Icon
      name={link.icon}
      size={19}
    />
    <div class="selection">
      <strong>{link.label}</strong>
      <span title={link.summary}>{link.summary}</span>
      {#if link.detail}
        <small title={link.detail}>{link.detail}</small>
      {/if}
    </div>
    {#if onOpenCareerSetup}
      <Button
        variant="ghost"
        size="sm"
        ariaLabel={`Edit ${link.label}`}
        onclick={() => onOpenCareerSetup(link.step)}
      >
        <Icon
          name="arrow-right"
          size={16}
        />
      </Button>
    {/if}
  </div>
{/snippet}

<section
  class="pre-career"
  aria-label="Pre-Career preparation"
>
  <header>
    <h2>{quickStart ? 'New career' : 'Career Helper'}</h2>
    {#if onOpenCareerSetup}
      <Button
        size="sm"
        variant="secondary"
        icon="folder-open"
        onclick={() => onOpenCareerSetup()}
      >
        Library
      </Button>
    {/if}
    <Menu
      label="Demo"
      ariaLabel="Demo and connection tools"
      menuLabel="Career Helper tools"
      items={toolsMenuItems}
      onselect={handleToolsSelect}
    />
  </header>
  {#if session.liveIdleTraining}
    <IdleTrainingCard
      training={session.liveIdleTraining}
      {characters}
    />
  {/if}
  {#if quickStart}
    <CareerStart
      hideTitle
      {region}
      {scenarios}
      {library}
      {pinState}
      {supportCardName}
      {localSupportHints}
      {localSupportEvents}
      lists={skillLists}
      catalog={skillsCatalog}
      liveCardId={session.livePreCareer?.selectedCardId}
      liveScenarioId={session.liveTurn?.scenario_id}
      onCancel={creating ? () => (creating = false) : undefined}
      onCustomize={onOpenCareerSetup ? (plan, step) => onOpenCareerSetup?.(step, plan) : undefined}
      onUse={useNewCareer}
    />
  {:else}
    <div class="plan">
      <div class="plan-heading">
        <h2 title={activeSetup?.name}>{activeSetup?.name || 'Run plan'}</h2>
        <Button
          variant="ghost"
          size="sm"
          icon="add"
          onclick={() => (creating = true)}
        >
          New
        </Button>
      </div>
      <div class="identity">
        {#if effectiveCardId}
          <Artwork
            src={umaPortrait(effectiveCardId)}
            alt=""
            size="md"
            shape="circle"
          />
        {:else if effectiveScenarioId}
          <img
            src={scenarioLogo(effectiveScenarioId)}
            alt=""
            width="62"
            height="48"
          />
        {:else}
          <Icon
            name={effectiveGoal === 'loop' ? 'lineage' : 'trophy'}
            size={26}
          />
        {/if}
        <div class="selection">
          <h3 title={traineeSummary}>{traineeSummary || 'Any trainee'}</h3>
          <span title={goalSummary}>{goalSummary}{armedUma?.region === 'jp' ? ' / JP' : ''}</span>
          {#if statTargetsSummary}
            <small title={statTargetsSummary}>{statTargetsSummary}</small>
          {/if}
        </div>
        {#if onOpenCareerSetup}
          <Button
            variant="primary"
            size="sm"
            icon="tune"
            onclick={() => onOpenCareerSetup('goal')}
          >
            Edit plan
          </Button>
        {/if}
      </div>
      {#if coverage.totalCount}
        <SkillSources
          {coverage}
          catalog={skillsCatalog}
          {supportCardName}
          onNavigate={onOpenCareerSetup}
        />
      {/if}
      <div class="links">
        {@render planLink({
          step: 'targets',
          label: 'Skills',
          icon: 'star',
          summary: skillSummary || 'Choose a skill list',
          detail: resolvedSkills?.label || activeSetup?.skillsLabel || ''
        })}
        {@render planLink({
          step: 'legacies',
          label: 'Parents',
          icon: 'lineage',
          summary: hasPinnedSlot ? `${pinnedCount}/2 selected` : 'Pick parents',
          detail: sparkSummary
        })}
        {@render planLink({
          step: 'deck',
          label: 'Support deck',
          icon: 'cards',
          summary: filledDeckCount ? `${filledDeckCount}/6 cards` : 'Choose cards',
          detail: armedUma?.deck?.mode === 'linked' ? (effectiveDeck.name ?? '') : ''
        })}
        {@render planLink({
          step: 'schedule',
          label: 'Schedule',
          icon: 'calendar',
          summary: scheduleRaceCount
            ? `${scheduleRaceCount} ${scheduleRaceCount === 1 ? 'race' : 'races'}`
            : 'Plan races',
          detail: racePreview
        })}
      </div>
      {#if skillData?.core.length}
        <div class="core">
          <SkillPreview
            label={`${skillTier.core} skills`}
            ids={skillData.core}
            catalog={skillsCatalog}
          />
        </div>
      {/if}
    </div>
  {/if}
  {#if hasPinnedSlot && !creating}
    <section class="live-plan">
      <header class="parent-heading">
        <div>
          <h3>Selected parents</h3>
          {#if pinnedMatches}
            <span>{pinnedMatches}</span>
          {/if}
        </div>
        {#if onOpenCareerSetup}
          <Button
            variant="ghost"
            size="sm"
            icon="lineage"
            onclick={() => onOpenCareerSetup?.('legacies')}
          >
            Review
          </Button>
        {/if}
      </header>
      <div class="parents">
        {#each hydratedPins as entry (entry.tag)}
          {#if entry.view}
            {@const slot = entry.view}
            {@const viewerId = slot.viewerId}
            <div class="parent">
              <ParentSummary
                member={slot}
                targets={sparkData}
                label={entry.tag + ' / ' + slot.label}
                matched={entry.matched}
                note={slot.trainerName}
              />
              {#if viewerId}
                <Button
                  variant="ghost"
                  size="sm"
                  onclick={() => handleCopyViewerId(viewerId)}
                >
                  {copiedViewerId === viewerId ? 'Copied' : 'Copy ID'}
                </Button>
              {/if}
            </div>
          {:else if onOpenCareerSetup}
            <Button
              variant="ghost"
              size="sm"
              onclick={() => onOpenCareerSetup('legacies')}
            >
              Pick {entry.tag} parent
            </Button>
          {/if}
        {/each}
      </div>
      <div class="pin-actions">
        <Button
          variant="secondary"
          size="sm"
          icon={pinState.highlightEnabled ? 'eye' : 'eye-off'}
          disabled={!connected}
          ariaPressed={pinState.highlightEnabled}
          title={connected ? 'Highlight parents in game' : 'Connect to highlight parents in game'}
          onclick={toggleHighlight}
        >
          {pinState.highlightEnabled ? 'Highlight on' : 'Highlight off'}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onclick={clearPins}
        >
          Clear parents
        </Button>
      </div>
    </section>
  {/if}
  {#if filledDeckCount && !quickStart}
    <section class="live-plan">
      <h3>Support deck</h3>
      <PreCareerDeckCheck
        deckData={effectiveDeck.data}
        supportCards={supportCardOptions}
        {roster}
        supportCardEffects={localSupportEffects}
        supportCardLevels={localSupportLevels}
        {supportCardName}
        liveSupportCardIds={session.livePreCareer?.selectedSupportCardIds ?? []}
        onEditSetup={onOpenCareerSetup ? () => onOpenCareerSetup('deck') : undefined}
      />
    </section>
  {/if}
  {#if armedUma?.note && !quickStart}
    <p class="run-note">
      <strong>Run note</strong>
      {armedUma.note}
    </p>
  {/if}
  <div class="connection">
    {#if connected}
      <Icon
        name="gamepad"
        size={17}
      />
      <span role="status">{liveScreen}</span>
    {:else}
      <span>Connect the desktop app for live turns.</span>
      {#if onOpenSettings}
        <Button
          size="sm"
          variant="ghost"
          onclick={onOpenSettings}
        >
          Open Settings
        </Button>
      {/if}
    {/if}
  </div>
</section>

<style>
  @import './pre-career.css';
</style>

// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { compile, preprocess } from 'svelte/compiler';
import { describe, expect, it } from 'vitest';

const COMPANION_COMPONENTS = [
  'src/pages/companion/CompanionPage.svelte',
  'src/pages/companion/CompanionChromeHeader.svelte',
  'src/pages/companion/CompanionShellHost.svelte',
  'src/pages/companion/CompanionBridgePanel.svelte',
  'src/pages/companion/CompanionSessionsPanel.svelte',
  'src/pages/companion/CompanionSyncPanel.svelte',
  'src/pages/companion/connection/TrainerLinks.svelte',
  'src/pages/companion/connection/UmapyonNotice.svelte',
  'src/pages/companion/CompanionRunsPanel.svelte',
  'src/pages/companion/races/CompanionRacesPanel.svelte',
  'src/pages/companion/races/CompanionLiveRaceWatch.svelte',
  'src/pages/companion/races/CompanionRaceViewer.svelte',
  'src/pages/companion/CompanionIntegrationsBar.svelte',
  'src/pages/companion/career/CareerHelperPanel.svelte',
  'src/pages/companion/career/panel/CareerDemoBar.svelte',
  'src/pages/companion/career/panel/CareerPaceIntel.svelte',
  'src/pages/companion/career/panel/CareerSparkTargets.svelte',
  'src/pages/companion/career/panel/CareerSparkReadiness.svelte',
  'src/pages/companion/career/panel/CareerTurnFooter.svelte',
  'src/pages/companion/career/panel/CareerActiveSetupStrip.svelte',
  'src/pages/companion/career/PreCareerPrepPanel.svelte',
  'src/pages/companion/career/PreCareerParentPicker.svelte',
  'src/pages/companion/career/parents/ParentSlots.svelte',
  'src/pages/companion/career/parents/ParentSummary.svelte',
  'src/pages/companion/career/parents/ParentResults.svelte',
  'src/pages/companion/career/parents/ParentDetails.svelte',
  'src/pages/companion/career/PreCareerDeckCheck.svelte',
  'src/pages/companion/career/setup/CareerSetupShell.svelte',
  'src/pages/companion/career/setup/RunPriorities.svelte',
  'src/pages/companion/career/setup/SetupScenarioStep.svelte',
  'src/pages/companion/career/setup/SetupTraineeStep.svelte',
  'src/pages/companion/career/setup/SetupTraineeField.svelte',
  'src/pages/companion/career/setup/SetupDeckEditor.svelte',
  'src/pages/companion/career/setup/coverage/DeckSuggestions.svelte',
  'src/pages/companion/career/setup/SetupSkillsEditor.svelte',
  'src/pages/companion/career/setup/SetupSparkTargetsEditor.svelte',
  'src/pages/companion/career/setup/schedule/CareerRaceRow.svelte',
  'src/pages/companion/career/setup/schedule/SetupSchedulesEditor.svelte',
  'src/components/game/EnergyBar.svelte',
  'src/components/game/MoodBadge.svelte',
  'src/components/game/BondMeter.svelte',
  'src/components/game/CareerTurnHeader.svelte',
  'src/components/game/FacilityTrainingTable.svelte',
  'src/components/game/TrainingPartnerRow.svelte',
  'src/pages/companion/career/display/HudNumberEditor.svelte',
  'src/pages/companion/career/display/BlockInspector.svelte',
  'src/pages/companion/career/display/BlockContentEditor.svelte',
  'src/pages/companion/career/display/HudPalette.svelte',
  'src/pages/companion/career/display/HudSidebar.svelte',
  'src/pages/companion/career/display/PaletteCard.svelte',
  'src/pages/companion/career/display/TrainingPanelGrid.svelte',
  'src/components/game/CareerDeckBar.svelte',
  'src/components/game/CareerSpPlannerCard.svelte',
  'src/components/game/CareerEventCard.svelte',
  'src/components/game/CareerSparkRerollCard.svelte',
  'src/components/game/SparkRollTable.svelte',
  'src/components/game/CareerTimelineStrip.svelte',
  'src/components/game/ScheduleCountdown.svelte',
  'src/components/game/ScenarioAtlasIcon.svelte',
  'src/components/game/ScenarioTrackerPanel.svelte'
];

describe('CompanionPage and static career components client compilation', () => {
  it('binds bridge activation to onMount and stops cleanly on unmount', () => {
    const source = readFileSync(path.resolve('src/pages/companion/CompanionPage.svelte'), 'utf8');
    expect(source).toContain('onMount(');
    expect(source).toContain('session.activate(');
    expect(source).toContain('session.stop()');
  });

  it('wires gmActionShards, turnKey, and lazy Skill Explorer integration in CareerHelperPanel', () => {
    const source = readFileSync(
      path.resolve('src/pages/companion/career/CareerHelperPanel.svelte'),
      'utf8'
    );
    expect(source).toContain('turnKey={career.turn}');
    expect(source).toContain('gmActionShards={');
    expect(source).toContain('loadCareerExplorerPoints(');
    expect(source).toContain('explorerPointsBySkillId');
    expect(source).toContain('sortBy={effectiveSpSort}');
    expect(source).toMatch(/buildPreviewSpPlan\(\{[^}]*?explorerPointsBySkillId/);
  });

  for (const relativePath of COMPANION_COMPONENTS) {
    it(
      `compiles ${relativePath} for browser DOM with zero warnings`,
      { timeout: 15000 },
      async () => {
        const filename = path.resolve(relativePath);
        const source = readFileSync(filename, 'utf8');
        const preprocessed = await preprocess(source, vitePreprocess(), { filename });
        const compiled = compile(preprocessed.code, { filename, generate: 'client' });
        expect(compiled.warnings).toEqual([]);
      }
    );
  }
});

describe('Companion R2 navigation, route, and label renames', () => {
  it('defines Setup at /companion/setup and Settings at /companion/settings in CompanionChromeHeader', () => {
    const headerSource = readFileSync(
      path.resolve('src/pages/companion/CompanionChromeHeader.svelte'),
      'utf8'
    );
    expect(headerSource).toContain(
      "export type CompanionTab = 'settings' | 'career' | 'setup' | 'races' | 'runs' | 'sync';"
    );
    expect(headerSource).toContain(
      "{ id: 'career', label: 'Career Helper', href: '/companion/career' }"
    );
    expect(headerSource).toContain("{ id: 'setup', label: 'Setup', href: '/companion/setup' }");
    expect(headerSource).toContain(
      "{ id: 'settings', label: 'Settings', href: '/companion/settings' }"
    );
    expect(headerSource).toContain("{ id: 'races', label: 'Races', href: '/companion/races' }");
    expect(headerSource).toContain("{ id: 'runs', label: 'Runs', href: '/companion/runs' }");
    expect(headerSource).toContain("{ id: 'sync', label: 'Sync', href: '/companion/sync' }");
    expect(headerSource).not.toContain("label: 'Planner'");
    expect(headerSource).not.toContain('/companion/planner');
  });

  it('maps /companion/setup, /companion/planner, /companion/settings, and ?setup=1 with matching titles in CompanionPage', () => {
    const pageSource = readFileSync(
      path.resolve('src/pages/companion/CompanionPage.svelte'),
      'utf8'
    );
    expect(pageSource).toContain(
      "if (params.get('setup') === '1') return { tab: 'settings', explicit: true };"
    );
    expect(pageSource).toContain(
      "if (pathname === '/companion/setup') return { tab: 'setup', explicit: true };"
    );
    expect(pageSource).toContain(
      "if (pathname === '/companion/planner') return { tab: 'setup', explicit: true };"
    );
    expect(pageSource).toContain(
      "if (pathname === '/companion/settings') return { tab: 'settings', explicit: true };"
    );
    expect(pageSource).toContain(
      "if (pathname === '/companion/races') return { tab: 'races', explicit: true };"
    );
    expect(pageSource).toContain("return 'Career Helper - Companion - uma.moe';");
    expect(pageSource).toContain("return 'Setup - Companion - uma.moe';");
    expect(pageSource).toContain("return 'Settings - Companion - uma.moe';");
    expect(pageSource).toContain("return 'Races - Companion - uma.moe';");
    expect(pageSource).toContain("return 'Runs - Companion - uma.moe';");
    expect(pageSource).toContain("return 'Sync - Companion - uma.moe';");
    expect(pageSource).toContain("onOpenSettings={() => selectTab('settings')}");
    expect(pageSource).toContain("onOpenSetup={() => selectTab('settings')}");
  });

  it('uses Open Settings and /companion/settings links across Companion panels', () => {
    const runsSource = readFileSync(
      path.resolve('src/pages/companion/CompanionRunsPanel.svelte'),
      'utf8'
    );
    const syncSource = readFileSync(
      path.resolve('src/pages/companion/CompanionSyncPanel.svelte'),
      'utf8'
    );
    const bridgeSource = readFileSync(
      path.resolve('src/pages/companion/CompanionBridgePanel.svelte'),
      'utf8'
    );
    const plannerSource = readFileSync(
      path.resolve('src/pages/companion/career/CareerPlannerPanel.svelte'),
      'utf8'
    );
    const preCareerSource = readFileSync(
      path.resolve('src/pages/companion/career/PreCareerPrepPanel.svelte'),
      'utf8'
    );

    expect(runsSource).toContain('onOpenSettings?: () => void');
    expect(runsSource).toContain('Open Settings');
    expect(runsSource).not.toContain('Open Setup');

    expect(syncSource).toContain('onOpenSettings?: () => void');
    expect(syncSource).toContain('Open Settings');
    expect(syncSource).not.toContain('Open Setup');

    expect(bridgeSource).toContain('Companion Settings');
    expect(bridgeSource).toContain('/login?returnTo=/companion/settings');

    expect(plannerSource).toContain('/login?returnTo=/companion/setup');
    expect(plannerSource).toContain('Open Settings');
    expect(plannerSource).not.toContain('Open Setup');

    expect(preCareerSource).toContain('Open Settings');
  });

  it('updates shared plan and race schedule pages to link to /companion/setup with Setup labels', () => {
    const sharedPlanSource = readFileSync(
      path.resolve('src/pages/companion/career/SharedCareerPlanPage.svelte'),
      'utf8'
    );
    const sharedScheduleSource = readFileSync(
      path.resolve('src/pages/companion/career/SharedRaceSchedulePage.svelte'),
      'utf8'
    );

    for (const source of [sharedPlanSource, sharedScheduleSource]) {
      expect(source).toContain('href="/companion/setup"');
      expect(source).toContain('Open Career Setup');
      expect(source).toContain('Open Setup');
      expect(source).not.toContain('/companion/planner');
      expect(source).not.toContain('Open Career Planner');
      expect(source).not.toContain('Open Planner');
    }
  });

  it('keeps /companion/setup, /companion/settings, and /companion/planner in SAFE_RETURN_PATHS and defaults LoginPage to /companion/setup', () => {
    const authSource = readFileSync(path.resolve('src/services/auth/auth-login.ts'), 'utf8');
    const loginSource = readFileSync(path.resolve('src/pages/auth/LoginPage.svelte'), 'utf8');

    expect(authSource).toContain("'/companion/setup'");
    expect(authSource).toContain("'/companion/settings'");
    expect(authSource).toContain("'/companion/races'");
    expect(authSource).toContain("'/companion/planner'");
    expect(loginSource).toContain("'/companion/setup'");
    expect(loginSource).not.toContain("'/companion/planner'");
  });
});

describe('Companion Document PiP and capability gating integration', () => {
  it('gates OS-level menu items and renders Float on top control in CompanionChromeHeader', () => {
    const headerSource = readFileSync(
      path.resolve('src/pages/companion/CompanionChromeHeader.svelte'),
      'utf8'
    );
    expect(headerSource).toContain('desktopStatus?.capabilities.careerSlot ?? true');
    expect(headerSource).toContain('desktopStatus?.capabilities.gameDisplay ?? true');
    expect(headerSource).toContain('desktopStatus?.capabilities.alwaysOnTop ?? true');
    expect(headerSource).toContain('showFloatControl');
    expect(headerSource).toContain('onFloat');
    expect(headerSource).toContain('<span class="companion-float-label">Float on top</span>');
  });

  it('filters career-slot layout in CompanionBridgePanel when careerSlot capability is false', () => {
    const panelSource = readFileSync(
      path.resolve('src/pages/companion/CompanionBridgePanel.svelte'),
      'utf8'
    );
    expect(panelSource).toContain('desktop?.capabilities.careerSlot === false');
    expect(panelSource).toContain("'career-slot'");
  });

  it('coordinates Document PiP lifecycle, ?pip=1 suppression, and floating state in CompanionPage', () => {
    const pageSource = readFileSync(
      path.resolve('src/pages/companion/CompanionPage.svelte'),
      'utf8'
    );
    expect(pageSource).toContain('isCompanionPipMode');
    expect(pageSource).toContain('isDocumentPipSupported');
    expect(pageSource).toMatch(
      /!isPipWindow &&\s+!isUmapyonWebview\(\) &&\s+isDocumentPipSupported\(\)/
    );
    expect(pageSource).toContain('pipOpening');
    expect(pageSource).toContain('pipFloating');
    expect(pageSource).toContain('session.pause()');
    expect(pageSource).toContain('session.resume()');
    expect(pageSource).toContain('session.stop()');
    expect(pageSource).toContain("'pagehide'");
    expect(pageSource).toContain('Companion is floating');
    expect(pageSource).toContain('Return here');
  });

  it('routes /companion/races manually without fixed-stage constraint or live-race auto-switching', () => {
    const pageSource = readFileSync(
      path.resolve('src/pages/companion/CompanionPage.svelte'),
      'utf8'
    );
    expect(pageSource).toContain(
      "if (pathname === '/companion/races') return { tab: 'races', explicit: true };"
    );
    expect(pageSource).toContain("return 'Races - Companion - uma.moe';");
    expect(pageSource).toContain(
      'style:zoom={fitViewportHeight ? stageScale * editZoom : undefined}'
    );
    expect(pageSource).not.toMatch(/activeTab\s*=\s*'races'/);
    expect(pageSource).toContain('<CompanionRacesPanel');
  });
});

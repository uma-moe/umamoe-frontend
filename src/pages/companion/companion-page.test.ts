// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { compile, preprocess } from 'svelte/compiler';
import { describe, expect, it } from 'vitest';

const COMPANION_COMPONENTS = [
  'src/pages/companion/CompanionPage.svelte',
  'src/pages/companion/CompanionBridgePanel.svelte',
  'src/pages/companion/CompanionSessionsPanel.svelte',
  'src/pages/companion/CompanionSyncPanel.svelte',
  'src/pages/companion/CompanionRunsPanel.svelte',
  'src/pages/companion/CompanionIntegrationsBar.svelte',
  'src/pages/companion/career/CareerHelperPanel.svelte',
  'src/components/game/EnergyBar.svelte',
  'src/components/game/MoodBadge.svelte',
  'src/components/game/BondMeter.svelte',
  'src/components/game/CareerTurnHeader.svelte',
  'src/components/game/FacilityTrainingTable.svelte',
  'src/components/game/CareerDeckBar.svelte',
  'src/components/game/CareerSpPlannerCard.svelte',
  'src/components/game/CareerEventCard.svelte',
  'src/components/game/CareerSparkRerollCard.svelte',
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

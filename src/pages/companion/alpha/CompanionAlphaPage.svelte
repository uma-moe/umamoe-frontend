<script lang="ts">
  import { onMount } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import Card from '@/components/cards/Card.svelte';
  import TrainingPreview from './TrainingPreview.svelte';
  import AppPage from '@/layouts/AppPage.svelte';
  import { DISCORD_SUPPORT_URL } from '@/services/site/site-links';
  import CompanionShellHost from '../CompanionShellHost.svelte';
  import {
    applyCompanionRailSide,
    clearCompanionRailSide,
    readStoredCompanionRailSide
  } from '../companion-rail-sync';

  onMount(() => {
    applyCompanionRailSide(readStoredCompanionRailSide() ?? 'right', false);

    return () => {
      if (!readStoredCompanionRailSide()) clearCompanionRailSide();
    };
  });
</script>

<svelte:head>
  <title>Companion alpha - uma.moe</title>
</svelte:head>

<CompanionShellHost connect={false} />

<AppPage
  routeId="companion"
  title="Companion"
  badge="Alpha"
  description="Compare training gains, check hints and plan races beside the game."
  adsEnabled={false}
>
  <div class="alpha-guide">
    <Card><TrainingPreview /></Card>
    <Card>
      <section class="installation">
        <h2>Play with live data</h2>
        <p><strong>Windows 10 or 11 (64-bit), Global Steam only.</strong></p>
        <p>
          Umapyon is an unsigned desktop app. It starts with Windows and installs a plugin in the
          game folder to read game data.
        </p>
        <ol>
          <li>Close the game. Extract the ZIP from your invitation and run umapyon.exe.</li>
          <li>
            Right-click Umapyon in the Windows tray. Select <strong>Beta</strong>
            under Branch.
          </li>
          <li>
            Open Companion Settings on this PC. Select <strong>Detect Companion</strong>
            if Umapyon stays offline.
          </li>
          <li>Start the game and open Career Helper.</li>
        </ol>
        <nav aria-label="Live career">
          <Button
            size="sm"
            variant="secondary"
            href="/companion/settings"
            ariaLabel="Companion Settings"
          >
            <span class="settings-prefix">Companion</span>
            Settings
          </Button>
          <Button
            size="sm"
            variant="secondary"
            href="/companion/career"
          >
            Career Helper
          </Button>
        </nav>
      </section>
    </Card>

    <section>
      <h2>Set up your HUD</h2>
      <p>
        Open <a href="/companion/setup">Setup</a>
        to choose your trainee, support deck and races.
      </p>
      <dl>
        <div>
          <dt>Edit layout</dt>
          <dd>
            Drag a block to move it or an edge to resize it. Click a block to change what it shows
            and how it looks.
          </dd>
        </div>
        <div>
          <dt>Widgets</dt>
          <dd>
            Drag stats, trainings, support cards and more from the sidebar onto the HUD. Hidden
            panels are in the same list.
          </dd>
        </div>
        <div>
          <dt>Layouts and Look</dt>
          <dd>Save several layouts, share one as a code and choose the colors.</dd>
        </div>
        <div>
          <dt>Appearance</dt>
          <dd>Adjust text size and weight. In Umapyon, window opacity also affects text.</dd>
        </div>
        <div>
          <dt>Done</dt>
          <dd>Save this layout in your browser. Wide and tall windows keep separate layouts.</dd>
        </div>
      </dl>
    </section>
    <section>
      <h2>Desktop data and privacy</h2>
      <p>Change local storage and Discord preferences in the Umapyon tray menu.</p>
      <dl>
        <div>
          <dt>Saved data</dt>
          <dd>Umapyon saves your runs in Documents\uma-moe by default.</dd>
        </div>
        <div>
          <dt>Discord</dt>
          <dd>Game activity is shared on Discord by default.</dd>
        </div>
        <div>
          <dt>Uploads</dt>
          <dd>
            With an existing upload key, Umapyon can sync game data while your browser is closed.
          </dd>
        </div>
        <div>
          <dt>Uninstall</dt>
          <dd>
            Close the game and choose <strong>Uninstall</strong>
            in the tray. Your saved data stays on this PC.
          </dd>
        </div>
      </dl>
    </section>
    <footer>
      <p>
        Use <strong>Feedback</strong>
        in the sidebar to report a problem, or
        <a
          href={DISCORD_SUPPORT_URL}
          target="_blank"
          rel="noopener noreferrer"
        >
          get help on Discord
        </a>
        if the form won’t open.
      </p>
    </footer>
  </div>
</AppPage>

<style>
  @import './companion-alpha.css';
</style>

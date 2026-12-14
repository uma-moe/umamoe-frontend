<script lang="ts">
  import { onMount } from 'svelte';
  import Card from '@/components/cards/Card.svelte';
  import Button from '@/components/controls/Button.svelte';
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
  description="Plan a career and compare training options, event choices and skill hints as you play."
  adsEnabled={false}
>
  <div class="alpha-guide">
    <section>
      <header>
        <h2>Try it in your browser</h2>
        <Button
          href="/companion/career?sample=1"
          size="sm"
          icon="play"
        >
          Try demo
        </Button>
      </header>
      <p>
        Explore a sample turn, then open <a href="/companion/setup">Setup</a>
        to choose a trainee, build a support deck and plan races. No sign-in or installation needed.
      </p>
      <p>
        Select <strong>Edit layout</strong>
        beside Tools. Drag a panel by its title and resize it from an edge or corner. Small panels show
        a summary you can expand. Panels can overlap. Use
        <strong>Overlaps</strong>
        to bring a covered panel to the front. Hide a panel with the eye button or open
        <strong>Visibility</strong>
        to bring it back. Select
        <strong>Done</strong>
        to save your layout in this browser. Wide and tall windows keep separate layouts. If a panel extends
        below the window, scroll down to reach it.
      </p>
      <p>
        Open <strong>Appearance</strong>
        in the Career Helper navigation bar to change text size and weight. In the window opened by the
        latest Umapyon build, lower
        <strong>Window opacity</strong>
        to see the game behind it. This fades the text too.
      </p>
    </section>

    <Card>
      <section>
        <h2>Play with live data</h2>
        <p>
          <strong>Windows 10 or 11 (64-bit), Global Steam only.</strong>
          Umapyon, the unsigned desktop app, starts with Windows and installs a plugin in the game folder
          to read game data.
        </p>
        <ol>
          <li>Close the game, extract the ZIP from your invitation and run umapyon.exe.</li>
          <li>
            Right-click Umapyon in the Windows tray. Choose <strong>Branch &gt; Beta</strong>
            before starting the game.
          </li>
          <li>
            Open <a href="/companion/settings">Companion Settings</a>
            on this PC. Select
            <strong>Detect Companion</strong>
            if the app stays offline.
          </li>
          <li>
            Start the game and open <a href="/companion/career">Career Helper</a>
            to compare turns and event choices with your game.
          </li>
        </ol>
        <p>
          By default, Umapyon saves data in Documents\uma-moe and shows game activity on Discord.
          You can change both in the tray. Umapyon can reuse an existing upload key to sync game
          data even when your browser is closed.
        </p>
        <p>
          To remove it, close the game and choose <strong>Uninstall</strong>
          in the tray. Your saved data stays in Documents\uma-moe.
        </p>
      </section>
    </Card>

    <section>
      <h2>Send feedback</h2>
      <p>
        Select <strong>Feedback</strong>
        at the bottom of the sidebar. Tell us what you tried, what you expected and what happened. You
        can also
        <a
          href={DISCORD_SUPPORT_URL}
          target="_blank"
          rel="noopener noreferrer"
        >
          get help on Discord
        </a>
        if the form won’t open.
      </p>
    </section>
  </div>
</AppPage>

<style>
  @import './companion-alpha.css';
</style>

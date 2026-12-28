<script lang="ts">
  import PageHeading from '@/layouts/PageHeading.svelte';
  import { openFusePrivacyControls } from '@/services/ads/fuse-ads';
  import Banner from '@/components/feedback/Banner.svelte';
  import Icon from '@/components/Icon.svelte';
  import SourcePage from '@/layouts/SourcePage.svelte';

  let privacyNotice = $state('');

  const links = [
    ['overview', 'Overview'],
    ['information-collection', 'Data We Collect'],
    ['companion', 'Umapyon Companion'],
    ['accounts', 'Accounts & Authentication'],
    ['cookies', 'Cookies'],
    ['advertising', 'Advertising'],
    ['your-rights', 'Your Rights'],
    ['data-retention', 'Retention'],
    ['security', 'Security'],
    ['contact', 'Contact']
  ];

  function scrollToSection(id: string): void {
    document.getElementById(id)?.scrollIntoView({
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
    });
  }

  function openPrivacyChoices(): void {
    if (!openFusePrivacyControls())
      privacyNotice =
        'Regional privacy controls are not currently available in this browser or region.';
  }
</script>

<svelte:head>
  <title>Privacy Policy | uma.moe</title>
  <meta
    name="description"
    content="Privacy policy for uma.moe - Umamusume resource hub. Learn how your data is handled and protected."
  />
  <meta
    property="og:title"
    content="Privacy Policy | uma.moe"
  />
  <meta
    property="og:description"
    content="Privacy policy for uma.moe - Umamusume resource hub. Learn how your data is handled and protected."
  />
  <meta
    property="og:type"
    content="website"
  />
  <meta
    property="og:url"
    content="https://uma.moe/privacy-policy"
  />
  <meta
    property="og:image"
    content="https://uma.moe/assets/logo.webp"
  />
  <meta
    name="twitter:card"
    content="summary"
  />
  <meta
    name="twitter:title"
    content="Privacy Policy | uma.moe"
  />
  <meta
    name="twitter:description"
    content="Privacy policy for uma.moe - Umamusume resource hub."
  />
</svelte:head>

<SourcePage
  routeId="privacy"
  title="Privacy Policy"
  width="normal"
>
  <div class="privacy-page">
    <PageHeading
      title="Privacy Policy"
      description="Last updated: December 27, 2026"
    />
    <div class="policy-content">
      {#if privacyNotice}
        <Banner
          title="Privacy controls"
          tone="info"
          dismissible
        >
          <p>{privacyNotice}</p>
        </Banner>
      {/if}
      <nav
        class="quick-nav"
        aria-label="Privacy policy sections"
      >
        <strong>Jump to</strong>
        <div>
          {#each links as link}
            <button
              type="button"
              onclick={() => scrollToSection(link[0]!)}
            >
              {link[1]}
            </button>
          {/each}
        </div>
      </nav>

      <section id="overview">
        <h2>
          <Icon
            name="info"
            size={20}
          />Overview
        </h2>
        <p>
          This Privacy Policy describes how uma.moe ("we," "our," or "us") collects, uses, and
          protects your information when you use our Umamusume resource hub (the "Service"). We are
          committed to protecting your privacy and complying with applicable data protection laws,
          including the EU General Data Protection Regulation (GDPR).
        </p>
      </section>

      <section id="information-collection">
        <h2>
          <Icon
            name="database"
            size={20}
          />Data We Collect
        </h2>
        <h3>Information You Provide</h3>
        <ul>
          <li>
            <strong>Account Data:</strong>
            When you sign in via Discord or other OAuth providers, we receive your username and provider
            ID. We do not receive or store your password.
          </li>
          <li>
            <strong>Linked Game Accounts:</strong>
            Trainer IDs you voluntarily link to your account for verification and rankings.
          </li>
          <li>
            <strong>API Keys:</strong>
            Keys you generate to access our API programmatically.
          </li>
          <li>
            <strong>Feedback:</strong>
            Messages you send through the feedback form, together with the Discord handle you optionally
            leave so we can ask a follow up question. Feedback goes to a private team channel that visitors
            cannot read.
          </li>
          <li>
            <strong>User Preferences:</strong>
            Filters, settings, and customization choices stored in your browser.
          </li>
          <li>
            <strong>Carat Planner Data:</strong>
            When you are signed in, your plans and planner settings are stored with your account so they
            can sync across devices.
          </li>
          <li>
            <strong>Shared Plans:</strong>
            Creating a planner share link stores a separate snapshot that anyone with the link can view
            and copy. It does not expose your account or grant edit access.
          </li>
          <li>
            <strong>Self-Contained Plan Links:</strong>
            When you share while signed out, a compressed copy of the plan is placed in the URL instead
            of being stored on our server. Anyone with the full link can open that copy.
          </li>
        </ul>
        <h3>Information Collected Automatically</h3>
        <ul>
          <li>
            <strong>Technical Data:</strong>
            IP address (for security and rate limiting), browser type, device information.
          </li>
          <li>
            <strong>Usage Data:</strong>
            Pages visited, basic navigation patterns - used solely for maintaining the Service.
          </li>
          <li>
            <strong>Security Logs:</strong>
            Access logs for abuse prevention, retained for a limited period.
          </li>
        </ul>
        <h3>Error Monitoring</h3>
        <p>
          We use Sentry to diagnose application errors and performance problems. Reports include
          error messages, stack traces, browser details, application versions, and sampled page and
          request timings. The browser integration is configured to omit account identifiers,
          cookies, request headers and bodies, and URL query values. We also remove URL fragments
          from reported request URLs. Session replay is not enabled. See <a
            href="https://sentry.io/privacy/"
            target="_blank"
            rel="noopener"
          >
            Sentry's privacy policy
          </a>
          for information about the provider.
        </p>
        <h3>What We Don't Collect</h3>
        <ul>
          <li>We do not use fingerprinting.</li>
          <li>We do not collect detailed behavioral profiles.</li>
          <li>We do not collect precise location data.</li>
        </ul>
      </section>

      <section id="companion">
        <h2>
          <Icon
            name="database"
            size={20}
          />Umapyon Companion
        </h2>
        <p>
          Umapyon is an optional desktop app. This section applies only if you install it and
          connect it to your uma.moe account.
        </p>
        <h3>Game Data It Uploads</h3>
        <ul>
          <li>
            Your trainer profile, currency totals, rewards, scouts, support cards, characters,
            titles, trophies and veterans.
          </li>
          <li>Finished careers with the choices and stats of each turn.</li>
          <li>
            Champions Meeting, League of Heroes and event results, and recorded Champions Meeting,
            Room Match and Team Trials races. Races and rankings can contain the trainer names and
            runners of other players.
          </li>
        </ul>
        <p>
          You choose which of these are stored in the sync settings on the companion page. The app
          never uploads your game login, your game session or your game password.
        </p>
        <p>
          Uploads wait on your computer until we have received them, for at most 30 days. The files
          the app saves in your documents folder stay on your computer.
        </p>
        <h3>Verified Careers and Races</h3>
        <p>
          We check whether the turns of an uploaded career fit together and whether an uploaded race
          can be repeated. Everything else is shown as not verified, with the reason. A career that
          fails this check, or that comes from an outdated version of the app, can be deleted 30
          days after the upload. We can block accounts that upload manipulated data.
        </p>
        <h3>Linking Your Trainer</h3>
        <p>
          The app sends us the Trainer ID when you log in to the game, and we link that trainer to
          your uma.moe account. It also sends the fans of a finished career. We compare them with
          the public fan total of that trainer to confirm the link. You can remove a trainer in your
          settings at any time, and we do not link it again until you allow it. We delete these
          checks with your account.
        </p>
        <h3>Installation Key</h3>
        <p>
          On its first start the app creates a random key. When you open the companion page while
          signed in, the page registers the public half of that key with your uma.moe account. The
          app signs every upload with it, so we recognize uploads from that installation and notice
          uploads that were changed. The key is not derived from your hardware or your operating
          system. We store the public key, the device label, and when it was created and last used.
          You can see each installation under Connected PCs in your settings and remove it there. It
          is deleted with your account.
        </p>
        <h3>Official Server Check</h3>
        <p>
          While the game runs, the app checks on your computer that the game talks to the official
          game servers. For this it looks at the server address the game uses, the address settings
          of your computer and known redirect tools inside the game. Uploads carry only the result
          of this check.
        </p>
        <h3>Crash Reports</h3>
        <p>
          If the app or its game module crashes, the app sends a report with the error, the end of
          its own log, the app version, the game edition and the operating system version. Windows
          user names and access tokens are removed first. Reports are on by default and can be
          turned off in the app under Settings, Send crash reports. We store them and post a summary
          to a private team channel.
        </p>
      </section>

      <section id="accounts">
        <h2>
          <Icon
            name="user"
            size={20}
          />Accounts & Authentication
        </h2>
        <h3>OAuth Sign-In</h3>
        <p>
          We use third-party OAuth providers (such as Discord) for authentication. When you sign in,
          we receive a limited profile from the provider (username, provider user ID). We never
          receive or store your password from any provider.
        </p>
        <h3>Linked Game Accounts</h3>
        <p>
          You may optionally link your in-game Trainer ID to your account. This is used for
          verification and to display your trainer name in rankings. Linked Trainer IDs and
          associated public game data (trainer name, representative character) are visible to other
          users.
        </p>
        <h3>API Keys</h3>
        <p>
          You can generate API keys to authenticate with our API. Keys are stored as hashed values,
          and the full key is shown only once at creation. We log request counts per key for rate
          limiting.
        </p>
      </section>

      <section id="cookies">
        <h2>
          <Icon
            name="cookie"
            size={20}
          />Cookies & Local Storage
        </h2>
        <p>
          We use cookies and browser local storage to operate the Service. Advertising consent and
          regional privacy choices are handled by Publift Fuse and its consent management tools. You
          can reopen those controls at any time from the Privacy Choices link in the footer.
        </p>
        <h3>Essential (Always On)</h3>
        <p>Required for the site to function. These cannot be disabled.</p>
        <ul>
          <li>Authentication token (JWT) for keeping you signed in</li>
          <li>Privacy and consent preferences</li>
          <li>UI preferences (theme, filters, etc.)</li>
        </ul>
        <h3>Analytics (Optional - Consent Required)</h3>
        <p>
          Help us understand how visitors use the site so we can improve it. We use Google Analytics
          with Consent Mode v2 and denied defaults. When analytics cookies are off, Google Analytics
          may receive cookieless consent-mode signals for aggregate modeling. When you allow
          analytics, analytics storage is granted and page views are reported with Google Analytics
          cookies.
        </p>
        <ul>
          <li>Aggregate page view counts and navigation patterns</li>
          <li>
            Aggregate feature events such as copying trainer IDs, exporting planner or circle data,
            changing filters, and using bookmarks
          </li>
          <li>Basic device and browser information used for aggregate reporting</li>
          <li>
            Analytics events do not include copied trainer IDs, API keys, verification tokens, raw
            search text, or account identifiers
          </li>
        </ul>
        <h3>Advertising (Optional - Consent Required)</h3>
        <p>
          Used to show ads and measure their effectiveness. Advertising consent and opt-out controls
          are managed through Publift Fuse and its regional consent tools.
        </p>
        <ul>
          <li>Ad delivery and measurement cookies from ad technology partners</li>
          <li>Regional consent and opt-out preferences for ad personalisation</li>
          <li>
            Google Consent Mode advertising signals such as ad storage, ad user data, and ad
            personalization, derived from the Fuse consent state
          </li>
        </ul>
        <h3>Managing Cookies</h3>
        <p>
          Besides the regional privacy controls, you can also control cookies through your browser
          settings. Disabling essential cookies may prevent the site from functioning correctly. You
          can <button
            class="inline-action"
            onclick={openPrivacyChoices}
          >
            open privacy choices
          </button>
          to review available advertising privacy controls now.
        </p>
      </section>

      <section id="advertising">
        <h2>
          <Icon
            name="status"
            size={20}
          />Advertising
        </h2>
        <p>
          We may display advertisements through Publift Fuse. Fuse provides the regional consent and
          opt-out controls required for advertising in jurisdictions such as Europe and California.
        </p>
        <ul>
          <li>
            In GDPR regions, ad personalisation only runs according to the consent choices recorded
            by the CMP.
          </li>
          <li>
            In California, users can opt out of sale or sharing choices through the Fuse privacy
            portal.
          </li>
          <li>
            Outside regions where a CMP is required, ads may run by default without showing a
            consent prompt.
          </li>
          <li>Ad privacy choices are managed by Fuse.</li>
        </ul>
        <h3>Regional Ad Privacy Controls</h3>
        <p>
          If ad privacy controls are available for your region, you can use the Fuse preference
          portal below. The portal is provided by Publift and may only appear in regions where these
          controls are required.
        </p>
        <div class="fuse-privacy-card">
          <div>
            <strong>California Consumer Privacy Act (CCPA)</strong>
            <span>
              Californian residents can declare their preferences for the sale or sharing of data
              for advertising and marketing purposes.
            </span>
          </div>
          <div
            class="fuse-privacy-tool"
            data-fuse-privacy-tool
          ></div>
          <p>
            We use a third party to provide monetisation technologies for our site. You can review
            Publift's privacy and cookie policy at <a
              href="https://publift.com/privacy-policy/"
              target="_blank"
              rel="noopener"
            >
              publift.com/privacy-policy
            </a>
            .
          </p>
        </div>
        <h3>Opting Out</h3>
        <ul>
          <li>
            <a
              href="https://adssettings.google.com"
              target="_blank"
              rel="noopener"
            >
              Google Ad Settings
            </a>
          </li>
          <li>
            <a
              href="https://www.aboutads.info/choices/"
              target="_blank"
              rel="noopener"
            >
              Digital Advertising Alliance
            </a>
          </li>
          <li>Use the Fuse preference portal above where available in your region</li>
          <li>
            Use the <button
              class="inline-action"
              onclick={openPrivacyChoices}
            >
              privacy choices
            </button>
            control where available in your region
          </li>
        </ul>
      </section>

      <section id="your-rights">
        <h2>
          <Icon
            name="status"
            size={20}
          />Your Rights (GDPR)
        </h2>
        <p>If you are in the European Union or EEA, you have the following rights:</p>
        <div class="rights-grid">
          <div>
            <strong>Access</strong>
            <span>Request a copy of the personal data we hold about you.</span>
          </div>
          <div>
            <strong>Rectification</strong>
            <span>Request correction of inaccurate or incomplete data.</span>
          </div>
          <div>
            <strong>Erasure</strong>
            <span>Request deletion of your personal data ("right to be forgotten").</span>
          </div>
          <div>
            <strong>Restrict Processing</strong>
            <span>Request that we limit how we use your data.</span>
          </div>
          <div>
            <strong>Data Portability</strong>
            <span>Receive your data in a structured, machine-readable format.</span>
          </div>
          <div>
            <strong>Object</strong>
            <span>Object to processing based on legitimate interests or direct marketing.</span>
          </div>
          <div>
            <strong>Withdraw Consent</strong>
            <span>
              Withdraw consent at any time where processing is based on consent (e.g. cookies).
            </span>
          </div>
          <div>
            <strong>Complain</strong>
            <span>
              Lodge a complaint with your local <a
                href="https://edpb.europa.eu/about-edpb/about-edpb/members_en"
                target="_blank"
                rel="noopener"
              >
                data protection authority
              </a>
              .
            </span>
          </div>
        </div>
        <p>
          To exercise any of these rights, contact us at the address in the <button
            class="inline-action"
            onclick={() => scrollToSection('contact')}
          >
            Contact section
          </button>
          . We will respond within 30 days. To erase your account yourself, sign in and use Delete Account
          in your account settings.
        </p>
      </section>

      <section id="data-retention">
        <h2>
          <Icon
            name="timeline"
            size={20}
          />Data Retention
        </h2>
        <ul>
          <li>
            <strong>Account Data:</strong>
            Retained while your account exists. You can delete your account and everything saved to it
            at any time under Delete Account in your account settings.
          </li>
          <li>
            <strong>Linked Game Accounts:</strong>
            Retained until you unlink them or delete your account.
          </li>
          <li>
            <strong>API Keys:</strong>
            Retained until you revoke them or delete your account.
          </li>
          <li>
            <strong>Carat Planner Data:</strong>
            Retained while your account exists. Shared snapshots are removed when your account is deleted.
          </li>
          <li>
            <strong>User Preferences:</strong>
            Stored in your browser until you clear site data.
          </li>
          <li>
            <strong>Security Logs:</strong>
            Retained for up to 12 months, then deleted.
          </li>
          <li>
            <strong>Feedback:</strong>
            Kept in the private team channel until it has been acted on and is no longer needed. The contact
            handle is only used to follow up on that feedback.
          </li>
        </ul>
        <p>When data is no longer needed, we securely delete or anonymize it.</p>
      </section>
      <section id="security">
        <h2>
          <Icon
            name="status"
            size={20}
          />Security
        </h2>
        <ul>
          <li>
            <strong>Encryption:</strong>
            All data in transit is protected by TLS.
          </li>
          <li>
            <strong>Authentication:</strong>
            Passwords are never stored. Authentication is delegated to OAuth providers.
          </li>
          <li>
            <strong>API Keys:</strong>
            Stored as hashed values. The plaintext is never retained.
          </li>
          <li>
            <strong>Access Controls:</strong>
            Personal data access is limited on a need-to-know basis.
          </li>
          <li>
            <strong>Breach Notification:</strong>
            In the event of a breach, we will notify affected users and relevant authorities within 72
            hours.
          </li>
        </ul>
      </section>
      <section id="children">
        <h2>
          <Icon
            name="user"
            size={20}
          />Children's Privacy
        </h2>
        <p>
          Our Service is not intended for children under 16. We do not knowingly collect personal
          data from children. If you believe a child has provided us with personal information,
          please contact us and we will remove it.
        </p>
      </section>
      <section id="changes">
        <h2>
          <Icon
            name="refresh"
            size={20}
          />Changes to This Policy
        </h2>
        <p>
          We may update this policy from time to time. Significant changes will be announced on the
          site and the "Last Updated" date will be revised. For material changes affecting your GDPR
          rights, we will seek your explicit consent where required.
        </p>
      </section>
      <section id="contact">
        <h2>
          <Icon
            name="user"
            size={20}
          />Contact Us
        </h2>
        <p>For privacy questions, data requests, or concerns:</p>
        <div class="contact-card">
          <div>
            <Icon
              name="user"
              size={18}
            />
            <span>privacy@uma.moe</span>
          </div>
          <div>
            <Icon
              name="info"
              size={18}
            />
            <span>Include "Privacy" or "GDPR Request" in the subject line</span>
          </div>
          <div>
            <Icon
              name="timeline"
              size={18}
            />
            <span>We respond within 30 days for GDPR requests, 5 business days otherwise</span>
          </div>
        </div>
        <p class="authority-note">
          EU users can also lodge a complaint with their local <a
            href="https://edpb.europa.eu/about-edpb/about-edpb/members_en"
            target="_blank"
            rel="noopener"
          >
            data protection authority
          </a>
          .
        </p>
      </section>
      <p class="compliance-note">
        This policy is designed to comply with the EU General Data Protection Regulation (GDPR) and
        other applicable data protection laws. Last reviewed August 19, 2026.
      </p>
    </div>
    <button
      class="back-to-top"
      onclick={() => scrollToSection('overview')}
      title="Back to top"
      aria-label="Back to top"
    >
      <Icon
        name="chevron"
        size={20}
      />
    </button>
  </div>
</SourcePage>

<style>
  @import './privacy-page.css';
</style>

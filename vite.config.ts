import { svelte } from '@sveltejs/vite-plugin-svelte';
import { sentryVitePlugin } from '@sentry/vite-plugin';
import legacy, { type Options as LegacyOptions } from '@vitejs/plugin-legacy';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import { demoData } from './scripts/demo-data';
import { companionStylesheetReload } from './scripts/companion-stylesheet-reload';
import { skipModernPolyfillScan } from './scripts/modern-polyfill-scan';
import { seoPagesPlugin } from './scripts/seo-pages';
import { environment as production } from './src/config/environment.prod';
import { environment as beta } from './src/config/environment.beta';

const rootDirectory = fileURLToPath(new URL('.', import.meta.url));
// Older phones and browsers run the compatibility build; index.html decides which build starts.
const compatibilityBrowsers = {
  chrome: '64',
  edge: '79',
  firefox: '68',
  safari: '12.1',
  ios: '12.2'
};

export default defineConfig(async ({ mode, command }) => {
  // Keep the existing CI-injected public provider IDs during the framework migration.
  const environment = mode === 'production' ? production : beta;
  const variables = loadEnv(mode, rootDirectory, 'VITE_');
  const assetOrigin = variables.VITE_ASSET_ORIGIN ?? environment.assetOrigin;
  // The bucket allows only the site origins, so a local server can forward a path to it instead.
  const proxiesGameArt = assetOrigin.startsWith('/');
  const uploadSourceMaps =
    Boolean(process.env.SENTRY_AUTH_TOKEN && process.env.SENTRY_ORG) &&
    ['production', 'beta'].includes(mode);

  if (command === 'build' && ['production', 'beta'].includes(mode) && !uploadSourceMaps) {
    console.warn(
      'Sentry build credentials are unset: source-map upload is disabled for this build.'
    );
  }

  const legacyOptions: LegacyOptions = {
    // Last Windows 7 browser generations, plus the existing Safari baseline.
    modernTargets: [
      'Chrome >= 109',
      'Edge >= 109',
      'Firefox >= 115',
      'Safari >= 16.4',
      'iOS >= 16.4'
    ],
    modernPolyfills: true,
    targets: Object.entries(compatibilityBrowsers).map(
      ([browser, version]) => `${browser} >= ${version}`
    ),
    additionalLegacyPolyfills: [
      fileURLToPath(
        new URL('./src/services/browser-support/compatibility-polyfills.js', import.meta.url)
      )
    ]
  };

  // Keep the local simulator credential in the dev proxy, outside browser assets.
  const simulatorApiKey =
    command === 'serve' && mode === 'development'
      ? loadEnv(mode, rootDirectory, 'SIMULATOR_').SIMULATOR_API_KEY?.trim()
      : undefined;

  return {
    root: rootDirectory,
    cacheDir: `${rootDirectory}node_modules/.vite-${mode}`,
    resolve: {
      conditions: mode === 'test' ? ['browser'] : undefined,
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) }
    },
    plugins: [
      {
        name: 'svelte-runtime-error-details',
        enforce: 'pre',
        transform(code, id) {
          if (
            !/\/svelte\/src\/internal\/(client|shared)\/errors\.js$/.test(id.replaceAll('\\', '/'))
          )
            return;
          // Retain parameterized error messages without enabling Svelte's dev runtime.
          const devImport = "import { DEV } from 'esm-env';";
          if (!code.includes(devImport))
            this.error('Svelte runtime error format changed; update the diagnostic transform.');
          return { code: code.replace(devImport, 'const DEV = true;'), map: null };
        }
      },
      // Both load on demand and feature-check what they would be polyfilled for: mediabunny (clip export)
      // has its own `using` fallbacks, and the Sentry SDK chunk checks for URL.canParse and well-formed strings.
      ...skipModernPolyfillScan(legacy(legacyOptions), legacyOptions, [
        'mediabunny',
        '@sentry',
        '@sentry-internal',
        'web-vitals'
      ]),
      svelte({
        // Windows dev requests can lose virtual CSS metadata; keep each component's styles with its JS.
        emitCss: !(command === 'serve' && process.platform === 'win32')
      }),
      companionStylesheetReload(),
      seoPagesPlugin(),
      ...(mode === 'demo' ? [await demoData()] : []),
      {
        name: 'asset-origin-preconnect',
        transformIndexHtml: () =>
          proxiesGameArt
            ? []
            : [{ tag: 'link', attrs: { rel: 'preconnect', href: assetOrigin }, injectTo: 'head' }]
      },
      sentryVitePlugin({
        org: process.env.SENTRY_ORG,
        project: 'umamoe-frontend',
        authToken: process.env.SENTRY_AUTH_TOKEN,
        telemetry: false,
        applicationKey: 'umamoe-frontend',
        errorHandler: (error) => {
          throw error;
        },
        release: {
          name: process.env.APP_BUILD_VERSION,
          inject: false,
          create: uploadSourceMaps,
          finalize: uploadSourceMaps
        },
        sourcemaps: { disable: !uploadSourceMaps, filesToDeleteAfterUpload: ['./dist/**/*.map'] }
      })
    ],
    optimizeDeps: {
      noDiscovery: true,
      include: ['exceljs', 'sql.js', 'sucrase', 'tesseract.js'],
      exclude: ['svelte', 'svelte/store', 'sv-router']
    },
    define: {
      __APP_ENVIRONMENT__: JSON.stringify(mode),
      __APP_CONFIG__: JSON.stringify({
        siteKey: variables.VITE_TURNSTILE_SITE_KEY ?? environment.turnstile.siteKey,
        measurementId:
          variables.VITE_GOOGLE_ANALYTICS_ID ?? environment.googleAnalytics.measurementId,
        providersEnabled: mode === 'production' || mode === 'beta',
        adPlaceholders:
          variables.VITE_AD_PLACEHOLDERS === 'true' || environment.fuse.alwaysShowFallbacks,
        fuseSlots: environment.fuse.slots,
        statusApiUrl: environment.statusApiUrl,
        assetOrigin,
        christmasTheme: environment.christmasTheme
      }),
      __UI_LAB_ENABLED__: JSON.stringify(mode !== 'production')
    },
    build: {
      // Native imports remain lazy; Vite still loads split CSS before each page.
      // ponytail: skip JS preloading until WebKit's failed-preload cache is fixed:
      // https://bugs.webkit.org/show_bug.cgi?id=270357
      modulePreload: false,
      // Both builds share the stylesheets.
      cssTarget: Object.entries(compatibilityBrowsers).map(
        ([browser, version]) => browser + version
      ),
      // Compiled code belongs to the shell artifact; /assets is deployed separately.
      assetsDir: 'app',
      manifest: true,
      sourcemap: uploadSourceMaps ? 'hidden' : !['production', 'beta'].includes(mode),
      rollupOptions: {
        output: {
          // The crash fallback and Sentry's filters recognise SDK wrapper frames by this file name.
          // @sentry/svelte stays out: its Svelte runtime import would follow it into this chunk.
          manualChunks: (id) =>
            /[\\/]node_modules[\\/]@sentry(-internal[\\/]|[\\/](core|browser)[\\/])/.test(id)
              ? 'sentry-sdk'
              : undefined,
          // Tesseract asks for its model by a fixed file name, so the content hash goes in the folder instead.
          assetFileNames: (asset) =>
            asset.names.includes('eng.traineddata.gz')
              ? 'app/tesseract-[hash]/[name][extname]'
              : 'app/[name]-[hash][extname]'
        }
      }
    },
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      fs: {
        strict: true,
        allow: [rootDirectory]
      },
      proxy: {
        // VITE_SIMULATOR_TARGET talks to a simulator directly, without a backend in front: it serves /sim/...
        '/api/sim': variables.VITE_SIMULATOR_TARGET
          ? {
              target: variables.VITE_SIMULATOR_TARGET,
              changeOrigin: true,
              rewrite: (path: string) => path.replace(/^\/api/, '')
            }
          : {
              target: variables.VITE_SIM_PROXY_TARGET ?? 'http://127.0.0.1:3001',
              changeOrigin: true,
              ...(simulatorApiKey ? { headers: { 'X-API-Key': simulatorApiKey } } : {})
            },
        '/api': variables.VITE_API_PROXY_TARGET ?? 'http://127.0.0.1:3001',
        '/search': variables.VITE_SEARCH_PROXY_TARGET ?? 'http://127.0.0.1:3002',
        '/ingest': variables.VITE_INGEST_PROXY_TARGET ?? 'http://127.0.0.1:3003',
        '/resources': {
          target: variables.VITE_RESOURCE_PROXY_TARGET ?? 'http://127.0.0.1:3004',
          changeOrigin: true
        },
        '/assets/data': { target: 'https://uma.moe', changeOrigin: true },
        ...(proxiesGameArt
          ? {
              [assetOrigin]: {
                target: environment.assetOrigin,
                changeOrigin: true,
                rewrite: (path: string) => path.slice(assetOrigin.length)
              }
            }
          : {})
      }
    },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./vitest.setup.ts'],
      // Node 25+ ships its own localStorage global, which hides jsdom's and is undefined without a backing file.
      poolOptions: { forks: { execArgv: ['--no-experimental-webstorage'] } },
      include: ['src/**/*.test.ts', 'scripts/**/*.test.ts']
    }
  };
});

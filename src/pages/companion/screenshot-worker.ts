import { loadCharacters, type CharacterData } from '@/lib/game-data/characters';
import { loadFactors } from '@/lib/game-data/factors/factors';
import { loadG1RaceBannerIndex, type G1RaceBannerEntry } from '@/lib/game-data/racing/races';
import { loadSkills, type SkillData } from '@/lib/game-data/skills/skills';
import {
  loadSupportCards,
  type SupportCardData
} from '@/lib/game-data/support-cards/support-cards';
import { normalizeVeteranRecord } from '@/lib/veterans/records/veteran-normalizer';
import { veteranProfile } from '@/lib/veterans/records/veteran-profile';
import { renderUmaScreenshotBlob } from '@/lib/veterans/screenshot/uma-screenshot-canvas';
import {
  buildUmaScreenshotModel,
  DEFAULT_UMA_SCREENSHOT_OPTIONS,
  screenshotFileName,
  type UmaScreenshotLookup,
  type UmaScreenshotOptions
} from '@/lib/veterans/screenshot/uma-screenshot-model';
import type { ProfileVeteran } from '@/pages/profile/profile-repository';
import type { ScreenshotRenderRequestPayload } from './companion-live-state';

interface CachedResources {
  characters: ReadonlyMap<number, CharacterData>;
  skills: ReadonlyMap<number, SkillData>;
  supportCards: ReadonlyMap<number, SupportCardData>;
  g1GroupBySaddle: ReadonlyMap<number, number>;
  g1BannerByGroup: ReadonlyMap<number, G1RaceBannerEntry>;
}

let cachedResourcesPromise: Promise<CachedResources> | null = null;
const handledRequestIds = new Set<string>();

function loadScreenshotResources(): Promise<CachedResources> {
  if (!cachedResourcesPromise) {
    cachedResourcesPromise = Promise.all([
      loadCharacters(),
      loadSkills(),
      loadSupportCards(),
      loadG1RaceBannerIndex(),
      loadFactors()
    ])
      .then(([characters, skills, supportCards, g1Index]) => ({
        characters,
        skills,
        supportCards: new Map(supportCards.map((card) => [Number(card.id), card])),
        g1GroupBySaddle: g1Index.groupBySaddle,
        g1BannerByGroup: g1Index.bannerByGroup
      }))
      .catch((reason: unknown) => {
        cachedResourcesPromise = null;
        throw reason;
      });
  }
  return cachedResourcesPromise;
}

function parseSingleVeteran(raw: Record<string, unknown>): ProfileVeteran {
  const record = normalizeVeteranRecord(raw);
  const profile = veteranProfile(record);
  if (typeof raw.memo === 'string' && raw.memo.trim()) {
    (profile as unknown as Record<string, unknown>).memo = raw.memo.trim();
  }
  return profile;
}

function resolveOptions(req: ScreenshotRenderRequestPayload): UmaScreenshotOptions {
  return {
    ...DEFAULT_UMA_SCREENSHOT_OPTIONS,
    compact: req.layout === 'compact',
    showLooped: Boolean(req.showLooped)
  };
}

export async function handleCompanionScreenshotRequest(
  httpOrigin: string,
  req: ScreenshotRenderRequestPayload,
  fetcher: typeof fetch = fetch
): Promise<boolean> {
  if (!httpOrigin || !req.requestId || handledRequestIds.has(req.requestId)) {
    return false;
  }
  handledRequestIds.add(req.requestId);
  if (handledRequestIds.size > 128) {
    const first = handledRequestIds.values().next().value;
    if (first) handledRequestIds.delete(first);
  }

  try {
    const resources = await loadScreenshotResources();
    const veteran = parseSingleVeteran(req.veteran);
    const lookup: UmaScreenshotLookup = {
      ...resources,
      trainerName: req.trainerName || undefined
    };
    const options = resolveOptions(req);
    const model = buildUmaScreenshotModel(veteran, lookup, options);
    const blob = await renderUmaScreenshotBlob(model, options);
    const filename = screenshotFileName(model);

    const response = await fetcher(
      `${httpOrigin}/api/screenshot/result/${encodeURIComponent(req.requestId)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'image/png',
          'X-Uma-Filename': filename
        },
        body: blob
      }
    );
    return response.ok;
  } catch {
    return false;
  }
}

export async function runOneShotHeadlessScreenshot(
  search: string,
  fetcher: typeof fetch = fetch
): Promise<boolean> {
  if (!search) return false;
  const params = new URLSearchParams(search);
  const requestId = params.get('renderScreenshot')?.trim() ?? '';
  if (!requestId) return false;
  const rawOrigin = params.get('companionOrigin')?.trim() || 'http://127.0.0.1:42420';
  let origin: string;
  try {
    const parsed = new URL(rawOrigin);
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname)) return false;
    origin = `${parsed.protocol}//${parsed.host}`;
  } catch {
    return false;
  }

  try {
    const pendingRes = await fetcher(
      `${origin}/api/screenshot/pending/${encodeURIComponent(requestId)}`,
      { cache: 'no-store' }
    );
    if (!pendingRes.ok) return false;
    const body = (await pendingRes.json()) as {
      requestId?: string;
      veteran?: Record<string, unknown>;
      layout?: string;
      showLooped?: boolean;
      trainerName?: string;
    };
    if (!body?.veteran || typeof body.veteran !== 'object') return false;
    return await handleCompanionScreenshotRequest(
      origin,
      {
        requestId: body.requestId || requestId,
        veteran: body.veteran,
        layout: body.layout === 'compact' ? 'compact' : 'vertical',
        showLooped: Boolean(body.showLooped),
        trainerName: typeof body.trainerName === 'string' ? body.trainerName : ''
      },
      fetcher
    );
  } catch {
    return false;
  }
}

// Resolves the whole-course models the game art pipeline publishes.
//
// Since the art tree landed, everything is addressed from `art/index.json`: a section points at a
// listing, each entry at a course document, and that document names the files. A course may be
// published whole (`model`) or as the prefabs it was assembled from (`parts`); both are handled, and
// the parts are narrowed to one variant per slot the way the pipeline assembles the whole model.

import { trackName } from '@/lib/game-data/racing/courses';
import { globalTreeLink } from './art-trees';

const INDEX_PATH = '/art/index.json';
/** The section of `art/index.json` that lists the courses. */
const SECTION = 'racecourses';
/**
 * The season, weather and time digits the whole-course model is assembled for, from the pipeline's
 * README: a sunny spring day. `0` in a variant's digits fits any value.
 */
const VARIANT = '112';
/** A slot only the game uses: it marks where 3D spectators stand, and the course model leaves it out. */
const SPECTATOR_SLOT = '7013';
/**
 * The slots the whole-course model is assembled from, per the pipeline's README: the track and turf
 * (`0xxx`), the trees (`6000`) and the stands (`7001`–`7003`). Rails, signs and flower beds
 * (`1xxx`–`5xxx`) are templates the game places along the track at runtime, so they are not modelled
 * where they stand and would pile up at the origin.
 */
const COURSE_SLOT = /^[067]/;

export interface RacecourseModel {
  /** `race_track_id` from the game's course master: 10006 is Tokyo. */
  trackId: number;
  /** The track's name, as the rest of the site writes it. */
  name: string;
  /** File name without extension; the page's `?track=` value. */
  slug: string;
  /** The whole course, when the pipeline published it as one file. */
  url?: string;
  /** Otherwise the prefabs to draw, one variant per slot, as absolute URLs. */
  parts: string[];
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : undefined;
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/** The tree's documents link every file from the tree root (`/art/...`); anything else is ignored. */
function rootLink(value: unknown): string | undefined {
  const link = asString(value);
  return link?.startsWith('/') ? link : undefined;
}

/** The path a document gives for its model, whether it is a plain link or `{ file }`. */
function modelLink(entry: Record<string, unknown>): string | undefined {
  const record = asRecord(entry.model);
  return record ? rootLink(record.file) : rootLink(entry.model);
}

async function readDocument(
  fetchImpl: typeof fetch,
  link: string
): Promise<Record<string, unknown> | undefined> {
  const response = await fetchImpl(globalTreeLink(link), {
    headers: { accept: 'application/json' }
  });
  return response.ok ? asRecord(await response.json()) : undefined;
}

/** `0000_002.glb` is slot `0000`, variant `002`. */
function slotOf(file: string): string {
  return file.split('_')[0] ?? '';
}

/** How badly a variant's digits miss the wanted season, weather and time; a `0` digit fits any. */
function variantDistance(file: string, target: string): number {
  const digits = (file.split('_')[1] ?? '').replace(/\.glb$/, '');
  let distance = 0;
  for (let index = 0; index < target.length; index += 1) {
    const digit = Number(digits[index] ?? 0);
    if (digit !== 0) distance += Math.abs(digit - Number(target[index]));
  }
  return distance;
}

/**
 * One prefab per slot, the variant closest to the wanted season, weather and time. Only the slots the
 * whole-course model is built from are kept, and the spectator markers are dropped.
 */
export function selectVariants(links: string[], target = VARIANT): string[] {
  const slots = new Map<string, string[]>();
  for (const link of links) {
    const slot = slotOf(link.split('/').pop() ?? '');
    if (!COURSE_SLOT.test(slot) || slot === SPECTATOR_SLOT) continue;
    slots.set(slot, [...(slots.get(slot) ?? []), link]);
  }

  const chosen: string[] = [];
  for (const slot of [...slots.keys()].sort()) {
    const variants = slots.get(slot) ?? [];
    const best = variants.reduce((winner, candidate) =>
      variantDistance(candidate.split('/').pop() ?? '', target) <
      variantDistance(winner.split('/').pop() ?? '', target)
        ? candidate
        : winner
    );
    if (best) chosen.push(best);
  }
  return chosen;
}

/**
 * The shared sky the whole-course model is drawn under, chosen by the same season/weather/time digits.
 * The parts of a course do not include it, so it is fetched once from the shared folder.
 */
export function sharedSky(links: string[], target = VARIANT): string | undefined {
  return links
    .filter((link) => /00000_9000_/.test(link))
    .reduce<string | undefined>((winner, candidate) => {
      if (!winner) return candidate;
      const score = variantDistance(candidate.split('/').pop() ?? '', target);
      return score < variantDistance(winner.split('/').pop() ?? '', target) ? candidate : winner;
    }, undefined);
}

function course(
  entry: Record<string, unknown>,
  document: Record<string, unknown>
): RacecourseModel | undefined {
  const id = typeof entry.id === 'number' ? entry.id : Number(asString(entry.id));
  if (!Number.isFinite(id)) return undefined;

  const link = modelLink(document);
  const parts = Array.isArray(document.parts)
    ? document.parts.flatMap((part) => {
        const path = rootLink(part);
        return path ? [globalTreeLink(path)] : [];
      })
    : [];

  const url = link ? globalTreeLink(link) : undefined;
  if (!url && parts.length === 0) return undefined;

  const named = asString(entry.name) ?? asString(document.name);
  return {
    trackId: id,
    name: trackName(id) === `Track ${id}` ? (named ?? trackName(id)) : trackName(id),
    // The id is the only stable handle: a whole-course model is always called `model.glb`, so the
    // file name cannot tell two courses apart.
    slug: String(id),
    url,
    parts: url ? [] : selectVariants(parts)
  };
}

/** Turns the `racecourses` listing into the courses whose entry carries the model itself. */
export function racecourseModels(listing: unknown): RacecourseModel[] {
  const entries = asRecord(listing)?.[SECTION];
  if (!Array.isArray(entries)) return [];

  const models: RacecourseModel[] = [];
  for (const entry of entries) {
    const record = asRecord(entry);
    if (!record || !modelLink(record)) continue;

    const model = course(record, record);
    if (model) models.push(model);
  }
  return models.sort((left, right) => left.name.localeCompare(right.name));
}

/** Sections of `art/index.json`, so a caller can see what exists. */
export async function loadArtIndex(
  fetchImpl: typeof fetch = fetch
): Promise<Record<string, string>> {
  const response = await fetchImpl(globalTreeLink(INDEX_PATH), {
    headers: { accept: 'application/json' }
  });
  if (!response.ok) throw new Error(`Asset index unavailable (${response.status})`);
  const sections = asRecord(asRecord(await response.json())?.sections) ?? {};
  return Object.fromEntries(
    Object.entries(sections).flatMap(([name, link]) => {
      const path = rootLink(link);
      return path ? [[name, path]] : [];
    })
  );
}

/** Reads the published courses, following each course document. */
export async function loadRacecourseModels(
  fetchImpl: typeof fetch = fetch
): Promise<RacecourseModel[]> {
  const sections = await loadArtIndex(fetchImpl);
  const section = sections[SECTION];
  if (!section) throw new Error('The art tree has no racecourses section yet');

  const listing = await readDocument(fetchImpl, section);
  const entries = listing?.[SECTION];
  if (!Array.isArray(entries)) throw new Error('Course listing unavailable');

  const courses = await Promise.all(
    entries.map(async (entry) => {
      const record = asRecord(entry);
      if (!record) return undefined;
      const id = typeof record.id === 'number' ? String(record.id) : asString(record.id);
      if (!id) return undefined;
      if (modelLink(record)) return course(record, record);

      const documentLink =
        rootLink(record.index) ?? `${section.replace(/index\.json$/, '')}${id}/index.json`;
      const document = await readDocument(fetchImpl, documentLink);
      return document ? course(record, document) : undefined;
    })
  );

  const resolved = courses.filter((entry): entry is RacecourseModel => entry !== undefined);
  if (resolved.some((entry) => entry.parts.length > 0)) {
    // A course drawn from its parts is missing the shared sky the whole-course model carries.
    const sky = sharedSky(await sharedSkyLinks(fetchImpl, section));
    if (sky) for (const entry of resolved) if (!entry.url) entry.parts.push(sky);
  }
  return resolved;
}

/** The files under the shared folder, read once from the course tree. */
async function sharedSkyLinks(fetchImpl: typeof fetch, section: string): Promise<string[]> {
  const base = section.replace(/index\.json$/, '');
  const shared = await readDocument(fetchImpl, `${base}shared/index.json`);
  const folders = Array.isArray(shared?.folders) ? shared.folders : [];
  const skiesFolder = folders
    .map(rootLink)
    .find((path) => path !== undefined && /skies/.test(path));
  if (!skiesFolder) return [];

  const listing = await readDocument(fetchImpl, skiesFolder);
  const files = Array.isArray(listing?.files) ? listing.files : [];
  return files.flatMap((file) => {
    const path = rootLink(file);
    return path ? [globalTreeLink(path)] : [];
  });
}

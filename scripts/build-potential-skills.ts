// Builds Build search's potential-skill data: the skills each trainee card lets her buy without a hint, and the
// potential (talent) level that unlocks each. Level 1 gives a card's starting skills; levels 2 to 5 add one each.
// Use a JP master for the published bundle so future Global releases already have potential levels.
//   node scripts/build-potential-skills.ts <jp-master.mdb> [out-dir]
// Writes `potential-skills.json.gz`: `{generated, globalMaster, cards: [{card, skills: [[level, skill id], ...]}]}`.
// Rerun after a game update.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import initSqlJs, { type BindParams, type Database } from 'sql.js';

const BETA_RESOURCES = 'https://beta.uma.moe';
const GZIP_MAGIC = [0x1f, 0x8b];

/** Trainee cards are 1CCCOO: character CCC, outfit OO. Ids outside it are special story cards. */
const TRAINEE_CARDS = 'c.id BETWEEN 100000 AND 199999';

/** The master numbers a card's starting skills rank 0; potential levels 2 to 5 keep their own number. */
const STARTING_RANK = 0;
const STARTING_LEVEL = 1;
const DEFAULT_MAX_TALENT_LEVEL = 5;

export interface CardPotentialSkills {
  card: number;
  /** `[potential level, skill id]`, by level. */
  skills: [number, number][];
}

/** The Global master the beta resources publish, and its game version marker. */
async function betaGlobalMaster(): Promise<{ bytes: Uint8Array; marker: string }> {
  const manifestResponse = await fetch(`${BETA_RESOURCES}/resources/en/manifest.json`);
  if (!manifestResponse.ok)
    throw new Error(`The beta resources manifest returned ${manifestResponse.status}.`);

  const manifest: unknown = await manifestResponse.json();
  const master =
    typeof manifest === 'object' && manifest !== null && 'master' in manifest
      ? manifest.master
      : undefined;
  if (
    typeof master !== 'object' ||
    master === null ||
    !('path' in master) ||
    typeof master.path !== 'string'
  )
    throw new Error('The beta resources manifest names no master database.');

  const masterResponse = await fetch(`${BETA_RESOURCES}${master.path}`);
  if (!masterResponse.ok)
    throw new Error(`The beta master database returned ${masterResponse.status}.`);

  // Served as .gz, though the response may already be decoded.
  const body = new Uint8Array(await masterResponse.arrayBuffer());
  const gzipped = GZIP_MAGIC.every((byte, index) => body[index] === byte);
  const marker = 'marker' in master && typeof master.marker === 'string' ? master.marker : '';
  return { bytes: gzipped ? gunzipSync(body) : body, marker };
}

function talentLevels(database: Database): string {
  const hasUpgradeTable =
    database.exec(
      "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'card_talent_upgrade'"
    ).length > 0;

  if (hasUpgradeTable) return 'SELECT talent_group_id, talent_level FROM card_talent_upgrade';

  // Newer JP masters record every upgrade path, including jumps over intermediate levels.
  return 'SELECT DISTINCT talent_group_id, upgrade_talent_level AS talent_level FROM card_talent_level_upgrade_item';
}

export function maxTalentLevel(database: Database): number {
  const value = database.exec(`SELECT MAX(talent_level) FROM (${talentLevels(database)})`)[0]
    ?.values[0]?.[0];

  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
    ? value
    : DEFAULT_MAX_TALENT_LEVEL;
}

export function cardPotentialSkills(
  database: Database,
  maxRank?: number
): Map<number, CardPotentialSkills> {
  const rankFilter = maxRank === undefined ? '' : 'AND available.need_rank <= ?';
  const params: BindParams | undefined = maxRank === undefined ? undefined : [maxRank];
  const result = database.exec(
    `
    SELECT c.id, available.need_rank, available.skill_id
    FROM card_data c
    JOIN available_skill_set available ON available.available_skill_set_id = c.available_skill_set_id
    WHERE ${TRAINEE_CARDS}
      AND available.skill_id > 0
      AND (
        available.need_rank = 0
        OR EXISTS (
          SELECT 1
          FROM (${talentLevels(database)}) upgrade
          WHERE upgrade.talent_group_id = c.talent_group_id
            AND upgrade.talent_level = available.need_rank
        )
      )
      ${rankFilter}
    ORDER BY c.id, available.need_rank, available.id
  `,
    params
  );

  const cards = new Map<number, CardPotentialSkills>();
  for (const row of result[0]?.values ?? []) {
    const [card, rank, skill] = row.map(Number) as [number, number, number];
    const level = rank === STARTING_RANK ? STARTING_LEVEL : rank;

    const entry = cards.get(card) ?? { card, skills: [] };
    entry.skills.push([level, skill]);
    cards.set(card, entry);
  }

  return cards;
}

async function main() {
  const [jpMasterPath, outDir = 'public/game-data'] = process.argv.slice(2);

  const SQL = await initSqlJs();
  const globalMaster = await betaGlobalMaster();

  const globalDatabase = new SQL.Database(globalMaster.bytes);
  const globalCards = cardPotentialSkills(globalDatabase);
  const maxGlobalRank = maxTalentLevel(globalDatabase);
  globalDatabase.close();

  // A card's Global skills win: JP has since given some cards more.
  const cards = new Map<number, CardPotentialSkills>();
  if (jpMasterPath) {
    const jpDatabase = new SQL.Database(await readFile(jpMasterPath));
    for (const [card, skills] of cardPotentialSkills(jpDatabase, maxGlobalRank))
      cards.set(card, skills);
    jpDatabase.close();
  }

  for (const [card, skills] of globalCards) cards.set(card, skills);

  const output = path.join(outDir, 'potential-skills.json.gz');
  await writeFile(
    output,
    gzipSync(
      JSON.stringify({
        generated: new Date().toISOString(),
        globalMaster: globalMaster.marker,
        cards: [...cards.values()].sort((left, right) => left.card - right.card)
      }),
      { level: 9 }
    )
  );

  console.log(
    `${globalCards.size} Global cards (${globalMaster.marker}) and ${cards.size - globalCards.size} JP-only cards → ${output}`
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href)
  await main();

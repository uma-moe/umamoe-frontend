// Refresh after a game update with node scripts/build-career-supports.ts global-master.mdb jp-master.mdb
import { writeFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { gzipSync } from 'node:zlib';

function supportData(db: DatabaseSync) {
  const cards = db.prepare(`
    SELECT id, rarity, support_card_type, skill_set_id FROM support_card_data ORDER BY id
  `);

  const hints = db.prepare(`
    SELECT DISTINCT hint_value_1 AS skill FROM single_mode_hint_gain
    WHERE hint_gain_type = 0 AND hint_value_1 > 0 AND support_card_id = ?
    ORDER BY hint_group, priority DESC, id
  `);
  const sharedHints = db.prepare(`
    SELECT DISTINCT hint_value_1 AS skill FROM single_mode_hint_gain
    WHERE hint_gain_type = 0 AND hint_value_1 > 0 AND support_card_id <= 0 AND hint_id = ?
    ORDER BY hint_group, priority DESC, id
  `);
  const effects = db.prepare(`
    SELECT type AS effectType, init, limit_lv5, limit_lv10, limit_lv15, limit_lv20,
           limit_lv25, limit_lv30, limit_lv35, limit_lv40, limit_lv45, limit_lv50
    FROM support_card_effect_table WHERE id = ? AND type IN (8,15,16,17,18,19,25,26)
    ORDER BY type
  `);
  const unique = db.prepare(`
    SELECT lv, type_0 AS type0, value_0 AS value0, type_1 AS type1, value_1 AS value1
    FROM support_card_unique_effect WHERE id = ?
  `);
  const levels = db.prepare(`
    SELECT total_exp FROM support_card_level WHERE rarity = ? AND level > 0 ORDER BY level
  `);

  return {
    cards: cards.all().map(({ id, rarity, support_card_type, skill_set_id }) => {
      if (
        typeof id !== 'number' ||
        typeof rarity !== 'number' ||
        typeof skill_set_id !== 'number'
      ) {
        throw new Error('Invalid support card metadata.');
      }

      let skills = hints.all(id);
      // Companion only falls back to shared skill sets for ordinary training cards.
      if (!skills.length && support_card_type === 1 && skill_set_id > 0) {
        skills = sharedHints.all(skill_set_id);
      }

      return {
        id,
        rarity,
        hints: skills.map((row) => row.skill),
        effects: effects.all(id).map(({ effectType, ...values }) => ({
          effectType,
          values: Object.values(values)
        })),
        uniqueEffect: unique.get(id) ?? null
      };
    }),
    levels: [1, 2, 3].map((rarity) => levels.all(rarity).map((row) => row.total_exp))
  };
}

const [globalMaster, jpMaster] = process.argv.slice(2);
if (!globalMaster || !jpMaster) throw new Error('Provide both Global and JP master.mdb paths.');

for (const [region, file] of Object.entries({ global: globalMaster, jp: jpMaster })) {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const data = supportData(db);
    const output = `public/game-data/career-supports-${region}.json.gz`;
    await writeFile(output, gzipSync(JSON.stringify(data), { level: 9 }));
    console.log(`${data.cards.length} cards in ${output}`);
  } finally {
    db.close();
  }
}

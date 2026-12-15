// @vitest-environment node
import initSqlJs from 'sql.js';
import { expect, it } from 'vitest';
import { cardPotentialSkills, maxTalentLevel } from './build-potential-skills';

async function createMasterDatabase() {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run(`
    CREATE TABLE card_data (
      id INTEGER PRIMARY KEY,
      available_skill_set_id INTEGER NOT NULL,
      talent_group_id INTEGER NOT NULL
    );
    CREATE TABLE available_skill_set (
      id INTEGER PRIMARY KEY,
      available_skill_set_id INTEGER NOT NULL,
      skill_id INTEGER NOT NULL,
      need_rank INTEGER NOT NULL
    );
    CREATE TABLE card_talent_upgrade (
      talent_group_id INTEGER NOT NULL,
      talent_level INTEGER NOT NULL
    );
  `);
  return db;
}

it('excludes unreachable awakening levels and caps JP fallback ranks', async () => {
  const db = await createMasterDatabase();
  db.run(`
    INSERT INTO card_data VALUES (101301, 101301, 101301);
    INSERT INTO card_talent_upgrade VALUES (101301, 2), (101301, 3), (101301, 4), (101301, 5);
    INSERT INTO available_skill_set VALUES
      (1, 101301, 200172, 0),
      (2, 101301, 201182, 2),
      (3, 101301, 200561, 5),
      (4, 101301, 204262, 6),
      (5, 101301, 202481, 7);
  `);

  const globalCards = cardPotentialSkills(db);
  const cap = maxTalentLevel(db);

  db.run('INSERT INTO card_talent_upgrade VALUES (101301, 6), (101301, 7);');
  const jpCapped = cardPotentialSkills(db, cap);
  db.close();

  const expected = {
    card: 101301,
    skills: [
      [1, 200172],
      [2, 201182],
      [5, 200561]
    ]
  };
  expect(cap).toBe(5);
  expect(globalCards.get(101301)).toEqual(expected);
  expect(jpCapped.get(101301)).toEqual(expected);
});

// @vitest-environment node
import initSqlJs from 'sql.js';
import { expect, it } from 'vitest';
import { cardSkills, maxTalentLevel } from './build-skill-explorer-umas';

async function createMasterDatabase() {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run(`
    CREATE TABLE card_data (
      id INTEGER PRIMARY KEY,
      available_skill_set_id INTEGER NOT NULL,
      talent_group_id INTEGER NOT NULL
    );
    CREATE TABLE card_rarity_data (
      card_id INTEGER NOT NULL,
      skill_set INTEGER NOT NULL
    );
    CREATE TABLE skill_set (
      id INTEGER PRIMARY KEY,
      skill_id1 INTEGER NOT NULL
    );
    CREATE TABLE skill_data (
      id INTEGER PRIMARY KEY,
      unique_skill_id_1 INTEGER NOT NULL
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

it('excludes awakening skills whose need_rank has no card_talent_upgrade row', async () => {
  const db = await createMasterDatabase();
  db.run(`
    INSERT INTO card_data VALUES (101301, 101301, 101301);
    INSERT INTO card_rarity_data VALUES (101301, 101301);
    INSERT INTO skill_set VALUES (101301, 100131);
    INSERT INTO skill_data VALUES (900131, 100131);
    INSERT INTO card_talent_upgrade VALUES (101301, 2), (101301, 3), (101301, 4), (101301, 5);
    INSERT INTO available_skill_set VALUES
      (1, 101301, 200172, 0),
      (2, 101301, 201182, 2),
      (3, 101301, 200561, 5),
      (4, 101301, 204262, 6),
      (5, 101301, 202481, 7);
  `);

  const skills = cardSkills(db);
  const cap = maxTalentLevel(db);
  db.close();

  expect(cap).toBe(5);
  expect(skills.get(101301)).toEqual({
    card: 101301,
    unique: 900131,
    skills: [200172, 201182, 200561]
  });
});

it('caps JP fallback cards to the Global max talent level', async () => {
  const db = await createMasterDatabase();
  db.run(`
    INSERT INTO card_data VALUES (101301, 101301, 101301);
    INSERT INTO card_talent_upgrade VALUES
      (101301, 2), (101301, 3), (101301, 4), (101301, 5), (101301, 6), (101301, 7);
    INSERT INTO available_skill_set VALUES
      (1, 101301, 200172, 0),
      (2, 101301, 200561, 5),
      (3, 101301, 204262, 6),
      (4, 101301, 202481, 7);
  `);

  const capped = cardSkills(db, 5);
  db.close();

  expect(capped.get(101301)).toEqual({
    card: 101301,
    skills: [200172, 200561]
  });
});

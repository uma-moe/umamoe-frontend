import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { parseSupportCatalog } from '@/pages/companion/career/setup/setup-catalog';
import { supportLevels } from './support-levels';

const data = readFileSync('public/game-data/career-supports-global.json.gz');
const { supportCardLevels: levelsMap } = parseSupportCatalog(
  JSON.parse(gunzipSync(data).toString())
);
const ssr = { grade: 3, limitBreak: 0, levelsMap };

it('recovers a login-default level using actual XP and the current limit break', () => {
  const progress = supportLevels({ ...ssr, level: 1, experience: 23_884 });

  expect(progress).toEqual({ level: 29, currentCap: 30, nextCap: 35, xpToCap: 1 });
});

it('stops at the current cap and shows the next cap when XP reaches the threshold', () => {
  const progress = supportLevels({ ...ssr, level: null, experience: 23_885 });

  expect(progress).toEqual({ level: 30, currentCap: 30, nextCap: 35, xpToCap: 0 });
});

it('uses the right rarity curve and recognizes zero XP as a measured value', () => {
  const progress = supportLevels({ grade: 1, limitBreak: 0, experience: 0, levelsMap });

  expect(progress).toEqual({ level: 1, currentCap: 20, nextCap: 25, xpToCap: 2_910 });
});

it('has no next limit break at MLB even if the card still needs XP', () => {
  const progress = supportLevels({ grade: 2, limitBreak: 4, experience: 69_270, levelsMap });

  expect(progress).toEqual({ level: 44, currentCap: 45, nextCap: null, xpToCap: 5_720 });
});

it('trusts a recorded level over conflicting XP without claiming a precise amount left', () => {
  const progress = supportLevels({ ...ssr, level: 25, experience: 0 });

  expect(progress).toEqual({ level: 25, currentCap: 30, nextCap: 35, xpToCap: null });
});

it('knows a maxed card needs no XP from its recorded level alone', () => {
  const progress = supportLevels({ grade: 3, limitBreak: 4, level: 50 });

  expect(progress).toEqual({ level: 50, currentCap: 50, nextCap: null, xpToCap: 0 });
});

it('does not assume the cap as the current level when XP or thresholds are unavailable', () => {
  const expected = { level: null, currentCap: 30, nextCap: 35, xpToCap: null };
  expect(supportLevels(ssr)).toEqual(expected);
  expect(supportLevels({ ...ssr, level: 0, experience: -1 })).toEqual(expected);
  expect(supportLevels({ ...ssr, level: 1, experience: 100, levelsMap: null })).toEqual(expected);
});

it('leaves caps unknown for missing or incompatible rank data', () => {
  const expected = { level: 35, currentCap: null, nextCap: null, xpToCap: null };
  expect(supportLevels({ ...ssr, grade: 0, level: 35 })).toEqual(expected);
  expect(supportLevels({ ...ssr, limitBreak: null, level: 35 })).toEqual(expected);
  expect(supportLevels({ ...ssr, level: 35 })).toEqual(expected);
});

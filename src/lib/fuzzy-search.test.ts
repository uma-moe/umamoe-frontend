import { describe, expect, it } from 'vitest';
import { fuzzyFilter, fuzzySearch, type SearchText } from './fuzzy-search';

const skills: SearchText[] = [
  { label: 'Corner Recovery ○', keywords: 'skill 200352' },
  { label: 'Early Lead', keywords: 'skill 201601' },
  { label: 'Late Surger Corners ○', keywords: 'skill 201372' },
  { label: 'Late Surger Corners ◎', keywords: 'skill 201371' },
  { label: 'Late Surger Savvy ○', keywords: 'skill 201532' },
  {
    label: "Let's Pump Some Iron!",
    keywords: 'skill 210061',
    description: 'Gain speed late in a corner.'
  },
  { label: 'Swinging Maestro', keywords: 'skill 200351' },
  { label: 'Stamina to Spare', keywords: 'skill 100101111 evolved evo Swinging Maestro' }
];
const lateSurgerCorners = ['Late Surger Corners ○', 'Late Surger Corners ◎'];

function search(query: string): string[] {
  return fuzzySearch(skills, query, (skill) => skill).map((skill) => skill.label);
}

describe('fuzzySearch', () => {
  it.each(['late surger cor', 'late cor', 'corners late', 'LATE  COR', 'latesurgercor', 'lsc'])(
    'finds only the Late Surger Corners skills for "%s"',
    (query) => {
      expect(search(query)).toEqual(lateSurgerCorners);
    }
  );

  it.each([
    { typo: 'late surgr', expected: 'Late Surger Corners ○' },
    { typo: 'late sruger', expected: 'Late Surger Corners ○' },
    { typo: 'cornr recvery', expected: 'Corner Recovery ○' }
  ])('forgives the typo in "$typo"', ({ typo, expected }) => {
    expect(search(typo)).toContain(expected);
  });

  it('separates skill tiers by their symbol', () => {
    expect(search('late cor ◎')).toEqual(['Late Surger Corners ◎']);
  });

  it('puts the closest name first', () => {
    expect(search('swinging maestro')).toEqual(['Swinging Maestro', 'Stamina to Spare']);
    expect(search('corner')[0]).toBe('Corner Recovery ○');
  });

  it('ignores punctuation in names', () => {
    expect(search('lets pump')).toEqual(["Let's Pump Some Iron!"]);
  });

  it('matches descriptions only as a phrase', () => {
    expect(search('late in a corner')).toEqual(["Let's Pump Some Iron!"]);
    expect(search('gain corner')).toEqual([]);
  });

  it('does not guess IDs', () => {
    expect(search('200352')).toEqual(['Corner Recovery ○']);
    expect(search('200359')).toEqual([]);
  });

  it('returns nothing for unrelated text', () => {
    expect(search('xyzzy')).toEqual([]);
  });

  it('returns every item for a blank query', () => {
    expect(search('  ')).toHaveLength(skills.length);
  });
});

describe('fuzzyFilter', () => {
  it('keeps the original order', () => {
    const reversed = skills.toReversed();

    const matches = fuzzyFilter(reversed, 'swinging maestro', (skill) => skill);

    expect(matches.map((skill) => skill.label)).toEqual(['Stamina to Spare', 'Swinging Maestro']);
  });
});

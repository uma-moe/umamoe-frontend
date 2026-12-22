import { describe, expect, it } from 'vitest';
import profile from '../../../../tests/fixtures/resources/profile_catalog.json' with { type: 'json' };
import { readProfileCatalog } from '@/lib/game-data/profile/profile-catalog';
import { readLeagues, readRounds } from '../records/records-data';
import {
  activeCompetitions,
  activePhase,
  phaseLabel,
  reportProgress
} from './competition-progress';
import { leagueResults, meetingResults } from './results';

const period = { id: 4, phase: 1, start: 1000, end: 1999 };
const catalog = readProfileCatalog({
  ...profile,
  competitions: [
    { ...period, kind: 'cm', region: 'global' },
    { ...period, kind: 'cm', region: 'jp' },
    { ...period, kind: 'loh', region: 'jp' },
    { ...period, kind: 'loh', region: 'global', phase: 4 },
    { ...period, kind: 'cm', region: 'global', start: 5000 }
  ]
});

describe('competition calendar', () => {
  it('uses the entire final second and keeps regions and events distinct', () => {
    const active = activeCompetitions(catalog.competitions, 'loh', 1999);
    expect(activePhase(active, 4, 'JP')?.phase).toBe(1);
    expect(activePhase(active, 4, 'global')).toBeUndefined();
    expect(activePhase(active, 1, 'jp')).toBeUndefined();
    expect(activeCompetitions(catalog.competitions, 'loh', 2000)).toEqual([]);
  });

  it('keeps both CM calendars available without guessing dates for older catalogs', () => {
    const active = activeCompetitions(catalog.competitions, 'cm', 1000);
    expect(active.map((row) => row.region)).toEqual(['global', 'jp']);
    expect(activePhase(active, 4, 'JP')?.region).toBe('jp');
    expect(activeCompetitions(catalog.competitions, 'cm', 999)).toEqual([]);
    expect(readProfileCatalog(profile).competitions).toEqual([]);
  });

  it('distinguishes repeat cups by server and edition without splitting the rounds', () => {
    const stage = {
      kind: 'cm',
      region: 'jp',
      id: 1,
      start: Date.UTC(2026, 2),
      end: Date.UTC(2026, 3)
    };
    const catalog = readProfileCatalog({
      ...profile,
      meetingsJp: [
        { id: 1, name: 'CLASSIC' },
        { id: 5, name: 'CLASSIC' },
        { id: 7, name: 'DIRT' }
      ],
      competitions: [
        { ...stage, phase: 1 },
        { ...stage, phase: 2 },
        { ...stage, id: 5, phase: 1, start: Date.UTC(2026, 9), end: Date.UTC(2026, 10) }
      ]
    });

    expect(catalog.meetings.get(1)?.name).toBe('Taurus Cup');
    expect(catalog.meetingsJp.size).toBe(3);
    expect(catalog.meetingsJp.get(1)?.name).toBe('CLASSIC (Mar 2026)');
    expect(catalog.meetingsJp.get(5)?.name).toBe('CLASSIC (Oct 2026)');
    expect(catalog.meetingsJp.get(7)?.name).toBe('DIRT');
  });

  it('distinguishes registration and main-stage tally from a missing stage', () => {
    expect(phaseLabel('cm', 0)).toBe('Registration');
    expect(phaseLabel('loh', 1, 2)).toBe('Main stage tally');
    expect(phaseLabel('loh', null)).toBe('');
  });

  it('keeps an unplayed CM final pending even at full qualifying participation', () => {
    const rounds = readRounds(
      [1, 2, 3].map((round_no) => ({
        cm_id: 4,
        round_no,
        wins: round_no === 3 ? 0 : 40,
        losses: 0
      }))
    );
    const [before] = meetingResults(rounds, [], new Map());
    const [after] = meetingResults(
      [...rounds.slice(0, 2), ...readRounds([{ cm_id: 4, round_no: 3, wins: 0, losses: 1 }])],
      [],
      new Map()
    );
    if (!before || !after) throw new Error('Missing test cups');

    expect(reportProgress(before).finished).toBe(false);
    expect(reportProgress(after).finished).toBe(true);
  });

  it('does not mistake a current league ranking for a completed extra race', () => {
    const [final, active] = leagueResults(
      readLeagues([
        { heroes_id: 1, stage: 1, ranking: 24, league_score: 0 },
        { heroes_id: 2, stage: 2, final_info_json: { final_rank: 1 } }
      ]),
      []
    );
    if (!final || !active) throw new Error('Missing test leagues');

    expect(reportProgress(active).finished).toBe(false);
    expect(reportProgress(final).finished).toBe(true);
  });
});

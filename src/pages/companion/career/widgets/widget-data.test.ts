import { assert, describe, expect, it } from 'vitest';
import {
  buildLiveCareerViewModel,
  SAMPLE_CAREER_PACKET,
  SAMPLE_CAREER_TURN,
  type CareerGameCatalog
} from '../career-helper';
import { buildWidgetData } from './widget-data';
import { buildSampleCareerRacePreview } from '../career-race-odds';

const catalog: CareerGameCatalog = {
  characters: new Map(),
  supportCards: new Map(),
  skills: new Map(),
  racePrograms: new Map()
};

function sampleCareer() {
  const career = buildLiveCareerViewModel({
    turn: SAMPLE_CAREER_TURN,
    packet: SAMPLE_CAREER_PACKET,
    catalog,
    isSample: true
  });

  assert(career);

  return career;
}

describe('Career widget data', () => {
  it('names the five stats and exposes the training gains on the active turn', () => {
    const career = sampleCareer();
    const data = buildWidgetData(career, { previewFacility: 0 });

    expect(data.stats).toEqual({ speed: 782, stamina: 540, power: 694, guts: 412, wit: 628 });
    expect(data.statCaps.power).toBe(1400);
    expect(data.previewFacility).toBe(0);
    expect(data.facilities[0]).toMatchObject({
      facilityIndex: 0,
      statKey: 'speed',
      gains: { speed: 44, stamina: 0, power: 18, guts: 0, wit: 0 },
      failRate: 0
    });
    expect(data.facilities[0]?.partners[0]?.bond).toBe(95);
    expect(data.event).toBeNull();
    expect(JSON.parse(JSON.stringify(data))).toStrictEqual(data);
  });

  it('supplies race and selection data without capture or team identifiers', () => {
    const racePreview = buildSampleCareerRacePreview();
    const data = buildWidgetData(sampleCareer(), {
      racePreview,
      selectedFacility: 0,
      hoveredFacility: 1
    });

    expect(data.selectedFacility).toBe(0);
    expect(data.hoveredFacility).toBe(1);
    expect(data.racePreview?.name).toBe('Arima Kinen');
    assert(racePreview.runners[0]);
    expect(data.racePreview?.runners[0]?.stats.speed).toBe(racePreview.runners[0].stats[0]);
    expect(data.racePreview?.runners[0]).not.toHaveProperty('team_id');
    expect(JSON.stringify(data)).not.toContain(racePreview.capture_id);
  });

  it('uses the newer packet when the last training turn is stale', () => {
    const packet = {
      ...SAMPLE_CAREER_PACKET,
      turn: SAMPLE_CAREER_TURN.turn + 1,
      data: { chara_info: { speed: 826, vital: 0, skill_point: 0 } }
    };
    const career = buildLiveCareerViewModel({ turn: SAMPLE_CAREER_TURN, packet, catalog });

    assert(career);

    const data = buildWidgetData(career);

    expect(data.turn).toBe(packet.turn);
    expect(data.stats.speed).toBe(826);
    expect(data.energy).toBe(0);
    expect(data.skillPoints).toBe(0);
    expect(data.previewFacility).toBeNull();
    expect(data.facilities[0]?.failRate).toBeNull();
  });

  it('keeps new host fields, identifiers, private links and nested metadata out of widgets', () => {
    const career = sampleCareer();
    const marker = 'host-only-test-value';
    const event = { storyId: 7, title: 'Choice', choiceNumbers: [1, 2], capture_id: marker };
    const host = {
      ...career,
      accountId: marker,
      traineeImage: marker,
      gameToraUrl: marker,
      facilities: career.facilities.map((facility) => ({
        ...facility,
        metadata: marker,
        partners: facility.partners.map((partner) => ({ ...partner, image: marker }))
      })),
      deckPartners: career.deckPartners.map((partner) => ({ ...partner, image: marker })),
      learnedSkills: career.learnedSkills.map((skill) => ({ ...skill, icon: marker }))
    };

    const data = buildWidgetData(host, { event, hoveredChoice: 2 });

    expect(JSON.stringify(data)).not.toContain(marker);
    expect(data.event).toEqual({
      storyId: 7,
      title: 'Choice',
      choiceNumbers: [1, 2],
      hoveredChoice: 2
    });
    expect(data.event?.choiceNumbers).not.toBe(event.choiceNumbers);
  });
});

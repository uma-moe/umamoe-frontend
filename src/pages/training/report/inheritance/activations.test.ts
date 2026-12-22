import { describe, expect, it } from 'vitest';
import { recordedInheritance, inheritanceLuck } from './activations';
import type { InheritanceExpectation, InheritanceSource } from './expectation';

function source(positionId: number, probability: number): InheritanceSource {
  return {
    positionId,
    cardId: 100101,
    encodedId: 2000102,
    factorId: 200010,
    name: 'Right-Handed',
    type: 3,
    level: 2,
    affinity: 30,
    probability
  };
}

const estimate: InheritanceExpectation = {
  basis: 'base',
  affinity: 90,
  expectedPerRoll: 0.5,
  expectedPerRun: 1,
  sources: [source(10, 0.2), source(20, 0.3)]
};

describe('inheritance events', () => {
  it('keeps both sources of a spark but counts a retransmitted event once', () => {
    const factors = [
      { position_id: 10, factor_id: 2000102 },
      { position: 20, id: 200010, level: 2 }
    ];
    const event = {
      data: { unchecked_event_array: [{ event_contents_info: { effected_factor_array: factors } }] }
    };
    const log = { turns: [{ turn: 31, payload: { events: [event, event] } }] };

    const [classic] = recordedInheritance(log);
    if (!classic) throw new Error('Missing classic event');

    expect(classic.hits).toHaveLength(2);
    const result = inheritanceLuck(classic, estimate);
    expect(result?.odds.expected).toBeCloseTo(0.5);
    expect(result?.odds.tail).toBeCloseTo(0.06);
    expect(result?.whiteHits).toBe(2);
    expect(result?.matched.size).toBe(2);
  });

  it('reads streamed and nested home packets without attributing ambiguous sparks', () => {
    const events = recordedInheritance([
      {
        turn: 54,
        events: [{ data: { chara_info: { turn: 55 }, effected_factor_array: [2000102] } }]
      },
      { turn: 31, home: { single_mode_load_common: { effected_factor_array: [2000102] } } }
    ]);

    expect(events.map((event) => event.turn)).toEqual([31, 55]);
    const [classic] = events;
    if (!classic) throw new Error('Missing classic event');

    expect(inheritanceLuck(classic, estimate)?.matched.size).toBe(0);
    expect(inheritanceLuck(classic, null)).toBeNull();
  });

  it('does not count the initial inheritance, an empty placeholder or the final roll', () => {
    const rows = [
      { turn: 1, effected_factor_array: [103] },
      { turn: 31, home: { effected_factor_array: [] } },
      { turn: 55, home: { factor_id_array: [103] } },
      { turn: 72, effected_factor_array: [103] }
    ];

    expect(recordedInheritance(rows)).toEqual([]);
  });

  it('withholds odds for malformed, conflicting and unmatched activations', () => {
    const [partial, conflicting] = recordedInheritance([
      { turn: 31, effected_factor_array: [2000102, null] },
      { turn: 55, effected_factor_array: [103] },
      { turn: 55, effected_factor_array: [103, 203] }
    ]);
    if (!partial || !conflicting) throw new Error('Missing events');

    expect(partial.complete).toBe(false);
    expect(inheritanceLuck(partial, estimate)).toBeNull();
    expect(inheritanceLuck(conflicting, estimate)).toBeNull();
    expect(inheritanceLuck({ ...conflicting, complete: true }, estimate)).toBeNull();
  });
});

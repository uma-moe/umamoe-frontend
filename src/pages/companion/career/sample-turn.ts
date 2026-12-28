import type { LiveTrainingTurnPayload } from '../companion-live-state';

export const SAMPLE_CAREER_TURN: LiveTrainingTurnPayload = {
  capture_id: 'sample-turn-36',
  turn: 36,
  month: 6,
  card_id: 100601,
  scenario_id: 5,
  energy: 64,
  max_energy: 100,
  mood: 5,
  skill_points: 540,
  fans: 48200,
  evaluation_value: 14680,
  total_races: 5,
  win_count: 5,
  star: 4,
  stats: [782, 540, 694, 412, 628],
  stat_caps: [1600, 1200, 1400, 1200, 1300],
  conditions: [8, 7],
  aptitudes: {
    distance: [3, 7, 7, 6],
    style: [3, 7, 7, 4],
    ground: [7, 6]
  },
  scenario: {
    id: 5,
    state: {
      type: 'grand_masters',
      ready_to_absorb: false,
      unresolved_slots: 0,
      run: {
        pending_slots: [
          { color: 'Red', training: 'Speed', source: 'Training', turn: 31 },
          { color: 'Blue', training: 'Stamina', source: 'Training', turn: 32 },
          { color: 'Red', training: 'Speed', source: 'Training', turn: 33 },
          { color: 'Yellow', training: 'Wit', source: 'Training', turn: 34 },
          { color: 'Blue', training: 'Power', source: 'Training', turn: 35 },
          { color: 'Red', training: 'Speed', source: 'Training', turn: 36 }
        ],
        goddess_levels: [2, 1, 1]
      }
    }
  },
  facilities: [
    {
      facility: 0,
      level: 4,
      fail_rate: 0,
      gains: [44, 0, 18, 0, 0],
      total_gain: 62,
      partners: [
        { chara_id: 1, bond: 95 },
        { chara_id: 2, bond: 85 }
      ]
    },
    {
      facility: 1,
      level: 2,
      fail_rate: 0,
      gains: [0, 22, 0, 8, 0],
      total_gain: 30,
      partners: [{ chara_id: 3, bond: 72 }]
    },
    {
      facility: 2,
      level: 3,
      fail_rate: 0,
      gains: [0, 10, 28, 0, 0],
      total_gain: 38,
      partners: [
        { chara_id: 4, bond: 68 },
        { chara_id: 102, bond: 54 }
      ]
    },
    {
      facility: 3,
      level: 1,
      fail_rate: 4,
      gains: [6, 0, 6, 17, 0],
      total_gain: 29,
      partners: []
    },
    {
      facility: 4,
      level: 3,
      fail_rate: 0,
      gains: [10, 0, 0, 0, 29],
      total_gain: 39,
      partners: [
        { chara_id: 5, bond: 84 },
        { chara_id: 6, bond: 62 }
      ]
    }
  ],
  bond_pressures: [0.4, 0.25, 0.5, 0, 0.35],
  evaluations: [
    { chara_id: 1, bond: 95, training_facility: 0, story_step: 2, is_appear: true },
    { chara_id: 2, bond: 85, training_facility: 0, story_step: 3, is_appear: true },
    { chara_id: 3, bond: 72, training_facility: 1, story_step: 1, is_appear: true },
    { chara_id: 4, bond: 68, training_facility: 2, story_step: 0, is_appear: true },
    { chara_id: 5, bond: 84, training_facility: 4, story_step: 2, is_appear: true },
    { chara_id: 6, bond: 62, training_facility: 4, story_step: 1, is_appear: true },
    { chara_id: 102, bond: 54, training_facility: 2, story_step: 0, is_appear: true }
  ],
  deck: [
    { slot: 1, support_card_id: 30028 },
    { slot: 2, support_card_id: 30025 },
    { slot: 3, support_card_id: 30016 },
    { slot: 4, support_card_id: 30005 },
    { slot: 5, support_card_id: 30010 },
    { slot: 6, support_card_id: 30054 }
  ],
  skills: [
    { skill_id: 100061, level: 3 },
    { skill_id: 200532, level: 1 },
    { skill_id: 201651, level: 1 }
  ],
  reserved_races: [{ year: 2, program_id: 74 }]
};

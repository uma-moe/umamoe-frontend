import { CAREER_STAT_KEYS, type CareerStatKey } from '@/components/game/career-types';
import { readOrder } from './training-layout';

export const MATRIX_ROWS = [
  'evScore',
  'totalGain',
  'statBreakdown',
  'skillPoints',
  'energy',
  'failRate',
  'rainbows',
  'partners'
] as const;
export type MatrixRow = (typeof MATRIX_ROWS)[number];

export const MATRIX_LABELS: Record<MatrixRow, string> = {
  evScore: 'EV',
  totalGain: 'Total',
  statBreakdown: 'Stats',
  skillPoints: 'SP',
  energy: 'Energy',
  failRate: 'Fail %',
  rainbows: 'Bonus',
  partners: 'Partners'
};

export type NumberPlacement = 'start' | 'inline' | 'end';

export interface NumberStyle {
  size: number;
  position: NumberPlacement;
}

export interface HudNumbers {
  bond: NumberStyle;
  slots: Partial<Record<number, NumberStyle>>;
  stat: NumberStyle;
  splitStats: Partial<Record<CareerStatKey, NumberStyle>>;
  rating: NumberStyle;
  matrix: {
    order: MatrixRow[];
    evScore: number;
    totalGain: number;
    skillPoints: number;
    energy: number;
    failRate: number;
  };
}

export const BOND_SIZE_LIMIT = 400;
export const READING_SIZE_LIMIT = 250;
export const MIN_READING_SIZE = 75;
export const READING_STEP = 5;

function readSize(value: unknown, limit = READING_SIZE_LIMIT) {
  if (typeof value !== 'number' || value % READING_STEP !== 0) return 100;
  return value >= MIN_READING_SIZE && value <= limit ? value : 100;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readStyle(value: unknown, limit = READING_SIZE_LIMIT): NumberStyle {
  const saved = record(value) ? value : {};
  const position = saved.position;

  return {
    position: position === 'start' || position === 'end' ? position : 'inline',
    size: readSize(saved.size, limit)
  };
}

export function readHudNumbers(value: unknown): HudNumbers {
  const saved = record(value) ? value : {};
  const matrix = record(saved.matrix) ? saved.matrix : {};
  const splitStats: HudNumbers['splitStats'] = {};
  if (record(saved.splitStats)) {
    for (const key of CAREER_STAT_KEYS) {
      const style = saved.splitStats[key];
      if (record(style)) splitStats[key] = readStyle(style);
    }
  }

  const slots: HudNumbers['slots'] = {};
  if (record(saved.slots)) {
    for (let slot = 1; slot <= 6; slot++) {
      const style = saved.slots[slot];
      if (record(style)) slots[slot] = readStyle(style, BOND_SIZE_LIMIT);
    }
  }

  return {
    bond: readStyle(saved.bond, BOND_SIZE_LIMIT),
    slots,
    splitStats,
    stat: readStyle(saved.stat),
    rating: readStyle(saved.rating),
    matrix: {
      order: readOrder(matrix.order, MATRIX_ROWS),
      evScore: readSize(matrix.evScore),
      totalGain: readSize(matrix.totalGain),
      skillPoints: readSize(matrix.skillPoints),
      energy: readSize(matrix.energy),
      failRate: readSize(matrix.failRate)
    }
  };
}

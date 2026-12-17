export type CareerView = 'prep' | 'cockpit' | 'final_buy' | 'spark_reroll';

export interface CareerViewConditions {
  hasFactors: boolean;
  finalBuyOpen: boolean;
  hasCareer: boolean;
  hasPlan: boolean;
}

export function selectCareerView(conditions: CareerViewConditions): CareerView {
  if (conditions.hasFactors) return 'spark_reroll';
  if (conditions.finalBuyOpen) return 'final_buy';
  if (!conditions.hasCareer || !conditions.hasPlan) return 'prep';
  return 'cockpit';
}

export type CareerEndView = 'reroll' | 'finish' | null;

export const CAREER_END_VIEW: Record<CareerView, CareerEndView> = {
  prep: null,
  cockpit: null,
  final_buy: 'finish',
  spark_reroll: 'reroll'
};

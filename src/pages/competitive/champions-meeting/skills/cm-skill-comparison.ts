import type { SkillDetail } from '../cm-exploration';

export type SkillDistribution = {
  id: number;
  detail?: SkillDetail;
  bins: number[];
  total: number;
  timing?: { mean: number; median: number };
  /** The share of the skill's learners whose first activation falls in each bucket. */
  learnerShares?: number[];
};

/** `peak` draws every skill to its own busiest bucket; `learners` draws them all as shares of their learners. */
export type ComparisonScale = 'peak' | 'learners';

// Distinct dashes keep the legend usable without relying on hue alone.
const firstStyle = { color: 'var(--comparison-blue)', dash: '' };
const seriesStyles = [
  firstStyle,
  { color: 'var(--comparison-amber)', dash: '8 4' },
  { color: 'var(--comparison-pink)', dash: '2 4' },
  { color: 'var(--comparison-teal)', dash: '10 3 2 3' },
  { color: 'var(--comparison-purple)', dash: '5 3' },
  { color: 'var(--comparison-yellow)', dash: '12 4' }
];

export function comparisonLines(
  distributions: SkillDistribution[],
  scale: ComparisonScale = 'peak'
) {
  // By learners every line is measured against the tallest bucket of them all, so a skill that rarely activates
  // stays as low as it is.
  const sharedPeak =
    scale === 'learners'
      ? Math.max(0, ...distributions.flatMap((series) => series.learnerShares ?? []))
      : 0;

  const lines = distributions.map((series, index) => {
    const appearance = seriesStyles[index % seriesStyles.length] ?? firstStyle;
    const values =
      scale === 'learners' ? (series.learnerShares ?? series.bins.map(() => 0)) : series.bins;
    const peak = scale === 'learners' ? sharedPeak : Math.max(0, ...series.bins);
    const normalizedBins = values.map((value) => (peak ? value / peak : 0));

    return {
      ...series,
      ...appearance,
      normalizedBins,
      path: normalizedBins
        .map(
          (height, bucket) =>
            (bucket === 0 ? 'M' : 'L') + (bucket * 10 + 5) + ',' + (96 - height * 72).toFixed(2)
        )
        .join(' ')
    };
  });

  /** What the top of the chart stands for: a skill's own peak, or this share of its learners. */
  return { lines, top: scale === 'learners' ? sharedPeak : 1 };
}

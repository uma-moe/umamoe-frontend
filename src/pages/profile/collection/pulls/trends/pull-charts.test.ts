import { expect, it } from 'vitest';
import { distributionOption, luckOption, volumeOption } from './pull-charts';
import { volume } from './pull-stats';

const buckets = [
  { key: '2026-03', label: 'Mar 26', ...volume(3, 1) },
  { key: '2026-04', label: 'Apr 26', ...volume() },
  { key: '2026-05', label: 'May 26', ...volume(5, 2) }
];

it('plots the running total and period volume on one date axis with distinct colors', () => {
  const chart = volumeOption({ buckets, unit: 'pulls', dark: true, bars: false });

  expect(chart.xAxis).toMatchObject({ data: ['Mar 26', 'Apr 26', 'May 26'] });
  expect(chart.yAxis).toHaveLength(2);
  expect(chart.series).toMatchObject([
    { type: 'line', data: [3, 3, 8], lineStyle: { color: '#64b5f6' } },
    { type: 'bar', data: [3, 0, 5], itemStyle: { color: '#ce93d8' }, yAxisIndex: 1 }
  ]);
});

it('applies free pull deductions to both carat series', () => {
  const chart = volumeOption({ buckets, unit: 'carats', dark: false, bars: false });

  expect(chart.series).toMatchObject([
    { type: 'line', data: [300, 300, 750] },
    { type: 'bar', data: [300, 0, 450] }
  ]);
});

it('keeps bars on a single scale for one period or the explicit bars view', () => {
  const single = volumeOption({
    buckets: buckets.slice(0, 1),
    unit: 'carats',
    dark: false,
    bars: false
  });
  const periods = volumeOption({ buckets, unit: 'pulls', dark: true, bars: true });

  expect(single.series).toMatchObject([{ type: 'bar', data: [300] }]);
  expect(periods.series).toMatchObject([{ type: 'bar', data: [3, 0, 5] }]);
  expect(single.yAxis).toMatchObject({ type: 'value' });
  expect(periods.yAxis).toMatchObject({ type: 'value' });
});

it('keeps the final pull number inside the timeline and centers an isolated pull', () => {
  const trend = [99999, 100000].map((pull) => ({
    pull,
    date: '2026-03-01',
    count: pull,
    average: 1.24
  }));

  const timeline = luckOption(trend, true, null, true);
  const single = luckOption(trend.slice(0, 1), true, null, true);

  expect(timeline.xAxis).toMatchObject({
    axisLabel: { showMaxLabel: true, alignMaxLabel: 'right' }
  });
  expect(single.xAxis).toMatchObject({
    boundaryGap: true,
    axisLabel: { alignMaxLabel: 'center' }
  });
});

const distribution = {
  count: 8,
  average: 1.25,
  percentile: 0.6,
  points: [
    { average: 1, probability: 0.4 },
    { average: 1.25, probability: 0.4 },
    { average: 1.5, probability: 0.2 }
  ]
};

it('shades the curve through the personal marker and leaves the full curve inspectable', () => {
  const chart = distributionOption(distribution, true, 1);

  expect(chart.series).toMatchObject([
    {
      name: 'Base odds',
      data: [
        [1, 0.4],
        [1.25, 0.4],
        [1.5, 0.2]
      ]
    },
    {
      silent: true,
      areaStyle: { color: '#ffb74d' },
      data: [
        [1, 0.4],
        [1.25, 0.4]
      ]
    },
    { name: 'You', data: [[1.25, 0.4]] }
  ]);
});

it('shades the full visible curve when the personal average exceeds the plotted range', () => {
  const chart = distributionOption({ ...distribution, average: 1.875, percentile: 1 }, false, null);

  expect(chart.series).toMatchObject([
    { name: 'Base odds' },
    {
      data: [
        [1, 0.4],
        [1.25, 0.4],
        [1.5, 0.2]
      ]
    },
    { name: 'You', data: [] }
  ]);
});

it('keeps discrete pull probabilities as bars without curve shading', () => {
  const chart = distributionOption({ ...distribution, count: 4 }, true, null);

  expect(chart.xAxis).toMatchObject({ min: 0.875, max: 1.625 });
  expect(chart.series).toMatchObject([{ type: 'bar' }, { type: 'scatter' }]);
});

it('colors the percentile label by its displayed rank and preserves the personal marker', () => {
  const chart = distributionOption({ ...distribution, percentile: 0.746 }, true, null);

  expect(chart.series).toMatchObject([
    {
      markLine: {
        data: [
          { lineStyle: { type: 'dashed' } },
          {
            label: { formatter: 'P75 vs standard singles', color: 'var(--parse-purple)' },
            lineStyle: { color: '#ffb74d' }
          }
        ]
      }
    },
    { areaStyle: { color: '#ffb74d' } },
    { name: 'You', itemStyle: { color: '#ffb74d' } }
  ]);
});

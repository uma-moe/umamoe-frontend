import type { EChartsCoreOption } from 'echarts/core';
import { baseChartOption, chartTheme } from '@/components/charts/chart-theme';
import { chartTooltipContent, chartTooltipStyle } from '@/components/charts/chart-tooltip';
import { fields, recordDate } from '../../../records/records-data';
import type { Bucket, Unit } from './pull-stats';
import { baseOdds, percentileLabel, rateLabel, type Distribution, type Trend } from './pull-luck';

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

function pointIndex(params: unknown): number {
  if (!Array.isArray(params)) return -1;
  for (const param of params) {
    if (fields(param) && typeof param.dataIndex === 'number') return param.dataIndex;
  }
  return -1;
}

function plot(dark: boolean, labels: string[], format: (i: number) => string) {
  const theme = chartTheme(dark);
  return {
    ...baseChartOption(dark),
    animation: false,
    grid: { left: 4, right: 12, top: 12, bottom: 3, containLabel: true },
    tooltip: {
      ...chartTooltipStyle(dark),
      trigger: 'axis',
      confine: true,
      formatter: (params: unknown) => format(pointIndex(params))
    },
    xAxis: {
      type: 'category',
      data: labels,
      axisLine: { lineStyle: { color: theme.grid } },
      axisTick: { show: false },
      axisLabel: { ...theme.text, fontSize: 11, hideOverlap: true }
    },
    yAxis: {
      type: 'value',
      minInterval: 1,
      splitNumber: 3,
      axisLabel: {
        ...theme.text,
        fontSize: 11,
        formatter: (value: number) => compact.format(value)
      },
      splitLine: { lineStyle: { color: theme.grid } }
    }
  };
}

function colors(dark: boolean) {
  return dark
    ? {
        game: '#64b5f6',
        you: '#ffbf57',
        community: '#ce93d8',
        carats: '#bc9cff',
        background: '#161616'
      }
    : {
        game: '#176bb3',
        you: '#945300',
        community: '#8040a4',
        carats: '#7143a6',
        background: '#ffffff'
      };
}

export function volumeOption({
  buckets,
  unit,
  dark,
  matched,
  community,
  bars
}: {
  buckets: Bucket[];
  unit: Unit;
  dark: boolean;
  matched: boolean;
  community: boolean;
  bars: boolean;
}): EChartsCoreOption {
  const palette = colors(dark);
  const color = unit === 'pulls' ? palette.game : palette.carats;
  const showBars = bars || matched || buckets.length === 1;
  const theme = chartTheme(dark);
  let total = 0;
  const cumulative = buckets.map((bucket) => {
    if (!bucket.pulls && community) return null;
    total += bucket[unit];
    return total;
  });
  const option = plot(
    dark,
    buckets.map((b) => b.label),
    (i) => {
      const row = buckets[i];
      if (!row) return '';
      const sum = cumulative[i];
      const rows = [];
      if (!showBars && sum != null) {
        rows.push({
          label: unit === 'pulls' ? 'Total pulls to date' : 'Est. carats to date',
          value: sum.toLocaleString()
        });
      }
      if (!row.pulls) rows.push({ label: community ? 'No published data' : 'No synced pulls' });
      else {
        rows.push({ label: 'Pulls', value: row.pulls.toLocaleString() });
        if (!matched) rows.push({ label: 'Reported free', value: row.free.toLocaleString() });
        rows.push({
          label: matched ? 'Carats at full price' : 'Est. carats',
          value: row.carats.toLocaleString()
        });
      }
      return chartTooltipContent(row.key, rows);
    }
  );
  const perPeriod = {
    type: 'bar',
    name: unit === 'pulls' ? 'Pulls' : 'Est. carats',
    data: buckets.map((b) => (community && !b.pulls ? null : b[unit])),
    barMaxWidth: 34,
    barWidth: '64%',
    itemStyle: { color, borderRadius: [2, 2, 0, 0] }
  };
  if (showBars) return { ...option, series: [perPeriod] };

  const interval = Math.max(0, Math.ceil(buckets.length / 5) - 1);
  const x = {
    ...option.xAxis,
    axisLabel: { ...option.xAxis.axisLabel, interval, showMaxLabel: true, margin: 10 }
  };
  const dotSize = buckets.length > 18 ? 0 : 5;
  let last = cumulative.length - 1;
  while (last >= 0 && cumulative[last] === null) last--;
  return {
    ...option,
    grid: [
      { left: 42, right: 18, top: 12, bottom: '40%' },
      { left: 42, right: 18, top: '69%', bottom: 24 }
    ],
    axisPointer: { link: [{ xAxisIndex: 'all' }] },
    xAxis: [
      { ...x, axisLabel: { show: false } },
      { ...x, gridIndex: 1 }
    ],
    yAxis: [
      {
        ...option.yAxis,
        splitNumber: 3,
        splitLine: { lineStyle: { color: theme.grid, type: 'dashed' } }
      },
      {
        ...option.yAxis,
        gridIndex: 1,
        splitNumber: 1,
        max: 'dataMax',
        axisLabel: {
          ...option.yAxis.axisLabel,
          showMinLabel: false,
          showMaxLabel: true,
          interval: 0
        },
        splitLine: { show: false }
      }
    ],
    series: [
      {
        type: 'line',
        name: unit === 'pulls' ? 'Running total' : 'Est. carats to date',
        data: cumulative,
        symbol: 'circle',
        symbolSize: (_: unknown, params: { dataIndex: number }) =>
          params.dataIndex === last ? 8 : dotSize,
        showAllSymbol: true,
        itemStyle: { color, borderWidth: 1.5, borderColor: palette.background },
        lineStyle: { color, width: 2.5 },
        areaStyle: { color, opacity: 0.09 },
        z: 4
      },
      {
        ...perPeriod,
        xAxisIndex: 1,
        yAxisIndex: 1,
        itemStyle: { ...perPeriod.itemStyle, opacity: 0.62 }
      }
    ]
  };
}

function benchmarks(dark: boolean, community: number | null, range: [number, number]) {
  const palette = colors(dark);
  const data = [];
  if (community !== null && community >= range[0] && community <= range[1]) {
    data.push({
      xAxis: community,
      lineStyle: { color: palette.community, width: 2, type: 'dotted' }
    });
  }
  data.push({
    xAxis: baseOdds.average,
    lineStyle: { color: palette.game, width: 1.75, type: 'dashed' }
  });
  return data;
}

export function luckOption(
  trend: Trend,
  dark: boolean,
  community: number | null,
  standard: boolean
): EChartsCoreOption {
  const palette = colors(dark);
  const option = plot(
    dark,
    trend.map((p) => '#' + p.pull.toLocaleString()),
    (i) => {
      const point = trend[i];
      if (!point) return '';
      return chartTooltipContent(
        'Pull ' + point.pull.toLocaleString() + ' / ' + recordDate(point.date),
        [
          { label: 'Your average', value: point.average?.toFixed(3) ?? '-' },
          { label: 'Community', value: community?.toFixed(3) ?? '-' },
          { label: 'Game odds', value: standard ? baseOdds.average.toFixed(3) : '-' },
          { label: 'Known pulls', value: point.count.toLocaleString() }
        ]
      );
    }
  );
  return {
    ...option,
    yAxis: {
      ...option.yAxis,
      scale: true,
      minInterval: 0.01,
      axisLabel: { ...option.yAxis.axisLabel, formatter: (n: number) => Number(n.toFixed(2)) }
    },
    xAxis: { ...option.xAxis, boundaryGap: trend.length < 2 },
    series: [
      {
        type: 'line',
        name: 'You',
        showSymbol: trend.length === 1,
        data: trend.map((p) => p.average),
        itemStyle: { color: palette.you },
        lineStyle: { color: palette.you, width: 2.25 }
      },
      ...(standard
        ? [
            {
              type: 'line',
              name: 'Game odds',
              showSymbol: false,
              data: trend.map(() => baseOdds.average),
              lineStyle: { color: palette.game, type: 'dashed' },
              itemStyle: { color: palette.game }
            }
          ]
        : []),
      ...(community === null
        ? []
        : [
            {
              type: 'line',
              name: 'Community',
              showSymbol: false,
              data: trend.map(() => community),
              lineStyle: { color: palette.community, type: 'dotted' },
              itemStyle: { color: palette.community }
            }
          ])
    ]
  };
}

export function distributionOption(
  distribution: Distribution,
  dark: boolean,
  community: number | null
): EChartsCoreOption {
  const { points, average, percentile } = distribution;
  const palette = colors(dark);
  const option = plot(dark, [], (i) => {
    const point = points[i];
    if (!point) return '';
    return chartTooltipContent('Average rarity ' + point.average.toFixed(3), [
      { label: 'Chance', value: rateLabel(point.probability) },
      { label: 'Your average', value: average.toFixed(3) },
      { label: 'Community', value: community?.toFixed(3) ?? '-' },
      { label: 'Game odds', value: baseOdds.average.toFixed(3) }
    ]);
  });

  const start = points[0]?.average ?? 1;
  const end = points.at(-1)?.average ?? 3;
  const position = Math.min(end, Math.max(start, average));
  const relative = (position - start) / (end - start);
  let align = 'center';
  if (relative < 0.27) align = 'left';
  if (relative > 0.73) align = 'right';
  const discrete = distribution.count < 8;
  if (discrete && relative < 0.37) align = 'left';
  if (discrete && relative > 0.63) align = 'right';
  const marker = points.find((p) => p.average === average);
  const reference = benchmarks(dark, community, [start, end]);
  const data = points.map((p) => [p.average, p.probability]);
  return {
    ...option,
    grid: { left: 10, right: 10, top: 30, bottom: 24 },
    xAxis: {
      ...option.xAxis,
      type: 'value',
      data: undefined,
      min: discrete ? start - 0.45 / distribution.count : start,
      max: discrete ? end + 0.45 / distribution.count : end,
      splitNumber: 5,
      splitLine: { show: false },
      axisLabel: {
        ...option.xAxis.axisLabel,
        showMinLabel: false,
        showMaxLabel: false,
        formatter: (n: number) => Number(n.toFixed(3))
      }
    },
    yAxis: { type: 'value', show: false, min: 0, max: ({ max }: { max: number }) => max * 1.03 },
    series: [
      {
        name: 'Base odds',
        ...(discrete
          ? {
              type: 'bar',
              barMaxWidth: 28,
              barWidth: '50%',
              itemStyle: { color: palette.game, opacity: 0.6 }
            }
          : {
              type: 'line',
              showSymbol: false,
              smooth: 0.3,
              itemStyle: { color: palette.game },
              lineStyle: { color: palette.game, width: 2.25 },
              areaStyle: { color: palette.game, opacity: 0.14 }
            }),
        data,
        markLine: {
          silent: true,
          precision: 7,
          symbol: 'none',
          animation: false,
          label: { show: false },
          data: [
            ...reference,
            {
              xAxis: position,
              lineStyle: { color: palette.you, width: 2, type: 'solid' },
              label: {
                show: true,
                formatter: percentileLabel(percentile),
                align,
                position: 'end',
                fontWeight: 700,
                fontSize: 12,
                color: palette.you
              }
            }
          ]
        }
      },
      {
        type: 'scatter',
        name: 'You',
        silent: true,
        tooltip: { show: false },
        data: marker ? [[position, marker.probability]] : [],
        symbolSize: 10,
        itemStyle: {
          color: palette.you,
          borderWidth: 1.5,
          borderColor: palette.background,
          opacity: 1
        },
        z: 5
      }
    ]
  };
}

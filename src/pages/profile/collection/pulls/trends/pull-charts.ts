import type { EChartsCoreOption } from 'echarts/core';
import { baseChartOption, chartTheme } from '@/components/charts/chart-theme';
import { chartTooltipContent, chartTooltipStyle } from '@/components/charts/chart-tooltip';
import { fields, recordDate } from '../../../records/records-data';
import type { Bucket, Unit } from './pull-stats';
import { chanceLabel, type Distribution, type Trend } from './pull-luck';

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
  const colors = dark
    ? { pulls: '#64b5f6', carats: '#c2a3ff' }
    : { pulls: '#1670b8', carats: '#7143a6' };
  const option = plot(
    dark,
    buckets.map((b) => b.label),
    (i) => {
      const row = buckets[i];
      if (!row) return '';
      if (!row.pulls)
        return chartTooltipContent(row.key, [
          { label: community ? 'No published data' : 'No synced pulls' }
        ]);
      return chartTooltipContent(row.key, [
        { label: 'Pulls', value: row.pulls.toLocaleString() },
        ...(matched ? [] : [{ label: 'Reported free', value: row.free.toLocaleString() }]),
        {
          label: matched ? 'Carats at full price' : 'Est. carats',
          value: row.carats.toLocaleString()
        }
      ]);
    }
  );
  const showBars = bars || matched;
  const color = colors[unit];
  const series = {
    name: unit === 'pulls' ? 'Pulls' : 'Est. carats',
    data: buckets.map((b) => (community && !b.pulls ? null : b[unit]))
  };

  if (showBars) {
    return {
      ...option,
      series: [
        {
          ...series,
          type: 'bar',
          barMaxWidth: 40,
          barWidth: '66%',
          itemStyle: { color, borderRadius: [3, 3, 0, 0] }
        }
      ]
    };
  }

  return {
    ...option,
    xAxis: { ...option.xAxis, boundaryGap: buckets.length < 2 },
    series: [
      {
        ...series,
        type: 'line',
        symbol: 'circle',
        symbolSize: (value: number) =>
          value === 0 ? 2 : Math.max(4, Math.min(7, 150 / buckets.length)),
        showAllSymbol: true,
        itemStyle: { color },
        lineStyle: { color, width: 2 },
        areaStyle: { color, opacity: 0.1 }
      }
    ]
  };
}

export function luckOption(trend: Trend, dark: boolean): EChartsCoreOption {
  const points = trend.points;
  const option = plot(
    dark,
    points.map((p) => '#' + p.pull.toLocaleString()),
    (i) => {
      const p = points[i];
      if (!p) return '';
      const rows = [{ label: '3★ / SSR', value: p.hits + ' of ' + p.count.toLocaleString() }];
      if (p.expected !== null) rows.push({ label: 'Expected', value: p.expected.toFixed(2) });
      rows.push({ label: 'Hit rate', value: ((100 * p.hits) / p.count).toFixed(2) + '%' });
      return chartTooltipContent(
        'Pull ' + p.pull.toLocaleString() + ' / ' + recordDate(p.date),
        rows
      );
    }
  );
  const color = dark ? '#ffbf57' : '#9b5b00';
  const theme = chartTheme(dark);
  return {
    ...option,
    xAxis: { ...option.xAxis, boundaryGap: points.length < 2 },
    series: [
      {
        type: 'line',
        name: 'Expected',
        data: points.map((p) => p.expected),
        showSymbol: points.length === 1,
        lineStyle: { type: 'dashed', width: 1.75, color: theme.text.color },
        itemStyle: { color: theme.text.color }
      },
      {
        type: 'line',
        name: '3★ / SSR',
        data: points.map((p) => p.hits),
        step: 'end',
        showSymbol: points.length === 1,
        symbol: 'circle',
        symbolSize: 6,
        lineStyle: { width: 2.5, color },
        itemStyle: { color }
      }
    ]
  };
}

export function distributionOption(distribution: Distribution, dark: boolean): EChartsCoreOption {
  const { points, actual, expected } = distribution;
  const theme = chartTheme(dark);
  const curve = dark ? '#64b5f6' : '#1670b8';
  const marker = dark ? '#ffbf57' : '#9b5b00';
  const option = plot(dark, [], (index) => {
    const point = points[index];
    if (!point) return '';
    const count = point.hits;
    return chartTooltipContent(
      count + ' ' + (count === 1 ? 'hit' : 'hits') + (count === actual.hits ? ' (you)' : ''),
      [
        { label: 'Exactly ' + count, value: chanceLabel(point.probability) },
        { label: count + ' or fewer', value: chanceLabel(point.atMost) },
        { label: count + ' or more', value: chanceLabel(point.atLeast) }
      ]
    );
  });
  const start = points[0]?.hits ?? 0;
  const end = points.at(-1)?.hits ?? 0;
  const position = (actual.hits - start) / (end - start);
  let align = 'center';
  if (position < 0.18) align = 'left';
  if (position > 0.82) align = 'right';
  return {
    ...option,
    grid: { ...option.grid, top: 25, right: 14 },
    xAxis: {
      ...option.xAxis,
      type: 'value',
      data: undefined,
      min: start,
      max: end,
      minInterval: 1,
      splitNumber: 7,
      splitLine: { show: false }
    },
    yAxis: {
      ...option.yAxis,
      minInterval: undefined,
      axisLabel: {
        ...option.yAxis.axisLabel,
        formatter: (value: number) => Number(value.toFixed(2)) + '%'
      }
    },
    series: [
      {
        type: 'line',
        name: 'Chance',
        smooth: 0.36,
        showSymbol: false,
        data: points.map((p) => [p.hits, p.probability * 100]),
        itemStyle: { color: curve },
        lineStyle: { width: 2.5, color: curve },
        areaStyle: { color: curve, opacity: 0.15 },
        markLine: {
          silent: true,
          symbol: 'none',
          animation: false,
          label: { show: false },
          data: [
            { xAxis: expected, lineStyle: { color: theme.text.color, width: 1.5, type: 'dashed' } },
            {
              xAxis: actual.hits,
              lineStyle: { color: marker, width: 1.5, type: 'solid' },
              label: {
                show: true,
                formatter: 'You (' + actual.hits + ')',
                color: marker,
                align,
                fontWeight: 700,
                fontSize: 12,
                position: 'end'
              }
            }
          ]
        }
      },
      {
        type: 'scatter',
        name: 'Your result',
        silent: true,
        tooltip: { show: false },
        data: [[actual.hits, actual.probability * 100]],
        symbolSize: 10,
        itemStyle: {
          color: marker,
          borderWidth: 1.5,
          borderColor: dark ? '#161616' : '#fff',
          opacity: 1
        },
        z: 5
      }
    ]
  };
}

import type { EChartsCoreOption } from 'echarts/core';
import { baseChartOption, chartTheme } from '@/components/charts/chart-theme';
import { chartTooltipContent, chartTooltipStyle } from '@/components/charts/chart-tooltip';
import { fields, recordDate } from '../../../records/records-data';
import type { Bucket, Trend, Unit } from './pull-stats';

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

export function volumeOption(
  buckets: Bucket[],
  unit: Unit,
  dark: boolean,
  matched: boolean
): EChartsCoreOption {
  const colors = dark
    ? { pulls: '#64b5f6', carats: '#c2a3ff' }
    : { pulls: '#1670b8', carats: '#7143a6' };
  const option = plot(
    dark,
    buckets.map((b) => b.label),
    (i) => {
      const row = buckets[i];
      if (!row) return '';
      if (!row.pulls) return chartTooltipContent(row.key, [{ label: 'No records' }]);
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
  return {
    ...option,
    series: [
      {
        type: 'bar',
        name: unit === 'pulls' ? 'Pulls' : 'Est. carats',
        data: buckets.map((b) => b[unit]),
        barMaxWidth: 40,
        barWidth: '66%',
        itemStyle: {
          color: colors[unit],
          borderRadius: [3, 3, 0, 0]
        }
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

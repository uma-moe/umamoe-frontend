import type { EChartsCoreOption } from 'echarts/core';
import type { DailyActivity } from '@/lib/activity/activity-types';
import { compactNumber, decimalNumber, formatDuration, wholeNumber } from '@/lib/activity/activity';
import { chartTheme } from '@/components/charts/chart-theme';
import { chartTooltipContent } from '@/components/charts/chart-tooltip';
import { insideZoom } from '@/components/charts/echarts-zoom';

const dayLabel = new Intl.DateTimeFormat(undefined, {
  timeZone: 'UTC',
  month: 'short',
  day: 'numeric'
});

export function activityDailyChartOption(daily: DailyActivity[], dark: boolean): EChartsCoreOption {
  const theme = chartTheme(dark);
  const tokens = getComputedStyle(document.documentElement);
  const fans = tokens.getPropertyValue('--accent-warning').trim();
  const active = tokens.getPropertyValue('--accent-primary').trim();
  const bias = tokens.getPropertyValue('--text-primary').trim();

  const maxFans = Math.max(0, ...daily.map((point) => point.fan_gain));
  const maxActive = Math.max(0, ...daily.map((point) => point.active_seconds));
  const points = daily
    .toSorted((a, b) => a.day.localeCompare(b.day))
    .map((point) => {
      const fanShare = maxFans ? point.fan_gain / maxFans : 0;
      const activeShare = maxActive ? point.active_seconds / maxActive : 0;

      return {
        point,
        date: dayLabel.format(new Date(point.day)),
        fanShare,
        activeShare,
        bias: fanShare - activeShare
      };
    });

  function axisLabel(value: number): string {
    if (value > 0) return maxFans ? compactNumber((maxFans * value) / 100) : '';
    if (value < 0) return maxActive ? formatDuration((maxActive * -value) / 100) : '';

    return '0';
  }

  function tooltip(params: { dataIndex: number }[]): string {
    const selected = points[params[0]?.dataIndex ?? -1];
    if (!selected) return '';

    const { point, date } = selected;
    return chartTooltipContent(`${date} UTC`, [
      { label: 'Fan gain', value: wholeNumber(point.fan_gain), color: fans },
      { label: 'Active time', value: formatDuration(point.active_seconds), color: active },
      { label: 'Bias', value: `${decimalNumber(selected.bias * 100)} pp`, color: bias },
      { label: 'Careers', value: wholeNumber(point.careers) },
      { label: 'Sessions', value: wholeNumber(point.sessions) }
    ]);
  }

  const line = {
    type: 'line',
    showSymbol: points.length <= 7,
    symbol: 'circle',
    symbolSize: 5
  };

  return {
    animation: false,
    textStyle: theme.text,
    grid: { left: 52, right: 12, top: 12, bottom: 28 },
    tooltip: { ...theme.tooltip, trigger: 'axis', formatter: tooltip },
    dataZoom: insideZoom(),
    xAxis: {
      type: 'category',
      data: points.map((point) => point.date),
      axisLabel: {
        color: theme.text.color,
        fontSize: 11,
        hideOverlap: true,
        showMaxLabel: true,
        alignMaxLabel: 'right'
      },
      axisLine: { onZero: false, lineStyle: { color: theme.grid } },
      axisTick: { show: false }
    },
    yAxis: {
      type: 'value',
      min: -100,
      max: 100,
      interval: 50,
      axisLabel: { color: theme.text.color, fontSize: 11, formatter: axisLabel },
      splitLine: { lineStyle: { color: theme.grid } }
    },
    series: [
      {
        ...line,
        name: 'Fan gain',
        data: points.map(({ fanShare }) => fanShare * 100),
        itemStyle: { color: fans },
        lineStyle: { width: 2 },
        areaStyle: { opacity: 0.12 }
      },
      {
        ...line,
        name: 'Bias',
        // Keep the relative difference in the center third of the plot.
        data: points.map(({ bias }) => bias * 34),
        itemStyle: { color: bias },
        lineStyle: { width: 1.5 }
      },
      {
        ...line,
        name: 'Active time',
        data: points.map(({ activeShare }) => -activeShare * 100),
        itemStyle: { color: active },
        lineStyle: { width: 2, type: 'dashed' },
        areaStyle: { opacity: 0.12 }
      }
    ]
  };
}

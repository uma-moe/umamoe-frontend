import type { TeamDistributionResponse, TeamRate } from '../../hakuraku-types';
import {
  FIELD_BIN_COUNT,
  formatBinEdge,
  formatPercentileLabel,
  percentileAt,
  percentileOfWinRate,
  sliceBellCurve,
  type FieldRange
} from './field-range';

export const EXPANDED_FIELD_GRID = { top: 38, right: 16, bottom: 48, left: 46 } as const;
export const INLINE_FIELD_GRID = { top: 28, right: 14, bottom: 38, left: 38 } as const;
export const EXPANDED_PERCENTILE_GRID = { top: 38, right: 16, bottom: 48, left: 46 } as const;
export const INLINE_PERCENTILE_GRID = { top: 28, right: 14, bottom: 38, left: 38 } as const;

type TooltipParam = {
  dataIndex?: number;
  value?: [number, number] | number;
};

export function fieldChart(
  distribution: TeamDistributionResponse | undefined,
  population: TeamRate | undefined,
  dark: boolean,
  mobile: boolean,
  range?: FieldRange,
  animate = true
) {
  const ink = dark ? '#aebdd0' : '#475569';
  const strongBar = dark ? '#65c18c' : '#2e9e63';
  const baseBar = dark ? '#4d6685' : '#64748b';
  const refLine = dark ? '#9aa8ba' : '#64748b';
  const binsByIndex = new Map((distribution?.bins ?? []).map((bin) => [bin.index, bin]));

  return {
    animation: animate && !range,
    animationDuration: animate && !range ? 240 : 0,
    backgroundColor: 'transparent',
    textStyle: { color: ink },
    grid: { ...EXPANDED_FIELD_GRID },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter(params: TooltipParam | TooltipParam[]) {
        const entry = Array.isArray(params) ? params[0] : params;
        const index = entry?.dataIndex;
        if (index === undefined || index < 0 || index >= FIELD_BIN_COUNT) return '';

        const bin = binsByIndex.get(index);
        const count = bin?.count ?? 0;
        const heading = `${formatBinEdge(index)} - ${formatBinEdge(index + 1)} lower bound`;
        const lines = [
          heading,
          `${count.toLocaleString('en-US')} ${count === 1 ? 'team' : 'teams'}`
        ];

        if (bin && count > 0) {
          const low = (bin.observedMin * 100).toFixed(1);
          const high = (bin.observedMax * 100).toFixed(1);
          lines.push(`Observed win rate: ${low}% - ${high}%`);
        }

        return lines.join('<br>');
      }
    },
    xAxis: {
      type: 'value',
      min: 0,
      max: 100,
      interval: mobile ? 20 : 10,
      name: 'Lower estimate of team win rate',
      nameLocation: 'middle',
      nameGap: 30,
      axisLabel: { formatter: '{value}%', color: ink },
      splitLine: { show: false }
    },
    yAxis: {
      type: 'value',
      minInterval: 1,
      name: 'Teams',
      axisLabel: { color: ink },
      splitLine: { lineStyle: { opacity: 0.12 } }
    },
    series: [
      {
        name: 'Teams',
        type: 'bar',
        barCategoryGap: '12%',
        data: Array.from({ length: FIELD_BIN_COUNT }, (_, i) => {
          const bin = binsByIndex.get(i);
          const inRange = !range || (i >= range.start && i < range.end);
          return {
            value: [((i + 0.5) * 100) / FIELD_BIN_COUNT, bin?.count ?? 0],
            itemStyle: {
              color:
                (i + 0.5) / FIELD_BIN_COUNT >= Math.max(population?.team ?? 1 / 3, 1 / 3)
                  ? strongBar
                  : baseBar,
              opacity: inRange ? 1 : dark ? 0.32 : 0.28,
              borderRadius: [2, 2, 0, 0]
            }
          };
        }),
        markLine: {
          animation: false,
          symbol: 'none',
          label: { show: false },
          data: [
            {
              name: 'Equal teams: one win in three',
              xAxis: 100 / 3,
              lineStyle: { type: 'dashed', color: refLine },
              label: {
                show: true,
                formatter: 'Equal teams at 33.3%',
                position: 'end',
                distance: 5,
                verticalAlign: 'bottom',
                rotate: 0,
                // Sits in the top margin clear of bars, handle grips, and the y-axis title on the left.
                align: 'left',
                padding: [0, 0, 0, 4],
                color: ink,
                fontSize: 10
              }
            },
            ...(population
              ? [
                  {
                    name: 'Owner-latest average',
                    xAxis: population.team * 100,
                    lineStyle: { color: '#f2bf66', width: 2 }
                  }
                ]
              : [])
          ]
        }
      }
    ]
  };
}

export function inlineFieldChart(chart: ReturnType<typeof fieldChart>) {
  return {
    ...chart,
    grid: { ...INLINE_FIELD_GRID },
    xAxis: {
      ...chart.xAxis,
      interval: 20,
      name: 'Lower win estimate',
      nameGap: 22,
      nameTextStyle: { fontSize: 10 },
      axisLabel: { ...chart.xAxis.axisLabel, fontSize: 10 }
    },
    yAxis: {
      ...chart.yAxis,
      splitNumber: 3,
      nameTextStyle: { fontSize: 10 },
      axisLabel: { ...chart.yAxis.axisLabel, fontSize: 10 }
    }
  };
}

export function percentileChart(
  bell: readonly [number, number][] | null,
  baselineBell: readonly [number, number][] | null,
  matchingCurve: readonly number[] | null,
  baselineCurve: readonly number[] | null,
  isFiltered: boolean,
  dark: boolean,
  mobile: boolean,
  range?: FieldRange,
  animate = true
) {
  const ink = dark ? '#aebdd0' : '#475569';
  const matchingLine = dark ? '#65c18c' : '#2e9e63';
  const matchingAreaTop = dark ? 'rgba(101, 193, 140, 0.28)' : 'rgba(46, 158, 99, 0.22)';
  const matchingAreaBottom = dark ? 'rgba(101, 193, 140, 0.03)' : 'rgba(46, 158, 99, 0.02)';
  const dimmedAreaTop = dark ? 'rgba(101, 193, 140, 0.10)' : 'rgba(46, 158, 99, 0.08)';
  const dimmedAreaBottom = dark ? 'rgba(101, 193, 140, 0.01)' : 'rgba(46, 158, 99, 0.01)';
  const baselineLine = dark ? '#8fa3bc' : '#64748b';
  const baselineArea = dark ? 'rgba(143, 163, 188, 0.08)' : 'rgba(100, 116, 139, 0.07)';
  const refLine = dark ? '#9aa8ba' : '#64748b';
  const topDecileTint = dark ? 'rgba(101, 193, 140, 0.13)' : 'rgba(46, 158, 99, 0.10)';

  const peakShare = Math.max(
    6,
    ...(bell ?? []).map(([, y]) => y),
    ...(isFiltered && baselineBell ? baselineBell : []).map(([, y]) => y)
  );
  const targetMax = peakShare * 1.15;
  const yStep = targetMax <= 12 ? 2 : targetMax <= 25 ? 5 : 10;
  const yMax = Math.max(yStep * 3, Math.ceil(targetMax / yStep) * yStep);

  const p50 = percentileAt(matchingCurve, 50);
  const p90 = percentileAt(matchingCurve, 90);
  const p50Pct = p50 === null ? null : Number((p50 * 100).toFixed(2));
  const p90Pct = p90 === null ? null : Number((p90 * 100).toFixed(2));
  const topLabelAlign = p90Pct !== null && p90Pct > 76 ? 'right' : 'left';
  const minMarkerGap = topLabelAlign === 'right' ? 18 : 14;
  const showP50Label =
    p50Pct !== null && (p90Pct === null || Math.abs(p90Pct - p50Pct) >= minMarkerGap);

  const markLineData: Record<string, unknown>[] = [];
  if (p50Pct !== null) {
    markLineData.push({
      name: 'Median (P50)',
      xAxis: p50Pct,
      lineStyle: { type: 'dotted', color: refLine, width: 1, opacity: 0.75 },
      label: {
        show: showP50Label,
        formatter: 'P50',
        position: 'end',
        distance: 4,
        verticalAlign: 'bottom',
        align: 'center',
        color: ink,
        fontSize: 10
      }
    });
  }
  if (p90Pct !== null) {
    markLineData.push({
      name: 'Top 10% (P90)',
      xAxis: p90Pct,
      lineStyle: { type: 'dashed', color: matchingLine, width: 1.25, opacity: 0.9 },
      label: {
        show: true,
        formatter: 'Top 10%',
        position: 'end',
        distance: 4,
        verticalAlign: 'bottom',
        align: topLabelAlign,
        padding: topLabelAlign === 'right' ? [0, 3, 0, 0] : [0, 0, 0, 3],
        color: matchingLine,
        fontSize: 10,
        fontWeight: 600
      }
    });
  }

  const slicedBell = range ? sliceBellCurve(bell, range) : null;
  const series: Record<string, unknown>[] = [];

  if (isFiltered && baselineBell) {
    series.push({
      name: 'Full field',
      type: 'line',
      showSymbol: false,
      symbol: 'none',
      smooth: 0.35,
      z: 1,
      data: baselineBell,
      lineStyle: {
        color: baselineLine,
        width: 1.5,
        type: 'dashed',
        opacity: range ? 0.55 : 0.9
      },
      itemStyle: { color: baselineLine },
      areaStyle: { color: baselineArea }
    });
  }

  series.push({
    name: isFiltered ? 'Matching teams' : 'All teams',
    type: 'line',
    showSymbol: false,
    symbol: 'circle',
    symbolSize: 5,
    smooth: 0.35,
    z: 2,
    data: bell ?? [],
    lineStyle: {
      color: matchingLine,
      width: range ? 1.5 : 2.2,
      opacity: range ? (dark ? 0.38 : 0.34) : 1
    },
    itemStyle: { color: matchingLine },
    areaStyle: {
      color: {
        type: 'linear',
        x: 0,
        y: 0,
        x2: 0,
        y2: 1,
        colorStops: [
          { offset: 0, color: range ? dimmedAreaTop : matchingAreaTop },
          { offset: 1, color: range ? dimmedAreaBottom : matchingAreaBottom }
        ]
      }
    },
    ...(range || p90Pct === null
      ? {}
      : {
          markArea: {
            silent: true,
            itemStyle: { color: topDecileTint },
            data: [[{ xAxis: p90Pct }, { xAxis: 100 }]]
          }
        }),
    ...(markLineData.length
      ? {
          markLine: {
            animation: false,
            symbol: 'none',
            silent: true,
            label: { show: false },
            data: markLineData
          }
        }
      : {})
  });

  if (slicedBell) {
    series.push({
      name: 'Selected range',
      type: 'line',
      showSymbol: false,
      symbol: 'none',
      smooth: 0.35,
      silent: true,
      z: 3,
      tooltip: { show: false },
      data: slicedBell,
      lineStyle: { color: matchingLine, width: 2.3 },
      itemStyle: { color: matchingLine },
      areaStyle: {
        color: {
          type: 'linear',
          x: 0,
          y: 0,
          x2: 0,
          y2: 1,
          colorStops: [
            { offset: 0, color: matchingAreaTop },
            { offset: 1, color: matchingAreaBottom }
          ]
        }
      }
    });
  }

  return {
    animation: animate && !range,
    animationDuration: animate && !range ? 240 : 0,
    backgroundColor: 'transparent',
    textStyle: { color: ink },
    grid: { ...EXPANDED_PERCENTILE_GRID },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'line', lineStyle: { color: refLine, type: 'dashed' } },
      formatter(params: TooltipParam | TooltipParam[]) {
        const entry = Array.isArray(params) ? params[0] : params;
        const rawX = Array.isArray(entry?.value) ? entry.value[0] : entry?.dataIndex;
        if (rawX === undefined || !Number.isFinite(rawX)) return '';

        const xPct = Math.max(0, Math.min(100, Math.round(rawX)));
        const winRate = xPct / 100;
        const matchingP = percentileOfWinRate(matchingCurve, winRate);
        const matchingDensity = bell?.[xPct]?.[1];
        const lines = [`${xPct}% lower win-rate estimate`];

        if (matchingP !== null) {
          const densityNote =
            matchingDensity !== undefined ? ` (${matchingDensity.toFixed(1)}% share)` : '';
          lines.push(
            `${isFiltered ? 'Matching teams' : 'All teams'}: ${formatPercentileLabel(matchingP)}${densityNote}`
          );
        }

        if (isFiltered && baselineCurve) {
          const baseP = percentileOfWinRate(baselineCurve, winRate);
          const baseDensity = baselineBell?.[xPct]?.[1];
          if (baseP !== null) {
            const densityNote =
              baseDensity !== undefined ? ` (${baseDensity.toFixed(1)}% share)` : '';
            lines.push(`Full field: ${formatPercentileLabel(baseP)}${densityNote}`);
          }
        }

        return lines.join('<br>');
      }
    },
    xAxis: {
      type: 'value',
      min: 0,
      max: 100,
      interval: mobile ? 20 : 10,
      name: 'Lower estimate of team win rate',
      nameLocation: 'middle',
      nameGap: 30,
      axisLabel: { formatter: '{value}%', color: ink },
      splitLine: { show: false }
    },
    yAxis: {
      type: 'value',
      min: 0,
      max: yMax,
      interval: yStep,
      name: 'Share',
      axisLabel: { formatter: '{value}%', color: ink },
      splitLine: { lineStyle: { opacity: 0.12 } }
    },
    series
  };
}

export function inlinePercentileChart(chart: ReturnType<typeof percentileChart>) {
  const rawMax = chart.yAxis.max;
  const inlineStep = rawMax <= 12 ? 4 : rawMax <= 20 ? 5 : 10;
  const inlineMax = Math.ceil(rawMax / inlineStep) * inlineStep;

  return {
    ...chart,
    grid: { ...INLINE_PERCENTILE_GRID },
    xAxis: {
      ...chart.xAxis,
      interval: 20,
      name: 'Lower win estimate',
      nameGap: 22,
      nameTextStyle: { fontSize: 10 },
      axisLabel: { ...chart.xAxis.axisLabel, fontSize: 10 }
    },
    yAxis: {
      ...chart.yAxis,
      max: inlineMax,
      interval: inlineStep,
      nameTextStyle: { fontSize: 10 },
      axisLabel: { ...chart.yAxis.axisLabel, fontSize: 10 }
    }
  };
}

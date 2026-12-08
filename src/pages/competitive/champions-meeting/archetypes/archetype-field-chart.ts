import type { TeamDistributionResponse, TeamRate } from '../../hakuraku-types';
import {
  FIELD_BIN_COUNT,
  formatBinEdge,
  formatPercentileDelta,
  formatPercentileLabel,
  percentileAt,
  type FieldRange
} from './field-range';

export const EXPANDED_FIELD_GRID = { top: 38, right: 16, bottom: 48, left: 46 } as const;
export const INLINE_FIELD_GRID = { top: 28, right: 14, bottom: 38, left: 38 } as const;
export const EXPANDED_PERCENTILE_GRID = { top: 36, right: 18, bottom: 48, left: 50 } as const;
export const INLINE_PERCENTILE_GRID = { top: 26, right: 14, bottom: 38, left: 42 } as const;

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
  curve: readonly number[] | null,
  baselineCurve: readonly number[] | null,
  isFiltered: boolean,
  dark: boolean,
  mobile: boolean,
  animate = true
) {
  const ink = dark ? '#aebdd0' : '#475569';
  const matchingLine = dark ? '#65c18c' : '#2e9e63';
  const matchingAreaTop = dark ? 'rgba(101, 193, 140, 0.22)' : 'rgba(46, 158, 99, 0.16)';
  const matchingAreaBottom = dark ? 'rgba(101, 193, 140, 0.02)' : 'rgba(46, 158, 99, 0.02)';
  const baselineLine = dark ? '#8fa3bc' : '#64748b';
  const refLine = dark ? '#9aa8ba' : '#64748b';
  const topDecileTint = dark ? 'rgba(101, 193, 140, 0.11)' : 'rgba(46, 158, 99, 0.09)';

  const peakPercent = Math.max(
    40,
    ...(curve ?? []).map((v) => v * 100),
    ...(isFiltered && baselineCurve ? baselineCurve : []).map((v) => v * 100)
  );
  const yMax = Math.min(100, Math.max(50, Math.ceil(peakPercent / 10) * 10));

  const series: Record<string, unknown>[] = [
    {
      name: isFiltered ? 'Matching teams' : 'All teams',
      type: 'line',
      showSymbol: false,
      symbol: 'circle',
      symbolSize: 5,
      smooth: false,
      data: curve ? curve.map((value, p) => [p, Number((value * 100).toFixed(2))]) : [],
      lineStyle: { color: matchingLine, width: 2.2 },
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
      },
      markArea: {
        silent: true,
        itemStyle: { color: topDecileTint },
        data: [[{ xAxis: 90 }, { xAxis: 100 }]]
      },
      markLine: {
        animation: false,
        symbol: 'none',
        silent: true,
        label: { show: false },
        data: [
          {
            name: 'Top 10%',
            xAxis: 90,
            lineStyle: { type: 'dashed', color: matchingLine, width: 1.25, opacity: 0.85 },
            label: {
              show: true,
              formatter: 'Top 10%',
              position: 'end',
              distance: 4,
              verticalAlign: 'bottom',
              align: 'right',
              padding: [0, 2, 0, 0],
              color: matchingLine,
              fontSize: 10,
              fontWeight: 600
            }
          },
          {
            name: 'Equal teams: one win in three',
            yAxis: 100 / 3,
            lineStyle: { type: 'dashed', color: refLine, width: 1 },
            label: {
              show: true,
              formatter: '33.3%',
              position: 'insideStartTop',
              distance: 3,
              color: ink,
              fontSize: 10
            }
          }
        ]
      }
    }
  ];

  if (isFiltered && baselineCurve) {
    series.push({
      name: 'Full field',
      type: 'line',
      showSymbol: false,
      symbol: 'circle',
      symbolSize: 4,
      smooth: false,
      data: baselineCurve.map((value, p) => [p, Number((value * 100).toFixed(2))]),
      lineStyle: { color: baselineLine, width: 1.5, type: 'dashed' },
      itemStyle: { color: baselineLine }
    });
  }

  return {
    animation: animate,
    animationDuration: animate ? 240 : 0,
    backgroundColor: 'transparent',
    textStyle: { color: ink },
    grid: { ...EXPANDED_PERCENTILE_GRID },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'line', lineStyle: { color: refLine, type: 'dashed' } },
      formatter(params: TooltipParam | TooltipParam[]) {
        const entry = Array.isArray(params) ? params[0] : params;
        const rawPercentile = Array.isArray(entry?.value) ? entry.value[0] : entry?.dataIndex;
        if (rawPercentile === undefined || !Number.isFinite(rawPercentile)) return '';

        const p = Math.max(0, Math.min(100, Math.round(rawPercentile)));
        const matchingVal = percentileAt(curve, p);
        if (matchingVal === null) return '';

        const lines = [
          formatPercentileLabel(p),
          `${isFiltered ? 'Matching teams' : 'All teams'}: ${(matchingVal * 100).toFixed(1)}%`
        ];

        if (isFiltered && baselineCurve) {
          const baseVal = percentileAt(baselineCurve, p);
          if (baseVal !== null) {
            const delta = formatPercentileDelta(matchingVal, baseVal);
            lines.push(
              `Full field: ${(baseVal * 100).toFixed(1)}%${delta ? ` (${delta.text})` : ''}`
            );
          }
        }

        return lines.join('<br>');
      }
    },
    xAxis: {
      type: 'value',
      min: 0,
      max: 100,
      interval: mobile ? 25 : 10,
      name: 'Team percentile rank',
      nameLocation: 'middle',
      nameGap: 30,
      axisLabel: { formatter: 'P{value}', color: ink },
      splitLine: { show: false }
    },
    yAxis: {
      type: 'value',
      min: 0,
      max: yMax,
      name: 'Reliable win rate',
      axisLabel: { formatter: '{value}%', color: ink },
      splitLine: { lineStyle: { opacity: 0.12 } }
    },
    series
  };
}

export function inlinePercentileChart(chart: ReturnType<typeof percentileChart>) {
  return {
    ...chart,
    grid: { ...INLINE_PERCENTILE_GRID },
    xAxis: {
      ...chart.xAxis,
      interval: 25,
      name: 'Percentile rank',
      nameGap: 22,
      nameTextStyle: { fontSize: 10 },
      axisLabel: { ...chart.xAxis.axisLabel, fontSize: 10 }
    },
    yAxis: {
      ...chart.yAxis,
      name: 'Win rate',
      splitNumber: 3,
      nameTextStyle: { fontSize: 10 },
      axisLabel: { ...chart.yAxis.axisLabel, fontSize: 10 }
    }
  };
}

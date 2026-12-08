import type { TeamDistributionResponse, TeamRate } from '../../hakuraku-types';
import { FIELD_BIN_COUNT, formatBinEdge, type FieldRange } from './field-range';

export const EXPANDED_FIELD_GRID = { top: 38, right: 16, bottom: 48, left: 46 } as const;
export const INLINE_FIELD_GRID = { top: 28, right: 14, bottom: 38, left: 38 } as const;

type TooltipParam = {
  dataIndex?: number;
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

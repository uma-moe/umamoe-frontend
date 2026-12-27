import type { EChartsCoreOption } from 'echarts/core';
import { baseChartOption, chartTheme } from '@/components/charts/chart-theme';
import {
  chartTooltipContent,
  chartTooltipStyle,
  type TooltipRow
} from '@/components/charts/chart-tooltip';
import { insideZoom } from '@/components/charts/echarts-zoom';
import { racePhaseBands } from '@/pages/competitive/race-analysis/race-phase-bands';
import {
  TRIGGER_COLORS,
  type HpBand,
  type HpChartView,
  type HpCourseEvent,
  type HpDecisionMark
} from './hp-chart-types';

export const HP_MEDIAN_COLOR = '#7cc6a0';
export const HP_NEED_COLOR = '#e3b35f';
export const HP_SHORT_COLOR = '#ec8f9e';

export type { HpBand, HpChartView, HpCourseEvent, HpDecisionMark };

export interface BackgroundBarSpec {
  start: number;
  end: number;
  label: string;
  color: string;
  lane: number;
}

const LEAD_IN_SHARE = 0.1;
const MINIMUM_LEAD_IN = 30;
const START_STEP = 50;

/** Distinct per-mode colors so multiple active race modes stay clearly separated in the background. */
function modeBarStyle(label: string): { label: string; color: string } {
  const lower = label.toLowerCase();
  const pctMatch = label.match(/(\d+%)/);
  const suffix = pctMatch ? ' ' + pctMatch[1] : '';

  if (lower.includes('spot struggle')) return { label: 'Spot struggle' + suffix, color: '#f28c5c' };
  if (lower.includes('position fight'))
    return { label: 'Position fight' + suffix, color: '#f28c5c' };
  if (lower.includes('rushed')) return { label: 'Rushed' + suffix, color: '#ec6f7e' };
  if (lower.includes('pace down')) return { label: 'Pace down' + suffix, color: '#69b7ee' };
  if (lower.includes('pace up')) return { label: 'Pace up' + suffix, color: '#e3b35f' };
  if (lower.includes('speed up')) return { label: 'Speed up' + suffix, color: '#e3b35f' };
  if (lower.includes('overtake')) return { label: 'Overtake' + suffix, color: '#f2a0c0' };
  if (lower.includes('downhill')) return { label: 'Downhill' + suffix, color: '#4dc6b3' };
  if (lower.includes('duel')) return { label: 'Duel' + suffix, color: '#c084fc' };
  return { label, color: TRIGGER_COLORS.mode };
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Matches Replay's LastSpurtChart start: shortly before the check so the run-in stays visible. */
export function spurtViewStartDistance(
  checkDistance: number | undefined,
  raceDistance: number
): number {
  if (checkDistance === undefined || checkDistance >= raceDistance) return 0;

  const leadIn = Math.max(MINIMUM_LEAD_IN, (raceDistance - checkDistance) * LEAD_IN_SHARE);
  return Math.max(0, Math.floor((checkDistance - leadIn) / START_STEP) * START_STEP);
}

export function interpolateBand(xs: number[], ys: number[], target: number): number | undefined {
  if (!xs.length || xs.length !== ys.length) return undefined;
  if (target <= xs[0]!) return ys[0]!;
  if (target >= xs.at(-1)!) return ys.at(-1)!;

  for (let i = 1; i < xs.length; i++) {
    const x1 = xs[i]!;
    if (x1 >= target) {
      const x0 = xs[i - 1]!;
      const t = x1 > x0 ? (target - x0) / (x1 - x0) : 0;
      return ys[i - 1]! + (ys[i]! - ys[i - 1]!) * t;
    }
  }

  return ys.at(-1)!;
}

export function fullSpurtNeedAt(
  distanceM: number,
  decision: HpDecisionMark | undefined,
  courseDistance: number
): number | undefined {
  if (!decision || distanceM < decision.at || courseDistance <= decision.at) return undefined;
  return (decision.need * (courseDistance - distanceM)) / (courseDistance - decision.at);
}

function hpTriggerColor(kind: HpCourseEvent['kind'], label = ''): string {
  if (kind === 'recovery') return HP_MEDIAN_COLOR;
  if (kind === 'debuff') return HP_SHORT_COLOR;
  if (kind === 'mode') return modeBarStyle(label).color;
  return TRIGGER_COLORS[kind];
}

function signedHp(value: number): string {
  const rounded = Math.round(value);
  return (rounded > 0 ? '+' : rounded < 0 ? '−' : '') + Math.abs(rounded).toLocaleString('en-US');
}

/** Collects visible mode and spurt-delay intervals onto non-overlapping background bar lanes. */
export function buildBackgroundBars({
  events,
  decision,
  xMin,
  distance
}: {
  events: HpCourseEvent[];
  decision?: HpDecisionMark;
  xMin: number;
  distance: number;
}): BackgroundBarSpec[] {
  const raw: Array<{ start: number; end: number; label: string; color: string }> = [];

  for (const event of events) {
    if (event.kind !== 'mode' || !(event.length && event.length > 0)) continue;
    const start = Math.max(xMin, event.at);
    const end = Math.min(distance, event.at + event.length);
    if (end <= start) continue;
    const styled = modeBarStyle(event.label);
    raw.push({ start, end, label: styled.label, color: styled.color });
  }

  if (decision?.delayedStart != null && decision.delayedStart > decision.at + 5) {
    const start = Math.max(xMin, decision.at);
    const end = Math.min(distance, decision.delayedStart);
    if (end > start) {
      raw.push({ start, end, label: 'Spurt delay', color: HP_NEED_COLOR });
    }
  }

  // Sort by start so greedy lane assignment packs non-overlapping intervals into minimal lanes.
  raw.sort((a, b) => a.start - b.start || a.end - b.end);

  const laneEnds: number[] = [];
  const bars: BackgroundBarSpec[] = [];

  for (const item of raw) {
    // Reserve horizontal room for text that extends past narrow bars so adjacent labels never collide.
    const estimatedLabelSpan = Math.min(distance * 0.32, (item.label.length + 2) * distance * 0.02);
    const visualEnd = Math.max(item.end, item.start + estimatedLabelSpan);
    let lane = laneEnds.findIndex((laneEnd) => item.start >= laneEnd + distance * 0.015);
    if (lane < 0) {
      lane = laneEnds.length;
      laneEnds.push(visualEnd);
    } else {
      laneEnds[lane] = visualEnd;
    }

    bars.push({ ...item, lane });
  }

  return bars;
}

/**
 * Shared ECharts option for an HP curve against the full-spurt need line, with
 * labeled background bars for course phases and active race modes (downhill, duel, rushed, etc.).
 */
export function hpCalculatorChartOption({
  distance,
  band,
  maxHp,
  decision,
  exhaustedAt,
  events,
  view = 'full',
  dark
}: {
  distance: number;
  band: HpBand;
  maxHp?: number;
  decision?: HpDecisionMark;
  exhaustedAt?: number;
  events: HpCourseEvent[];
  view?: HpChartView;
  dark: boolean;
}): EChartsCoreOption {
  const theme = chartTheme(dark);
  const text = theme.text.color;
  const short = decision ? decision.check < decision.need : false;
  const spurtFocused = view === 'spurt' && decision !== undefined;
  const xMin = spurtFocused ? spurtViewStartDistance(decision.at, distance) : 0;

  const visibleIndices = band.distance_m
    .map((at, index) => ({ at, index }))
    .filter(({ at }) => at >= xMin);
  const firstIndex = Math.max(0, (visibleIndices[0]?.index ?? 0) - 1);
  const sliceDistances = band.distance_m.slice(firstIndex);
  const sliceP10 = band.p10.slice(firstIndex);
  const sliceP50 = band.p50.slice(firstIndex);
  const sliceP90 = band.p90.slice(firstIndex);

  const hasSpread = sliceP90.some((high, i) => high - (sliceP10[i] ?? high) >= 5);

  const phaseBars = spurtFocused
    ? []
    : racePhaseBands.map((phase, index) => ({
        index,
        start: distance * phase.start,
        end: distance * phase.end,
        label: phase.name.replace(' race', ''),
        color: phase.color
      }));

  const backgroundBars = buildBackgroundBars({ events, decision, xMin, distance });

  const peakVisible = Math.max(
    ...(spurtFocused ? [] : [maxHp ?? 0]),
    ...sliceP90,
    ...sliceP50,
    decision?.need ?? 0,
    100
  );
  const yStep = peakVisible > 1500 ? 500 : 200;
  const yMax = spurtFocused
    ? Math.ceil((peakVisible * 1.12) / yStep) * yStep
    : Math.ceil(peakVisible / yStep) * yStep;

  // Plot HP-modifying owned triggers (recovery + debuff) directly on the HP curve.
  const onCurveMarkers = events
    .filter(
      (event) =>
        event.source === 'owned' &&
        (event.kind === 'recovery' || event.kind === 'debuff') &&
        event.at >= xMin &&
        event.at <= distance
    )
    .map((event) => {
      const y = interpolateBand(band.distance_m, band.p50, event.at) ?? 0;
      return {
        name: event.label,
        value: [event.at, y, event.detail] as [number, number, string],
        itemStyle: {
          color: hpTriggerColor(event.kind, event.label),
          borderColor: dark ? '#161b22' : '#ffffff',
          borderWidth: 1.5
        }
      };
    });

  // Key curve markers rendered via scatter (EChartsSurface registers ScatterChart, not MarkPointComponent).
  const keyMarkers: Array<Record<string, unknown>> = [];
  if (decision) {
    keyMarkers.push({
      name: 'Spurt check',
      value: [decision.at, decision.check],
      symbol: 'circle',
      symbolSize: 8,
      itemStyle: {
        color: short ? HP_SHORT_COLOR : HP_MEDIAN_COLOR,
        borderColor: dark ? '#161b22' : '#ffffff',
        borderWidth: 1.5
      }
    });

    if (short) {
      keyMarkers.push({
        name: 'Full-spurt need',
        value: [decision.at, decision.need],
        symbol: 'diamond',
        symbolSize: 7,
        itemStyle: { color: HP_NEED_COLOR }
      });
    }
  }

  const hasExhausted =
    exhaustedAt !== undefined && exhaustedAt >= xMin && exhaustedAt < distance - 1;
  if (hasExhausted) {
    keyMarkers.push({
      name: 'Ran out',
      value: [exhaustedAt, 0],
      symbol: 'circle',
      symbolSize: 7,
      itemStyle: {
        color: HP_SHORT_COLOR,
        borderColor: dark ? '#161b22' : '#ffffff',
        borderWidth: 1.5
      }
    });
  }

  const markLines: Array<Record<string, unknown>> = [];

  if (decision) {
    markLines.push({
      xAxis: decision.at,
      lineStyle: { color: text, type: 'dashed', width: 1, opacity: 0.72 },
      label: { show: false }
    });
  }

  if (hasExhausted) {
    markLines.push({
      xAxis: exhaustedAt,
      lineStyle: { color: HP_SHORT_COLOR, type: 'dotted', width: 1.2, opacity: 0.85 },
      label: { show: false }
    });
  }

  const nearbyEvents = (atDistance: number): TooltipRow[] => {
    const pointWindow = Math.max(25, (distance - xMin) * 0.025);
    const active = events.filter((event) => {
      if (event.length && event.length > 0) {
        return atDistance >= event.at && atDistance <= event.at + event.length;
      }

      return Math.abs(event.at - atDistance) <= pointWindow;
    });

    return active.slice(0, 6).map((event) => ({
      label: event.label,
      value:
        event.hpDelta != null
          ? signedHp(event.hpDelta) + ' HP'
          : event.source === 'owned'
            ? Math.round(event.at).toLocaleString('en-US') + ' m'
            : event.detail || 'active',
      color: hpTriggerColor(event.kind, event.label)
    }));
  };

  type CustomApi = {
    coord: (val: [number, number]) => [number, number];
  };
  type CustomParams = {
    dataIndex: number;
    coordSys: { x: number; y: number; width: number; height: number };
  };

  const labelInk = dark ? '#e6edf3' : '#1f2937';

  return {
    ...baseChartOption(dark),
    animation: false,
    dataZoom: insideZoom(),
    grid: { left: 46, right: 10, top: 6, bottom: 22 },
    tooltip: {
      trigger: 'axis',
      ...chartTooltipStyle(dark),
      axisPointer: { type: 'line', lineStyle: { color: text, opacity: 0.45 } },
      formatter: (params: unknown) => {
        const list = (Array.isArray(params) ? params : [params]) as Array<{
          seriesName: string;
          value: [number, number | null];
        }>;
        const medianEntry = list.find((entry) => entry.seriesName === 'Median HP')?.value;
        if (!medianEntry || medianEntry[1] == null) return '';

        const at = medianEntry[0];
        const medianVal = medianEntry[1];
        const p10 = interpolateBand(band.distance_m, band.p10, at);
        const p90 = interpolateBand(band.distance_m, band.p90, at);
        const need = fullSpurtNeedAt(at, decision, distance);

        const rows: TooltipRow[] = [
          {
            label: 'HP',
            value: Math.round(medianVal).toLocaleString('en-US') + ' HP',
            color: HP_MEDIAN_COLOR
          }
        ];

        if (p10 != null && p90 != null && Math.abs(p90 - p10) >= 2) {
          rows.push({
            label: '80% range',
            value:
              Math.round(p10).toLocaleString('en-US') +
              '–' +
              Math.round(p90).toLocaleString('en-US')
          });
        }

        if (need !== undefined) {
          rows.push({
            label: 'Full-spurt need',
            value: Math.round(need).toLocaleString('en-US') + ' HP',
            color: HP_NEED_COLOR
          });

          const margin = medianVal - need;
          rows.push({
            label: margin >= 0 ? 'Spare' : 'Short',
            value: signedHp(margin) + ' HP',
            color: margin >= 0 ? HP_MEDIAN_COLOR : HP_SHORT_COLOR
          });
        }

        rows.push(...nearbyEvents(at));

        return chartTooltipContent(Math.round(at).toLocaleString('en-US') + ' m', rows);
      }
    },
    xAxis: {
      type: 'value',
      min: xMin,
      max: distance,
      axisLabel: {
        color: text,
        fontSize: 10,
        showMaxLabel: !spurtFocused,
        hideOverlap: true,
        formatter: (value: number) => Math.round(value).toLocaleString('en-US') + ' m'
      },
      axisLine: { lineStyle: { color: theme.grid } },
      axisTick: { show: false },
      splitLine: { show: false }
    },
    yAxis: {
      type: 'value',
      min: 0,
      max: yMax,
      splitNumber: spurtFocused ? 3 : 4,
      axisLabel: {
        color: text,
        fontSize: 10,
        formatter: (value: number) => Math.round(value).toLocaleString('en-US')
      },
      splitLine: { lineStyle: { color: theme.grid, opacity: 0.55 } }
    },
    series: [
      ...(phaseBars.length
        ? [
            {
              name: 'Phase sections',
              type: 'custom',
              z: 0,
              silent: true,
              tooltip: { show: false },
              clip: true,
              data: phaseBars.map((bar) => [bar.start, bar.end]),
              renderItem: (params: CustomParams, api: CustomApi) => {
                const bar = phaseBars[params.dataIndex];
                if (!bar) return null;
                const x1 = Math.max(params.coordSys.x, api.coord([bar.start, 0])[0]);
                const x2 = Math.min(
                  params.coordSys.x + params.coordSys.width,
                  api.coord([bar.end, 0])[0]
                );
                const width = x2 - x1;
                if (width <= 1) return null;

                const sectionY = params.coordSys.y;
                const sectionH = params.coordSys.height;
                const showText = width >= 30;
                const tintAlpha = dark ? 0.095 : 0.085;

                return {
                  type: 'group',
                  children: [
                    {
                      type: 'rect',
                      shape: { x: x1, y: sectionY, width, height: sectionH },
                      style: { fill: hexToRgba(bar.color, tintAlpha) }
                    },
                    ...(showText
                      ? [
                          {
                            type: 'text',
                            style: {
                              x: x1 + width / 2,
                              y: sectionY + 11,
                              text: bar.label,
                              fill: dark ? 'rgba(208, 215, 222, 0.72)' : 'rgba(51, 65, 85, 0.72)',
                              font: '600 9.5px system-ui, sans-serif',
                              textAlign: 'center',
                              textVerticalAlign: 'middle'
                            }
                          }
                        ]
                      : [])
                  ]
                };
              }
            }
          ]
        : []),
      ...(backgroundBars.length
        ? [
            {
              name: 'Mode bars',
              type: 'custom',
              z: 1,
              silent: true,
              tooltip: { show: false },
              clip: true,
              data: backgroundBars.map((bar) => [bar.start, bar.end, bar.lane]),
              renderItem: (params: CustomParams, api: CustomApi) => {
                const bar = backgroundBars[params.dataIndex];
                if (!bar) return null;
                const x1 = Math.max(params.coordSys.x, api.coord([bar.start, 0])[0]);
                const x2 = Math.min(
                  params.coordSys.x + params.coordSys.width,
                  api.coord([bar.end, 0])[0]
                );
                const width = Math.max(4, x2 - x1);
                const barH = 16;
                const gap = 3;
                const barY =
                  params.coordSys.y +
                  params.coordSys.height -
                  5 -
                  (bar.lane + 1) * barH -
                  bar.lane * gap;
                if (barY < params.coordSys.y + 20) return null;

                const fitsInside = width >= bar.label.length * 5.8 + 10;
                const labelOnLeft =
                  !fitsInside &&
                  x2 + bar.label.length * 5.8 + 8 > params.coordSys.x + params.coordSys.width;
                const textX = fitsInside ? x1 + 6 : labelOnLeft ? x1 - 4 : x2 + 4;
                const textAlign = fitsInside ? 'left' : labelOnLeft ? 'right' : 'left';

                return {
                  type: 'group',
                  children: [
                    {
                      type: 'rect',
                      shape: { x: x1, y: barY, width, height: barH, r: 3 },
                      style: { fill: hexToRgba(bar.color, dark ? 0.28 : 0.22) }
                    },
                    {
                      type: 'text',
                      style: {
                        x: textX,
                        y: barY + barH / 2,
                        text: bar.label,
                        fill: fitsInside ? labelInk : bar.color,
                        font: '600 9.5px system-ui, sans-serif',
                        textAlign,
                        textVerticalAlign: 'middle'
                      }
                    }
                  ]
                };
              }
            }
          ]
        : []),
      ...(hasSpread
        ? [
            {
              name: 'HP p10',
              type: 'line',
              stack: 'hp-range',
              stackStrategy: 'all',
              silent: true,
              tooltip: { show: false },
              showSymbol: false,
              z: 2,
              lineStyle: { opacity: 0 },
              data: sliceDistances.map((at, i) => [at, sliceP10[i] ?? 0])
            },
            {
              name: 'HP 80% range',
              type: 'line',
              stack: 'hp-range',
              stackStrategy: 'all',
              silent: true,
              tooltip: { show: false },
              showSymbol: false,
              z: 2,
              lineStyle: { opacity: 0 },
              areaStyle: { color: HP_MEDIAN_COLOR, opacity: 0.14 },
              data: sliceDistances.map((at, i) => [
                at,
                Math.max(0, (sliceP90[i] ?? 0) - (sliceP10[i] ?? 0))
              ])
            }
          ]
        : []),
      {
        name: 'Median HP',
        type: 'line',
        showSymbol: false,
        z: 3,
        lineStyle: { width: 2.2, color: HP_MEDIAN_COLOR },
        itemStyle: { color: HP_MEDIAN_COLOR },
        data: sliceDistances.map((at, i) => [at, sliceP50[i] ?? 0]),
        markLine: markLines.length
          ? {
              silent: true,
              symbol: 'none',
              data: markLines
            }
          : undefined
      },
      ...(decision
        ? [
            {
              name: 'Full-spurt need',
              type: 'line',
              symbol: 'none',
              z: 3,
              lineStyle: { width: 1.8, color: HP_NEED_COLOR, type: 'dashed' },
              itemStyle: { color: HP_NEED_COLOR },
              data: [
                [decision.at, decision.need],
                [distance, 0]
              ]
            }
          ]
        : []),
      ...(keyMarkers.length
        ? [
            {
              name: 'HP marks',
              type: 'scatter',
              z: 4,
              silent: true,
              tooltip: { show: false },
              data: keyMarkers
            }
          ]
        : []),
      ...(onCurveMarkers.length
        ? [
            {
              name: 'HP skills',
              type: 'scatter',
              z: 5,
              symbolSize: 8,
              silent: true,
              tooltip: { show: false },
              data: onCurveMarkers
            }
          ]
        : [])
    ]
  };
}

import type { EChartsCoreOption } from 'echarts/core';
import { statisticsChartStyle } from '@/pages/statistics/statistics-charts';
import type { AnalyzedPhaseSummary, AnalyzedTurnRow } from './training-analysis';
import type { PaceScenario } from './turn-pace';
import type { CardLimitBreakSlice, ScenarioBenchmarks, TrainingRunFeedRow } from './training-types';

export type TrajectoryMetric =
  'stat_sum' | 'score' | 'sp' | 'fans' | 'five_stats' | 'turn_gain' | 'energy';

export interface RunTrajectorySummaryPoint {
  statSum: number;
  score: number;
  sp: number;
  fans: number;
}

const STAT_CHART_SERIES = [
  { name: 'Speed', idx: 0, color: '#3b9eff' },
  { name: 'Stamina', idx: 1, color: '#ef4444' },
  { name: 'Power', idx: 2, color: '#f59e0b' },
  { name: 'Guts', idx: 3, color: '#ec4899' },
  { name: 'Wit', idx: 4, color: '#10b981' }
] as const;

function buildPhaseMarkings(
  xTurns: readonly number[],
  isLight: boolean
): {
  markArea?: Record<string, unknown>;
  markLine?: Record<string, unknown>;
} {
  const areas: Array<[Record<string, unknown>, Record<string, unknown>]> = [];
  const summerRanges: ReadonlyArray<[number, number, string]> = [
    [37, 40, 'Summer 1'],
    [61, 64, 'Summer 2']
  ];
  for (const [startT, endT, name] of summerRanges) {
    const startIdx = xTurns.indexOf(startT);
    const endIdx = xTurns.indexOf(endT);
    if (startIdx >= 0 && endIdx > startIdx) {
      areas.push([{ name, xAxis: `T${xTurns[startIdx]}` }, { xAxis: `T${xTurns[endIdx]}` }]);
    }
  }

  const lines: Array<Record<string, unknown>> = [];
  const phaseSplits: ReadonlyArray<[number, string]> = [
    [25, 'Classic'],
    [49, 'Senior'],
    [73, 'Finals']
  ];
  for (const [turnNum, name] of phaseSplits) {
    const idx = xTurns.indexOf(turnNum);
    if (idx > 0) {
      lines.push({ xAxis: `T${xTurns[idx]}`, name });
    }
  }

  return {
    ...(areas.length > 0
      ? {
          markArea: {
            silent: true,
            itemStyle: {
              color: isLight ? 'rgba(245, 158, 11, 0.11)' : 'rgba(245, 158, 11, 0.08)'
            },
            label: { show: false },
            data: areas
          }
        }
      : {}),
    ...(lines.length > 0
      ? {
          markLine: {
            silent: true,
            symbol: ['none', 'none'],
            lineStyle: {
              type: 'dashed',
              width: 1,
              color: isLight ? 'rgba(15, 23, 42, 0.22)' : 'rgba(255, 255, 255, 0.18)'
            },
            label: {
              show: true,
              position: 'insideEndTop',
              formatter: '{b}',
              fontSize: 10,
              color: isLight ? '#475569' : '#94a3b8'
            },
            data: lines
          }
        }
      : {})
  };
}

export function buildTurnTrajectoryChart(
  theme: string,
  turns: readonly AnalyzedTurnRow[],
  benchmark: ScenarioBenchmarks | null,
  metric: TrajectoryMetric,
  finalSummary?: RunTrajectorySummaryPoint | null,
  pace?: PaceScenario
): EChartsCoreOption {
  const style = statisticsChartStyle(theme);
  const isLight = theme === 'light';
  const benchByTurn = new Map((benchmark?.turn_curves ?? []).map((pt) => [pt.turn, pt]));

  const statReference = metric === 'stat_sum' && turns.length ? pace?.turns : undefined;
  const turnNums = new Set<number>();
  for (const t of turns) turnNums.add(t.turn);
  if (metric !== 'turn_gain' && metric !== 'energy') {
    for (const pt of benchmark?.turn_curves ?? []) turnNums.add(pt.turn);
  }
  const xTurns = [...turnNums].sort((a, b) => a - b);
  const xLabels = xTurns.map((t) => `T${t}`);
  const turnMap = new Map(turns.map((t) => [t.turn, t]));
  const phaseMarks = buildPhaseMarkings(xTurns, isLight);

  if (metric === 'turn_gain') {
    return {
      animationDuration: 220,
      textStyle: style.text,
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: style.tooltip,
        borderColor: style.grid,
        textStyle: style.text
      },
      legend: { bottom: 2, textStyle: style.text },
      grid: { left: 48, right: 18, top: 26, bottom: 77 },
      xAxis: {
        type: 'category',
        data: xLabels,
        axisLine: { lineStyle: { color: style.grid } },
        axisLabel: style.text
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: style.grid } },
        axisLabel: style.text
      },
      series: STAT_CHART_SERIES.map((s, seriesIdx) => ({
        name: s.name,
        type: 'bar',
        stack: 'gain',
        barMaxWidth: 14,
        itemStyle: { color: s.color },
        ...(seriesIdx === 0 ? phaseMarks : {}),
        data: xTurns.map((t) => {
          const current = turnMap.get(t);
          const next = turnMap.get(t + 1);
          if (!current?.recorded.stats || !next?.recorded.stats) return null;
          return (next.stats[s.idx] ?? 0) - (current.stats[s.idx] ?? 0);
        })
      }))
    };
  }

  if (metric === 'energy') {
    const energyMarkLines = [
      ...(phaseMarks.markLine
        ? ((phaseMarks.markLine as { data: Array<Record<string, unknown>> }).data ?? [])
        : []),
      {
        yAxis: 50,
        name: 'Fail risk threshold',
        lineStyle: { type: 'dashed', color: '#f59e0b', width: 1.4 },
        label: { formatter: '50% Energy', position: 'insideEndTop', color: '#f59e0b', fontSize: 10 }
      }
    ];
    return {
      animationDuration: 220,
      textStyle: style.text,
      tooltip: {
        trigger: 'axis',
        backgroundColor: style.tooltip,
        borderColor: style.grid,
        textStyle: style.text
      },
      legend: { bottom: 2, textStyle: style.text },
      grid: { left: 48, right: 18, top: 26, bottom: 77 },
      xAxis: {
        type: 'category',
        data: xLabels,
        axisLine: { lineStyle: { color: style.grid } },
        axisLabel: style.text
      },
      yAxis: {
        type: 'value',
        min: 0,
        max: 110,
        splitLine: { lineStyle: { color: style.grid } },
        axisLabel: style.text
      },
      series: [
        {
          name: 'Energy',
          type: 'line',
          smooth: 0.15,
          showSymbol: false,
          lineStyle: { width: 2.4, color: '#10b981' },
          itemStyle: { color: '#10b981' },
          areaStyle: { color: 'rgba(16, 185, 129, 0.14)' },
          ...(phaseMarks.markArea ? { markArea: phaseMarks.markArea } : {}),
          markLine: {
            silent: true,
            symbol: ['none', 'none'],
            lineStyle: {
              type: 'dashed',
              width: 1,
              color: isLight ? 'rgba(15, 23, 42, 0.22)' : 'rgba(255, 255, 255, 0.18)'
            },
            data: energyMarkLines
          },
          data: xTurns.map((t) => {
            const row = turnMap.get(t);
            return row?.recorded.energy ? row.energy : null;
          })
        }
      ]
    };
  }

  if (metric === 'five_stats') {
    return {
      animationDuration: 220,
      textStyle: style.text,
      tooltip: {
        trigger: 'axis',
        backgroundColor: style.tooltip,
        borderColor: style.grid,
        textStyle: style.text
      },
      legend: { bottom: 2, textStyle: style.text },
      grid: { left: 52, right: 20, top: 26, bottom: 77 },
      xAxis: {
        type: 'category',
        data: xLabels,
        axisLine: { lineStyle: { color: style.grid } },
        axisLabel: style.text
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: style.grid } },
        axisLabel: style.text
      },
      series: STAT_CHART_SERIES.map((s, seriesIdx) => ({
        name: s.name,
        type: 'line',
        smooth: true,
        showSymbol: false,
        connectNulls: false,
        lineStyle: { width: 2.2, color: s.color },
        itemStyle: { color: s.color },
        ...(seriesIdx === 0 ? phaseMarks : {}),
        data: xTurns.map((t) => {
          const row = turnMap.get(t);
          return row?.recorded.stats ? row.stats[s.idx] : null;
        })
      }))
    };
  }

  const pickTurnVal = (t: AnalyzedTurnRow | undefined): number | null => {
    if (!t) return null;
    if (metric === 'stat_sum') return t.recorded.stats ? t.statSum : null;
    if (metric === 'score') return t.scoreEst;
    if (metric === 'sp') return t.recorded.sp ? t.skillPoints : null;
    return t.recorded.fans ? t.fans : null;
  };

  const pickBenchP50 = (t: number): number | null => {
    if (statReference) return statReference.get(t)?.median ?? null;
    const pt = benchByTurn.get(t);
    if (!pt) return null;
    if (metric === 'stat_sum') return pt.stat_sum.p50;
    if (metric === 'score') return pt.score.p50;
    if (metric === 'sp') return pt.sp_p50;
    return pt.fans_p50;
  };

  const pickBenchP90 = (t: number): number | null => {
    if (statReference) return statReference.get(t)?.topTen ?? null;
    const pt = benchByTurn.get(t);
    if (!pt) return null;
    if (metric === 'stat_sum') return pt.stat_sum.p90;
    if (metric === 'score') return pt.score.p90;
    if (metric === 'sp') return pt.sp_p90;
    return null;
  };

  const series: unknown[] = [];
  if (statReference?.size || benchmark?.turn_curves.length) {
    series.push({
      name: 'Scenario P90',
      type: 'line',
      smooth: true,
      showSymbol: false,
      connectNulls: false,
      lineStyle: { width: 1.5, type: 'dashed', color: '#ff8000' },
      itemStyle: { color: '#ff8000' },
      data: xTurns.map(pickBenchP90)
    });
    series.push({
      name: 'Scenario P50',
      type: 'line',
      smooth: true,
      showSymbol: false,
      connectNulls: false,
      lineStyle: { width: 1.5, type: 'dotted', color: '#8b95a5' },
      itemStyle: { color: '#8b95a5' },
      data: xTurns.map(pickBenchP50)
    });
  }

  if (turns.length > 0) {
    series.push({
      name: 'This Run',
      type: 'line',
      smooth: true,
      showSymbol: turns.length <= 24,
      connectNulls: false,
      lineStyle: { width: 3, color: '#3b9eff' },
      itemStyle: { color: '#3b9eff' },
      areaStyle: { color: 'rgba(59, 158, 255, 0.12)' },
      ...phaseMarks,
      data: xTurns.map((t) => pickTurnVal(turnMap.get(t)))
    });
  } else if (finalSummary && xTurns.length > 0) {
    const finalVal =
      metric === 'stat_sum'
        ? finalSummary.statSum
        : metric === 'score'
          ? finalSummary.score
          : metric === 'sp'
            ? finalSummary.sp
            : finalSummary.fans;
    if (finalVal > 0) {
      series.push({
        name: 'This Run (Final)',
        type: 'scatter',
        symbol: 'diamond',
        symbolSize: 13,
        itemStyle: { color: '#3b9eff', borderColor: '#ffffff', borderWidth: 1.5 },
        data: xTurns.map((_, idx) => (idx === xTurns.length - 1 ? finalVal : null))
      });
    }
  }

  return {
    animationDuration: 220,
    textStyle: style.text,
    tooltip: {
      trigger: 'axis',
      backgroundColor: style.tooltip,
      borderColor: style.grid,
      textStyle: style.text
    },
    legend: { bottom: 2, textStyle: style.text },
    grid: { left: 58, right: 20, top: 24, bottom: 77 },
    xAxis: {
      type: 'category',
      data: xLabels,
      axisLine: { lineStyle: { color: style.grid } },
      axisLabel: style.text
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: style.grid } },
      axisLabel: style.text
    },
    series: series as EChartsCoreOption['series']
  };
}

export function buildPhaseMixChart(
  theme: string,
  phases: readonly AnalyzedPhaseSummary[]
): EChartsCoreOption {
  const style = statisticsChartStyle(theme);
  return {
    animationDuration: 220,
    textStyle: style.text,
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      backgroundColor: style.tooltip,
      borderColor: style.grid,
      textStyle: style.text
    },
    legend: { bottom: 2, textStyle: style.text },
    grid: { left: 46, right: 16, top: 20, bottom: 76 },
    xAxis: {
      type: 'category',
      data: phases.map((p) => p.phase),
      axisLine: { lineStyle: { color: style.grid } },
      axisLabel: style.text
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: style.grid } },
      axisLabel: style.text
    },
    series: [
      {
        name: 'Train',
        type: 'bar',
        stack: 'actions',
        itemStyle: { color: '#3b9eff' },
        data: phases.map((p) => p.trainings)
      },
      {
        name: 'Rainbow',
        type: 'bar',
        itemStyle: { color: '#f59e0b' },
        data: phases.map((p) => p.rainbows)
      },
      {
        name: 'Race',
        type: 'bar',
        stack: 'actions',
        itemStyle: { color: '#ec4899' },
        data: phases.map((p) => p.races)
      },
      {
        name: 'Rest / Rec',
        type: 'bar',
        stack: 'actions',
        itemStyle: { color: '#22c55e' },
        data: phases.map((p) => p.rests + p.recreations)
      }
    ]
  };
}

export function buildCardLbChart(
  theme: string,
  slices: readonly CardLimitBreakSlice[]
): EChartsCoreOption {
  const style = statisticsChartStyle(theme);
  return {
    animationDuration: 200,
    textStyle: style.text,
    tooltip: {
      trigger: 'axis',
      backgroundColor: style.tooltip,
      borderColor: style.grid,
      textStyle: style.text
    },
    legend: { bottom: 2, textStyle: style.text },
    grid: { left: 56, right: 18, top: 20, bottom: 54 },
    xAxis: {
      type: 'category',
      data: slices.map((s) => (s.limit_break === 4 ? 'MLB' : `${s.limit_break}LB`)),
      axisLine: { lineStyle: { color: style.grid } },
      axisLabel: style.text
    },
    yAxis: {
      type: 'value',
      scale: true,
      splitLine: { lineStyle: { color: style.grid } },
      axisLabel: style.text
    },
    series: [
      {
        name: 'Avg Score',
        type: 'bar',
        barMaxWidth: 28,
        itemStyle: { color: '#3b9eff' },
        data: slices.map((s) => s.avg_score)
      },
      {
        name: 'P90 Score',
        type: 'line',
        smooth: true,
        lineStyle: { width: 2.5, color: '#ff8000' },
        itemStyle: { color: '#ff8000' },
        data: slices.map((s) => s.p90_score)
      }
    ]
  };
}

export function buildPersonalTrendChart(
  theme: string,
  runs: readonly TrainingRunFeedRow[]
): EChartsCoreOption {
  const style = statisticsChartStyle(theme);
  const ordered = [...runs]
    .filter((r) => r.rank_score > 0)
    .sort((a, b) => Date.parse(a.completed_at) - Date.parse(b.completed_at))
    .slice(-30);

  return {
    animationDuration: 200,
    textStyle: style.text,
    tooltip: {
      trigger: 'axis',
      backgroundColor: style.tooltip,
      borderColor: style.grid,
      textStyle: style.text
    },
    legend: { bottom: 2, textStyle: style.text },
    grid: { left: 56, right: 48, top: 22, bottom: 54 },
    xAxis: {
      type: 'category',
      data: ordered.map((r, i) => `#${i + 1} (${r.completed_at.slice(5, 10)})`),
      axisLine: { lineStyle: { color: style.grid } },
      axisLabel: { ...style.text, hideOverlap: true }
    },
    yAxis: [
      {
        type: 'value',
        name: 'Score',
        scale: true,
        splitLine: { lineStyle: { color: style.grid } },
        axisLabel: style.text
      },
      {
        type: 'value',
        name: 'Parse %',
        min: 0,
        max: 100,
        splitLine: { show: false },
        axisLabel: style.text
      }
    ],
    series: [
      {
        name: 'Rating Score',
        type: 'line',
        smooth: true,
        lineStyle: { width: 2.5, color: '#3b9eff' },
        itemStyle: { color: '#3b9eff' },
        data: ordered.map((r) => r.rank_score)
      },
      {
        name: 'Parse %',
        type: 'bar',
        yAxisIndex: 1,
        barMaxWidth: 18,
        itemStyle: { color: 'rgba(163, 53, 238, 0.45)' },
        data: ordered.map((r) => r.parse_pct)
      }
    ]
  };
}

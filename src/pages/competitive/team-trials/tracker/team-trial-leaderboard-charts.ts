import type { EChartsCoreOption } from 'echarts/core';
import { insideZoom } from '@/components/charts/echarts-zoom';
import { baseChartOption, chartTheme } from '@/components/charts/chart-theme';
import {
  SCORE_SLICES,
  skillSliceTotals,
  type ScoreSliceId,
  type SkillProcSummary,
  type TeamTrialDailyPoint,
  type TeamTrialRaceStats,
  type TeamTrialUmaEntry
} from './team-trial-leaderboard';

const ROW_HEIGHT = 48;
const COMPACT_ROW_HEIGHT = 58;
const AXIS_ROOM = 58;
const BAR_SHARE = 0.4;
const SPREAD_OFFSET = 0.32;

interface CustomApi {
  value: (dimension: number) => number;
  coord: (point: number[]) => [number, number];
  size: (point: number[]) => [number, number];
}

type ChartTheme = ReturnType<typeof chartTheme>;

export interface OverviewTeamRow {
  uma: TeamTrialUmaEntry;
  stats: TeamTrialRaceStats;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatPoints(value: number): string {
  return Math.round(value).toLocaleString('en-US');
}

function compactPoints(value: number): string {
  return Math.abs(value) >= 1000 ? `${+(value / 1000).toFixed(1)}k` : String(Math.round(value));
}

function formatPct(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function procText(proc: SkillProcSummary | undefined): string {
  return proc ? `${proc.carried} carried, ${formatPct(proc.rate)} proc rate` : '';
}

function sliceTooltipLines(uma: TeamTrialUmaEntry, shown: readonly ScoreSliceId[]): string[] {
  const denom = Math.max(1, uma.overall.avgScore);
  return SCORE_SLICES.filter(
    (slice) => shown.includes(slice.id) && (uma.scoreComponents[slice.id]?.mean ?? 0) !== 0
  ).map((slice) => {
    const mean = uma.scoreComponents[slice.id]!.mean;
    const share = Math.round((mean / denom) * 100);
    const proc = slice.skillKind ? uma.skillProc?.[slice.skillKind] : undefined;
    const procSuffix = proc ? ` (${procText(proc)})` : '';
    return `<span style="color:${slice.color}">●</span> ${escapeHtml(slice.label)}: <b>${formatPoints(mean)}</b> (${share}%)${escapeHtml(procSuffix)}`;
  });
}

function overviewTooltip(row: OverviewTeamRow, shown: readonly ScoreSliceId[]): string {
  const { uma, stats } = row;
  const raceLabel = stats.races === 1 ? '1 race' : `${stats.races} races`;
  const slotPrefix = uma.currentTeamSlot ? `${escapeHtml(uma.currentTeamSlot)}, ` : '';
  const lines = sliceTooltipLines(uma, shown);
  const skills = skillSliceTotals(uma);
  const skillShare = Math.round((skills.total / Math.max(1, uma.overall.avgScore)) * 100);
  const allSkillsLine =
    skills.total > 0
      ? `<b>All skills: ${formatPoints(skills.total)} (${skillShare}%)</b>${skills.proc ? ` (${escapeHtml(procText(skills.proc))})` : ''}`
      : '';
  const spreadLine = `Median ${formatPoints(stats.scoreMedian)}, range ${formatPoints(stats.scoreMin)} to ${formatPoints(stats.scoreMax)}`;

  return [
    `<b>${escapeHtml(uma.name)}</b> (${slotPrefix}${raceLabel})`,
    `Avg <b>${formatPoints(stats.avgScore)}</b>`,
    ...lines,
    ...(allSkillsLine ? [allSkillsLine] : []),
    spreadLine
  ].join('<br>');
}

function richStyles(theme: ChartTheme) {
  return {
    name: { color: theme.strong, fontSize: 12, fontWeight: 600, lineHeight: 16 },
    detail: { color: theme.muted, fontSize: 11, lineHeight: 14 }
  };
}

function rowDetail(row: OverviewTeamRow): string {
  const races = row.stats.races === 1 ? '1 race' : `${row.stats.races} races`;
  return row.uma.currentTeamSlot ? `${row.uma.currentTeamSlot}, ${races}` : races;
}

function sideLabel(rows: readonly OverviewTeamRow[], theme: ChartTheme) {
  return {
    align: 'left',
    margin: 164,
    width: 154,
    overflow: 'truncate',
    formatter: (_: string, index: number) => {
      const row = rows[index];
      if (!row) return '';
      return `{name|${row.uma.name}}\n{detail|${rowDetail(row)}}`;
    },
    rich: richStyles(theme)
  };
}

function compactLabel(rows: readonly OverviewTeamRow[], rowHeight: number, theme: ChartTheme) {
  const barHalf = (rowHeight * BAR_SHARE) / 2;
  return {
    inside: true,
    align: 'left',
    verticalAlign: 'bottom',
    padding: [0, 0, barHalf + 2, 0],
    formatter: (_: string, index: number) => {
      const row = rows[index];
      if (!row) return '';
      return `{name|${row.uma.name}}  {detail|${rowDetail(row)}}`;
    },
    rich: richStyles(theme)
  };
}

export function teamTrialOverviewChart(options: {
  team: readonly OverviewTeamRow[];
  hidden: readonly ScoreSliceId[];
  dark: boolean;
  compact: boolean;
}): { option: EChartsCoreOption; height: number; rows: OverviewTeamRow[] } {
  const { team, hidden, dark, compact } = options;
  const theme = chartTheme(dark);
  const rowHeight = compact ? COMPACT_ROW_HEIGHT : ROW_HEIGHT;
  const shown = SCORE_SLICES.filter((slice) => !hidden.includes(slice.id)).map((s) => s.id);
  const sortedWeakestFirst = [...team].sort((a, b) => a.stats.avgScore - b.stats.avgScore);
  const rows = sortedWeakestFirst.toReversed();
  const teamAvg =
    rows.length > 0 ? rows.reduce((sum, row) => sum + row.stats.avgScore, 0) / rows.length : 0;

  const positiveShownTotal = (row: OverviewTeamRow) =>
    shown.reduce((sum, id) => sum + Math.max(0, row.uma.scoreComponents[id]?.mean ?? 0), 0);

  const maxPoints = Math.max(
    1,
    ...rows.map((row) => Math.max(row.stats.scoreMax, positiveShownTotal(row), row.stats.avgScore))
  );

  const bars = SCORE_SLICES.filter((slice) => shown.includes(slice.id)).map((slice, index) => ({
    name: slice.label,
    type: 'bar',
    stack: 'tachyon-score',
    barWidth: `${BAR_SHARE * 100}%`,
    itemStyle: { color: slice.color, borderRadius: 2 },
    emphasis: { disabled: true },
    data: rows.map((row) => Math.max(0, Math.round(row.uma.scoreComponents[slice.id]?.mean ?? 0))),
    ...(index === 0 && teamAvg > 0
      ? {
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: theme.muted, type: 'dashed' },
            label: {
              position: 'end',
              color: theme.muted,
              formatter: `team avg ${formatPoints(teamAvg)}`
            },
            data: [{ xAxis: teamAvg }]
          }
        }
      : {})
  }));

  const totals = {
    type: 'custom',
    silent: true,
    data: rows.map((row, rowIndex) => [positiveShownTotal(row), rowIndex, row.stats.avgScore]),
    renderItem: (_: unknown, api: CustomApi) => {
      const [x, y] = api.coord([api.value(0), api.value(1)]);
      return {
        type: 'text',
        style: {
          x: x + 6,
          y,
          text: formatPoints(api.value(2)),
          fill: theme.strong,
          font: '600 12px Arial, sans-serif',
          verticalAlign: 'middle'
        }
      };
    }
  };

  const spreads = {
    type: 'custom',
    silent: true,
    data: rows.flatMap((row, rowIndex) =>
      row.stats.races >= 2
        ? [
            [
              rowIndex,
              row.stats.scoreMin,
              row.stats.scoreP25,
              row.stats.scoreMedian,
              row.stats.scoreP75,
              row.stats.scoreMax
            ]
          ]
        : []
    ),
    renderItem: (_: unknown, api: CustomApi) => {
      const row = api.value(0);
      const band = api.size([0, 1])[1];
      const [, center] = api.coord([0, row]);
      const y = center + band * SPREAD_OFFSET;
      const x = (value: number) => api.coord([value, row])[0];
      const minX = x(api.value(1));
      const p25X = x(api.value(2));
      const medX = x(api.value(3));
      const p75X = x(api.value(4));
      const maxX = x(api.value(5));

      return {
        type: 'group',
        children: [
          {
            type: 'line',
            shape: { x1: p25X, y1: y, x2: p75X, y2: y },
            style: { stroke: theme.muted, lineWidth: 1.5 }
          },
          {
            type: 'line',
            shape: { x1: medX, y1: y - 4, x2: medX, y2: y + 4 },
            style: { stroke: theme.strong, lineWidth: 1.8 }
          },
          {
            type: 'circle',
            shape: { cx: minX, cy: y, r: 3 },
            style: { fill: theme.muted }
          },
          {
            type: 'circle',
            shape: { cx: maxX, cy: y, r: 3 },
            style: { fill: theme.muted }
          }
        ]
      };
    }
  };

  return {
    rows,
    height: Math.max(160, rows.length * rowHeight + AXIS_ROOM),
    option: {
      ...baseChartOption(dark),
      grid: { left: compact ? 4 : 8, right: 62, top: 26, bottom: 26, containLabel: !compact },
      dataZoom: insideZoom(0),
      tooltip: {
        ...theme.tooltip,
        trigger: 'axis',
        axisPointer: { type: 'shadow', shadowStyle: { color: theme.shade } },
        formatter: (params: { dataIndex: number }[]) => {
          const row = rows[params[0]?.dataIndex ?? -1];
          return row ? overviewTooltip(row, shown) : '';
        }
      },
      xAxis: {
        type: 'value',
        min: 0,
        max: Math.ceil((maxPoints * 1.04) / 1000) * 1000,
        splitNumber: compact ? 3 : 5,
        axisLabel: {
          color: theme.muted,
          formatter: (value: number) => (value === 0 ? '0' : compactPoints(value))
        },
        splitLine: { lineStyle: { color: theme.grid } }
      },
      yAxis: {
        type: 'category',
        data: rows.map((row) => row.uma.key),
        axisTick: { show: false },
        axisLine: { show: false },
        axisLabel: compact ? compactLabel(rows, rowHeight, theme) : sideLabel(rows, theme)
      },
      series: [...bars, totals, spreads]
    }
  };
}

export function teamTrialTrendChart(options: {
  days: readonly TeamTrialDailyPoint[];
  dark: boolean;
  compact: boolean;
}): { option: EChartsCoreOption; height: number } {
  const { days, dark, compact } = options;
  const theme = chartTheme(dark);
  const dateFmt = new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC'
  });

  const formattedDates = days.map((day) => {
    const [y, m, d] = day.date.split('-').map(Number);
    return dateFmt.format(new Date(Date.UTC(y!, m! - 1, d!)));
  });

  const lineColor = '#58a6ff';
  const assumedColor = '#d29922';

  return {
    height: compact ? 200 : 230,
    option: {
      ...baseChartOption(dark),
      grid: { left: 8, right: 16, top: 18, bottom: 26, containLabel: true },
      tooltip: {
        ...theme.tooltip,
        trigger: 'axis',
        formatter: (params: { dataIndex: number }[]) => {
          const day = days[params[0]?.dataIndex ?? -1];
          if (!day) return '';
          const rounds = day.rounds === 1 ? '1 round' : `${day.rounds} rounds`;
          const races = day.races === 1 ? '1 individual race' : `${day.races} individual races`;
          const parts = [
            `<b>${escapeHtml(day.date)}</b>`,
            `Avg score/round: <b>${formatPoints(day.avgRoundScore)}</b> (${rounds})`,
            `Team win rate: <b>${formatPct(day.winRate)}</b> (${races})`
          ];
          if (day.best) {
            parts.push(`Top scorer: ${escapeHtml(day.best.uma)} (${formatPoints(day.best.score)})`);
          }
          if (day.hasAssumed) {
            const raceWord = day.assumedCount === 1 ? 'race has' : 'races have';
            parts.push(
              `<span style="color:${assumedColor}">${day.assumedCount} ${raceWord} no capture timestamp in filename (date assumed from file save time)</span>`
            );
          }
          return parts.join('<br>');
        }
      },
      xAxis: {
        type: 'category',
        data: formattedDates,
        axisLine: { lineStyle: { color: theme.grid } },
        axisTick: { show: false },
        axisLabel: { color: theme.muted, fontSize: 11 }
      },
      yAxis: {
        type: 'value',
        scale: true,
        splitNumber: compact ? 3 : 4,
        axisLabel: {
          color: theme.muted,
          fontSize: 11,
          formatter: (value: number) => compactPoints(value)
        },
        splitLine: { lineStyle: { color: theme.grid } }
      },
      series: [
        {
          name: 'Avg round score',
          type: 'line',
          symbol: 'circle',
          symbolSize: 8,
          lineStyle: { color: lineColor, width: 1.75, opacity: 0.65 },
          data: days.map((day) => ({
            value: Math.round(day.avgRoundScore),
            itemStyle: {
              color: day.hasAssumed ? assumedColor : lineColor,
              borderColor: dark ? '#0d1117' : '#ffffff',
              borderWidth: 1.5
            }
          }))
        }
      ]
    }
  };
}

export function teamTrialWaterfallChart(options: {
  uma: TeamTrialUmaEntry;
  dark: boolean;
  compact: boolean;
}): { option: EChartsCoreOption; height: number } {
  const { uma, dark, compact } = options;
  const theme = chartTheme(dark);
  const slices = SCORE_SLICES.filter((slice) => {
    const dist = uma.scoreComponents[slice.id];
    return dist !== undefined && dist.mean !== 0;
  });

  const categories = [
    ...slices.map((slice) => (compact ? slice.shortLabel : slice.label)),
    compact ? 'Avg' : 'Average score'
  ];

  const bases: number[] = [];
  const stepValues: Array<{ value: number; itemStyle: { color: string; borderRadius: number } }> =
    [];
  const connectors: Array<[number, number, number]> = [];

  let cumulative = 0;
  for (let i = 0; i < slices.length; i += 1) {
    const slice = slices[i]!;
    const mean = uma.scoreComponents[slice.id]!.mean;
    const base = mean >= 0 ? cumulative : cumulative + mean;
    bases.push(Math.max(0, Math.round(base)));
    stepValues.push({
      value: Math.round(Math.abs(mean)),
      itemStyle: { color: slice.color, borderRadius: 3 }
    });
    cumulative += mean;
    connectors.push([i, i + 1, Math.max(0, Math.round(cumulative))]);
  }

  const totalAvg = Math.max(0, Math.round(uma.overall.avgScore));
  bases.push(0);
  stepValues.push({
    value: totalAvg,
    itemStyle: { color: theme.muted, borderRadius: 3 }
  });

  return {
    height: compact ? 185 : 210,
    option: {
      ...baseChartOption(dark),
      grid: { left: 8, right: 12, top: 24, bottom: 28, containLabel: true },
      tooltip: {
        ...theme.tooltip,
        trigger: 'axis',
        axisPointer: { type: 'shadow', shadowStyle: { color: theme.shade } },
        formatter: (params: { dataIndex: number }[]) => {
          const idx = params[0]?.dataIndex ?? -1;
          if (idx < 0) return '';
          if (idx === slices.length) {
            return `<b>Average score</b>: ${formatPoints(uma.overall.avgScore)}`;
          }
          const slice = slices[idx];
          if (!slice) return '';
          const mean = uma.scoreComponents[slice.id]!.mean;
          const share = Math.round((mean / Math.max(1, uma.overall.avgScore)) * 100);
          const lines = [
            `<b>${escapeHtml(slice.label)}</b>: ${formatPoints(mean)} (${share}% of her score)`
          ];
          if (slice.skillKind) {
            const proc = uma.skillProc?.[slice.skillKind];
            if (proc) lines.push(escapeHtml(procText(proc)));
            const allSkills = skillSliceTotals(uma);
            lines.push(
              `All skills: ${formatPoints(allSkills.total)}${allSkills.proc ? ` (${escapeHtml(procText(allSkills.proc))})` : ''}`
            );
          }
          return lines.join('<br>');
        }
      },
      xAxis: {
        type: 'category',
        data: categories,
        axisTick: { show: false },
        axisLine: { lineStyle: { color: theme.grid } },
        axisLabel: { color: theme.muted, fontSize: 10, interval: 0 }
      },
      yAxis: {
        type: 'value',
        min: 0,
        splitNumber: 4,
        axisLabel: {
          color: theme.muted,
          fontSize: 10,
          formatter: (value: number) => (value === 0 ? '0' : compactPoints(value))
        },
        splitLine: { lineStyle: { color: theme.grid } }
      },
      series: [
        {
          name: 'Base',
          type: 'bar',
          stack: 'waterfall',
          silent: true,
          itemStyle: { color: 'transparent', borderColor: 'transparent' },
          emphasis: { disabled: true },
          data: bases
        },
        {
          name: 'Points',
          type: 'bar',
          stack: 'waterfall',
          barMaxWidth: 54,
          label: {
            show: true,
            position: 'top',
            color: theme.strong,
            fontSize: 10,
            fontWeight: 600,
            formatter: (params: { dataIndex: number }) => {
              if (params.dataIndex === slices.length) return formatPoints(uma.overall.avgScore);
              const slice = slices[params.dataIndex];
              if (!slice) return '';
              const mean = uma.scoreComponents[slice.id]!.mean;
              return `${mean >= 0 ? '+' : ''}${compactPoints(mean)}`;
            }
          },
          data: stepValues
        },
        {
          type: 'custom',
          silent: true,
          data: connectors,
          renderItem: (_: unknown, api: CustomApi) => {
            const [x1, y] = api.coord([api.value(0), api.value(2)]);
            const [x2] = api.coord([api.value(1), api.value(2)]);
            return {
              type: 'line',
              shape: { x1, y1: y, x2, y2: y },
              style: { stroke: theme.muted, lineWidth: 1, lineDash: [3, 3] }
            };
          }
        }
      ]
    }
  };
}

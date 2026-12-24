import type { EChartsCoreOption } from 'echarts/core';
import type { TimelineAnniversary } from '@/lib/timeline/board/timeline-layout';
import type { TimelineRecord } from '@/pages/timeline/timeline-repository';
import { baseChartOption, chartTheme } from '@/components/charts/chart-theme';
import {
  chartTooltipContent,
  chartTooltipStyle,
  type TooltipRow
} from '@/components/charts/chart-tooltip';
import {
  buildPlannerLedger,
  enabledPlannerTargets,
  findGacha,
  isPlannerTargetActive,
  type CaratPlan,
  type PlannerDataBundle,
  type PlannerLedgerEntry,
  type PlanProjection,
  type TargetProjection
} from '../carat-planner';
import { isPaidBanner } from '../gacha/planner-paid-banners';
import { plannerDayKey, plannerUtcDay } from '../planner-calendar';
import {
  plannerAnniversaryMilestones,
  plannerScenarioMilestones,
  type PlannerMilestone
} from './planner-presentation';

export type PlannerForecastMode = 'carats' | 'pulls';

export interface PlannerForecastPoint {
  date: string;
  timestamp: number;
  phase: 'before' | 'after';
  freeCarats: number;
  paidCarats: number;
  umaTickets: number;
  supportTickets: number;
  umaPulls: number;
  supportPulls: number;
  dailyFreeGain: number;
  dailyPaidGain: number;
}

export interface PlannerForecastBannerMarker {
  targetId: string;
  title: string;
  pullDate: string;
  timestamp: number;
  bannerKind: 'character' | 'support' | 'paid' | 'other';
  paidOnly: boolean;
  plannedPulls: number;
  remainingPulls: number;
  freePullsUsed: number;
  ticketPulls: number;
  freeSpend: number;
  paidSpend: number;
  shortfallJewels: number;
  isShort: boolean;
  freeBefore: number;
  freeAfter: number;
  paidBefore: number;
  paidAfter: number;
  umaPullsBefore: number;
  umaPullsAfter: number;
  supportPullsBefore: number;
  supportPullsAfter: number;
}

export interface PlannerForecastMilestone {
  id: string;
  kind: 'anniversary' | 'scenario';
  label: string;
  date: string;
  timestamp: number;
}

export interface PlannerForecastData {
  startDate: string;
  endDate: string;
  startTimestamp: number;
  endTimestamp: number;
  jewelCostPerPull: number;
  sparkCarats: number;
  sparkPulls: number;
  points: PlannerForecastPoint[];
  banners: PlannerForecastBannerMarker[];
  milestones: PlannerForecastMilestone[];
  hasPaidActivity: boolean;
  hasDeficit: boolean;
  firstShortfall?: PlannerForecastBannerMarker;
  shortfallBannerCount: number;
  totalShortfallJewels: number;
  ending: PlannerForecastPoint;
}

export interface PlannerForecastChartColors {
  free: string;
  deficit: string;
  paid: string;
  uma: string;
  support: string;
  milestone: string;
}

export interface PlannerForecastOptionInput {
  forecast: PlannerForecastData;
  mode: PlannerForecastMode;
  dark: boolean;
  compact: boolean;
  showFree: boolean;
  showPaid: boolean;
  showUma: boolean;
  showSupport: boolean;
  showLabels: boolean;
  showMilestones: boolean;
}

const DAY_MS = 86_400_000;
const POST_BANNER_TAIL_DAYS = 30;
const EMPTY_PREVIEW_DAYS = 60;
const MAX_FORECAST_SPAN_DAYS = 365 * 5;

const integer = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const shortAxisDateFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC'
});
const tooltipDateFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC'
});

export function forecastChartColors(dark: boolean): PlannerForecastChartColors {
  return dark
    ? {
        free: '#eab308',
        deficit: '#ef4444',
        paid: '#94a3b8',
        uma: '#38bdf8',
        support: '#2dd4bf',
        milestone: '#a78bfa'
      }
    : {
        free: '#b45309',
        deficit: '#dc2626',
        paid: '#64748b',
        uma: '#0284c7',
        support: '#0d9488',
        milestone: '#7c3aed'
      };
}

function dayToTimestamp(day: number): number {
  return day * DAY_MS;
}

function pullsFromCarats(carats: number, jewelCost: number, tickets: number): number {
  return Math.trunc(carats / jewelCost) + tickets;
}

export function formatCompactCarats(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (abs >= 10_000) return `${sign}${(abs / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(1)}K`;
  return `${sign}${Math.round(abs)}`;
}

function formatTooltipDate(dateKey: string): string {
  const parsed = new Date(`${dateKey}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) ? tooltipDateFormatter.format(parsed) : dateKey;
}

function formatAxisDate(timestamp: number, spanDays: number): string {
  const date = new Date(timestamp);
  if (spanDays <= 150) return shortAxisDateFormatter.format(date);
  return `${date.getUTCFullYear()}/${date.getUTCMonth() + 1}`;
}

export function buildPlannerForecast(
  plan: CaratPlan,
  bundle: PlannerDataBundle | undefined,
  projection: PlanProjection,
  events: readonly TimelineRecord[],
  anniversaries: readonly TimelineAnniversary[] = []
): PlannerForecastData | undefined {
  const startDay = plannerUtcDay(plan.projectionStartDate);
  if (startDay === undefined) return undefined;

  const jewelCostPerPull = Math.max(1, Number(bundle?.core.jewel_cost_per_pull) || 150);
  const sparkPulls = Math.max(1, Number(bundle?.core.default_spark_pulls) || 200);
  const sparkCarats = sparkPulls * jewelCostPerPull;

  const targetById = new Map(enabledPlannerTargets(plan).map((target) => [target.id, target]));
  const spendingProjections = projection.targets.filter((item) => {
    const target = targetById.get(item.targetId);
    if (!target) return false;
    const isActiveNow = isPlannerTargetActive(target, plan.projectionStartDate);
    return !(isActiveNow && item.completed);
  });

  const pullDates = spendingProjections.map((item) => item.pullDate);
  const lastPullDay = pullDates.length ? plannerUtcDay(pullDates.at(-1)) : undefined;
  const rawEndDay =
    lastPullDay !== undefined
      ? Math.max(startDay + 14, lastPullDay + POST_BANNER_TAIL_DAYS)
      : startDay + EMPTY_PREVIEW_DAYS;

  const endDay = Math.min(startDay + MAX_FORECAST_SPAN_DAYS, Math.max(startDay + 1, rawEndDay));
  const endDate = plannerDayKey(endDay);
  const startDate = plannerDayKey(startDay);

  const ledger = buildPlannerLedger(plan, bundle, endDate, pullDates);
  const ledgerByDate = new Map<string, PlannerLedgerEntry[]>();
  for (const entry of ledger) {
    const list = ledgerByDate.get(entry.date);
    if (list) list.push(entry);
    else ledgerByDate.set(entry.date, [entry]);
  }

  const targetsByDate = new Map<string, TargetProjection[]>();
  for (const item of spendingProjections) {
    const list = targetsByDate.get(item.pullDate);
    if (list) list.push(item);
    else targetsByDate.set(item.pullDate, [item]);
  }

  let freeCarats = Math.max(0, Math.trunc(plan.balances.freeJewels || 0));
  let paidCarats = Math.max(0, Math.trunc(plan.balances.paidJewels || 0));
  let umaTickets = Math.max(0, Math.trunc(plan.balances.umaTickets || 0));
  let supportTickets = Math.max(0, Math.trunc(plan.balances.supportTickets || 0));

  let hasPaidActivity = paidCarats > 0;
  let hasDeficit = false;
  const points: PlannerForecastPoint[] = [];
  const banners: PlannerForecastBannerMarker[] = [];

  const totalSpanDays = endDay - startDay;
  const sampleStep = totalSpanDays > 420 ? 3 : 1;

  for (let day = startDay; day <= endDay; day++) {
    const date = plannerDayKey(day);
    const timestamp = dayToTimestamp(day);
    const dayEntries = ledgerByDate.get(date);
    const dayTargets = targetsByDate.get(date);

    let dailyFreeGain = 0;
    let dailyPaidGain = 0;
    if (dayEntries) {
      for (const entry of dayEntries) {
        const amount = Math.trunc(entry.amount);
        if (entry.currency === 'free_jewels') {
          freeCarats += amount;
          dailyFreeGain += amount;
        } else if (entry.currency === 'paid_jewels') {
          paidCarats += amount;
          dailyPaidGain += amount;
          if (amount !== 0) hasPaidActivity = true;
        } else if (entry.currency === 'uma_ticket') {
          umaTickets = Math.max(0, umaTickets + amount);
        } else if (entry.currency === 'support_ticket') {
          supportTickets = Math.max(0, supportTickets + amount);
        }
      }
    }

    const shouldSample =
      day === startDay ||
      day === endDay ||
      Boolean(dayTargets?.length) ||
      (day - startDay) % sampleStep === 0 ||
      Math.abs(dailyFreeGain) >= 150 ||
      Math.abs(dailyPaidGain) >= 150;

    if (shouldSample) {
      points.push({
        date,
        timestamp,
        phase: 'before',
        freeCarats,
        paidCarats,
        umaTickets,
        supportTickets,
        umaPulls: pullsFromCarats(freeCarats, jewelCostPerPull, umaTickets),
        supportPulls: pullsFromCarats(freeCarats, jewelCostPerPull, supportTickets),
        dailyFreeGain,
        dailyPaidGain
      });
    }

    if (dayTargets?.length) {
      for (const item of dayTargets) {
        const target = targetById.get(item.targetId);
        if (!target) continue;
        const gacha = findGacha(target, bundle);
        const paidOnly = isPaidBanner(target, gacha);
        const targetJewelCost = Math.max(1, Number(gacha?.jewel_cost_per_pull) || jewelCostPerPull);

        const freeBefore = freeCarats;
        const paidBefore = paidCarats;
        const umaPullsBefore = pullsFromCarats(freeBefore, jewelCostPerPull, umaTickets);
        const supportPullsBefore = pullsFromCarats(freeBefore, jewelCostPerPull, supportTickets);

        const freeSpend = paidOnly
          ? 0
          : item.freeJewelPulls * targetJewelCost + item.shortfallJewels;
        const paidSpend = paidOnly
          ? Math.max(0, item.balanceBefore.paidJewels - item.paidJewelsAfter) + item.shortfallJewels
          : item.paidJewelPulls * targetJewelCost;

        if (paidOnly || paidSpend > 0) hasPaidActivity = true;

        freeCarats -= freeSpend;
        paidCarats -= paidSpend;

        const ticketCurrency =
          gacha?.ticket_currency ??
          (target.bannerKind === 'support'
            ? 'support_ticket'
            : target.bannerKind === 'character'
              ? 'uma_ticket'
              : undefined);

        if (ticketCurrency === 'uma_ticket') {
          umaTickets = Math.max(0, umaTickets - item.ticketPulls);
        } else if (ticketCurrency === 'support_ticket') {
          supportTickets = Math.max(0, supportTickets - item.ticketPulls);
        }

        const umaPullsAfter = pullsFromCarats(freeCarats, jewelCostPerPull, umaTickets);
        const supportPullsAfter = pullsFromCarats(freeCarats, jewelCostPerPull, supportTickets);
        const isShort =
          item.shortfallJewels > 0 || (!paidOnly && freeCarats < 0) || (paidOnly && paidCarats < 0);

        if (freeCarats < 0 || paidCarats < 0 || isShort) hasDeficit = true;

        banners.push({
          targetId: target.id,
          title: target.title,
          pullDate: item.pullDate,
          timestamp,
          bannerKind: target.bannerKind,
          paidOnly,
          plannedPulls: item.plannedPulls,
          remainingPulls: item.remainingPulls ?? item.plannedPulls,
          freePullsUsed: item.freePullsUsed,
          ticketPulls: item.ticketPulls,
          freeSpend,
          paidSpend,
          shortfallJewels: item.shortfallJewels,
          isShort,
          freeBefore,
          freeAfter: freeCarats,
          paidBefore,
          paidAfter: paidCarats,
          umaPullsBefore,
          umaPullsAfter,
          supportPullsBefore,
          supportPullsAfter
        });
      }

      points.push({
        date,
        timestamp,
        phase: 'after',
        freeCarats,
        paidCarats,
        umaTickets,
        supportTickets,
        umaPulls: pullsFromCarats(freeCarats, jewelCostPerPull, umaTickets),
        supportPulls: pullsFromCarats(freeCarats, jewelCostPerPull, supportTickets),
        dailyFreeGain: 0,
        dailyPaidGain: 0
      });
    }
  }

  const allMilestones: PlannerMilestone[] = [
    ...plannerAnniversaryMilestones(events, anniversaries),
    ...plannerScenarioMilestones(events)
  ];

  // Deduplicate milestones that share the same calendar day (preferring anniversary if co-dated).
  const milestoneByDate = new Map<string, PlannerForecastMilestone>();
  for (const milestone of allMilestones) {
    if (milestone.date <= startDate || milestone.date >= endDate) continue;
    const day = plannerUtcDay(milestone.date);
    if (day === undefined) continue;
    const existing = milestoneByDate.get(milestone.date);
    if (existing) {
      if (existing.kind === 'anniversary' && milestone.kind === 'scenario') {
        existing.label = `${existing.label} / ${milestone.label}`;
      } else if (existing.kind === 'scenario' && milestone.kind === 'anniversary') {
        milestoneByDate.set(milestone.date, {
          id: milestone.id,
          kind: 'anniversary',
          label: `${milestone.label} / ${existing.label}`,
          date: milestone.date,
          timestamp: dayToTimestamp(day)
        });
      }
      continue;
    }

    milestoneByDate.set(milestone.date, {
      id: milestone.id,
      kind: milestone.kind,
      label: milestone.label,
      date: milestone.date,
      timestamp: dayToTimestamp(day)
    });
  }

  const milestones = [...milestoneByDate.values()].sort((a, b) => a.timestamp - b.timestamp);
  const shortBanners = banners.filter((banner) => banner.isShort);
  const ending = points.at(-1) ?? {
    date: endDate,
    timestamp: dayToTimestamp(endDay),
    phase: 'before',
    freeCarats,
    paidCarats,
    umaTickets,
    supportTickets,
    umaPulls: pullsFromCarats(freeCarats, jewelCostPerPull, umaTickets),
    supportPulls: pullsFromCarats(freeCarats, jewelCostPerPull, supportTickets),
    dailyFreeGain: 0,
    dailyPaidGain: 0
  };

  return {
    startDate,
    endDate,
    startTimestamp: dayToTimestamp(startDay),
    endTimestamp: dayToTimestamp(endDay),
    jewelCostPerPull,
    sparkCarats,
    sparkPulls,
    points,
    banners,
    milestones,
    hasPaidActivity,
    hasDeficit,
    firstShortfall: shortBanners[0],
    shortfallBannerCount: shortBanners.length,
    totalShortfallJewels: projection.totalShortfallJewels,
    ending
  };
}

export function findNearestForecastPoint(
  forecast: PlannerForecastData,
  timestamp: number | undefined
): PlannerForecastPoint | undefined {
  if (timestamp === undefined || !forecast.points.length) return undefined;
  let nearest = forecast.points[0]!;
  let minDistance = Math.abs(nearest.timestamp - timestamp);
  for (const point of forecast.points) {
    const distance = Math.abs(point.timestamp - timestamp);
    if (distance < minDistance || (distance === minDistance && point.phase === 'after')) {
      nearest = point;
      minDistance = distance;
    }
  }

  return nearest;
}

export function findNearestForecastBanner(
  forecast: PlannerForecastData,
  timestamp: number | undefined
): PlannerForecastBannerMarker | undefined {
  if (timestamp === undefined || !forecast.banners.length) return undefined;
  const span = Math.max(DAY_MS, forecast.endTimestamp - forecast.startTimestamp);
  const maxDistance = Math.max(2 * DAY_MS, span * 0.035);
  let nearest: PlannerForecastBannerMarker | undefined;
  let minDistance = Infinity;
  for (const banner of forecast.banners) {
    const distance = Math.abs(banner.timestamp - timestamp);
    if (distance <= maxDistance && distance < minDistance) {
      nearest = banner;
      minDistance = distance;
    }
  }

  return nearest;
}

function bannerTooltipRows(
  banner: PlannerForecastBannerMarker,
  mode: PlannerForecastMode,
  colors: PlannerForecastChartColors
): TooltipRow[] {
  const rows: TooltipRow[] = [];

  if (mode === 'carats') {
    if (banner.paidOnly) {
      rows.push({
        label: 'Paid before pull',
        value: `${integer.format(banner.paidBefore)} Carats`,
        color: colors.paid
      });
      rows.push({
        label: 'Step-up / paid cost',
        value: `-${integer.format(banner.paidSpend)} paid`,
        color: banner.isShort ? colors.deficit : colors.paid
      });
      rows.push({
        label: banner.paidAfter < 0 ? 'Paid shortfall' : 'Paid after pull',
        value:
          banner.paidAfter < 0
            ? `${integer.format(Math.abs(banner.paidAfter))} short`
            : `${integer.format(banner.paidAfter)} Carats`,
        color: banner.paidAfter < 0 ? colors.deficit : colors.paid
      });
    } else {
      rows.push({
        label: 'Before pull',
        value: `${integer.format(banner.freeBefore)} Carats`,
        color: colors.free
      });

      const spendParts: string[] = [];
      if (banner.freeSpend > 0) spendParts.push(`${integer.format(banner.freeSpend)} free`);
      if (banner.paidSpend > 0) spendParts.push(`${integer.format(banner.paidSpend)} paid`);
      if (banner.ticketPulls > 0)
        spendParts.push(`${banner.ticketPulls} ${banner.ticketPulls === 1 ? 'ticket' : 'tickets'}`);
      if (banner.freePullsUsed > 0) spendParts.push(`${banner.freePullsUsed} free pulls`);

      rows.push({
        label: `Pulls (${banner.remainingPulls})`,
        value: spendParts.length ? spendParts.join(', ') : '0 spent',
        color: banner.isShort ? colors.deficit : colors.free
      });

      rows.push({
        label: banner.freeAfter < 0 ? 'Balance after (short)' : 'After pull',
        value:
          banner.freeAfter < 0
            ? `${integer.format(banner.freeAfter)} Carats`
            : `${integer.format(banner.freeAfter)} Carats`,
        color: banner.freeAfter < 0 ? colors.deficit : colors.free
      });
    }
  } else {
    const isSupport = banner.bannerKind === 'support';
    const before = isSupport ? banner.supportPullsBefore : banner.umaPullsBefore;
    const after = isSupport ? banner.supportPullsAfter : banner.umaPullsAfter;
    const seriesColor = isSupport ? colors.support : colors.uma;
    rows.push({
      label: isSupport ? 'Support pulls before' : 'Uma pulls before',
      value: `${integer.format(before)} pulls`,
      color: seriesColor
    });
    rows.push({
      label: 'Banner budget',
      value: `${integer.format(banner.remainingPulls)} pulls`,
      color: banner.isShort ? colors.deficit : seriesColor
    });
    rows.push({
      label: after < 0 ? 'Net pulls after (short)' : 'Pulls after',
      value: `${integer.format(after)} pulls`,
      color: after < 0 ? colors.deficit : seriesColor
    });
  }

  rows.push({ label: 'Click dot to jump to banner row' });
  return rows;
}

function buildZeroSplitVisualMap(
  seriesIndex: number,
  positiveColor: string,
  deficitColor: string,
  values: readonly number[]
): Record<string, unknown> {
  const maxAbs = values.reduce((peak, value) => Math.max(peak, Math.abs(value)), 0);
  const bound = Math.max(1_000_000, Math.ceil(maxAbs * 2));
  // ECharts PiecewiseModel skips open-ended intervals in stops; finite pieces around 0 keep line gradients valid.
  return {
    show: false,
    type: 'piecewise',
    seriesIndex,
    dimension: 1,
    pieces: [
      { lt: -bound, color: deficitColor },
      { gte: -bound, lt: 0, color: deficitColor },
      { gte: 0, lte: bound, color: positiveColor },
      { gt: bound, color: positiveColor }
    ]
  };
}

function buildLineSeriesStyle(
  seriesIndex: number,
  positiveColor: string,
  deficitColor: string,
  values: readonly number[],
  width: number,
  areaOpacity: number,
  visualMap: Record<string, unknown>[]
): Record<string, unknown> {
  if (values.some((value) => value < 0)) {
    visualMap.push(buildZeroSplitVisualMap(seriesIndex, positiveColor, deficitColor, values));
    return {
      lineStyle: { width },
      areaStyle: { origin: 0, opacity: areaOpacity }
    };
  }

  return {
    itemStyle: { color: positiveColor },
    lineStyle: { color: positiveColor, width },
    areaStyle: { color: positiveColor, origin: 0, opacity: areaOpacity }
  };
}

export function buildPlannerForecastOption(input: PlannerForecastOptionInput): EChartsCoreOption {
  const {
    forecast,
    mode,
    dark,
    compact,
    showFree,
    showPaid,
    showUma,
    showSupport,
    showLabels,
    showMilestones
  } = input;

  const theme = chartTheme(dark);
  const colors = forecastChartColors(dark);
  const pityY = mode === 'carats' ? forecast.sparkCarats : forecast.sparkPulls;

  const bannersByDate = new Map<string, PlannerForecastBannerMarker[]>();
  for (const banner of forecast.banners) {
    const list = bannersByDate.get(banner.pullDate);
    if (list) list.push(banner);
    else bannersByDate.set(banner.pullDate, [banner]);
  }

  const pointByDate = new Map<string, PlannerForecastPoint>();
  for (const point of forecast.points) {
    // Keep the end-of-day balance for general date hovers.
    if (!pointByDate.has(point.date) || point.phase === 'after') {
      pointByDate.set(point.date, point);
    }
  }

  const milestoneMarkLines = showMilestones
    ? forecast.milestones.map((milestone) => ({
        xAxis: milestone.timestamp,
        lineStyle: {
          color: colors.milestone,
          type: 'dashed' as const,
          width: 1,
          opacity: dark ? 0.48 : 0.42
        },
        label: {
          show: !compact,
          formatter: milestone.label,
          position: 'insideEndTop' as const,
          color: theme.muted,
          fontSize: 10,
          distance: 4
        }
      }))
    : [];

  const referenceMarkLines = [
    {
      yAxis: pityY,
      lineStyle: {
        color: theme.muted,
        type: 'dashed' as const,
        width: 1,
        opacity: 0.65
      },
      label: {
        show: true,
        position: 'insideStartTop' as const,
        formatter: `${forecast.sparkPulls} pulls (pity)`,
        color: theme.muted,
        fontSize: 10,
        distance: 3
      }
    },
    ...(forecast.hasDeficit
      ? [
          {
            yAxis: 0,
            lineStyle: {
              color: theme.muted,
              type: 'solid' as const,
              width: 1,
              opacity: 0.8
            },
            label: { show: false }
          }
        ]
      : []),
    ...milestoneMarkLines
  ];

  const series: Record<string, unknown>[] = [];
  const visualMap: Record<string, unknown>[] = [];

  if (mode === 'carats') {
    if (showFree) {
      const freeIndex = series.length;
      const freeValues = forecast.points.map((point) => point.freeCarats);
      series.push({
        name: 'Free Carats',
        type: 'line',
        showSymbol: false,
        smooth: false,
        ...buildLineSeriesStyle(
          freeIndex,
          colors.free,
          colors.deficit,
          freeValues,
          2,
          dark ? 0.14 : 0.12,
          visualMap
        ),
        endLabel: {
          show: true,
          formatter: () => integer.format(forecast.ending.freeCarats),
          color: forecast.ending.freeCarats < 0 ? colors.deficit : theme.strong,
          fontWeight: 700,
          fontSize: compact ? 10 : 11,
          distance: 6
        },
        markLine: {
          symbol: 'none',
          silent: true,
          animation: false,
          data: referenceMarkLines
        },
        data: forecast.points.map((point) => [point.timestamp, point.freeCarats])
      });
    }

    if (showPaid) {
      const paidIndex = series.length;
      const paidValues = forecast.points.map((point) => point.paidCarats);
      series.push({
        name: 'Paid Carats',
        type: 'line',
        showSymbol: false,
        smooth: false,
        ...buildLineSeriesStyle(
          paidIndex,
          colors.paid,
          colors.deficit,
          paidValues,
          1.6,
          dark ? 0.08 : 0.07,
          visualMap
        ),
        endLabel: !showFree
          ? {
              show: true,
              formatter: () => `${integer.format(forecast.ending.paidCarats)} paid`,
              color: forecast.ending.paidCarats < 0 ? colors.deficit : theme.strong,
              fontWeight: 700,
              fontSize: compact ? 10 : 11,
              distance: 6
            }
          : undefined,
        markLine: !showFree
          ? {
              symbol: 'none',
              silent: true,
              animation: false,
              data: referenceMarkLines
            }
          : undefined,
        data: forecast.points.map((point) => [point.timestamp, point.paidCarats])
      });
    }
  } else {
    const sameEndingPulls =
      showUma && showSupport && forecast.ending.umaPulls === forecast.ending.supportPulls;
    const separatePulls = showUma && showSupport && !sameEndingPulls;
    const umaAboveSupport = forecast.ending.umaPulls >= forecast.ending.supportPulls;

    if (showUma) {
      const umaIndex = series.length;
      const umaValues = forecast.points.map((point) => point.umaPulls);
      series.push({
        name: 'Uma pulls',
        type: 'line',
        showSymbol: false,
        smooth: false,
        ...buildLineSeriesStyle(
          umaIndex,
          colors.uma,
          colors.deficit,
          umaValues,
          2,
          dark ? 0.1 : 0.09,
          visualMap
        ),
        endLabel: {
          show: true,
          formatter: () =>
            sameEndingPulls
              ? integer.format(forecast.ending.umaPulls)
              : `Uma ${integer.format(forecast.ending.umaPulls)}`,
          color:
            forecast.ending.umaPulls < 0
              ? colors.deficit
              : sameEndingPulls
                ? theme.strong
                : colors.uma,
          fontWeight: 700,
          fontSize: compact ? 10 : 11,
          distance: 6,
          offset: separatePulls ? [0, umaAboveSupport ? -7 : 7] : [0, 0]
        },
        markLine: {
          symbol: 'none',
          silent: true,
          animation: false,
          data: referenceMarkLines
        },
        data: forecast.points.map((point) => [point.timestamp, point.umaPulls])
      });
    }

    if (showSupport) {
      const supportIndex = series.length;
      const supportValues = forecast.points.map((point) => point.supportPulls);
      series.push({
        name: 'Support pulls',
        type: 'line',
        showSymbol: false,
        smooth: false,
        ...buildLineSeriesStyle(
          supportIndex,
          colors.support,
          colors.deficit,
          supportValues,
          2,
          dark ? 0.08 : 0.07,
          visualMap
        ),
        endLabel: sameEndingPulls
          ? { show: false }
          : {
              show: true,
              formatter: () => `Sup ${integer.format(forecast.ending.supportPulls)}`,
              color: forecast.ending.supportPulls < 0 ? colors.deficit : colors.support,
              fontWeight: 700,
              fontSize: compact ? 10 : 11,
              distance: 6,
              offset: separatePulls ? [0, umaAboveSupport ? 7 : -7] : [0, 0]
            },
        markLine: !showUma
          ? {
              symbol: 'none',
              silent: true,
              animation: false,
              data: referenceMarkLines
            }
          : undefined,
        data: forecast.points.map((point) => [point.timestamp, point.supportPulls])
      });
    }
  }

  if (forecast.banners.length) {
    const markerData = forecast.banners.map((banner) => {
      const yValue =
        mode === 'carats'
          ? banner.paidOnly && !showFree
            ? banner.paidBefore
            : showFree
              ? banner.freeBefore
              : banner.paidBefore
          : banner.bannerKind === 'support' && showSupport
            ? banner.supportPullsBefore
            : showUma
              ? banner.umaPullsBefore
              : banner.supportPullsBefore;

      const dotColor = banner.isShort
        ? colors.deficit
        : mode === 'carats'
          ? banner.paidOnly && !showFree
            ? colors.paid
            : colors.free
          : banner.bannerKind === 'support'
            ? colors.support
            : colors.uma;

      return {
        value: [banner.timestamp, yValue],
        banner,
        symbolSize: banner.isShort ? 9 : 7,
        itemStyle: {
          color: dotColor,
          borderColor: dark ? '#111317' : '#ffffff',
          borderWidth: 1.5
        }
      };
    });

    series.push({
      name: 'Banners',
      type: 'scatter',
      z: 6,
      cursor: 'pointer',
      label: {
        show: showLabels,
        position: 'top',
        distance: 5,
        color: theme.strong,
        fontSize: compact ? 9 : 10,
        fontWeight: 700,
        formatter: (params: { data?: { value?: [number, number] } }) => {
          const val = params.data?.value?.[1];
          if (val === undefined) return '';
          return mode === 'carats' ? formatCompactCarats(val) : integer.format(val);
        }
      },
      labelLayout: { hideOverlap: true },
      data: markerData
    });
  }

  const spanDays = Math.max(
    1,
    Math.round((forecast.endTimestamp - forecast.startTimestamp) / DAY_MS)
  );
  const hasSeparatePullLabels =
    mode === 'pulls' &&
    showUma &&
    showSupport &&
    forecast.ending.umaPulls !== forecast.ending.supportPulls;

  return {
    ...baseChartOption(dark),
    animation: false,
    visualMap,
    grid: {
      top: showMilestones && !compact ? 26 : 18,
      left: compact ? 42 : 52,
      right: hasSeparatePullLabels ? (compact ? 62 : 76) : compact ? 54 : 68,
      bottom: 24,
      containLabel: false
    },
    xAxis: {
      type: 'time',
      min: forecast.startTimestamp,
      max: forecast.endTimestamp,
      minInterval: spanDays > 150 ? 28 * DAY_MS : 7 * DAY_MS,
      axisLine: { lineStyle: { color: theme.grid } },
      axisTick: { show: false },
      splitLine: { show: false },
      axisLabel: {
        color: theme.muted,
        fontSize: compact ? 10 : 11,
        hideOverlap: true,
        formatter: (value: number) => formatAxisDate(value, spanDays)
      }
    },
    yAxis: {
      type: 'value',
      scale: false,
      splitNumber: compact ? 3 : 4,
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { lineStyle: { color: theme.grid, opacity: dark ? 0.55 : 0.7 } },
      axisLabel: {
        color: theme.muted,
        fontSize: compact ? 10 : 11,
        formatter: (value: number) =>
          mode === 'carats' ? formatCompactCarats(value) : integer.format(value)
      }
    },
    tooltip: {
      trigger: 'axis',
      ...chartTooltipStyle(dark),
      axisPointer: {
        type: 'line',
        lineStyle: {
          color: theme.muted,
          width: 1,
          type: 'solid',
          opacity: 0.65
        }
      },
      formatter: (params: unknown) => {
        const list = Array.isArray(params) ? params : [params];
        const first = list[0] as
          | {
              axisValue?: number;
              data?: { banner?: PlannerForecastBannerMarker };
              value?: [number, number];
            }
          | undefined;

        const hoveredBanner = list
          .map(
            (item) => (item as { data?: { banner?: PlannerForecastBannerMarker } })?.data?.banner
          )
          .find(Boolean);

        const ts =
          hoveredBanner?.timestamp ??
          first?.axisValue ??
          (Array.isArray(first?.value) ? first.value[0] : undefined);

        if (ts === undefined || !Number.isFinite(ts)) return '';
        const dateKey = plannerDayKey(Math.round(ts / DAY_MS));
        const dayBanners = hoveredBanner ? [hoveredBanner] : (bannersByDate.get(dateKey) ?? []);

        if (dayBanners.length) {
          const primary = dayBanners[0]!;
          const title =
            dayBanners.length > 1
              ? `${primary.title} (+${dayBanners.length - 1} more) on ${formatTooltipDate(dateKey)}`
              : `${primary.title} (${formatTooltipDate(dateKey)})`;
          return chartTooltipContent(title, bannerTooltipRows(primary, mode, colors));
        }

        const point = pointByDate.get(dateKey) ?? findNearestForecastPoint(forecast, ts);
        if (!point) return '';

        const rows: TooltipRow[] =
          mode === 'carats'
            ? [
                {
                  label: 'Free Carats',
                  value: integer.format(point.freeCarats),
                  color: point.freeCarats < 0 ? colors.deficit : colors.free
                },
                ...(showPaid || point.paidCarats !== 0
                  ? [
                      {
                        label: 'Paid Carats',
                        value: integer.format(point.paidCarats),
                        color: point.paidCarats < 0 ? colors.deficit : colors.paid
                      }
                    ]
                  : [])
              ]
            : [
                {
                  label: 'Uma pulls',
                  value: `${integer.format(point.umaPulls)} (${point.umaTickets} tickets)`,
                  color: point.umaPulls < 0 ? colors.deficit : colors.uma
                },
                {
                  label: 'Support pulls',
                  value: `${integer.format(point.supportPulls)} (${point.supportTickets} tickets)`,
                  color: point.supportPulls < 0 ? colors.deficit : colors.support
                }
              ];

        return chartTooltipContent(formatTooltipDate(point.date), rows);
      }
    },
    series
  };
}

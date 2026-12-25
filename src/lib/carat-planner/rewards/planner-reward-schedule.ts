import type { TimelineRecord } from '@/pages/timeline/timeline-repository';
import type {
  PlannerCurrency,
  PlannerRewardEntry,
  PlannerRewardScheduleGrant
} from '../carat-planner';
import { plannerDayKey, plannerUtcDay } from '../planner-calendar';
import { conditionalRewardScenarioGroup } from './planner-reward-assumptions';
import { plannerRewardAvailabilityWindow } from './planner-reward-availability';
import type { PlannerRewardBundle } from './planner-reward-currencies';

export interface PlannerScheduledGrant {
  date: string;
  currency: PlannerCurrency;
  amount: number;
  dayIndex: number;
}

export interface PlannerRewardScheduleInfo {
  staggered: boolean;
  totalDays: number;
  dailyAmount?: number;
  firstDate: string;
  lastDate: string;
  grants: PlannerScheduledGrant[];
}

const MAX_STAGGERED_DAYS = 366;

const MULTI_DAY_TOTAL_PATTERN =
  /^(\d+)\s+days?\s*[×x]\s*([\d,]+)\s*(?:Carats?|jewels?)\s*=\s*([\d,]+)\s*(?:Carats?|jewels?)(?:[;,.]|$)/i;

const MULTI_DAY_CARAT_PATTERN = /\b(\d+)\s+days?\s*[×x]\s*([\d,]+)\s*(?:Carats?|jewels?)\b/i;

const DAILY_FOR_DAYS_PATTERN =
  /\b([\d,]+)\s*(?:Carats?|jewels?)\s*(?:\/\s*day|per\s+day|daily)\s*(?:for|×|x)\s*(\d+)\s+days?\b/i;

const GENERIC_DAY_COUNT_PATTERN = /\b(\d+)\s*(?:-\s*)?days?\b|(\d+)\s*日間/i;

const PERIODIC_EVIDENCE_PATTERN = /listed availability periods?|availability periods?/i;

const LOGIN_BONUS_PATTERN = /login[-_ ]?bonus|ログインボーナス/i;

const LOGIN_MILESTONE_PATTERN = /(?:50.?day|total login|cumulative login|累計ログイン)/i;

function parseCount(raw: string | undefined): number {
  if (!raw) return 0;
  const value = Number(raw.replaceAll(',', ''));
  return Number.isSafeInteger(value) && value > 0 ? value : 0;
}

function isJewelCurrency(currency: PlannerCurrency): boolean {
  return currency === 'free_jewels' || currency === 'paid_jewels';
}

export function isStaggeredLoginRewardEntry(
  reward: Pick<PlannerRewardEntry, 'id' | 'label' | 'category' | 'assumption' | 'evidence'>
): boolean {
  if (reward.category === 'login_milestone') return false;
  const searchable = `${reward.id} ${reward.label} ${reward.evidence ?? ''}`;
  if (LOGIN_MILESTONE_PATTERN.test(searchable)) return false;
  if (conditionalRewardScenarioGroup(reward) === 'limited_login_rewards') return true;
  if (reward.category === 'login_bonus') return true;
  return LOGIN_BONUS_PATTERN.test(`${reward.id} ${reward.label}`);
}

export function parseLoginEvidenceBreakdown(
  evidence: string | undefined,
  totalAmount: number
): { days: number; daily: number; periodic: boolean } | undefined {
  if (!evidence || totalAmount <= 0) return undefined;
  const periodic = PERIODIC_EVIDENCE_PATTERN.test(evidence);

  const exactMatch = evidence.match(MULTI_DAY_TOTAL_PATTERN);
  if (exactMatch) {
    const days = parseCount(exactMatch[1]);
    const daily = parseCount(exactMatch[2]);
    const total = parseCount(exactMatch[3]);
    if (
      days > 1 &&
      days <= MAX_STAGGERED_DAYS &&
      daily > 0 &&
      total === totalAmount &&
      days * daily === totalAmount
    ) {
      return { days, daily, periodic };
    }
  }

  const pairMatch = evidence.match(MULTI_DAY_CARAT_PATTERN);
  if (pairMatch) {
    const days = parseCount(pairMatch[1]);
    const daily = parseCount(pairMatch[2]);
    if (days > 1 && days <= MAX_STAGGERED_DAYS && daily > 0 && days * daily === totalAmount) {
      return { days, daily, periodic };
    }
  }

  const dailyForMatch = evidence.match(DAILY_FOR_DAYS_PATTERN);
  if (dailyForMatch) {
    const daily = parseCount(dailyForMatch[1]);
    const days = parseCount(dailyForMatch[2]);
    if (days > 1 && days <= MAX_STAGGERED_DAYS && daily > 0 && days * daily === totalAmount) {
      return { days, daily, periodic };
    }
  }

  return undefined;
}

function dayCountFromText(text: string): number {
  const match = text.match(GENERIC_DAY_COUNT_PATTERN);
  const value = parseCount(match?.[1] ?? match?.[2]);
  return value > 1 && value <= MAX_STAGGERED_DAYS ? value : 0;
}

function splitAmountAcrossDays(
  total: number,
  days: number,
  currency: PlannerCurrency
): { dayOffset: number; amount: number }[] {
  if (days <= 1 || total <= 0) return [{ dayOffset: 0, amount: total }];

  // Small discrete rewards (e.g. 2 tickets over a 10-day login sheet) land on milestone days
  // rather than fractionally or all upfront on day 1.
  if (total < days) {
    return Array.from({ length: total }, (_, index) => ({
      dayOffset: Math.max(0, Math.floor(((index + 1) * days) / total) - 1),
      amount: 1
    }));
  }

  const unit = isJewelCurrency(currency) && total % 50 === 0 && total / 50 >= days ? 50 : 1;
  const totalUnits = total / unit;
  const baseUnits = Math.floor(totalUnits / days);
  const remainderUnits = totalUnits - baseUnits * days;
  const remainderStart = days - remainderUnits;

  return Array.from({ length: days }, (_, index) => ({
    dayOffset: index,
    amount: (baseUnits + (index >= remainderStart ? 1 : 0)) * unit
  }));
}

function scheduleDayForSlot(
  startDay: number,
  endDay: number | undefined,
  slotIndex: number,
  totalSlots: number,
  periodic: boolean
): number {
  if (periodic && endDay !== undefined && endDay > startDay && totalSlots > 1) {
    const span = endDay - startDay;
    return startDay + Math.floor((slotIndex * span) / totalSlots);
  }

  const day = startDay + slotIndex;
  return endDay !== undefined && endDay >= startDay ? Math.min(endDay, day) : day;
}

function mergeGrantsByDateAndCurrency(
  grants: readonly PlannerScheduledGrant[]
): PlannerScheduledGrant[] {
  const merged = new Map<string, PlannerScheduledGrant>();
  for (const grant of grants) {
    if (grant.amount === 0) continue;
    const key = `${grant.date}|${grant.currency}`;
    const existing = merged.get(key);
    if (existing) {
      existing.amount += grant.amount;
      existing.dayIndex = Math.max(existing.dayIndex, grant.dayIndex);
    } else {
      merged.set(key, { ...grant });
    }
  }

  return [...merged.values()].sort(
    (left, right) =>
      left.date.localeCompare(right.date) ||
      left.currency.localeCompare(right.currency) ||
      left.dayIndex - right.dayIndex
  );
}

function explicitScheduleGrants(
  rows: readonly PlannerRewardEntry[],
  startDay: number,
  endDay: number | undefined
): { grants: PlannerScheduledGrant[]; totalDays: number; dailyAmount?: number } | undefined {
  for (const row of rows) {
    if (row.schedule?.length) {
      const grants: PlannerScheduledGrant[] = [];
      row.schedule.forEach((entry: PlannerRewardScheduleGrant, index: number) => {
        const amount = Number.isFinite(entry.amount) ? Math.trunc(entry.amount) : 0;
        if (!amount) return;
        const explicitDay = entry.date ? plannerUtcDay(entry.date) : undefined;
        const offsetDay =
          explicitDay ??
          (Number.isSafeInteger(entry.day) && entry.day! > 0
            ? startDay + entry.day! - 1
            : startDay + index);

        grants.push({
          date: plannerDayKey(offsetDay),
          currency: entry.currency ?? row.currency,
          amount,
          dayIndex: Number.isSafeInteger(entry.day) && entry.day! > 0 ? entry.day! : index + 1
        });
      });

      if (grants.length) {
        const merged = mergeGrantsByDateAndCurrency(grants);
        const uniqueDates = new Set(merged.map((grant) => grant.date));
        const uniqueCurrencies = new Set(merged.map((grant) => grant.currency));
        const uniqueAmounts = new Set(merged.map((grant) => grant.amount));
        return {
          grants: merged,
          totalDays: uniqueDates.size,
          dailyAmount:
            uniqueCurrencies.size === 1 && uniqueAmounts.size === 1 ? merged[0]!.amount : undefined
        };
      }
    }

    if (row.daily_amounts?.length) {
      const amounts = row.daily_amounts
        .map((value) => (Number.isFinite(value) ? Math.trunc(value) : 0))
        .filter((value) => value > 0)
        .slice(0, MAX_STAGGERED_DAYS);

      if (amounts.length > 1) {
        const grants = amounts.map((amount, index) => ({
          date: plannerDayKey(scheduleDayForSlot(startDay, endDay, index, amounts.length, false)),
          currency: row.currency,
          amount,
          dayIndex: index + 1
        }));

        const uniqueAmounts = new Set(amounts);
        return {
          grants: mergeGrantsByDateAndCurrency(grants),
          totalDays: amounts.length,
          dailyAmount: uniqueAmounts.size === 1 ? amounts[0] : undefined
        };
      }
    }
  }

  return undefined;
}

/** Resolve a reward bundle into dated grants, staggering multi-day login bonuses across their claim days. */
export function resolvePlannerRewardSchedule(
  bundle: PlannerRewardBundle,
  events: readonly TimelineRecord[],
  projectionStartDate?: string
): PlannerRewardScheduleInfo | undefined {
  const window = plannerRewardAvailabilityWindow(bundle.eventId, [bundle.availableAt], events, [
    bundle.availableUntil
  ]);

  const startDay = plannerUtcDay(window?.startsAt ?? bundle.availableAt);
  if (startDay === undefined) return undefined;
  const endDay = window ? plannerUtcDay(window.endsAt) : plannerUtcDay(bundle.availableUntil);
  const rows = bundle.rows ?? [];

  const explicit = explicitScheduleGrants(rows, startDay, endDay);
  if (explicit && explicit.grants.length) {
    return {
      staggered: explicit.totalDays > 1,
      totalDays: explicit.totalDays,
      dailyAmount: explicit.dailyAmount,
      firstDate: explicit.grants[0]!.date,
      lastDate: explicit.grants.at(-1)!.date,
      grants: explicit.grants
    };
  }

  const loginRows = rows.filter(isStaggeredLoginRewardEntry);
  const isLoginBundle = loginRows.length > 0;
  const periodic = rows.some((row) => PERIODIC_EVIDENCE_PATTERN.test(row.evidence ?? ''));

  let detectedDays = 0;
  let detectedDaily: number | undefined;

  for (const row of rows) {
    if (
      Number.isSafeInteger(row.login_days) &&
      row.login_days! > 1 &&
      row.login_days! <= MAX_STAGGERED_DAYS
    ) {
      detectedDays = row.login_days!;
      if (Number.isSafeInteger(row.daily_amount) && row.daily_amount! > 0) {
        detectedDaily = row.daily_amount!;
      }

      break;
    }

    const currencyTotal = bundle.totals.get(row.currency) ?? 0;
    const parsed = parseLoginEvidenceBreakdown(row.evidence, currencyTotal);
    if (parsed) {
      detectedDays = parsed.days;
      detectedDaily = parsed.daily;
      break;
    }
  }

  if (!detectedDays && isLoginBundle) {
    for (const row of loginRows) {
      const fromText = dayCountFromText(`${row.evidence ?? ''} ${row.label}`);
      if (fromText > 1) {
        detectedDays = fromText;
        break;
      }
    }
  }

  if (!detectedDays && isLoginBundle && endDay !== undefined && endDay > startDay) {
    const windowDays = endDay - startDay + 1;
    if (windowDays > 1 && windowDays <= MAX_STAGGERED_DAYS) detectedDays = windowDays;
  }

  const positiveCurrencies = [...bundle.totals.entries()].filter(([, amount]) => amount > 0);
  if (detectedDays > 1 && positiveCurrencies.length > 0) {
    const rawGrants: PlannerScheduledGrant[] = [];
    for (const [currency, amount] of bundle.totals) {
      if (amount <= 0) {
        if (amount !== 0) {
          rawGrants.push({
            date: plannerDayKey(startDay),
            currency,
            amount,
            dayIndex: 1
          });
        }

        continue;
      }

      const useExactDaily =
        isJewelCurrency(currency) &&
        detectedDaily !== undefined &&
        detectedDaily * detectedDays === amount;

      const pieces = useExactDaily
        ? Array.from({ length: detectedDays }, (_, index) => ({
            dayOffset: index,
            amount: detectedDaily!
          }))
        : splitAmountAcrossDays(amount, detectedDays, currency);

      for (const piece of pieces) {
        const day = scheduleDayForSlot(startDay, endDay, piece.dayOffset, detectedDays, periodic);

        rawGrants.push({
          date: plannerDayKey(day),
          currency,
          amount: piece.amount,
          dayIndex: piece.dayOffset + 1
        });
      }
    }

    const grants = mergeGrantsByDateAndCurrency(rawGrants);
    if (grants.length) {
      return {
        staggered: true,
        totalDays: detectedDays,
        dailyAmount: detectedDaily,
        firstDate: grants[0]!.date,
        lastDate: grants.at(-1)!.date,
        grants
      };
    }
  }

  // Non-staggered reward: preserve single-date availability semantics, including open claim windows.
  const startKey = projectionStartDate
    ? plannerDayKey(plannerUtcDay(projectionStartDate) ?? startDay)
    : undefined;
  const resolvedDate =
    window && startKey && window.startsAt < startKey && window.endsAt >= startKey
      ? startKey
      : (window?.startsAt ?? bundle.availableAt);

  const resolvedDay = plannerUtcDay(resolvedDate);
  if (resolvedDay === undefined) return undefined;
  const dateKey = plannerDayKey(resolvedDay);
  const grants: PlannerScheduledGrant[] = [];
  for (const [currency, amount] of bundle.totals) {
    if (amount !== 0) {
      grants.push({ date: dateKey, currency, amount, dayIndex: 1 });
    }
  }

  return {
    staggered: false,
    totalDays: 1,
    firstDate: dateKey,
    lastDate: dateKey,
    grants
  };
}

export function remainingPlannerRewardSchedule(
  schedule: PlannerRewardScheduleInfo,
  startDate: string | undefined
): {
  grants: PlannerScheduledGrant[];
  totals: Map<PlannerCurrency, number>;
  remainingDays: number;
  firstRemainingDate?: string;
  lastRemainingDate?: string;
} {
  const startDay = startDate ? plannerUtcDay(startDate) : undefined;
  const grants =
    startDay === undefined
      ? schedule.grants
      : schedule.grants.filter((grant) => {
          const day = plannerUtcDay(grant.date);
          return day !== undefined && day >= startDay;
        });

  const totals = new Map<PlannerCurrency, number>();
  const remainingDates = new Set<string>();
  for (const grant of grants) {
    totals.set(grant.currency, (totals.get(grant.currency) ?? 0) + grant.amount);
    remainingDates.add(grant.date);
  }

  // When an explicit day count exceeds a compressed window, full coverage still means all totalDays remain.
  const allGrantsRemaining = grants.length === schedule.grants.length;
  const remainingDays = allGrantsRemaining ? schedule.totalDays : remainingDates.size;

  return {
    grants,
    totals,
    remainingDays,
    firstRemainingDate: grants[0]?.date,
    lastRemainingDate: grants.at(-1)?.date
  };
}

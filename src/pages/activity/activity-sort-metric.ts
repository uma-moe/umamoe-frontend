import type { ActivityScore, ActivitySort, InsightMetric } from '@/lib/activity/activity-types';
import { compactNumber, decimalNumber, formatDuration, wholeNumber } from '@/lib/activity/activity';

export function extraSortMetric(
  entry: ActivityScore,
  sort: ActivitySort
): InsightMetric | undefined {
  switch (sort) {
    case 'score':
    case 'careers':
    case 'active_time':
    case 'careers_per_hour':
      return undefined;
    case 'short_fan_gain':
      return { label: 'Short score', value: decimalNumber(entry.short_fan_gain_score) };
    case 'short_high_fan':
      return { label: 'Short high-fan', value: wholeNumber(entry.short_high_fan_careers) };
    case 'behavior_change':
      return { label: 'Spike score', value: decimalNumber(entry.behavior_change_score) };
    case 'fans_per_minute':
      return { label: 'Fans/min', value: compactNumber(entry.fans_per_active_minute) };
    case 'peak_fans_per_minute':
      return { label: 'Peak fans/min', value: compactNumber(entry.peak_fans_per_minute) };
    case 'avg_career_length':
      return {
        label: 'Avg last 20',
        value: formatDuration(entry.avg_career_length_last20_seconds)
      };
    case 'online_streak':
    case 'max_session':
      return { label: 'Max session', value: formatDuration(entry.max_session_seconds) };
    default:
      return sort satisfies never;
  }
}

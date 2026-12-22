const dayFormat = { day: 'numeric', month: 'short', year: 'numeric' } as const;
const localDay = new Intl.DateTimeFormat('en-GB', dayFormat);
const calendarDay = new Intl.DateTimeFormat('en-GB', { ...dayFormat, timeZone: 'UTC' });
const localTime = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });

export function completion(date: string | null) {
  if (!date) return null;

  const stamp = new Date(date);
  if (!Number.isFinite(stamp.getTime())) return null;

  // A date-only export has no local time and must keep its original calendar day.
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    if (!stamp.toISOString().startsWith(date)) return null;

    return { dateTime: date, day: calendarDay.format(stamp), time: null };
  }

  return {
    dateTime: stamp.toISOString(),
    day: localDay.format(stamp),
    time: localTime.format(stamp)
  };
}

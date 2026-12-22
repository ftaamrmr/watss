import { RIYADH_OFFSET_MS, riyadhClock } from '../riyadh-time'

const DAY = 86400000

export function startOfLocalDay(d: Date = new Date()): Date {
  return new Date(riyadhClock(d).setUTCHours(0, 0, 0, 0) - RIYADH_OFFSET_MS)
}

export function daysAgoStart(days: number): Date {
  return new Date(startOfLocalDay().getTime() - days * DAY)
}

/** Date-only key for the reporting day in Asia/Riyadh. */
export function localDayKey(d: Date | string): string {
  const date = riyadhClock(new Date(d))
  const y = date.getUTCFullYear()
  const m = String(date.getUTCMonth() + 1).padStart(2, '0')
  const day = String(date.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/**
 * Inclusive list of local-day keys spanning the last `n` days, in
 * chronological order. Useful for seeding chart buckets so days with
 * zero activity still render a 0-point in the line.
 */
export function lastNDayKeys(n: number): string[] {
  const keys: string[] = []
  const start = daysAgoStart(n - 1)
  for (let i = 0; i < n; i++) {
    const d = new Date(start.getTime() + i * DAY)
    keys.push(localDayKey(d))
  }
  return keys
}

/**
 * ISO day-of-week where 0 = Monday … 6 = Sunday. JavaScript's native
 * getDay() uses 0 = Sunday which is awkward for most business charts.
 */
export function mondayIndex(d: Date): number {
  const jsDow = riyadhClock(d).getUTCDay() // 0..6 with Sunday=0
  return (jsDow + 6) % 7
}

export const DOW_SHORT_MON_FIRST = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const

import type { WeeklyMetric } from '../api/types'

// Categorical colors, assigned to demographic groups in this fixed order.
// Checked for colorblind separation on the white card background.
export const SERIES_COLORS = [
  '#2a78d6',
  '#eb6834',
  '#1baf7a',
  '#eda100',
  '#e87ba4',
  '#008300',
  '#6250d6',
  '#e34948'
]

// Groups past the eighth share a neutral gray instead of a generated color
const OVERFLOW_COLOR = '#898781'

/** Color for the group at this index in the full (unfiltered) group list. */
export function seriesColor(index: number): string {
  return SERIES_COLORS[index] ?? OVERFLOW_COLOR
}

export function uniqueSorted(values: string[]): string[] {
  return [...new Set(values)].sort()
}

/** Rows for one metric between two weeks (inclusive, either order). */
export function filterRows(
  rows: WeeklyMetric[],
  metric: string,
  fromWeek: string,
  toWeek: string
): WeeklyMetric[] {
  const [start, end] = fromWeek <= toWeek ? [fromWeek, toWeek] : [toWeek, fromWeek]
  return rows.filter(
    (row) =>
      row.metric === metric &&
      row.week_start >= start &&
      row.week_start <= end
  )
}

export interface GroupTotal {
  group: string
  total: number
}

/** Total count per group, in the order of `groups`. */
export function totalsByGroup(rows: WeeklyMetric[], groups: string[]): GroupTotal[] {
  return groups.map((group) => ({
    group,
    total: rows
      .filter((row) => row.demographic_group === group)
      .reduce((sum, row) => sum + row.count, 0)
  }))
}

export interface WeekValues {
  week: string
  // One entry per group, in the order of `groups`; undefined when that week has no row
  values: (number | undefined)[]
  total: number
}

/**
 * One entry per week (oldest first) with each group's count. Rows for the same week
 * and group (from different departments) are added together.
 */
export function valuesByWeek(rows: WeeklyMetric[], groups: string[]): WeekValues[] {
  const counts = new Map<string, number>()
  for (const row of rows) {
    const key = `${row.week_start}|${row.demographic_group}`
    counts.set(key, (counts.get(key) ?? 0) + row.count)
  }
  const weeks = uniqueSorted(rows.map((row) => row.week_start))

  return weeks.map((week) => {
    const values = groups.map((group) => counts.get(`${week}|${group}`))
    return {
      week,
      values,
      total: values.reduce<number>((sum, value) => sum + (value ?? 0), 0)
    }
  })
}

// week_start is a plain YYYY-MM-DD date. Parsing it with `new Date(string)` would
// treat it as UTC midnight and show the previous day in US time zones.
function parseWeek(week: string): Date {
  const [year, month, day] = week.split('-').map(Number)
  return new Date(year, month - 1, day)
}

/** "Sep 7" */
export function formatWeek(week: string): string {
  return parseWeek(week).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

/** "Sep 7, 2026" */
export function formatWeekLong(week: string): string {
  return parseWeek(week).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  })
}

/** "42%", or "<1%" for small non-zero shares. */
export function formatShare(part: number, whole: number): string {
  if (whole === 0) return '0%'
  const percent = (part / whole) * 100
  if (percent > 0 && percent < 1) return '<1%'
  return `${Math.round(percent)}%`
}

/** Evenly spaced axis ticks from 0 up to a round number at or above `value`. */
export function niceTicks(value: number, tickCount = 4): number[] {
  const rough = Math.max(value, 1) / tickCount
  const magnitude = 10 ** Math.floor(Math.log10(rough))
  const roundStep = [1, 2, 5, 10].map((m) => m * magnitude).find((s) => s >= rough) ?? rough
  // Counts are whole numbers, so never use fractional ticks
  const step = Math.max(1, roundStep)
  const ticks: number[] = []
  for (let tick = 0; tick < value + step; tick += step) {
    ticks.push(tick)
  }
  return ticks.length > 1 ? ticks : [0, step]
}

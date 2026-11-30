import { expect, test } from 'vitest'
import type { WeeklyMetric } from '../api/types'
import {
  filterRows,
  formatShare,
  formatWeek,
  niceTicks,
  seriesColor,
  SERIES_COLORS,
  totalsByGroup,
  valuesByWeek
} from '../dashboard/metrics'

let nextId = 1
function row(
  week_start: string,
  demographic_group: string,
  metric: string,
  count: number,
  office_id = 1
): WeeklyMetric {
  return { id: nextId++, office_id, week_start, demographic_group, metric, count }
}

const ROWS = [
  row('2026-09-07', 'graduate', 'visits', 22),
  row('2026-09-07', 'undergraduate', 'visits', 48),
  row('2026-09-07', 'graduate', 'retention', 14),
  row('2026-09-14', 'graduate', 'visits', 25),
  row('2026-09-14', 'undergraduate', 'visits', 55),
  row('2026-09-21', 'undergraduate', 'visits', 60)
]

test('filterRows keeps one metric within the week range, in either order', () => {
  const forward = filterRows(ROWS, 'visits', '2026-09-07', '2026-09-14')
  const backward = filterRows(ROWS, 'visits', '2026-09-14', '2026-09-07')

  expect(forward.map((r) => r.count)).toEqual([22, 48, 25, 55])
  expect(backward).toEqual(forward)
})

test('totalsByGroup sums each group in the given order', () => {
  const visits = filterRows(ROWS, 'visits', '2026-09-07', '2026-09-21')

  expect(totalsByGroup(visits, ['undergraduate', 'graduate'])).toEqual([
    { group: 'undergraduate', total: 163 },
    { group: 'graduate', total: 47 }
  ])
})

test('valuesByWeek leaves missing weeks undefined instead of 0', () => {
  const visits = filterRows(ROWS, 'visits', '2026-09-07', '2026-09-21')

  expect(valuesByWeek(visits, ['graduate', 'undergraduate'])).toEqual([
    { week: '2026-09-07', values: [22, 48], total: 70 },
    { week: '2026-09-14', values: [25, 55], total: 80 },
    { week: '2026-09-21', values: [undefined, 60], total: 60 }
  ])
})

test('valuesByWeek adds up the same week and group from different departments', () => {
  const rows = [
    row('2026-09-07', 'graduate', 'visits', 22, 1),
    row('2026-09-07', 'graduate', 'visits', 8, 2),
  ]

  expect(valuesByWeek(rows, ['graduate'])).toEqual([
    { week: '2026-09-07', values: [30], total: 30 },
  ])
})

test('formatWeek does not shift the date to the previous day', () => {
  expect(formatWeek('2026-09-07')).toBe('Sep 7')
})

test('formatShare rounds and handles empty totals', () => {
  expect(formatShare(1, 3)).toBe('33%')
  expect(formatShare(1, 1000)).toBe('<1%')
  expect(formatShare(0, 0)).toBe('0%')
})

test('niceTicks uses whole, round steps that cover the value', () => {
  expect(niceTicks(55)).toEqual([0, 20, 40, 60])
  expect(niceTicks(3)).toEqual([0, 1, 2, 3])
  expect(niceTicks(0)).toEqual([0, 1])
})

test('groups past the palette get a neutral color instead of reusing one', () => {
  expect(seriesColor(0)).toBe(SERIES_COLORS[0])
  expect(SERIES_COLORS).not.toContain(seriesColor(SERIES_COLORS.length))
})

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ApiError,
  getMetrics,
  isAbortError
} from '../api/client'
import type { WeeklyMetric } from '../api/types'
import DonutChart from '../components/charts/DonutChart'
import StackedWeekBars from '../components/charts/StackedWeekBars'
import TrendChart from '../components/charts/TrendChart'
import {
  filterRows,
  formatShare,
  formatWeek,
  formatWeekLong,
  seriesColor,
  totalsByGroup,
  uniqueSorted,
  valuesByWeek
} from '../dashboard/metrics'
import './DashboardPage.css'

/** Display useful messages for backend errors. */
function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 501) {
      return 'Metrics are not available yet (501). The backend team still needs to implement GET /metrics.'
    }

    return `Could not load metrics (${error.status}): ${error.message}`
  }

  return error instanceof Error
    ? error.message
    : 'Unable to load dashboard metrics.'
}

/** "▲ 12% vs Sep 14" comparing the newest week in range to the one before it. */
function weekOverWeek(current: number, previous: number, previousWeek: string): string {
  const change = current - previous
  const arrow = change > 0 ? '▲' : change < 0 ? '▼' : '–'
  const amount = previous === 0
    ? Math.abs(change).toLocaleString()
    : `${Math.round(Math.abs(change / previous) * 100)}%`
  return `${arrow} ${amount} vs ${formatWeek(previousWeek)}`
}

/** Weekly metrics as summary numbers, a share-by-group donut, a trend line, and a table. */
export default function DashboardPage() {
  const [metrics, setMetrics] = useState<WeeklyMetric[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [selectedMetric, setSelectedMetric] = useState('')
  const [selectedFrom, setSelectedFrom] = useState('')
  const [selectedTo, setSelectedTo] = useState('')

  // Retrieve dashboard metrics when the page loads
  useEffect(() => {
    const controller = new AbortController()

    getMetrics(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return

        if (!Array.isArray(data)) {
          throw new Error(
            'Unexpected metrics response. Expected a list of metric rows.'
          )
        }

        setMetrics(data)
      })
      .catch((caught: unknown) => {
        if (
          controller.signal.aborted ||
          isAbortError(caught)
        ) {
          return
        }

        // The backend returns 404 when no metrics have been uploaded yet
        if (caught instanceof ApiError && caught.status === 404) {
          setMetrics([])
          return
        }

        setError(getErrorMessage(caught))
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })

    return () => controller.abort()
  }, [])

  // Colors come from the full group list, so a group keeps its color across filters
  const allGroups = uniqueSorted(metrics.map((row) => row.demographic_group))
  const metricNames = uniqueSorted(metrics.map((row) => row.metric))

  // Default to the first available option
  const currentMetric = metricNames.includes(selectedMetric)
    ? selectedMetric
    : (metricNames[0] ?? '')

  const weeks = uniqueSorted(
    metrics
      .filter((row) => row.metric === currentMetric)
      .map((row) => row.week_start)
  )
  const currentFrom = weeks.includes(selectedFrom) ? selectedFrom : (weeks[0] ?? '')
  const currentTo = weeks.includes(selectedTo) ? selectedTo : (weeks[weeks.length - 1] ?? '')

  // Everything below the filters reads from this slice
  const rows = filterRows(metrics, currentMetric, currentFrom, currentTo)
  const groups = allGroups.filter((group) =>
    rows.some((row) => row.demographic_group === group)
  )
  const colors = groups.map((group) => seriesColor(allGroups.indexOf(group)))

  const weekValues = valuesByWeek(rows, groups)
  const groupTotals = totalsByGroup(rows, groups)
  const grandTotal = groupTotals.reduce((sum, item) => sum + item.total, 0)

  const latest = weekValues[weekValues.length - 1]
  const previous = weekValues[weekValues.length - 2]
  const largestGroup = groupTotals.reduce<(typeof groupTotals)[number] | undefined>(
    (best, item) => (best === undefined || item.total > best.total ? item : best),
    undefined
  )

  const rangeText = weekValues.length === 0
    ? ''
    : weekValues.length === 1
      ? `Week of ${formatWeekLong(weekValues[0].week)}`
      : `${formatWeekLong(weekValues[0].week)} – ${formatWeekLong(latest.week)}`

  return (
    <section className="dashboard-page">
      <h2>Retriever Essentials Dashboard</h2>

      <p className="dashboard-description">
        View weekly service activity and compare reported metrics.
      </p>

      {/* Loading state */}
      {loading && (
        <p role="status">Loading metrics...</p>
      )}

      {/* Error state */}
      {!loading && error && (
        <p role="alert" className="dashboard-error">
          {error}
        </p>
      )}

      {/* Empty data state */}
      {!loading && !error && metrics.length === 0 && (
        <p role="status">
          No metrics available yet. <Link to="/upload">Upload a CSV</Link> to get started.
        </p>
      )}

      {!loading && !error && metrics.length > 0 && (
        <>
          {/* Filters apply to every number and chart below */}
          <div className="dashboard-filters">
            <label htmlFor="metric-filter">
              Metric
              <select
                id="metric-filter"
                value={currentMetric}
                onChange={(event) =>
                  setSelectedMetric(event.target.value)
                }
              >
                {metricNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>

            <label htmlFor="from-filter">
              From week
              <select
                id="from-filter"
                value={currentFrom}
                onChange={(event) =>
                  setSelectedFrom(event.target.value)
                }
              >
                {weeks.map((week) => (
                  <option key={week} value={week}>
                    {formatWeekLong(week)}
                  </option>
                ))}
              </select>
            </label>

            <label htmlFor="to-filter">
              To week
              <select
                id="to-filter"
                value={currentTo}
                onChange={(event) =>
                  setSelectedTo(event.target.value)
                }
              >
                {weeks.map((week) => (
                  <option key={week} value={week}>
                    {formatWeekLong(week)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Summary numbers */}
          <dl className="stat-tiles">
            <div className="stat-tile stat-tile-hero">
              <dt>Total {currentMetric}</dt>
              <dd className="stat-value">{grandTotal.toLocaleString()}</dd>
              <dd className="stat-note">{rangeText}</dd>
            </div>

            <div className="stat-tile">
              <dt>Latest week</dt>
              <dd className="stat-value">{latest ? latest.total.toLocaleString() : '—'}</dd>
              <dd className="stat-note">
                {latest && previous
                  ? weekOverWeek(latest.total, previous.total, previous.week)
                  : latest
                    ? `Week of ${formatWeek(latest.week)}`
                    : ''}
              </dd>
            </div>

            <div className="stat-tile">
              <dt>Largest group</dt>
              <dd className="stat-value stat-value-text">{largestGroup?.group ?? '—'}</dd>
              <dd className="stat-note">
                {largestGroup ? `${formatShare(largestGroup.total, grandTotal)} of total` : ''}
              </dd>
            </div>

            <div className="stat-tile">
              <dt>Weeks reported</dt>
              <dd className="stat-value">{weekValues.length}</dd>
              <dd className="stat-note">
                {groups.length} {groups.length === 1 ? 'group' : 'groups'}
              </dd>
            </div>
          </dl>

          <div className="dashboard-grid">
            {/* Share of the total by group */}
            <article className="metrics-card">
              <h3>{currentMetric} by demographic group</h3>
              <DonutChart
                totalLabel={`${currentMetric} by demographic group`}
                slices={groupTotals.map((item, index) => ({
                  label: item.group,
                  value: item.total,
                  color: colors[index]
                }))}
              />
            </article>

            {/* Trend per group */}
            <article className="metrics-card">
              <h3>{currentMetric} over time</h3>
              <TrendChart
                weeks={weekValues}
                groups={groups}
                colors={colors}
                label={`${currentMetric} by week for each demographic group`}
              />
            </article>
          </div>

          {/* Weekly totals split by group */}
          <article className="metrics-card">
            <h3>Weekly {currentMetric}</h3>
            <StackedWeekBars
              weeks={weekValues}
              groups={groups}
              colors={colors}
              label={`Weekly ${currentMetric} split by demographic group`}
            />
          </article>

          {/* Every value in the selected range */}
          <article className="metrics-card">
            <div className="metric-table-wrap">
              <table className="metric-table">
                <caption>
                  All {currentMetric} values by week and demographic group
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Week</th>
                    {groups.map((group) => (
                      <th scope="col" key={group}>
                        {group}
                      </th>
                    ))}
                    <th scope="col" className="total">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {weekValues.map((week) => (
                    <tr key={week.week}>
                      <th scope="row">{week.week}</th>
                      {week.values.map((value, index) => (
                        <td key={groups[index]}>
                          {value === undefined ? '—' : value.toLocaleString()}
                        </td>
                      ))}
                      <td className="total">{week.total.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>
        </>
      )}
    </section>
  )
}

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ApiError,
  downloadAllMetricsCsv,
  downloadMetricsCsv,
  getMetrics,
  isAbortError,
  listOffices
} from '../api/client'
import type { Office, WeeklyMetric } from '../api/types'
import { EXPORT_ROLES, useAuth } from '../auth/AuthContext'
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
  const { user } = useAuth()
  // The backend only sends contributors their own department, so they get no filter
  const canPickDepartment = user?.role !== 'contributor'

  const [metrics, setMetrics] = useState<WeeklyMetric[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  // Which download is being prepared, if any
  const [exporting, setExporting] = useState<'' | 'filtered' | 'all'>('')
  const [exportError, setExportError] = useState('')

  const [offices, setOffices] = useState<Office[]>([])
  // 'all' or a department id
  const [selectedOffice, setSelectedOffice] = useState('all')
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

  // Department names for the filter. Without them the dashboard still works, just unfiltered.
  useEffect(() => {
    const controller = new AbortController()
    listOffices(controller.signal)
      .then((data) => setOffices(data))
      .catch(() => {})
    return () => controller.abort()
  }, [])

  const officeName = (id: number | null | undefined) =>
    offices.find((office) => office.id === id)?.name

  // Colors come from the full group list, so a group keeps its color across filters
  const allGroups = uniqueSorted(metrics.map((row) => row.demographic_group))

  // Everything below reads from the selected department (or all of them, added together)
  const officeRows = selectedOffice === 'all'
    ? metrics
    : metrics.filter((row) => row.office_id === Number(selectedOffice))
  const metricNames = uniqueSorted(officeRows.map((row) => row.metric))

  // Default to the first available option
  const currentMetric = metricNames.includes(selectedMetric)
    ? selectedMetric
    : (metricNames[0] ?? '')

  const weeks = uniqueSorted(
    officeRows
      .filter((row) => row.metric === currentMetric)
      .map((row) => row.week_start)
  )
  const currentFrom = weeks.includes(selectedFrom) ? selectedFrom : (weeks[0] ?? '')
  const currentTo = weeks.includes(selectedTo) ? selectedTo : (weeks[weeks.length - 1] ?? '')

  // Everything below the filters reads from this slice
  const rows = filterRows(officeRows, currentMetric, currentFrom, currentTo)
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

  async function saveCsv(kind: 'filtered' | 'all') {
    setExporting(kind)
    setExportError('')
    try {
      const csv = kind === 'all'
        ? await downloadAllMetricsCsv()
        : await downloadMetricsCsv(currentMetric, currentFrom, currentTo, selectedOffice)
      const url = URL.createObjectURL(csv)
      const link = document.createElement('a')
      link.href = url
      link.download = kind === 'all'
        ? 'retriever-essentials-all-metrics.csv'
        : 'retriever-essentials-metrics.csv'
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 0)
    } catch (caught: unknown) {
      setExportError(caught instanceof Error ? caught.message : 'Could not download metrics.')
    } finally {
      setExporting('')
    }
  }

  return (
    <section className="dashboard-page">
      <h2>Retriever Essentials Dashboard</h2>

      <p className="page-description">
        {canPickDepartment
          ? 'Explore weekly service activity across departments. Filter charts and totals by department, metric, or week.'
          : `Weekly service activity for ${officeName(user?.officeId) ?? 'your department'}. Use the metric and week filters to explore trends.`}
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
            {canPickDepartment && offices.length > 0 && (
              <label htmlFor="office-filter">
                Department
                <select
                  id="office-filter"
                  value={selectedOffice}
                  onChange={(event) =>
                    setSelectedOffice(event.target.value)
                  }
                >
                  <option value="all">All departments</option>
                  {offices.map((office) => (
                    <option key={office.id} value={office.id}>
                      {office.name}
                    </option>
                  ))}
                </select>
              </label>
            )}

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

            {user && EXPORT_ROLES.includes(user.role) && (
              <>
                <button
                  type="button"
                  className="dashboard-export"
                  disabled={exporting !== '' || rows.length === 0}
                  onClick={() => saveCsv('filtered')}
                  title="Download the metric, department, and weeks selected above"
                >
                  {exporting === 'filtered' ? 'Preparing CSV...' : 'Download CSV'}
                </button>
                <button
                  type="button"
                  className="dashboard-export"
                  disabled={exporting !== ''}
                  onClick={() => saveCsv('all')}
                  title="Download every uploaded row for all departments, metrics, and weeks"
                >
                  {exporting === 'all' ? 'Preparing CSV...' : 'Download all data'}
                </button>
              </>
            )}
          </div>

          {exportError && <p role="alert" className="dashboard-error">{exportError}</p>}

          {officeRows.length === 0 && (
            <p role="status">
              No data has been uploaded for {officeName(Number(selectedOffice)) ?? 'this department'} yet.
            </p>
          )}

          {officeRows.length > 0 && (
            <>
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
        </>
      )}
    </section>
  )
}

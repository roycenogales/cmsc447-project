import { formatWeek, type WeekValues } from '../../dashboard/metrics'
import Legend from './Legend'
import './charts.css'

/** Horizontal bar per week, split into each group's share, with the week total at the tip. */
export default function StackedWeekBars({
  weeks,
  groups,
  colors,
  label
}: {
  weeks: WeekValues[]
  groups: string[]
  colors: string[]
  label: string
}) {
  const largestTotal = Math.max(1, ...weeks.map((week) => week.total))

  return (
    <div className="stacked">
      {groups.length > 1 && (
        <Legend
          shape="box"
          items={groups.map((group, index) => ({ label: group, color: colors[index] }))}
        />
      )}

      <ol className="stacked-rows" aria-label={label}>
        {weeks.map((week) => {
          const parts = groups
            .map((group, index) => ({ group, color: colors[index], value: week.values[index] ?? 0 }))
            .filter((part) => part.value > 0)
          const summary = parts.map((part) => `${part.group} ${part.value.toLocaleString()}`).join(', ')

          return (
            <li
              className="stacked-row"
              key={week.week}
              aria-label={`${formatWeek(week.week)}: ${week.total.toLocaleString()} total${summary ? ` (${summary})` : ''}`}
            >
              <span className="stacked-week" aria-hidden="true">
                {formatWeek(week.week)}
              </span>

              <div className="stacked-track" aria-hidden="true">
                <div
                  className="stacked-bar"
                  style={{ width: `${(week.total / largestTotal) * 100}%` }}
                >
                  {parts.map((part) => (
                    <div
                      key={part.group}
                      className="stacked-segment"
                      style={{ flexGrow: part.value, background: part.color }}
                      title={`${part.group}: ${part.value.toLocaleString()}`}
                    />
                  ))}
                </div>
              </div>

              <span className="stacked-total" aria-hidden="true">
                {week.total.toLocaleString()}
              </span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

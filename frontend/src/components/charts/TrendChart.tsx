import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import {
  formatWeek,
  formatWeekLong,
  niceTicks,
  type WeekValues
} from '../../dashboard/metrics'
import Legend from './Legend'
import './charts.css'

const HEIGHT = 260
const MARGIN = { top: 12, right: 16, bottom: 30, left: 44 }

/** Width of an element, kept up to date as it resizes. */
function useElementWidth<T extends HTMLElement>(fallback: number) {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(fallback)

  useEffect(() => {
    const element = ref.current
    // jsdom (tests) has no ResizeObserver; keep the fallback width there
    if (!element || typeof ResizeObserver === 'undefined') return

    const observer = new ResizeObserver(([entry]) => {
      setWidth(entry.contentRect.width)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return [ref, width] as const
}

/** One line per group across weeks, with a crosshair readout on hover or arrow keys. */
export default function TrendChart({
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
  const [wrapRef, width] = useElementWidth<HTMLDivElement>(640)
  const [activeIndex, setActiveIndex] = useState<number | null>(null)

  const plotWidth = Math.max(1, width - MARGIN.left - MARGIN.right)
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom

  const largest = Math.max(
    0,
    ...weeks.flatMap((week) => week.values.map((value) => value ?? 0))
  )
  const ticks = niceTicks(largest)
  const yMax = ticks[ticks.length - 1]

  const x = (index: number) =>
    MARGIN.left +
    (weeks.length === 1 ? plotWidth / 2 : (index / (weeks.length - 1)) * plotWidth)
  const y = (value: number) => MARGIN.top + plotHeight - (value / yMax) * plotHeight

  // Skip x labels so they never overlap (about 64px per label)
  const labelEvery = Math.max(1, Math.ceil(weeks.length / Math.max(1, Math.floor(plotWidth / 64))))

  // Path per group; a week with no row breaks the line instead of dropping to 0
  const paths = groups.map((_, groupIndex) => {
    let path = ''
    let penDown = false
    weeks.forEach((week, index) => {
      const value = week.values[groupIndex]
      if (value === undefined) {
        penDown = false
        return
      }
      path += `${penDown ? 'L' : 'M'} ${x(index)} ${y(value)} `
      penDown = true
    })
    return path
  })

  function handlePointerMove(event: PointerEvent<SVGRectElement>) {
    const bounds = event.currentTarget.getBoundingClientRect()
    const offset = event.clientX - bounds.left
    const index =
      weeks.length === 1 ? 0 : Math.round((offset / bounds.width) * (weeks.length - 1))
    setActiveIndex(Math.min(weeks.length - 1, Math.max(0, index)))
  }

  function handleKeyDown(event: KeyboardEvent<SVGSVGElement>) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    const step = event.key === 'ArrowLeft' ? -1 : 1
    setActiveIndex((current) =>
      Math.min(weeks.length - 1, Math.max(0, (current ?? weeks.length - 1) + step))
    )
  }

  const active = activeIndex === null ? null : weeks[activeIndex]
  // Keep the tooltip inside the chart: flip it to the left of the crosshair past halfway
  const tooltipOnLeft = activeIndex !== null && x(activeIndex) > width / 2

  return (
    <div className="trend">
      {groups.length > 1 && (
        <Legend
          shape="line"
          items={groups.map((group, index) => ({ label: group, color: colors[index] }))}
        />
      )}

      <div className="trend-plot" ref={wrapRef}>
        <svg
          width={width}
          height={HEIGHT}
          role="group"
          aria-label={`${label}. Use the left and right arrow keys to read each week.`}
          tabIndex={0}
          onKeyDown={handleKeyDown}
          onFocus={() => setActiveIndex((current) => current ?? weeks.length - 1)}
          onBlur={() => setActiveIndex(null)}
        >
          {/* Gridlines and y-axis labels */}
          {ticks.map((tick) => (
            <g key={tick}>
              <line
                className={tick === 0 ? 'chart-baseline' : 'chart-grid'}
                x1={MARGIN.left}
                x2={MARGIN.left + plotWidth}
                y1={y(tick)}
                y2={y(tick)}
              />
              <text className="chart-tick" x={MARGIN.left - 8} y={y(tick)} dy="0.32em" textAnchor="end">
                {tick.toLocaleString()}
              </text>
            </g>
          ))}

          {/* X-axis week labels */}
          {weeks.map((week, index) =>
            index % labelEvery === 0 ? (
              <text
                key={week.week}
                className="chart-tick"
                x={x(index)}
                y={HEIGHT - 8}
                textAnchor="middle"
              >
                {formatWeek(week.week)}
              </text>
            ) : null
          )}

          {/* Crosshair */}
          {activeIndex !== null && (
            <line
              className="chart-crosshair"
              x1={x(activeIndex)}
              x2={x(activeIndex)}
              y1={MARGIN.top}
              y2={MARGIN.top + plotHeight}
            />
          )}

          {/* Lines */}
          {paths.map((path, groupIndex) => (
            <path
              key={groups[groupIndex]}
              className="trend-line"
              d={path}
              stroke={colors[groupIndex]}
            />
          ))}

          {/* Dots on the hovered week, otherwise on the newest week */}
          {groups.map((group, groupIndex) => {
            const index = activeIndex ?? weeks.length - 1
            const value = weeks[index]?.values[groupIndex]
            if (value === undefined) return null
            return (
              <circle
                key={group}
                className="trend-dot"
                cx={x(index)}
                cy={y(value)}
                r={4}
                fill={colors[groupIndex]}
              />
            )
          })}

          {/* Hover target covering the whole plot */}
          <rect
            x={MARGIN.left}
            y={MARGIN.top}
            width={plotWidth}
            height={plotHeight}
            fill="transparent"
            onPointerMove={handlePointerMove}
            onPointerLeave={() => setActiveIndex(null)}
          />
        </svg>

        {active && activeIndex !== null && (
          <div
            className="chart-tooltip"
            role="status"
            style={{
              top: MARGIN.top,
              ...(tooltipOnLeft
                ? { right: width - x(activeIndex) + 12 }
                : { left: x(activeIndex) + 12 })
            }}
          >
            <div className="chart-tooltip-title">{formatWeekLong(active.week)}</div>
            {groups.map((group, groupIndex) => (
              <div className="chart-tooltip-row" key={group}>
                <span
                  className="legend-key legend-key-line"
                  style={{ background: colors[groupIndex] }}
                  aria-hidden="true"
                />
                <strong>{active.values[groupIndex]?.toLocaleString() ?? '—'}</strong>
                <span>{group}</span>
              </div>
            ))}
            {groups.length > 1 && (
              <div className="chart-tooltip-row chart-tooltip-total">
                <strong>{active.total.toLocaleString()}</strong>
                <span>total</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

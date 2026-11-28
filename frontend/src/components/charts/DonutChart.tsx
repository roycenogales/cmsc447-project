import { useState } from 'react'
import { formatShare } from '../../dashboard/metrics'
import './charts.css'

export interface DonutSlice {
  label: string
  value: number
  color: string
}

const SIZE = 200
const CENTER = SIZE / 2
const OUTER_RADIUS = 96
const INNER_RADIUS = 62

// Angle 0 is 12 o'clock, increasing clockwise
function point(radius: number, angle: number): string {
  return `${CENTER + radius * Math.sin(angle)} ${CENTER - radius * Math.cos(angle)}`
}

function slicePath(start: number, end: number): string {
  // A full circle can't be drawn as one arc, so stop just short of it
  const sweep = Math.min(end - start, Math.PI * 2 - 0.0001)
  const stop = start + sweep
  const largeArc = sweep > Math.PI ? 1 : 0
  return [
    `M ${point(OUTER_RADIUS, start)}`,
    `A ${OUTER_RADIUS} ${OUTER_RADIUS} 0 ${largeArc} 1 ${point(OUTER_RADIUS, stop)}`,
    `L ${point(INNER_RADIUS, stop)}`,
    `A ${INNER_RADIUS} ${INNER_RADIUS} 0 ${largeArc} 0 ${point(INNER_RADIUS, start)}`,
    'Z'
  ].join(' ')
}

/** Share of a total per category. Hover or focus a slice to read it in the center. */
export default function DonutChart({
  slices,
  totalLabel
}: {
  slices: DonutSlice[]
  totalLabel: string
}) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null)

  const total = slices.reduce((sum, slice) => sum + slice.value, 0)
  const active = activeIndex === null ? null : slices[activeIndex]

  // Each slice starts where the ones before it end
  const toAngle = (value: number) => (total === 0 ? 0 : (value / total) * Math.PI * 2)
  const arcs = slices.map((slice, index) => {
    const before = slices.slice(0, index).reduce((sum, s) => sum + s.value, 0)
    return { slice, index, start: toAngle(before), end: toAngle(before + slice.value) }
  })

  return (
    <div className="donut">
      <svg
        className="donut-svg"
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        role="group"
        aria-label={`${totalLabel}: ${total.toLocaleString()} total`}
      >
        {/* Empty ring when there's nothing to split */}
        {total === 0 && (
          <circle
            cx={CENTER}
            cy={CENTER}
            r={(OUTER_RADIUS + INNER_RADIUS) / 2}
            fill="none"
            stroke="#e1e0d9"
            strokeWidth={OUTER_RADIUS - INNER_RADIUS}
          />
        )}

        {arcs
          .filter((arc) => arc.slice.value > 0)
          .map((arc) => (
            <path
              key={arc.slice.label}
              className="donut-slice"
              d={slicePath(arc.start, arc.end)}
              fill={arc.slice.color}
              opacity={activeIndex === null || activeIndex === arc.index ? 1 : 0.35}
              tabIndex={0}
              aria-label={`${arc.slice.label}: ${arc.slice.value.toLocaleString()} (${formatShare(arc.slice.value, total)})`}
              onPointerEnter={() => setActiveIndex(arc.index)}
              onPointerLeave={() => setActiveIndex(null)}
              onFocus={() => setActiveIndex(arc.index)}
              onBlur={() => setActiveIndex(null)}
            />
          ))}

        {/* Center readout: the hovered slice, otherwise the total */}
        <text className="donut-value" x={CENTER} y={CENTER - 2} textAnchor="middle">
          {(active ? active.value : total).toLocaleString()}
        </text>
        <text className="donut-caption" x={CENTER} y={CENTER + 20} textAnchor="middle">
          {active
            ? `${active.label} · ${formatShare(active.value, total)}`
            : 'total'}
        </text>
      </svg>

      {/* Legend with the numbers, so nothing depends on hover or color alone */}
      <table className="donut-legend">
        <tbody>
          {slices.map((slice, index) => (
            <tr
              key={slice.label}
              className={activeIndex === index ? 'active' : undefined}
              onPointerEnter={() => setActiveIndex(index)}
              onPointerLeave={() => setActiveIndex(null)}
            >
              <th scope="row">
                <span
                  className="legend-key legend-key-box"
                  style={{ background: slice.color }}
                  aria-hidden="true"
                />
                {slice.label}
              </th>
              <td>{slice.value.toLocaleString()}</td>
              <td className="donut-share">{formatShare(slice.value, total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

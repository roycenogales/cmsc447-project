import './charts.css'

export interface LegendItem {
  label: string
  color: string
}

/** Series key. `shape` mirrors the mark: a box for bars and slices, a short line for lines. */
export default function Legend({
  items,
  shape
}: {
  items: LegendItem[]
  shape: 'box' | 'line'
}) {
  return (
    <ul className="chart-legend">
      {items.map((item) => (
        <li key={item.label}>
          <span
            className={`legend-key legend-key-${shape}`}
            style={{ background: item.color }}
            aria-hidden="true"
          />
          {item.label}
        </li>
      ))}
    </ul>
  )
}

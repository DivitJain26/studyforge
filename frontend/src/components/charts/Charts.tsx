import { useState, type ReactNode } from 'react'
import { BarChart3, Table2 } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card } from '@/components/ui/primitives'
import { cn } from '@/lib/utils'

/*
 * Chart conventions used throughout the app:
 *  - series colours come from the validated categorical order (--series-1..3);
 *    text always uses the text tokens, never a series colour
 *  - thin marks (bars capped at 24px, 2px lines), hairline solid grid
 *  - every chart has a hover tooltip and a table view of the same numbers
 */

const AXIS_TICK = { fill: 'var(--text-2)', fontSize: 12 }

export interface TableData {
  columns: string[]
  rows: (string | number)[][]
}

interface ChartCardProps {
  title: string
  description?: ReactNode
  table?: TableData
  legend?: { label: string; color: string; shape?: 'rect' | 'line' }[]
  empty?: boolean
  emptyMessage?: string
  className?: string
  children: ReactNode
}

/** Frame for a chart: title, optional legend, and a switch to the same data as a table. */
export function ChartCard({ title, description, table, legend, empty, emptyMessage = 'No data for this period yet.', className, children }: ChartCardProps) {
  const [showTable, setShowTable] = useState(false)
  return (
    <Card className={cn('flex flex-col p-5', className)}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold tracking-tight text-ink">{title}</h2>
          {description && <p className="mt-0.5 text-[13px] text-ink-2">{description}</p>}
        </div>
        {table && !empty && (
          <button
            type="button"
            onClick={() => setShowTable((value) => !value)}
            aria-pressed={showTable}
            title={showTable ? 'Show chart' : 'Show data as a table'}
            className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink"
          >
            {showTable ? <BarChart3 className="size-3.5" /> : <Table2 className="size-3.5" />}
            {showTable ? 'Chart' : 'Table'}
          </button>
        )}
      </div>
      {empty ? (
        <div className="grid flex-1 place-items-center py-10 text-center text-sm text-ink-3">{emptyMessage}</div>
      ) : showTable && table ? (
        <div className="max-h-72 overflow-auto rounded-lg border border-line">
          <table className="w-full text-left text-[13px]">
            <thead className="sticky top-0 bg-surface-2 text-ink-2">
              <tr>
                {table.columns.map((column) => (
                  <th key={column} className="px-3 py-2 font-medium">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="tabular-nums text-ink">
              {table.rows.map((row, index) => (
                <tr key={index} className="border-t border-line">
                  {row.map((cell, cellIndex) => (
                    <td key={cellIndex} className="px-3 py-1.5">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          {legend && legend.length > 1 && (
            <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
              {legend.map((item) => (
                <li key={item.label} className="flex items-center gap-1.5">
                  <span className={cn('inline-block', item.shape === 'line' ? 'h-0.5 w-3.5 rounded-full' : 'size-2.5 rounded-[3px]')} style={{ background: item.color }} />
                  {item.label}
                </li>
              ))}
            </ul>
          )}
          {children}
        </>
      )}
    </Card>
  )
}

interface TooltipRow {
  label: string
  value: string
  color?: string
}

/** Tooltip body: the value leads, the series name follows, keyed by a short stroke of its colour. */
export function TooltipBox({ title, rows }: { title: string; rows: TooltipRow[] }) {
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-pop">
      <p className="mb-1 text-ink-2">{title}</p>
      {rows.map((row) => (
        <p key={row.label} className="flex items-center gap-2 py-0.5">
          {row.color && <span className="h-0.5 w-3 shrink-0 rounded-full" style={{ background: row.color }} />}
          <span className="font-semibold tabular-nums text-ink">{row.value}</span>
          <span className="text-ink-2">{row.label}</span>
        </p>
      ))}
    </div>
  )
}

interface RechartsTooltipProps<T> {
  active?: boolean
  payload?: readonly { payload?: T }[]
}

/** Adapts a (datum) => tooltip function to the render function Recharts' tooltip `content` prop accepts. */
function tooltipFor<T>(describe: (datum: T) => { title: string; rows: TooltipRow[] }) {
  return ({ active, payload }: RechartsTooltipProps<T>) => {
    const datum = payload?.[0]?.payload
    if (!active || !datum) return null
    return <TooltipBox {...describe(datum)} />
  }
}

const MARGIN = { top: 8, right: 8, bottom: 0, left: 0 }

function yAxisWidth(max: number) {
  return Math.max(28, String(Math.round(max)).length * 8 + 14)
}

interface SeriesDef<T> {
  key: keyof T & string
  label: string
  color: string
}

interface BarsProps<T> {
  data: T[]
  xKey: keyof T & string
  series: SeriesDef<T>[]
  /** Text for the tooltip heading (e.g. the full date). */
  title: (datum: T) => string
  format?: (value: number) => string
  height?: number
  yMax?: number
}

/** Vertical bars: one series, or several stacked on a shared baseline. */
export function Bars<T extends object>({ data, xKey, series, title, format = (v) => v.toLocaleString(), height = 220, yMax }: BarsProps<T>) {
  const stacked = series.length > 1
  const peak = Math.max(1, ...data.map((d) => series.reduce((sum, s) => sum + Number(d[s.key] ?? 0), 0)))
  const renderTooltip = tooltipFor<T>((datum) => ({
    title: title(datum),
    rows: series.map((s) => ({ label: s.label, value: format(Number(datum[s.key] ?? 0)), color: s.color })),
  }))
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={MARGIN} barCategoryGap="28%" accessibilityLayer>
        <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
        <XAxis dataKey={xKey as string} tickLine={false} axisLine={{ stroke: 'var(--chart-axis)' }} tick={AXIS_TICK} interval="preserveStartEnd" minTickGap={18} tickMargin={6} />
        <YAxis tickLine={false} axisLine={false} tick={AXIS_TICK} width={yAxisWidth(yMax ?? peak)} allowDecimals={false} domain={yMax ? [0, yMax] : [0, 'auto']} />
        <Tooltip cursor={{ fill: 'var(--surface-2)' }} content={renderTooltip} isAnimationActive={false} />
        {series.map((s, index) => (
          <Bar
            key={s.key}
            dataKey={s.key as string}
            name={s.label}
            stackId={stacked ? 'stack' : undefined}
            fill={s.color}
            maxBarSize={24}
            // Rounded data-end, square at the baseline; a 2px surface-coloured gap separates stacked segments.
            radius={index === series.length - 1 ? [4, 4, 0, 0] : 0}
            stroke={stacked ? 'var(--surface)' : undefined}
            strokeWidth={stacked ? 2 : 0}
            isAnimationActive={false}
          />
        ))}
      </BarChart>
    </ResponsiveContainer>
  )
}

interface TrendProps<T> {
  data: T[]
  xKey: keyof T & string
  yKey: keyof T & string
  label: string
  title: (datum: T) => string
  extraRows?: (datum: T) => TooltipRow[]
  format?: (value: number) => string
  height?: number
  domain?: [number, number]
  color?: string
}

/** A single-series line. Gaps (null values) are bridged; markers show where real data points are. */
export function TrendLine<T extends object>({ data, xKey, yKey, label, title, extraRows, format = (v) => v.toLocaleString(), height = 220, domain, color = 'var(--series-1)' }: TrendProps<T>) {
  const points = data.filter((d) => d[yKey] !== null && d[yKey] !== undefined).length
  const showDots = points <= 32
  const renderTooltip = tooltipFor<T>((datum) => {
    const value = datum[yKey]
    return {
      title: title(datum),
      rows: [{ label, value: value === null || value === undefined ? 'No data' : format(Number(value)), color }, ...(extraRows?.(datum) ?? [])],
    }
  })
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ ...MARGIN, right: 12 }} accessibilityLayer>
        <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
        <XAxis dataKey={xKey as string} tickLine={false} axisLine={{ stroke: 'var(--chart-axis)' }} tick={AXIS_TICK} interval="preserveStartEnd" minTickGap={18} tickMargin={6} />
        <YAxis tickLine={false} axisLine={false} tick={AXIS_TICK} width={yAxisWidth(domain?.[1] ?? 100)} domain={domain ?? [0, 'auto']} allowDecimals={false} tickFormatter={(value: number) => format(value)} />
        <Tooltip cursor={{ stroke: 'var(--chart-axis)', strokeWidth: 1 }} content={renderTooltip} isAnimationActive={false} />
        <Line
          dataKey={yKey}
          name={label}
          type="monotone"
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          connectNulls
          dot={showDots ? { r: 4, fill: color, stroke: 'var(--surface)', strokeWidth: 2 } : false}
          activeDot={{ r: 5, fill: color, stroke: 'var(--surface)', strokeWidth: 2 }}
          isAnimationActive={false}
        />
      </LineChart>
    </ResponsiveContainer>
  )
}

export interface BarListItem {
  key: string
  label: string
  sublabel?: string
  value: number // 0-100
  valueLabel: string
  detail?: string
}

/** Ranked horizontal bars with the value printed at the end of each row (no hover needed). */
export function BarList({ items, color = 'var(--series-1)' }: { items: BarListItem[]; color?: string }) {
  return (
    <ul className="space-y-3.5">
      {items.map((item) => (
        <li key={item.key} title={item.detail}>
          <div className="mb-1.5 flex items-baseline justify-between gap-3">
            <p className="min-w-0 truncate text-[13px] text-ink">
              <span className="font-medium">{item.label}</span>
              {item.sublabel && <span className="text-ink-3"> · {item.sublabel}</span>}
            </p>
            <p className="shrink-0 text-[13px] tabular-nums text-ink-2">
              <span className="font-semibold text-ink">{item.valueLabel}</span>
              {item.detail && <span className="ml-1.5 text-ink-3">{item.detail}</span>}
            </p>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-surface-2">
            <div className="h-full rounded-full" style={{ width: `${Math.max(item.value, 1.5)}%`, background: color }} />
          </div>
        </li>
      ))}
    </ul>
  )
}

export interface Segment {
  key: string
  label: string
  value: number
  color: string
}

/** One whole split into parts, with a legend that carries each part's count and share. */
export function SegmentedBar({ segments }: { segments: Segment[] }) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0)
  const share = (value: number) => (total ? Math.round((100 * value) / total) : 0)
  return (
    <div>
      <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={segments.map((s) => `${s.label}: ${s.value} (${share(s.value)}%)`).join(', ')}>
        {segments
          .filter((segment) => segment.value > 0)
          .map((segment) => (
            <div key={segment.key} style={{ width: `${(100 * segment.value) / total}%`, background: segment.color }} title={`${segment.label}: ${segment.value}`} />
          ))}
      </div>
      <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-4">
        {segments.map((segment) => (
          <li key={segment.key}>
            <p className="flex items-center gap-1.5 text-xs text-ink-2">
              <span className="size-2.5 rounded-[3px]" style={{ background: segment.color }} />
              {segment.label}
            </p>
            <p className="mt-0.5 text-sm font-semibold tabular-nums text-ink">
              {segment.value.toLocaleString()} <span className="font-normal text-ink-3">{share(segment.value)}%</span>
            </p>
          </li>
        ))}
      </ul>
    </div>
  )
}

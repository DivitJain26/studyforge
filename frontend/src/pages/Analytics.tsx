import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ArrowDownRight, ArrowRight, ArrowUpRight, BarChart3, Minus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Bars, BarList, ChartCard, SegmentedBar, TrendLine } from '@/components/charts/Charts'
import { ButtonLink } from '@/components/ui/Button'
import { Card, EmptyState, ErrorState, PageHeader, Segmented, Skeleton } from '@/components/ui/primitives'
import { progressApi } from '@/lib/api'
import { errorMessage } from '@/lib/http'
import type { Analytics as AnalyticsData } from '@/lib/types'
import { cn, formatDay, formatMinutes, parseDay, weekdayShort } from '@/lib/utils'

const RANGES = [
  { value: 7, label: 'Last 7 days' },
  { value: 30, label: 'Last 30 days' },
  { value: 90, label: 'Last 90 days' },
]

function Delta({ current, previous, unit = '', goodWhenUp = true }: { current: number | null; previous: number | null; unit?: string; goodWhenUp?: boolean }) {
  if (current === null || previous === null) return <p className="mt-1 text-xs text-ink-3">No earlier data to compare</p>
  const change = current - previous
  const Icon = change === 0 ? Minus : change > 0 ? ArrowUpRight : ArrowDownRight
  const good = change === 0 ? null : change > 0 === goodWhenUp
  return (
    <p className={cn('mt-1 flex items-center gap-1 text-xs font-medium', good === null ? 'text-ink-3' : good ? 'text-good-ink' : 'text-bad-ink')}>
      <Icon className="size-3.5" />
      {change > 0 ? '+' : ''}
      {change.toLocaleString()}
      {unit}
      <span className="font-normal text-ink-3">vs previous period</span>
    </p>
  )
}

function StatTile({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <Card className="p-5">
      <p className="text-[13px] font-medium text-ink-2">{label}</p>
      <p className="mt-2 text-3xl font-semibold tracking-tight text-ink">{value}</p>
      {children}
    </Card>
  )
}

const HEAT_STEPS = [1, 50, 120, 250] // XP thresholds for heat levels 1-4

function heatLevel(xp: number) {
  return HEAT_STEPS.filter((step) => xp >= step).length
}

function Heatmap({ days }: { days: AnalyticsData['heatmap'] }) {
  // Pad the front so the first column starts on a Monday.
  const lead = (parseDay(days[0].date).getDay() + 6) % 7
  const cells: (AnalyticsData['heatmap'][number] | null)[] = [...Array<null>(lead).fill(null), ...days]
  const weeks: (typeof cells)[] = []
  for (let index = 0; index < cells.length; index += 7) weeks.push(cells.slice(index, index + 7))
  return (
    <div>
      <div className="flex gap-1 overflow-x-auto pb-1">
        <div className="mr-1 grid shrink-0 grid-rows-7 gap-1 text-[10px] leading-3.5 text-ink-3">
          {['Mon', '', 'Wed', '', 'Fri', '', 'Sun'].map((label, index) => (
            <span key={index} className="h-3.5">
              {label}
            </span>
          ))}
        </div>
        {weeks.map((week, weekIndex) => (
          <div key={weekIndex} className="grid shrink-0 grid-rows-7 gap-1">
            {week.map((day, dayIndex) =>
              day ? (
                <div
                  key={day.date}
                  tabIndex={0}
                  className="size-3.5 rounded-[3px] outline-offset-1 transition-transform hover:scale-125"
                  style={{ background: `var(--heat-${heatLevel(day.xp)})` }}
                  title={`${formatDay(day.date, { weekday: 'short', month: 'short', day: 'numeric' })}: ${day.xp} XP, ${day.minutes} min${day.qualified ? ' · streak day' : ''}`}
                  aria-label={`${formatDay(day.date, { month: 'long', day: 'numeric' })}: ${day.xp} XP`}
                />
              ) : (
                <div key={`pad-${dayIndex}`} className="size-3.5" />
              ),
            )}
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center justify-end gap-1.5 text-[11px] text-ink-3">
        Less
        {[0, 1, 2, 3, 4].map((level) => (
          <span key={level} className="size-3 rounded-[3px]" style={{ background: `var(--heat-${level})` }} />
        ))}
        More XP
      </div>
    </div>
  )
}

export default function Analytics() {
  const [days, setDays] = useState(30)
  const { data, isPending, isError, error, refetch, isPlaceholderData } = useQuery({
    queryKey: ['analytics', days],
    queryFn: () => progressApi.analytics(days),
    placeholderData: keepPreviousData, // keep the old charts on screen while a new range loads
  })

  const filters = <Segmented label="Time range" value={days} onChange={setDays} options={RANGES} />

  if (isPending) {
    return (
      <div>
        <PageHeader title="Analytics" description="How your accuracy, volume and consistency are trending." />
        <div className="mb-5">{filters}</div>
        <div className="grid gap-4 md:grid-cols-4">
          {[0, 1, 2, 3].map((index) => (
            <Skeleton key={index} className="h-28" />
          ))}
        </div>
        <Skeleton className="mt-4 h-80" />
      </div>
    )
  }
  if (isError) return <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} />

  const { summary, previous } = data
  const neverStudied = data.heatmap.every((day) => day.xp === 0)
  const label = (date: string) => (days === 7 ? weekdayShort(date) : formatDay(date))
  const fullDate = (date: string) => formatDay(date, { weekday: 'short', month: 'short', day: 'numeric' })
  const daily = data.daily.map((day) => ({ ...day, label: label(day.date) }))
  const scores = data.scores.map((score, index) => ({ ...score, label: `${index + 1}` }))
  const ratingTotal = Object.values(data.flashcard_ratings).reduce((sum, value) => sum + value, 0)

  return (
    <div>
      <PageHeader title="Analytics" description="How your accuracy, volume and consistency are trending." />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        {filters}
        <p className="text-[13px] text-ink-3">
          {formatDay(data.range.start)} – {formatDay(data.range.end, { month: 'short', day: 'numeric', year: 'numeric' })}
        </p>
      </div>

      {neverStudied ? (
        <Card>
          <EmptyState
            icon={<BarChart3 className="size-5" />}
            title="Nothing to chart yet"
            description="Take a quiz or review some flashcards and your analytics will start to fill in."
            action={<ButtonLink to="/practice?new=1">Generate a quiz</ButtonLink>}
          />
        </Card>
      ) : (
        <div className={cn('space-y-4 transition-opacity', isPlaceholderData && 'opacity-60')}>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatTile label="MCQ accuracy" value={summary.accuracy === null ? '–' : `${summary.accuracy}%`}>
              <Delta current={summary.accuracy} previous={previous.accuracy} unit=" pts" />
            </StatTile>
            <StatTile label="Questions answered" value={summary.questions.toLocaleString()}>
              <Delta current={summary.questions} previous={previous.questions} />
            </StatTile>
            <StatTile label="Time studied" value={formatMinutes(summary.minutes)}>
              <Delta current={summary.minutes} previous={previous.minutes} unit=" min" />
            </StatTile>
            <StatTile label="Days studied" value={`${summary.active_days} of ${days}`}>
              <Delta current={summary.active_days} previous={previous.active_days} />
            </StatTile>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <ChartCard
              title="MCQ accuracy over time"
              description="Share of questions answered correctly on each day you practised"
              empty={summary.questions === 0}
              table={{ columns: ['Date', 'Accuracy', 'Correct', 'Answered'], rows: data.daily.filter((d) => d.questions > 0).map((d) => [fullDate(d.date), `${d.accuracy}%`, d.correct, d.questions]) }}
            >
              <TrendLine
                data={daily}
                xKey="label"
                yKey="accuracy"
                label="Accuracy"
                domain={[0, 100]}
                format={(value) => `${value}%`}
                title={(d) => fullDate(d.date)}
                extraRows={(d) => (d.questions ? [{ label: 'answered', value: `${d.correct}/${d.questions}` }] : [])}
              />
            </ChartCard>

            <ChartCard
              title="Questions answered"
              description="Correct and incorrect answers per day"
              empty={summary.questions === 0}
              legend={[
                { label: 'Correct', color: 'var(--series-1)' },
                { label: 'Incorrect', color: 'var(--series-2)' },
              ]}
              table={{ columns: ['Date', 'Correct', 'Incorrect'], rows: data.daily.filter((d) => d.questions > 0).map((d) => [fullDate(d.date), d.correct, d.incorrect]) }}
            >
              <Bars
                data={daily}
                xKey="label"
                series={[
                  { key: 'correct', label: 'Correct', color: 'var(--series-1)' },
                  { key: 'incorrect', label: 'Incorrect', color: 'var(--series-2)' },
                ]}
                title={(d) => fullDate(d.date)}
              />
            </ChartCard>

            <ChartCard
              title="Quiz and test scores"
              description={summary.average_score === null ? 'Score on each completed quiz' : `Average ${summary.average_score}% across ${scores.length} completed`}
              empty={scores.length === 0}
              table={{ columns: ['#', 'Date', 'Quiz', 'Mode', 'Score'], rows: scores.map((s) => [s.label, formatDay(s.date), s.title, s.mode === 'test' ? 'Timed test' : 'Practice', `${s.score}%`]) }}
            >
              <TrendLine
                data={scores}
                xKey="label"
                yKey="score"
                label="Score"
                domain={[0, 100]}
                format={(value) => `${value}%`}
                title={(d) => `${d.title} · ${formatDay(d.date)}`}
                extraRows={(d) => [{ label: d.mode === 'test' ? 'Timed test' : 'Practice', value: `${d.correct}/${d.total}` }]}
              />
            </ChartCard>

            <ChartCard
              title="Study time"
              description="Minutes spent on quizzes, flashcards and plan tasks per day"
              empty={summary.minutes === 0}
              table={{ columns: ['Date', 'Minutes', 'XP'], rows: data.daily.filter((d) => d.minutes > 0 || d.xp > 0).map((d) => [fullDate(d.date), d.minutes, d.xp]) }}
            >
              <Bars data={daily} xKey="label" series={[{ key: 'minutes', label: 'Minutes', color: 'var(--series-1)' }]} title={(d) => fullDate(d.date)} format={(value) => `${value} min`} />
            </ChartCard>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <ChartCard title="Accuracy by subject" description="Subjects you answered questions in" empty={data.subjects.length === 0}>
              <BarList
                items={data.subjects.map((subject) => ({
                  key: subject.subject,
                  label: subject.subject,
                  value: subject.accuracy ?? 0,
                  valueLabel: `${subject.accuracy ?? 0}%`,
                  detail: `${subject.correct}/${subject.total}`,
                }))}
              />
            </ChartCard>

            <ChartCard title="Accuracy by difficulty" description="How you do as questions get harder" empty={data.difficulty.length === 0}>
              <BarList
                items={data.difficulty.map((row) => ({
                  key: row.difficulty,
                  label: row.difficulty[0].toUpperCase() + row.difficulty.slice(1),
                  value: row.accuracy ?? 0,
                  valueLabel: `${row.accuracy ?? 0}%`,
                  detail: `${row.correct}/${row.total}`,
                }))}
              />
            </ChartCard>

            <ChartCard title="Flashcard recall" description={`How you rated ${ratingTotal.toLocaleString()} card reviews`} empty={ratingTotal === 0} emptyMessage="No flashcards reviewed in this period.">
              <SegmentedBar
                segments={[
                  { key: 'again', label: 'Again', value: data.flashcard_ratings.again, color: 'var(--ord-1)' },
                  { key: 'hard', label: 'Hard', value: data.flashcard_ratings.hard, color: 'var(--ord-2)' },
                  { key: 'good', label: 'Good', value: data.flashcard_ratings.good, color: 'var(--ord-3)' },
                  { key: 'easy', label: 'Easy', value: data.flashcard_ratings.easy, color: 'var(--ord-4)' },
                ]}
              />
            </ChartCard>
          </div>

          <Card className="p-5">
            <h2 className="text-[15px] font-semibold tracking-tight text-ink">Topic performance</h2>
            <p className="mt-0.5 text-[13px] text-ink-2">Weakest topics first - these are where practice pays off most.</p>
            {data.topics.length === 0 ? (
              <p className="py-10 text-center text-sm text-ink-3">No questions answered in this period.</p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead className="text-xs text-ink-3">
                    <tr className="border-b border-line">
                      <th className="py-2 pr-4 font-medium">Topic</th>
                      <th className="py-2 pr-4 font-medium">Subject</th>
                      <th className="w-52 py-2 pr-4 font-medium">Accuracy</th>
                      <th className="py-2 pr-4 text-right font-medium">Correct</th>
                      <th className="py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {data.topics.map((topic) => (
                      <tr key={`${topic.subject}:${topic.topic}`} className="border-b border-line last:border-0">
                        <td className="py-2.5 pr-4 font-medium text-ink">{topic.topic}</td>
                        <td className="py-2.5 pr-4 text-ink-2">{topic.subject}</td>
                        <td className="py-2.5 pr-4">
                          <div className="flex items-center gap-3">
                            <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2">
                              <div className="h-full rounded-full" style={{ width: `${Math.max(topic.accuracy ?? 0, 1.5)}%`, background: 'var(--series-1)' }} />
                            </div>
                            <span className="w-10 text-right font-semibold tabular-nums text-ink">{topic.accuracy}%</span>
                          </div>
                        </td>
                        <td className="py-2.5 pr-4 text-right tabular-nums text-ink-2">
                          {topic.correct}/{topic.total}
                        </td>
                        <td className="py-2.5 text-right">
                          <Link to={`/practice?new=1&topic=${encodeURIComponent(topic.topic)}`} className="inline-flex items-center gap-1 whitespace-nowrap text-[13px] font-medium text-brand hover:underline">
                            Practise <ArrowRight className="size-3.5" />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="text-[15px] font-semibold tracking-tight text-ink">Consistency</h2>
            <p className="mb-4 mt-0.5 text-[13px] text-ink-2">XP earned each day over the last 16 weeks (not affected by the range above).</p>
            <Heatmap days={data.heatmap} />
          </Card>
        </div>
      )}
    </div>
  )
}

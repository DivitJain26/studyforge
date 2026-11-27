import { useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Check,
  Circle,
  CircleCheck,
  Flame,
  Info,
  Layers,
  Lightbulb,
  ListChecks,
  Minus,
  RefreshCw,
  Sparkles,
  Upload,
  Zap,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { AchievementIcon } from '@/components/AchievementBadge'
import { ActivityFeed } from '@/components/ActivityFeed'
import { Bars, BarList, ChartCard, TrendLine } from '@/components/charts/Charts'
import { useDashboard } from '@/components/layout/AppLayout'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Badge, Card, CardHeader, EmptyState, ErrorState, ProgressBar, Ring, Skeleton } from '@/components/ui/primitives'
import { useAuth } from '@/context/AuthContext'
import { aiApi, studyApi } from '@/lib/api'
import { errorMessage } from '@/lib/http'
import { actionTarget } from '@/lib/recommendations'
import type { Dashboard as DashboardData } from '@/lib/types'
import { cn, formatDay, formatMinutes, greeting, plural, weekdayShort } from '@/lib/utils'

function StatLabel({ children, icon }: { children: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex items-center justify-between">
      <p className="text-[13px] font-medium text-ink-2">{children}</p>
      {icon}
    </div>
  )
}

function StreakCard({ streak }: { streak: DashboardData['streak'] }) {
  const status = streak.today_done ? 'Secured for today' : streak.at_risk ? 'Study today to keep it' : streak.current === 0 ? 'Start one today' : ''
  return (
    <Card className="p-5">
      <StatLabel
        icon={
          <span title={streak.rule} className="text-ink-3">
            <Info className="size-4" aria-label={streak.rule} />
          </span>
        }
      >
        Study streak
      </StatLabel>
      <div className="mt-3 flex items-end gap-3">
        <Flame className={cn('mb-1.5 size-9', streak.current > 0 ? 'text-streak' : 'text-ink-3')} fill={streak.today_done ? 'currentColor' : 'none'} strokeWidth={1.8} />
        <p className="text-5xl font-semibold leading-none tracking-tight text-ink">{streak.current}</p>
        <p className="pb-1 text-sm text-ink-2">
          {streak.current === 1 ? 'day' : 'days'}
          <span className="block text-xs text-ink-3">Longest: {streak.longest}</span>
        </p>
      </div>
      <div className="mt-5 flex justify-between gap-1">
        {streak.week.map((day) => (
          <div key={day.date} className="flex flex-1 flex-col items-center gap-1.5" title={`${formatDay(day.date)}: ${day.qualified ? 'studied' : day.today ? 'not yet' : 'missed'}`}>
            <div
              className={cn(
                'grid size-7 place-items-center rounded-full text-white',
                day.qualified ? 'bg-streak' : day.today ? 'border-2 border-dashed border-streak/60 bg-transparent' : 'bg-surface-2',
              )}
            >
              {day.qualified && <Check className="size-3.5" strokeWidth={3} />}
            </div>
            <span className={cn('text-[11px]', day.today ? 'font-semibold text-ink' : 'text-ink-3')}>{weekdayShort(day.date).slice(0, 2)}</span>
          </div>
        ))}
      </div>
      {status && <p className={cn('mt-4 text-[13px]', streak.at_risk ? 'font-medium text-streak' : 'text-ink-2')}>{status}</p>}
    </Card>
  )
}

function LevelCard({ level, todayXp }: { level: DashboardData['level']; todayXp: number }) {
  return (
    <Card className="flex flex-col p-5">
      <StatLabel icon={<Zap className="size-4 text-brand" />}>Level and XP</StatLabel>
      <div className="mt-3 flex items-baseline gap-2">
        <p className="text-3xl font-semibold tracking-tight text-ink">Level {level.level}</p>
        <Badge tone="brand">{level.title}</Badge>
      </div>
      <p className="mt-1 text-sm text-ink-2">{level.xp.toLocaleString()} XP total</p>
      <div className="mt-auto pt-5">
        <ProgressBar value={level.progress} label="Progress to next level" />
        <div className="mt-2 flex justify-between text-xs text-ink-3">
          <span>
            {level.xp_into_level} / {level.xp_for_level} XP
          </span>
          <span>{level.xp_to_next} to level {level.level + 1}</span>
        </div>
        <p className="mt-3 text-[13px] text-ink-2">
          <span className="font-semibold text-ink">+{todayXp} XP</span> earned today
        </p>
      </div>
    </Card>
  )
}

function AccuracyCard({ accuracy }: { accuracy: DashboardData['accuracy'] }) {
  const delta = accuracy.delta
  const DeltaIcon = delta === null || delta === 0 ? Minus : delta > 0 ? ArrowUpRight : ArrowDownRight
  return (
    <Card className="flex flex-col p-5">
      <StatLabel icon={<ListChecks className="size-4 text-ink-3" />}>MCQ accuracy</StatLabel>
      {accuracy.overall === null ? (
        <p className="mt-3 text-sm text-ink-2">Answer your first questions to see how accurate you are.</p>
      ) : (
        <>
          <p className="mt-3 text-3xl font-semibold tracking-tight text-ink">{accuracy.overall}%</p>
          <p className="mt-1 text-sm text-ink-2">
            {accuracy.correct.toLocaleString()} of {plural(accuracy.questions, 'question')} correct
          </p>
          <div className="mt-auto pt-5">
            <div className="flex items-center justify-between rounded-xl bg-surface-2 px-3.5 py-3">
              <div>
                <p className="text-xs text-ink-3">Last 7 days</p>
                <p className="text-lg font-semibold tabular-nums text-ink">{accuracy.last7 === null ? '–' : `${accuracy.last7}%`}</p>
              </div>
              {delta !== null && (
                <p className={cn('flex items-center gap-1 text-[13px] font-medium', delta > 0 ? 'text-good-ink' : delta < 0 ? 'text-bad-ink' : 'text-ink-2')}>
                  <DeltaIcon className="size-4" />
                  {delta > 0 ? '+' : ''}
                  {delta} pts
                  <span className="font-normal text-ink-3">vs previous 7</span>
                </p>
              )}
            </div>
          </div>
        </>
      )}
    </Card>
  )
}

function GoalsCard({ today }: { today: DashboardData['today'] }) {
  const done = today.goals.filter((goal) => goal.done).length
  return (
    <Card className="flex flex-col p-5">
      <CardHeader
        title="Daily goals"
        description={today.goals_met ? `All done - bonus +${today.goals_bonus_xp} XP earned` : `${done} of ${today.goals.length} complete · +${today.goals_bonus_xp} XP for all`}
        action={
          <Link to="/profile#goals" className="text-[13px] font-medium text-brand hover:underline">
            Edit
          </Link>
        }
      />
      <div className="mt-5 flex flex-1 items-center justify-around gap-2">
        {today.goals.map((goal) => (
          <div key={goal.key} className="flex flex-col items-center gap-2.5 text-center">
            <Ring value={goal.progress} size={84} stroke={7} tone={goal.done ? 'good' : 'brand'} label={goal.label}>
              {goal.done ? (
                <Check className="size-6 text-good" strokeWidth={2.5} />
              ) : (
                <span className="text-sm font-semibold tabular-nums text-ink">
                  {goal.value}
                  <span className="text-ink-3">/{goal.target}</span>
                </span>
              )}
            </Ring>
            <p className="max-w-24 text-xs leading-tight text-ink-2">{goal.label}</p>
          </div>
        ))}
      </div>
    </Card>
  )
}

function GettingStarted({ totals, hasDeck }: { totals: DashboardData['totals']; hasDeck: boolean }) {
  const steps = [
    { done: totals.documents > 0, title: 'Upload your first document', text: 'Notes, slides, a textbook chapter or a past paper.', to: '/documents?upload=1', cta: 'Upload' },
    { done: totals.quizzes > 0, title: 'Take a practice quiz', text: 'Generate MCQs from your material and answer them.', to: '/practice?new=1', cta: 'New quiz' },
    { done: hasDeck && totals.flashcards > 0, title: 'Review some flashcards', text: 'Build a deck and run through your first cards.', to: '/flashcards?new=1', cta: 'New deck' },
  ]
  if (steps.every((step) => step.done)) return null
  return (
    <Card className="mb-4 p-5">
      <CardHeader title="Get set up" description="Three steps and your dashboard starts filling in." />
      <ol className="mt-4 grid gap-3 md:grid-cols-3">
        {steps.map((step) => (
          <li key={step.title} className={cn('flex items-start gap-3 rounded-xl border p-4', step.done ? 'border-line bg-surface-2/50' : 'border-line')}>
            {step.done ? <CircleCheck className="mt-0.5 size-5 shrink-0 text-good" /> : <Circle className="mt-0.5 size-5 shrink-0 text-ink-3" />}
            <div className="min-w-0 flex-1">
              <p className={cn('text-sm font-semibold', step.done ? 'text-ink-2 line-through decoration-ink-3' : 'text-ink')}>{step.title}</p>
              <p className="mt-0.5 text-[13px] text-ink-2">{step.text}</p>
              {!step.done && (
                <Link to={step.to} className="mt-2 inline-flex items-center gap-1 text-[13px] font-medium text-brand hover:underline">
                  {step.cta} <ArrowRight className="size-3.5" />
                </Link>
              )}
            </div>
          </li>
        ))}
      </ol>
    </Card>
  )
}

function Suggestions() {
  const queryClient = useQueryClient()
  const { data, isPending } = useQuery({ queryKey: ['recommendations'], queryFn: aiApi.recommendations })
  const refresh = useMutation({
    mutationFn: aiApi.refreshRecommendations,
    onSuccess: (result) => queryClient.setQueryData(['recommendations'], result),
    onError: (error) => toast.error(errorMessage(error)),
  })
  const open = data?.items.filter((item) => item.status === 'open').slice(0, 3) ?? []

  return (
    <Card className="flex flex-col p-5">
      <CardHeader
        title="Suggested next steps"
        description="AI recommendations from your recent performance"
        action={
          data && (
            <Button variant="ghost" size="sm" onClick={() => refresh.mutate()} loading={refresh.isPending} icon={<RefreshCw className="size-3.5" />}>
              Refresh
            </Button>
          )
        }
      />
      {isPending ? (
        <div className="mt-4 space-y-3">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      ) : !data ? (
        <EmptyState
          className="py-8"
          icon={<Lightbulb className="size-5" />}
          title="No suggestions yet"
          description="Let the AI look at your progress and tell you what to study next."
          action={
            <Button onClick={() => refresh.mutate()} loading={refresh.isPending} icon={<Sparkles className="size-4" />}>
              Generate suggestions
            </Button>
          }
        />
      ) : open.length === 0 ? (
        <p className="mt-6 text-sm text-ink-2">You have handled every suggestion. Refresh for new ones.</p>
      ) : (
        <ul className="mt-4 space-y-2.5">
          {open.map((item) => {
            const target = actionTarget(item)
            return (
              <li key={item.id} className="rounded-xl border border-line p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-semibold leading-snug text-ink">{item.title}</p>
                  {item.priority === 'high' && <Badge tone="streak">Priority</Badge>}
                </div>
                <p className="mt-1 text-[13px] leading-snug text-ink-2">{item.description}</p>
                {target && (
                  <Link to={target.to} className="mt-2 inline-flex items-center gap-1 text-[13px] font-medium text-brand hover:underline">
                    {target.label} <ArrowRight className="size-3.5" />
                  </Link>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {data && (
        <Link to="/recommendations" className="mt-4 inline-flex items-center gap-1 self-start text-[13px] font-medium text-ink-2 hover:text-ink">
          All recommendations <ArrowRight className="size-3.5" />
        </Link>
      )}
    </Card>
  )
}

export default function Dashboard() {
  const { user } = useAuth()
  const { data, isPending, isError, error, refetch } = useDashboard()
  const overview = useQuery({ queryKey: ['study-overview'], queryFn: studyApi.overview })
  const [now] = useState(() => new Date())

  if (isPending) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-72" />
        <div className="grid gap-4 md:grid-cols-3">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-56" />
          ))}
        </div>
        <Skeleton className="h-72" />
      </div>
    )
  }
  if (isError) return <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} />

  const week = data.week.map((day) => ({ ...day, label: weekdayShort(day.date) }))
  const scores = data.quiz_performance.map((row, index) => ({ ...row, label: `${index + 1}` }))
  const due = overview.data?.cards_due ?? 0

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            {greeting()}, {user?.name.split(' ')[0]}
          </h1>
          <p className="mt-1 text-sm text-ink-2">
            {now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
            {due > 0 && (
              <>
                {' · '}
                <Link to="/flashcards" className="font-medium text-brand hover:underline">
                  {plural(due, 'flashcard')} due
                </Link>
              </>
            )}
          </p>
        </div>
        <div className="flex gap-2">
          <ButtonLink to="/documents?upload=1" variant="secondary" icon={<Upload className="size-4" />}>
            Upload
          </ButtonLink>
          <ButtonLink to="/practice?new=1" icon={<Sparkles className="size-4" />}>
            New quiz
          </ButtonLink>
        </div>
      </div>

      <GettingStarted totals={data.totals} hasDeck={(overview.data?.decks ?? 0) > 0} />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <StreakCard streak={data.streak} />
        <LevelCard level={data.level} todayXp={data.today.xp} />
        <AccuracyCard accuracy={data.accuracy} />

        <GoalsCard today={data.today} />
        <ChartCard
          className="xl:col-span-2"
          title="Daily progress"
          description={`XP earned over the last 7 days · ${formatMinutes(data.week.reduce((sum, day) => sum + day.minutes, 0))} studied`}
          empty={week.every((day) => day.xp === 0)}
          emptyMessage="Your daily XP will appear here once you start studying."
          table={{ columns: ['Day', 'XP', 'Questions', 'Flashcards', 'Minutes'], rows: week.map((d) => [formatDay(d.date, { weekday: 'short', month: 'short', day: 'numeric' }), d.xp, d.questions, d.flashcards, d.minutes]) }}
        >
          <Bars
            data={week}
            xKey="label"
            series={[{ key: 'xp', label: 'XP', color: 'var(--series-1)' }]}
            title={(d) => `${formatDay(d.date, { weekday: 'long', month: 'short', day: 'numeric' })} · ${d.questions} questions · ${d.flashcards} cards`}
            height={200}
          />
        </ChartCard>

        <ChartCard
          className="xl:col-span-2"
          title="Quiz performance"
          description={`Score on your last ${plural(scores.length, 'quiz', 'quizzes')}, oldest to newest`}
          empty={scores.length === 0}
          emptyMessage="Complete a quiz to start tracking your scores."
          table={{ columns: ['#', 'Date', 'Quiz', 'Mode', 'Score'], rows: scores.map((s) => [s.label, formatDay(s.date), s.title, s.mode, `${s.score}%`]) }}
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
            height={220}
          />
        </ChartCard>

        <Card className="p-5">
          <CardHeader title="Subject performance" description="Accuracy across everything you have answered" />
          {data.subjects.length === 0 ? (
            <p className="py-10 text-center text-sm text-ink-3">No subjects yet.</p>
          ) : (
            <div className="mt-5">
              <BarList
                items={data.subjects.map((subject) => ({
                  key: subject.subject,
                  label: subject.subject,
                  value: subject.accuracy ?? 0,
                  valueLabel: `${subject.accuracy ?? 0}%`,
                  detail: `${subject.correct}/${subject.total}`,
                }))}
              />
            </div>
          )}
          {data.weak_topics.length > 0 && (
            <div className="mt-6 border-t border-line pt-4">
              <p className="mb-2.5 text-[13px] font-medium text-ink-2">Topics to work on</p>
              <ul className="space-y-2">
                {data.weak_topics.slice(0, 4).map((topic) => (
                  <li key={`${topic.subject}:${topic.topic}`} className="flex items-center justify-between gap-3 text-[13px]">
                    <Link to={`/practice?new=1&topic=${encodeURIComponent(topic.topic)}`} className="min-w-0 truncate text-ink hover:text-brand hover:underline">
                      {topic.topic}
                    </Link>
                    <span className="shrink-0 tabular-nums text-ink-2">
                      <span className="font-semibold text-ink">{topic.accuracy}%</span> of {topic.total}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>

        <Suggestions />

        <Card className="p-5">
          <CardHeader title="Recent activity" />
          {data.recent_activity.length === 0 ? (
            <p className="py-10 text-center text-sm text-ink-3">Nothing yet - your study history will show up here.</p>
          ) : (
            <div className="mt-2">
              <ActivityFeed items={data.recent_activity} />
            </div>
          )}
        </Card>

        <Card className="p-5">
          <CardHeader
            title="Badges"
            description={`${data.achievements.unlocked} of ${data.achievements.total} unlocked`}
            action={
              <Link to="/profile#badges" className="text-[13px] font-medium text-brand hover:underline">
                View all
              </Link>
            }
          />
          <ul className="mt-4 space-y-3.5">
            {[...data.achievements.recent.slice(0, 2), ...data.achievements.next].slice(0, 4).map((badge) => (
              <li key={badge.id} className="flex items-center gap-3">
                <AchievementIcon achievement={badge} locked={!badge.unlocked} size={40} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink">{badge.name}</p>
                  {badge.unlocked ? (
                    <p className="text-xs text-ink-3">Unlocked · +{badge.xp} XP</p>
                  ) : (
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                        <div className="h-full rounded-full bg-ink-3" style={{ width: `${badge.progress}%` }} />
                      </div>
                      <span className="text-xs tabular-nums text-ink-3">
                        {badge.current}/{badge.target}
                      </span>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-5 grid grid-cols-3 gap-2 border-t border-line pt-4 text-center">
            {[
              { label: 'Quizzes', value: data.totals.quizzes, icon: ListChecks },
              { label: 'Cards', value: data.totals.flashcards, icon: Layers },
              { label: 'Studied', value: formatMinutes(data.totals.minutes), icon: Flame },
            ].map((stat) => (
              <div key={stat.label}>
                <p className="text-base font-semibold tabular-nums text-ink">{stat.value}</p>
                <p className="text-xs text-ink-3">{stat.label}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}

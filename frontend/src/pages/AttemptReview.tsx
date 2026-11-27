import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Check, Clock, ListChecks, Minus, RotateCcw, Sparkles, Timer, X, Zap } from 'lucide-react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { BarList } from '@/components/charts/Charts'
import { ButtonLink } from '@/components/ui/Button'
import { Badge, Card, CardHeader, ErrorState, Ring, Segmented, Skeleton } from '@/components/ui/primitives'
import { studyApi } from '@/lib/api'
import { errorMessage } from '@/lib/http'
import type { AttemptAnswer } from '@/lib/types'
import { cn, formatDateTime, formatDuration, scoreTone } from '@/lib/utils'

function verdict(score: number) {
  if (score === 100) return 'Flawless. Every answer correct.'
  if (score >= 90) return 'Excellent work - you know this material.'
  if (score >= 75) return 'Solid. A little polish on the misses and you are there.'
  if (score >= 50) return 'A decent base. The explanations below show what to revisit.'
  return 'This one needs another pass. Read the explanations, then try again.'
}

function ReviewItem({ answer, number }: { answer: AttemptAnswer; number: number }) {
  const skipped = answer.selected_index === null
  return (
    <li className="rounded-2xl border border-line bg-surface p-5">
      <div className="flex items-start gap-3">
        <span
          className={cn('mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-white', answer.correct ? 'bg-good' : skipped ? 'bg-ink-3' : 'bg-bad')}
          aria-label={answer.correct ? 'Correct' : skipped ? 'Not answered' : 'Incorrect'}
        >
          {answer.correct ? <Check className="size-3.5" strokeWidth={3} /> : skipped ? <Minus className="size-3.5" strokeWidth={3} /> : <X className="size-3.5" strokeWidth={3} />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-xs text-ink-3">
            <span>Question {number}</span>·<span>{answer.topic}</span>·<span className="capitalize">{answer.difficulty}</span>
            {skipped && <Badge>Not answered</Badge>}
          </div>
          <p className="text-[15px] font-medium leading-snug text-ink">{answer.question}</p>
          <ul className="mt-3 space-y-1.5">
            {answer.options.map((option, index) => {
              const isCorrect = index === answer.correct_index
              const isPick = index === answer.selected_index
              return (
                <li
                  key={index}
                  className={cn(
                    'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm',
                    isCorrect ? 'bg-good-soft text-ink' : isPick ? 'bg-bad-soft text-ink' : 'text-ink-2',
                  )}
                >
                  <span className="w-4 shrink-0 text-xs font-semibold text-ink-3">{'ABCD'[index]}</span>
                  <span className="flex-1">{option}</span>
                  {isCorrect && <span className="shrink-0 text-xs font-medium text-good-ink">{isPick ? 'Your answer · correct' : 'Correct answer'}</span>}
                  {isPick && !isCorrect && <span className="shrink-0 text-xs font-medium text-bad-ink">Your answer</span>}
                </li>
              )
            })}
          </ul>
          {answer.explanation && <p className="mt-3 border-l-2 border-line-strong pl-3 text-sm leading-relaxed text-ink-2">{answer.explanation}</p>}
        </div>
      </div>
    </li>
  )
}

export default function AttemptReview() {
  const { attemptId = '' } = useParams()
  const location = useLocation()
  const xp = (location.state as { xp?: number | null } | null)?.xp ?? null
  const [filter, setFilter] = useState<'all' | 'wrong'>('all')
  const { data, isPending, isError, error, refetch } = useQuery({ queryKey: ['attempt', attemptId], queryFn: () => studyApi.attempt(attemptId) })

  if (isPending) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <Skeleton className="h-48" />
        <Skeleton className="h-96" />
      </div>
    )
  }
  if (isError) return <ErrorState message={errorMessage(error, 'These results could not be loaded.')} onRetry={() => void refetch()} />

  const tone = scoreTone(data.score)
  const wrong = data.answers.filter((answer) => !answer.correct)
  const shown = filter === 'wrong' ? wrong : data.answers
  const topics = data.topics.map((topic) => ({ ...topic, accuracy: Math.round((100 * topic.correct) / topic.total) })).sort((a, b) => a.accuracy - b.accuracy)
  const weakest = topics.find((topic) => topic.accuracy < 70)

  return (
    <div className="mx-auto max-w-4xl">
      <Link to="/practice" className="mb-5 inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-2 hover:text-ink">
        <ArrowLeft className="size-4" /> All question sets
      </Link>

      <Card className="p-6 sm:p-8">
        <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-center sm:gap-8">
          <Ring value={data.score} size={132} stroke={10} tone={tone === 'good' ? 'good' : tone === 'bad' ? 'streak' : 'brand'} label="Score">
            <div className="text-center">
              <p className="text-4xl font-semibold leading-none tracking-tight text-ink">{data.score}%</p>
              <p className="mt-1 text-xs text-ink-3">
                {data.correct}/{data.total}
              </p>
            </div>
          </Ring>
          <div className="min-w-0 flex-1 text-center sm:text-left">
            <div className="flex flex-wrap items-center justify-center gap-1.5 sm:justify-start">
              <Badge tone={data.mode === 'test' ? 'streak' : 'brand'}>
                {data.mode === 'test' ? <Timer className="size-3" /> : <ListChecks className="size-3" />}
                {data.mode === 'test' ? 'Timed test' : 'Practice'}
              </Badge>
              <Badge>{data.subject}</Badge>
            </div>
            <h1 className="mt-2.5 text-xl font-semibold tracking-tight text-ink">{data.quiz_title}</h1>
            <p className="mt-1.5 text-sm text-ink-2">{verdict(data.score)}</p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[13px] text-ink-2 sm:justify-start">
              <span className="flex items-center gap-1.5">
                <Clock className="size-4 text-ink-3" /> {formatDuration(data.duration_seconds)}
              </span>
              {xp !== null && xp > 0 && (
                <span className="flex items-center gap-1.5 font-semibold text-brand-ink">
                  <Zap className="size-4" /> +{xp} XP
                </span>
              )}
              <span className="text-ink-3">{formatDateTime(data.created_at)}</span>
            </div>
          </div>
          <div className="flex shrink-0 flex-col gap-2 sm:items-stretch">
            <ButtonLink to={`/practice/${data.quiz_id}`} variant="secondary" icon={<RotateCcw className="size-4" />}>
              Retake
            </ButtonLink>
            {weakest ? (
              <ButtonLink to={`/practice?new=1&topic=${encodeURIComponent(weakest.topic)}`} icon={<Sparkles className="size-4" />}>
                Drill weak topic
              </ButtonLink>
            ) : (
              <ButtonLink to="/practice?new=1" icon={<Sparkles className="size-4" />}>
                New quiz
              </ButtonLink>
            )}
          </div>
        </div>
      </Card>

      {topics.length > 1 && (
        <Card className="mt-4 p-5">
          <CardHeader title="By topic" description="Weakest first" />
          <div className="mt-4">
            <BarList
              items={topics.map((topic) => ({
                key: topic.topic,
                label: topic.topic,
                value: topic.accuracy,
                valueLabel: `${topic.accuracy}%`,
                detail: `${topic.correct}/${topic.total}`,
              }))}
            />
          </div>
        </Card>
      )}

      <div className="mb-3 mt-8 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold text-ink">Review your answers</h2>
        {wrong.length > 0 && wrong.length < data.answers.length && (
          <Segmented
            label="Which answers to show"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: `All (${data.answers.length})` },
              { value: 'wrong', label: `To review (${wrong.length})` },
            ]}
          />
        )}
      </div>
      <ol className="space-y-3">
        {shown.map((answer) => (
          <ReviewItem key={answer.question_id} answer={answer} number={data.answers.indexOf(answer) + 1} />
        ))}
      </ol>
    </div>
  )
}

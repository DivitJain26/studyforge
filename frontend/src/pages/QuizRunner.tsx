import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Clock, Flag, Send, X, XCircle } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/Modal'
import { Badge, Card, ErrorState, ProgressBar, Skeleton } from '@/components/ui/primitives'
import { studyApi } from '@/lib/api'
import { errorMessage } from '@/lib/http'
import { useCelebrate } from '@/lib/rewards'
import type { CheckResult, Question, Quiz } from '@/lib/types'
import { cn, formatClock } from '@/lib/utils'

type Answers = Record<string, number | null>

interface OptionProps {
  index: number
  text: string
  selected: boolean
  /** Set once the answer is revealed (practice mode): the correct option's index. */
  correctIndex?: number
  disabled: boolean
  onSelect: () => void
}

function Option({ index, text, selected, correctIndex, disabled, onSelect }: OptionProps) {
  const revealed = correctIndex !== undefined
  const isCorrect = revealed && index === correctIndex
  const isWrongPick = revealed && selected && !isCorrect
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        'flex w-full items-center gap-3.5 rounded-xl border px-4 py-3.5 text-left text-[15px] leading-snug transition-colors',
        isCorrect
          ? 'border-good bg-good-soft text-ink'
          : isWrongPick
            ? 'border-bad bg-bad-soft text-ink'
            : selected
              ? 'border-brand bg-brand-soft text-ink'
              : revealed
                ? 'border-line text-ink-3'
                : 'border-line text-ink hover:border-line-strong hover:bg-surface-2',
      )}
    >
      <span
        className={cn(
          'grid size-7 shrink-0 place-items-center rounded-lg text-[13px] font-semibold',
          isCorrect ? 'bg-good text-white' : isWrongPick ? 'bg-bad text-white' : selected ? 'bg-brand-solid text-white' : 'bg-surface-2 text-ink-2',
        )}
      >
        {isCorrect ? <Check className="size-4" strokeWidth={3} /> : isWrongPick ? <X className="size-4" strokeWidth={3} /> : 'ABCD'[index]}
      </span>
      <span className="flex-1">{text}</span>
      {isCorrect && <span className="shrink-0 text-xs font-medium text-good-ink">Correct answer</span>}
      {isWrongPick && <span className="shrink-0 text-xs font-medium text-bad-ink">Your answer</span>}
    </button>
  )
}

function Runner({ quiz }: { quiz: Quiz }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const celebrate = useCelebrate()
  const isTest = quiz.mode === 'test'
  const questions = quiz.questions

  const [index, setIndex] = useState(0)
  const [answers, setAnswers] = useState<Answers>({})
  const [checks, setChecks] = useState<Record<string, CheckResult>>({})
  const [flagged, setFlagged] = useState<Set<string>>(new Set())
  const [confirming, setConfirming] = useState(false)
  const [startedAt] = useState(() => Date.now())
  const limitSeconds = isTest && quiz.time_limit_minutes ? quiz.time_limit_minutes * 60 : null
  const [remaining, setRemaining] = useState(limitSeconds)

  const question: Question = questions[index]
  const picked = answers[question.id] ?? null
  const check = checks[question.id]
  const answeredCount = questions.filter((q) => answers[q.id] !== undefined && answers[q.id] !== null).length
  const isLast = index === questions.length - 1

  const submit = useMutation({
    mutationFn: () =>
      studyApi.submitAttempt(quiz.id, {
        answers: questions.map((q) => ({ question_id: q.id, selected_index: answers[q.id] ?? null })),
        duration_seconds: Math.round((Date.now() - startedAt) / 1000),
      }),
    onSuccess: (attempt) => {
      queryClient.setQueryData(['attempt', attempt.id], attempt)
      for (const key of ['quizzes', 'attempts']) void queryClient.invalidateQueries({ queryKey: [key] })
      celebrate(attempt.rewards, { label: `${attempt.correct} of ${attempt.total} correct` })
      navigate(`/practice/attempts/${attempt.id}`, { replace: true, state: { xp: attempt.rewards?.xp_gained ?? null } })
    },
    onError: (error) => {
      setConfirming(false)
      toast.error(errorMessage(error))
    },
  })

  const verify = useMutation({
    mutationFn: (selected: number) => studyApi.checkAnswer(quiz.id, question.id, selected),
    onSuccess: (result) => setChecks((current) => ({ ...current, [result.question_id]: result })),
    onError: (error) => toast.error(errorMessage(error)),
  })

  // Countdown for timed tests; the test is handed in automatically at zero.
  const submitRef = useRef(submit.mutate)
  const handedIn = useRef(false)
  useEffect(() => {
    submitRef.current = submit.mutate
    handedIn.current = submit.isPending || submit.isSuccess
  })
  useEffect(() => {
    if (limitSeconds === null) return
    const timer = setInterval(() => {
      const left = limitSeconds - Math.floor((Date.now() - startedAt) / 1000)
      setRemaining(Math.max(0, left))
      if (left <= 0) {
        clearInterval(timer)
        if (handedIn.current) return // already submitted by hand in the final second
        toast.info('Time is up - your test has been submitted.')
        submitRef.current()
      }
    }, 500)
    return () => clearInterval(timer)
  }, [limitSeconds, startedAt])

  // Warn before closing the tab mid-quiz.
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])

  const select = useCallback(
    (option: number) => {
      if (check || submit.isPending) return
      setAnswers((current) => ({ ...current, [question.id]: current[question.id] === option && isTest ? null : option }))
    },
    [check, submit.isPending, question.id, isTest],
  )

  const advance = useCallback(() => {
    if (isLast) {
      if (isTest) setConfirming(true)
      else submit.mutate()
    } else setIndex((current) => current + 1)
  }, [isLast, isTest, submit])

  const primaryAction = useCallback(() => {
    if (submit.isPending || verify.isPending) return
    if (!isTest && !check) {
      if (picked !== null) verify.mutate(picked)
      return
    }
    advance()
  }, [submit.isPending, verify, isTest, check, picked, advance])

  // Keyboard: 1-4 or A-D pick an option, Enter confirms / moves on.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (confirming || event.metaKey || event.ctrlKey || event.altKey) return
      const tag = (event.target as HTMLElement).tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      const option = '1234'.indexOf(event.key) >= 0 ? '1234'.indexOf(event.key) : 'abcd'.indexOf(event.key.toLowerCase())
      if (option >= 0 && option < question.options.length) select(option)
      else if (event.key === 'Enter') {
        event.preventDefault()
        primaryAction()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [confirming, question.options.length, select, primaryAction])

  const toggleFlag = () =>
    setFlagged((current) => {
      const next = new Set(current)
      if (next.has(question.id)) next.delete(question.id)
      else next.add(question.id)
      return next
    })

  const practiceCorrect = useMemo(() => Object.values(checks).filter((result) => result.correct).length, [checks])
  const lowTime = remaining !== null && remaining <= 60

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-5 flex items-center justify-between gap-4">
        <Link to="/practice" className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-2 hover:text-ink">
          <ArrowLeft className="size-4" /> Exit
        </Link>
        <p className="min-w-0 truncate text-sm font-medium text-ink-2">{quiz.title}</p>
        {remaining !== null ? (
          <p className={cn('flex items-center gap-1.5 rounded-full px-3 py-1.5 font-mono text-sm font-semibold tabular-nums', lowTime ? 'bg-bad-soft text-bad-ink' : 'bg-surface-2 text-ink')} aria-live={lowTime ? 'polite' : 'off'}>
            <Clock className="size-4" /> {formatClock(remaining)}
          </p>
        ) : (
          <p className="text-[13px] tabular-nums text-ink-2">
            <span className="font-semibold text-good-ink">{practiceCorrect}</span> correct
          </p>
        )}
      </div>

      <div className="mb-6">
        <div className="mb-2 flex justify-between text-[13px] text-ink-2">
          <span>
            Question <span className="font-semibold text-ink">{index + 1}</span> of {questions.length}
          </span>
          {isTest && <span>{answeredCount} answered</span>}
        </div>
        <ProgressBar value={((isTest ? answeredCount : index + (check ? 1 : 0)) / questions.length) * 100} label="Quiz progress" />
      </div>

      <Card className="p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="brand">{question.topic}</Badge>
          <Badge className="capitalize">{question.difficulty}</Badge>
          {isTest && (
            <button
              type="button"
              onClick={toggleFlag}
              aria-pressed={flagged.has(question.id)}
              className={cn('ml-auto inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[13px] font-medium transition-colors', flagged.has(question.id) ? 'bg-warn-soft text-warn-ink' : 'text-ink-3 hover:bg-surface-2 hover:text-ink')}
            >
              <Flag className="size-3.5" fill={flagged.has(question.id) ? 'currentColor' : 'none'} />
              {flagged.has(question.id) ? 'Flagged' : 'Flag for review'}
            </button>
          )}
        </div>
        <h1 className="mt-4 text-lg font-semibold leading-snug text-ink sm:text-xl">{question.question}</h1>

        <div role="radiogroup" aria-label="Answer options" className="mt-6 space-y-2.5">
          {question.options.map((text, optionIndex) => (
            <Option
              key={optionIndex}
              index={optionIndex}
              text={text}
              selected={picked === optionIndex}
              correctIndex={check?.correct_index}
              disabled={Boolean(check) || submit.isPending}
              onSelect={() => select(optionIndex)}
            />
          ))}
        </div>

        {check && (
          <div className={cn('mt-5 animate-rise rounded-xl p-4', check.correct ? 'bg-good-soft' : 'bg-bad-soft')} role="status">
            <p className={cn('flex items-center gap-2 text-sm font-semibold', check.correct ? 'text-good-ink' : 'text-bad-ink')}>
              {check.correct ? <CheckCircle2 className="size-4.5" /> : <XCircle className="size-4.5" />}
              {check.correct ? 'Correct' : 'Not quite'}
            </p>
            {check.explanation && <p className="mt-1.5 text-sm leading-relaxed text-ink">{check.explanation}</p>}
          </div>
        )}

        <div className="mt-7 flex items-center justify-between gap-3">
          {isTest ? (
            <Button variant="ghost" onClick={() => setIndex((current) => current - 1)} disabled={index === 0} icon={<ArrowLeft className="size-4" />}>
              Previous
            </Button>
          ) : (
            <p className="hidden text-xs text-ink-3 sm:block">Press 1-4 to choose, Enter to continue</p>
          )}
          <div className="ml-auto flex gap-2">
            {!isTest && !check && (
              <Button variant="ghost" onClick={advance} disabled={submit.isPending || verify.isPending}>
                {isLast ? 'Skip and finish' : 'Skip'}
              </Button>
            )}
            {!isTest && !check ? (
              <Button onClick={primaryAction} disabled={picked === null} loading={verify.isPending}>
                Check answer
              </Button>
            ) : isLast ? (
              <Button onClick={advance} loading={submit.isPending} icon={<Send className="size-4" />}>
                {isTest ? 'Submit test' : 'Finish and see results'}
              </Button>
            ) : (
              <Button onClick={advance}>
                Next <ArrowRight className="size-4" />
              </Button>
            )}
          </div>
        </div>
      </Card>

      {isTest && (
        <Card className="mt-4 p-5">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-[13px] font-medium text-ink-2">Questions</p>
            <Button size="sm" variant="secondary" onClick={() => setConfirming(true)} icon={<Send className="size-3.5" />}>
              Submit test
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {questions.map((item, itemIndex) => {
              const answered = answers[item.id] !== undefined && answers[item.id] !== null
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setIndex(itemIndex)}
                  aria-label={`Question ${itemIndex + 1}${answered ? ', answered' : ', unanswered'}${flagged.has(item.id) ? ', flagged' : ''}`}
                  aria-current={itemIndex === index}
                  className={cn(
                    'relative grid size-9 place-items-center rounded-lg text-[13px] font-semibold tabular-nums transition-colors',
                    answered ? 'bg-brand-soft text-brand-ink' : 'bg-surface-2 text-ink-3',
                    itemIndex === index && 'ring-2 ring-brand ring-offset-2 ring-offset-surface',
                  )}
                >
                  {itemIndex + 1}
                  {flagged.has(item.id) && <span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-warn ring-2 ring-surface" />}
                </button>
              )
            })}
          </div>
        </Card>
      )}

      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={() => submit.mutate()}
        loading={submit.isPending}
        destructive={false}
        confirmLabel="Submit test"
        title="Submit your test?"
        description={
          answeredCount < questions.length
            ? `You have answered ${answeredCount} of ${questions.length} questions. The ${questions.length - answeredCount} unanswered will be marked wrong.`
            : 'You have answered every question. Once submitted you will see your score and the explanations.'
        }
      />
    </div>
  )
}

export default function QuizRunner() {
  const { quizId = '' } = useParams()
  const { data, isPending, isError, error, refetch } = useQuery({ queryKey: ['quiz', quizId], queryFn: () => studyApi.quiz(quizId), staleTime: Infinity })

  if (isPending) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Skeleton className="h-8 w-1/2" />
        <Skeleton className="h-96" />
      </div>
    )
  }
  if (isError) return <ErrorState message={errorMessage(error, 'This quiz could not be loaded.')} onRetry={() => void refetch()} />
  // Remount on quiz change so no answers leak from one quiz into another.
  return <Runner key={data.id} quiz={data} />
}

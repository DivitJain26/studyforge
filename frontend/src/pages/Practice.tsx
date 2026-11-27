import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Clock, History, ListChecks, Play, Sparkles, Timer, Trash2 } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { DemoModeBanner, DemoTag } from '@/components/AiNotice'
import { DocumentPicker } from '@/components/DocumentPicker'
import { Generating } from '@/components/Generating'
import { ScoreText } from '@/components/ScoreText'
import { Button, ButtonLink, IconButton } from '@/components/ui/Button'
import { ConfirmDialog, Modal } from '@/components/ui/Modal'
import { Badge, Card, CardHeader, EmptyState, ErrorState, Field, Input, PageHeader, Segmented, Skeleton, Slider } from '@/components/ui/primitives'
import { studyApi, type QuizRequest } from '@/lib/api'
import { errorMessage } from '@/lib/http'
import { useCelebrate } from '@/lib/rewards'
import type { QuizMode, QuizSummary } from '@/lib/types'
import { cn, formatDuration, plural, timeAgo } from '@/lib/utils'

const defaultTimeLimit = (count: number) => Math.ceil(count * 1.25)

/** Rendered only while open, so every opening starts from the presets in the URL. */
function NewQuizModal({ onClose, presetDocs, presetTopic }: { onClose: () => void; presetDocs: string[]; presetTopic: string }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const celebrate = useCelebrate()
  const [form, setForm] = useState<QuizRequest>({ document_ids: presetDocs, count: 10, difficulty: 'mixed', mode: 'practice', topic: presetTopic, title: '', time_limit_minutes: null })
  const set = <K extends keyof QuizRequest>(key: K, value: QuizRequest[K]) => setForm((current) => ({ ...current, [key]: value }))

  const generate = useMutation({
    mutationFn: () => studyApi.generateQuiz({ ...form, topic: form.topic.trim(), title: form.title.trim() }),
    onSuccess: (quiz) => {
      queryClient.setQueryData(['quiz', quiz.id], quiz)
      void queryClient.invalidateQueries({ queryKey: ['quizzes'] })
      celebrate(quiz.rewards, { label: `${plural(quiz.question_count, 'question')} ready` })
      if (quiz.question_count < form.count) toast.info(`Only ${quiz.question_count} good questions could be written from this material.`)
      navigate(`/practice/${quiz.id}`)
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const timeLimit = form.time_limit_minutes ?? defaultTimeLimit(form.count)

  return (
    <Modal
      open
      onClose={onClose}
      busy={generate.isPending}
      title="New question set"
      description="Multiple-choice questions written from the documents you choose."
      footer={
        !generate.isPending && (
          <>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={() => generate.mutate()} disabled={form.document_ids.length === 0} icon={<Sparkles className="size-4" />}>
              Generate {form.count} questions
            </Button>
          </>
        )
      }
    >
      {generate.isPending ? (
        <Generating steps={['Reading your documents…', 'Picking the ideas worth testing…', 'Writing questions and plausible wrong answers…', 'Checking the answer key and explanations…']} />
      ) : (
        <div className="space-y-5">
          <div className="grid gap-2.5 sm:grid-cols-2">
            {(
              [
                { value: 'practice', icon: ListChecks, title: 'Practice quiz', text: 'Instant feedback and an explanation after every question.' },
                { value: 'test', icon: Timer, title: 'Timed practice test', text: 'Exam conditions: a countdown, answers revealed at the end. Earns 25% more XP.' },
              ] as const
            ).map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={form.mode === option.value}
                onClick={() => set('mode', option.value)}
                className={cn('rounded-xl border p-4 text-left transition-colors', form.mode === option.value ? 'border-brand bg-brand-soft' : 'border-line hover:border-line-strong')}
              >
                <option.icon className={cn('size-5', form.mode === option.value ? 'text-brand' : 'text-ink-3')} strokeWidth={1.9} />
                <p className="mt-2.5 text-sm font-semibold text-ink">{option.title}</p>
                <p className="mt-0.5 text-[13px] leading-snug text-ink-2">{option.text}</p>
              </button>
            ))}
          </div>

          <div>
            <p className="mb-1.5 text-[13px] font-medium text-ink">Source documents</p>
            <DocumentPicker value={form.document_ids} onChange={(ids) => set('document_ids', ids)} />
          </div>

          <Field label="Number of questions">{(id) => <Slider id={id} min={3} max={40} value={form.count} onChange={(value) => set('count', value)} />}</Field>

          <div>
            <p className="mb-1.5 text-[13px] font-medium text-ink">Difficulty</p>
            <Segmented
              className="w-full"
              label="Difficulty"
              value={form.difficulty}
              onChange={(value) => set('difficulty', value)}
              options={[
                { value: 'mixed', label: 'Mixed' },
                { value: 'easy', label: 'Easy' },
                { value: 'medium', label: 'Medium' },
                { value: 'hard', label: 'Hard' },
              ]}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Focus topic (optional)">
              {(id) => <Input id={id} value={form.topic} onChange={(event) => set('topic', event.target.value)} placeholder="e.g. Enzyme inhibition" maxLength={120} />}
            </Field>
            {form.mode === 'test' ? (
              <Field label="Time limit (minutes)">
                {(id) => (
                  <Input
                    id={id}
                    type="number"
                    min={1}
                    max={240}
                    value={timeLimit}
                    onChange={(event) => set('time_limit_minutes', Math.min(240, Math.max(1, Number(event.target.value) || 1)))}
                  />
                )}
              </Field>
            ) : (
              <Field label="Title (optional)">{(id) => <Input id={id} value={form.title} onChange={(event) => set('title', event.target.value)} placeholder="Named automatically" maxLength={120} />}</Field>
            )}
          </div>
        </div>
      )}
    </Modal>
  )
}

function QuizCard({ quiz, onDelete }: { quiz: QuizSummary; onDelete: () => void }) {
  return (
    <Card className="flex flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={quiz.mode === 'test' ? 'streak' : 'brand'}>
              {quiz.mode === 'test' ? <Timer className="size-3" /> : <ListChecks className="size-3" />}
              {quiz.mode === 'test' ? 'Timed test' : 'Practice'}
            </Badge>
            <Badge>{quiz.subject}</Badge>
            <DemoTag demo={quiz.demo} />
          </div>
          <h3 className="mt-2.5 line-clamp-2 text-[15px] font-semibold leading-snug text-ink">{quiz.title}</h3>
        </div>
        <IconButton label="Delete quiz" size="sm" onClick={onDelete} className="-mr-1.5 -mt-1">
          <Trash2 className="size-4" />
        </IconButton>
      </div>
      <p className="mt-1.5 text-[13px] text-ink-3">
        {plural(quiz.question_count, 'question')}
        {quiz.time_limit_minutes ? ` · ${quiz.time_limit_minutes} min` : ''} · <span className="capitalize">{quiz.difficulty}</span> · {timeAgo(quiz.created_at)}
      </p>
      <CoverageNoteCompact truncated={Boolean(quiz.coverage?.truncated)} />
      <div className="mt-4 flex items-end justify-between gap-3 border-t border-line pt-4">
        <div className="flex gap-6">
          <div>
            <p className="text-xs text-ink-3">Best</p>
            <ScoreText score={quiz.best_score} className="text-lg" />
          </div>
          <div>
            <p className="text-xs text-ink-3">Last</p>
            <ScoreText score={quiz.last_score} className="text-lg" />
          </div>
          <div>
            <p className="text-xs text-ink-3">Attempts</p>
            <p className="text-lg font-semibold tabular-nums text-ink">{quiz.attempts_count}</p>
          </div>
        </div>
        <ButtonLink to={`/practice/${quiz.id}`} size="sm" variant={quiz.attempts_count ? 'secondary' : 'primary'} icon={<Play className="size-3.5" />}>
          {quiz.attempts_count ? 'Retake' : 'Start'}
        </ButtonLink>
      </div>
    </Card>
  )
}

function CoverageNoteCompact({ truncated }: { truncated: boolean }) {
  if (!truncated) return null
  return <p className="mt-2 text-xs text-warn-ink">Built from part of the selected documents (they were too long to use in full).</p>
}

export default function Practice() {
  const queryClient = useQueryClient()
  const [params, setParams] = useSearchParams()
  const [filter, setFilter] = useState<QuizMode | 'all'>('all')
  const [deleting, setDeleting] = useState<QuizSummary | null>(null)
  const creating = params.get('new') === '1'

  const quizzes = useQuery({ queryKey: ['quizzes'], queryFn: studyApi.quizzes })
  const attempts = useQuery({ queryKey: ['attempts'], queryFn: () => studyApi.attempts(12) })

  const setCreating = (open: boolean) => {
    const next = new URLSearchParams(params)
    if (open) next.set('new', '1')
    else for (const key of ['new', 'docs', 'topic']) next.delete(key)
    setParams(next, { replace: true })
  }

  const remove = useMutation({
    mutationFn: (id: string) => studyApi.deleteQuiz(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['quizzes'] })
      setDeleting(null)
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const visible = (quizzes.data ?? []).filter((quiz) => filter === 'all' || quiz.mode === filter)

  return (
    <div>
      <PageHeader
        title="Practice"
        description="MCQ practice sets and timed tests generated from your documents."
        actions={
          <Button onClick={() => setCreating(true)} icon={<Sparkles className="size-4" />}>
            New question set
          </Button>
        }
      />
      <DemoModeBanner />

      {quizzes.isPending ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[0, 1, 2, 3].map((index) => (
            <Skeleton key={index} className="h-48" />
          ))}
        </div>
      ) : quizzes.isError ? (
        <ErrorState message={errorMessage(quizzes.error)} onRetry={() => void quizzes.refetch()} />
      ) : quizzes.data.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ListChecks className="size-5" />}
            title="No question sets yet"
            description="Generate multiple-choice questions from your documents. Practise with instant feedback, or sit a timed test."
            action={
              <Button onClick={() => setCreating(true)} icon={<Sparkles className="size-4" />}>
                Generate your first quiz
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div>
            <Segmented
              className="mb-4"
              label="Filter by mode"
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: `All (${quizzes.data.length})` },
                { value: 'practice', label: 'Practice' },
                { value: 'test', label: 'Timed tests' },
              ]}
            />
            {visible.length === 0 ? (
              <Card>
                <EmptyState icon={<ListChecks className="size-5" />} title="Nothing here yet" description="No question sets of this kind. Create one with the button above." />
              </Card>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {visible.map((quiz) => (
                  <QuizCard key={quiz.id} quiz={quiz} onDelete={() => setDeleting(quiz)} />
                ))}
              </div>
            )}
          </div>

          <Card className="p-5">
            <CardHeader title="Recent attempts" />
            {attempts.isPending ? (
              <Skeleton className="mt-4 h-40" />
            ) : !attempts.data?.length ? (
              <EmptyState className="py-8" icon={<History className="size-5" />} title="No attempts yet" description="Finish a quiz and your results appear here." />
            ) : (
              <ul className="mt-3 divide-y divide-line">
                {attempts.data.map((attempt) => (
                  <li key={attempt.id}>
                    <Link to={`/practice/attempts/${attempt.id}`} className="group flex items-center gap-3 py-3">
                      <ScoreText score={attempt.score} className="w-12 shrink-0 text-base" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-medium text-ink group-hover:text-brand">{attempt.quiz_title}</p>
                        <p className="flex items-center gap-1.5 text-xs text-ink-3">
                          {attempt.correct}/{attempt.total} · <Clock className="size-3" /> {formatDuration(attempt.duration_seconds)} · {timeAgo(attempt.created_at)}
                        </p>
                      </div>
                      <ArrowRight className="size-4 shrink-0 text-ink-3 transition-transform group-hover:translate-x-0.5" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {creating && (
        <NewQuizModal onClose={() => setCreating(false)} presetDocs={(params.get('docs') ?? '').split(',').filter(Boolean)} presetTopic={params.get('topic') ?? ''} />
      )}
      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
        loading={remove.isPending}
        title="Delete this question set?"
        description={`“${deleting?.title}” will be removed. Your past attempts and the analytics built from them are kept.`}
      />
    </div>
  )
}


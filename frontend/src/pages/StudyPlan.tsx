import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, BookOpen, CalendarDays, Check, Clock, Layers, Lightbulb, ListChecks, RotateCcw, Sparkles, Timer, Trash2, type LucideIcon } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { DemoModeBanner, DemoTag } from '@/components/AiNotice'
import { DocumentPicker } from '@/components/DocumentPicker'
import { Generating } from '@/components/Generating'
import { Button, IconButton } from '@/components/ui/Button'
import { ConfirmDialog, Modal } from '@/components/ui/Modal'
import { Badge, Card, EmptyState, ErrorState, Field, Input, PageHeader, ProgressBar, Select, Skeleton, Slider } from '@/components/ui/primitives'
import { aiApi, type PlanRequest } from '@/lib/api'
import { errorMessage } from '@/lib/http'
import { useCelebrate } from '@/lib/rewards'
import type { PlanDay, PlanTask, StudyPlan as Plan, TaskType } from '@/lib/types'
import { cn, formatDay, formatMinutes, parseDay, relativeDay, todayIso } from '@/lib/utils'

const TASK_META: Record<TaskType, { icon: LucideIcon; label: string; link: (topic: string) => { to: string; label: string } }> = {
  read: { icon: BookOpen, label: 'Study', link: (topic) => ({ to: `/study?tab=explain&topic=${encodeURIComponent(topic)}`, label: 'Explain' }) },
  practice: { icon: ListChecks, label: 'Practice', link: (topic) => ({ to: `/practice?new=1&topic=${encodeURIComponent(topic)}`, label: 'Quiz' }) },
  flashcards: { icon: Layers, label: 'Flashcards', link: () => ({ to: '/flashcards', label: 'Review' }) },
  review: { icon: RotateCcw, label: 'Review', link: (topic) => ({ to: `/practice?new=1&topic=${encodeURIComponent(topic)}`, label: 'Quiz' }) },
  test: { icon: Timer, label: 'Test', link: () => ({ to: '/practice?new=1', label: 'New test' }) },
}

/** Rendered only while open, so the form (and its start date) is fresh each time. */
function NewPlanModal({ onClose, onCreated }: { onClose: () => void; onCreated: (plan: Plan) => void }) {
  const queryClient = useQueryClient()
  const celebrate = useCelebrate()
  const [form, setForm] = useState<PlanRequest>({ goal: '', days: 7, minutes_per_day: 60, start_date: todayIso(), exam_date: null, focus: '', document_ids: [] })
  const set = <K extends keyof PlanRequest>(key: K, value: PlanRequest[K]) => setForm((current) => ({ ...current, [key]: value }))

  const create = useMutation({
    mutationFn: () => aiApi.createPlan({ ...form, goal: form.goal.trim(), focus: form.focus.trim() }),
    onSuccess: (plan) => {
      queryClient.setQueryData(['plan', plan.id], plan)
      void queryClient.invalidateQueries({ queryKey: ['plans'] })
      celebrate(plan.rewards, { label: 'Study plan created' })
      onCreated(plan)
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const onExamDate = (value: string) => {
    set('exam_date', value || null)
    if (value) {
      // Suggest a plan that runs up to the day before the exam (capped at 30 days).
      const daysUntil = Math.round((parseDay(value).getTime() - parseDay(todayIso()).getTime()) / 86_400_000)
      if (daysUntil >= 3) set('days', Math.min(30, daysUntil))
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      busy={create.isPending}
      title="New study plan"
      description="A day-by-day schedule built around your goal, your time and your weak topics."
      footer={
        !create.isPending && (
          <>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={() => create.mutate()} disabled={form.goal.trim().length < 3} icon={<Sparkles className="size-4" />}>
              Create {form.days}-day plan
            </Button>
          </>
        )
      }
    >
      {create.isPending ? (
        <Generating steps={['Looking at your performance so far…', 'Mapping out the topics…', 'Scheduling study, practice and review…', 'Saving room for a final rehearsal…']} />
      ) : (
        <div className="space-y-5">
          <Field label="What are you working towards?">
            {(id) => <Input id={id} value={form.goal} onChange={(event) => set('goal', event.target.value)} placeholder="e.g. Score 80%+ in the Biology final" maxLength={300} autoFocus />}
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Exam date (optional)">{(id) => <Input id={id} type="date" min={todayIso()} value={form.exam_date ?? ''} onChange={(event) => onExamDate(event.target.value)} />}</Field>
            <Field label="Focus topics (optional)">{(id) => <Input id={id} value={form.focus} onChange={(event) => set('focus', event.target.value)} placeholder="e.g. Genetics, enzymes" maxLength={300} />}</Field>
          </div>
          <Field label="Plan length">{(id) => <Slider id={id} min={3} max={30} value={form.days} onChange={(value) => set('days', value)} suffix=" days" />}</Field>
          <Field label="Time per day">{(id) => <Slider id={id} min={15} max={240} step={15} value={form.minutes_per_day} onChange={(value) => set('minutes_per_day', value)} suffix=" min" />}</Field>
          <div>
            <p className="mb-1.5 text-[13px] font-medium text-ink">Material to build the plan around (optional)</p>
            <DocumentPicker value={form.document_ids} onChange={(ids) => set('document_ids', ids)} optionalHint="None selected - the plan will follow your goal and focus topics" />
          </div>
        </div>
      )}
    </Modal>
  )
}

function TaskRow({ task, onToggle, busy }: { task: PlanTask; onToggle: () => void; busy: boolean }) {
  const meta = TASK_META[task.type]
  const link = meta.link(task.topic || task.title)
  return (
    <li className="flex items-start gap-3 py-3">
      <button
        type="button"
        role="checkbox"
        aria-checked={task.done}
        aria-label={`Mark “${task.title}” as ${task.done ? 'not done' : 'done'}`}
        disabled={busy}
        onClick={onToggle}
        className={cn(
          'mt-0.5 grid size-5 shrink-0 place-items-center rounded-md border transition-colors disabled:opacity-60',
          task.done ? 'border-good bg-good text-white' : 'border-line-strong bg-surface hover:border-brand',
        )}
      >
        {task.done && <Check className="size-3.5" strokeWidth={3} />}
      </button>
      <div className="min-w-0 flex-1">
        <p className={cn('text-sm font-medium leading-snug', task.done ? 'text-ink-3 line-through' : 'text-ink')}>{task.title}</p>
        {task.description && !task.done && <p className="mt-0.5 text-[13px] leading-snug text-ink-2">{task.description}</p>}
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-ink-3">
          <span className="flex items-center gap-1">
            <meta.icon className="size-3.5" /> {meta.label}
          </span>
          <span className="flex items-center gap-1">
            <Clock className="size-3.5" /> {formatMinutes(task.duration_minutes)}
          </span>
          {task.topic && <span className="truncate">{task.topic}</span>}
        </p>
      </div>
      {!task.done && (
        <Link to={link.to} className="mt-0.5 inline-flex shrink-0 items-center gap-1 text-[13px] font-medium text-brand hover:underline">
          {link.label} <ArrowRight className="size-3.5" />
        </Link>
      )}
    </li>
  )
}

function DayCard({ day, today, onToggle, busyTask }: { day: PlanDay; today: string; onToggle: (task: PlanTask) => void; busyTask: string | null }) {
  const isToday = day.date === today
  const done = day.tasks.every((task) => task.done)
  const missed = day.date < today && !done
  const ref = useRef<HTMLLIElement>(null)

  useEffect(() => {
    if (isToday) ref.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    // Scroll to today once, when the plan is first shown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <li ref={ref} className="relative pl-9">
      <span
        className={cn(
          'absolute left-0 top-4 grid size-6 place-items-center rounded-full text-[11px] font-semibold',
          done ? 'bg-good text-white' : isToday ? 'bg-brand-solid text-white' : 'bg-surface-2 text-ink-3 ring-1 ring-line',
        )}
      >
        {done ? <Check className="size-3.5" strokeWidth={3} /> : day.day}
      </span>
      <Card className={cn('px-5 pb-2 pt-4', isToday && 'border-brand ring-1 ring-brand')}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs text-ink-3">
              Day {day.day} · {formatDay(day.date, { weekday: 'long', month: 'short', day: 'numeric' })}
            </p>
            <h3 className="mt-0.5 text-[15px] font-semibold text-ink">{day.focus}</h3>
          </div>
          <div className="flex items-center gap-2">
            {isToday && <Badge tone="brand">Today</Badge>}
            {missed && <Badge tone="warn">Unfinished</Badge>}
            <span className="text-xs tabular-nums text-ink-3">{formatMinutes(day.tasks.reduce((sum, task) => sum + task.duration_minutes, 0))}</span>
          </div>
        </div>
        <ul className="mt-1 divide-y divide-line">
          {day.tasks.map((task) => (
            <TaskRow key={task.id} task={task} onToggle={() => onToggle(task)} busy={busyTask === task.id} />
          ))}
        </ul>
      </Card>
    </li>
  )
}

function PlanView({ planId, onDeleted }: { planId: string; onDeleted: () => void }) {
  const queryClient = useQueryClient()
  const celebrate = useCelebrate()
  const [deleting, setDeleting] = useState(false)
  const { data: plan, isPending, isError, error, refetch } = useQuery({ queryKey: ['plan', planId], queryFn: () => aiApi.plan(planId) })

  const toggle = useMutation({
    mutationFn: (task: PlanTask) => aiApi.toggleTask(planId, task.id, !task.done),
    onSuccess: (updated, task) => {
      queryClient.setQueryData(['plan', planId], updated)
      void queryClient.invalidateQueries({ queryKey: ['plans'] })
      celebrate(updated.rewards, { label: `Completed “${task.title}”` })
    },
    onError: (failure) => toast.error(errorMessage(failure)),
  })
  const remove = useMutation({
    mutationFn: () => aiApi.deletePlan(planId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['plans'] })
      setDeleting(false)
      onDeleted()
    },
    onError: (failure) => toast.error(errorMessage(failure)),
  })

  if (isPending) return <Skeleton className="h-96" />
  if (isError) return <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} />

  const today = todayIso()
  const progress = plan.tasks_total ? Math.round((100 * plan.tasks_done) / plan.tasks_total) : 0

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <ol className="relative space-y-3 before:absolute before:bottom-6 before:left-3 before:top-6 before:w-px before:bg-line">
        {plan.days.map((day) => (
          <DayCard key={day.day} day={day} today={today} onToggle={(task) => toggle.mutate(task)} busyTask={toggle.isPending ? (toggle.variables?.id ?? null) : null} />
        ))}
      </ol>

      <div className="space-y-4 lg:sticky lg:top-24">
        <Card className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <DemoTag demo={plan.demo} />
              <h2 className="text-base font-semibold leading-snug text-ink">{plan.title}</h2>
            </div>
            <IconButton label="Delete plan" size="sm" onClick={() => setDeleting(true)} className="-mr-1.5 -mt-1">
              <Trash2 className="size-4" />
            </IconButton>
          </div>
          <p className="mt-1 text-[13px] text-ink-2">{plan.goal}</p>
          <div className="mt-4">
            <div className="mb-1.5 flex justify-between text-[13px]">
              <span className="font-medium text-ink">{progress}% complete</span>
              <span className="tabular-nums text-ink-3">
                {plan.tasks_done}/{plan.tasks_total} tasks
              </span>
            </div>
            <ProgressBar value={progress} tone={progress === 100 ? 'good' : 'brand'} label="Plan progress" />
          </div>
          <dl className="mt-4 space-y-2 border-t border-line pt-4 text-[13px]">
            <div className="flex justify-between gap-3">
              <dt className="text-ink-3">Runs</dt>
              <dd className="text-ink">
                {formatDay(plan.start_date)} – {plan.end_date ? formatDay(plan.end_date) : ''}
              </dd>
            </div>
            {plan.exam_date && (
              <div className="flex justify-between gap-3">
                <dt className="text-ink-3">Exam</dt>
                <dd className="text-ink">
                  {formatDay(plan.exam_date)} <span className="text-ink-3">({relativeDay(plan.exam_date)})</span>
                </dd>
              </div>
            )}
            <div className="flex justify-between gap-3">
              <dt className="text-ink-3">Daily time</dt>
              <dd className="text-ink">{formatMinutes(plan.minutes_per_day)}</dd>
            </div>
          </dl>
          {plan.overview && <p className="mt-4 border-t border-line pt-4 text-[13px] leading-relaxed text-ink-2">{plan.overview}</p>}
        </Card>

        {plan.tips.length > 0 && (
          <Card className="p-5">
            <h3 className="text-[13px] font-semibold text-ink">Coach&apos;s tips</h3>
            <ul className="mt-3 space-y-2.5">
              {plan.tips.map((tip, index) => (
                <li key={index} className="flex gap-2.5 text-[13px] leading-relaxed text-ink-2">
                  <Lightbulb className="mt-0.5 size-4 shrink-0 text-warn" />
                  {tip}
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>

      <ConfirmDialog
        open={deleting}
        onClose={() => setDeleting(false)}
        onConfirm={() => remove.mutate()}
        loading={remove.isPending}
        title="Delete this study plan?"
        description="The schedule and its ticked-off tasks will be removed. XP already earned is kept."
      />
    </div>
  )
}

export default function StudyPlan() {
  const [params, setParams] = useSearchParams()
  const plans = useQuery({ queryKey: ['plans'], queryFn: aiApi.plans })
  const creating = params.get('new') === '1'
  const selected = params.get('plan') ?? plans.data?.[0]?.id ?? null

  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) next.delete(key)
      else next.set(key, value)
    }
    setParams(next, { replace: true })
  }

  return (
    <div>
      <PageHeader
        title="Study Plan"
        description="Your personalised schedule. Tick tasks off as you go - each one earns XP and counts toward your streak."
        actions={
          <>
            {plans.data && plans.data.length > 1 && (
              <div className="w-56">
                <Select value={selected ?? ''} onChange={(event) => update({ plan: event.target.value })} aria-label="Choose a plan">
                  {plans.data.map((plan) => (
                    <option key={plan.id} value={plan.id}>
                      {plan.title}
                    </option>
                  ))}
                </Select>
              </div>
            )}
            <Button onClick={() => update({ new: '1' })} icon={<Sparkles className="size-4" />}>
              New plan
            </Button>
          </>
        }
      />
      <DemoModeBanner />

      {plans.isPending ? (
        <Skeleton className="h-96" />
      ) : plans.isError ? (
        <ErrorState message={errorMessage(plans.error)} onRetry={() => void plans.refetch()} />
      ) : !selected ? (
        <Card>
          <EmptyState
            icon={<CalendarDays className="size-5" />}
            title="No study plan yet"
            description="Tell the planner your goal, exam date and how much time you have each day. It builds the schedule and gives your weak topics extra room."
            action={
              <Button onClick={() => update({ new: '1' })} icon={<Sparkles className="size-4" />}>
                Create a study plan
              </Button>
            }
          />
        </Card>
      ) : (
        <PlanView key={selected} planId={selected} onDeleted={() => update({ plan: null })} />
      )}

      {creating && <NewPlanModal onClose={() => update({ new: null })} onCreated={(plan) => update({ new: null, plan: plan.id })} />}
    </div>
  )
}

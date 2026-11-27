import { useState, type FormEvent, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, BookOpenText, Check, FileText, Layers, Lightbulb, ListChecks, Sparkles, Trash2 } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { CoverageNote, DemoModeBanner, DemoTag } from '@/components/AiNotice'
import { DocumentPicker } from '@/components/DocumentPicker'
import { Generating } from '@/components/Generating'
import { Markdown } from '@/components/Markdown'
import { Button, ButtonLink, IconButton } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/Modal'
import { Badge, Card, EmptyState, Field, Input, PageHeader, Segmented, Skeleton } from '@/components/ui/primitives'
import { aiApi } from '@/lib/api'
import { errorMessage } from '@/lib/http'
import { useCelebrate } from '@/lib/rewards'
import type { Explanation, Summary } from '@/lib/types'
import { cn, timeAgo } from '@/lib/utils'

type Tab = 'summaries' | 'explain'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-ink-3">{title}</h3>
      {children}
    </section>
  )
}

function HistoryList<T extends { id: string; created_at: string; demo?: boolean }>({
  items,
  selected,
  onSelect,
  title,
  subtitle,
  loading,
}: {
  items: T[] | undefined
  selected: string | null
  onSelect: (id: string) => void
  title: (item: T) => string
  subtitle: (item: T) => string
  loading: boolean
}) {
  if (loading) return <Skeleton className="h-32" />
  if (!items?.length) return null
  return (
    <Card className="p-2">
      <p className="px-3 pb-1.5 pt-2 text-[11px] font-semibold uppercase tracking-wider text-ink-3">History</p>
      <ul className="max-h-80 overflow-y-auto">
        {items.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              onClick={() => onSelect(item.id)}
              className={cn('w-full rounded-lg px-3 py-2 text-left transition-colors', item.id === selected ? 'bg-brand-soft' : 'hover:bg-surface-2')}
            >
              <p className="truncate text-sm font-medium text-ink">{title(item)}</p>
              <p className="truncate text-xs text-ink-3">
                {subtitle(item)} · {timeAgo(item.created_at)}
              </p>
            </button>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function SummaryView({ summary, onDelete }: { summary: Summary; onDelete: () => void }) {
  const docs = summary.document_ids.join(',')
  return (
    <article className="p-6 sm:p-8">
      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="brand" className="capitalize">
              {summary.length} summary
            </Badge>
            <DemoTag demo={summary.demo} />
          </div>
          <h2 className="mt-2.5 text-xl font-semibold tracking-tight text-ink">{summary.title}</h2>
          <p className="mt-1 text-[13px] text-ink-3">
            From {summary.document_titles.join(', ')} · {timeAgo(summary.created_at)}
          </p>
        </div>
        <IconButton label="Delete summary" onClick={onDelete}>
          <Trash2 className="size-4" />
        </IconButton>
      </header>

      <div className="mt-6 space-y-8">
        <CoverageNote coverage={summary.coverage} />
        <p className="text-[15px] leading-relaxed text-ink">{summary.overview}</p>

        {summary.key_points.length > 0 && (
          <Section title="Key points">
            <ul className="space-y-2.5">
              {summary.key_points.map((point, index) => (
                <li key={index} className="flex gap-3 text-[15px] leading-relaxed text-ink">
                  <span className="mt-1 grid size-5 shrink-0 place-items-center rounded-full bg-brand-soft text-brand">
                    <Check className="size-3" strokeWidth={3} />
                  </span>
                  {point}
                </li>
              ))}
            </ul>
          </Section>
        )}

        {summary.sections.map((section, index) => (
          <section key={index}>
            <h3 className="mb-2 text-base font-semibold text-ink">{section.heading}</h3>
            <Markdown>{section.content}</Markdown>
          </section>
        ))}

        {summary.key_terms.length > 0 && (
          <Section title="Key terms">
            <dl className="grid gap-3 sm:grid-cols-2">
              {summary.key_terms.map((term) => (
                <div key={term.term} className="rounded-xl border border-line p-3.5">
                  <dt className="text-sm font-semibold text-ink">{term.term}</dt>
                  <dd className="mt-1 text-[13px] leading-relaxed text-ink-2">{term.definition}</dd>
                </div>
              ))}
            </dl>
          </Section>
        )}

        {summary.exam_tips.length > 0 && (
          <Section title="Exam tips">
            <ul className="space-y-2 rounded-xl bg-warn-soft p-4">
              {summary.exam_tips.map((tip, index) => (
                <li key={index} className="flex gap-2.5 text-sm leading-relaxed text-ink">
                  <Lightbulb className="mt-0.5 size-4 shrink-0 text-warn" />
                  {tip}
                </li>
              ))}
            </ul>
          </Section>
        )}

        <footer className="flex flex-wrap gap-2 border-t border-line pt-6">
          <ButtonLink to={`/practice?new=1&docs=${docs}`} variant="soft" icon={<ListChecks className="size-4" />}>
            Quiz me on this
          </ButtonLink>
          <ButtonLink to={`/flashcards?new=1&docs=${docs}`} variant="soft" icon={<Layers className="size-4" />}>
            Make flashcards
          </ButtonLink>
        </footer>
      </div>
    </article>
  )
}

function ExplanationView({ explanation, onDelete, onTopic }: { explanation: Explanation; onDelete: () => void; onTopic: (topic: string) => void }) {
  return (
    <article className="p-6 sm:p-8">
      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="brand" className="capitalize">
              {explanation.level} explanation
            </Badge>
            <DemoTag demo={explanation.demo} />
          </div>
          <h2 className="mt-2.5 text-xl font-semibold tracking-tight text-ink">{explanation.topic}</h2>
          <p className="mt-1 text-[13px] text-ink-3">
            {explanation.document_titles.length ? `Based on ${explanation.document_titles.join(', ')}` : 'From general knowledge'} · {timeAgo(explanation.created_at)}
          </p>
        </div>
        <IconButton label="Delete explanation" onClick={onDelete}>
          <Trash2 className="size-4" />
        </IconButton>
      </header>

      <div className="mt-6 space-y-8">
        <CoverageNote coverage={explanation.coverage} />
        {explanation.summary && <p className="border-l-2 border-brand pl-4 text-[15px] font-medium leading-relaxed text-ink">{explanation.summary}</p>}
        <Markdown>{explanation.explanation}</Markdown>

        {explanation.analogy && (
          <div className="rounded-xl bg-brand-soft p-4">
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-brand-ink">Think of it like this</p>
            <p className="text-sm leading-relaxed text-ink">{explanation.analogy}</p>
          </div>
        )}

        {explanation.key_points.length > 0 && (
          <Section title="Remember">
            <ul className="space-y-2.5">
              {explanation.key_points.map((point, index) => (
                <li key={index} className="flex gap-3 text-[15px] leading-relaxed text-ink">
                  <span className="mt-1 grid size-5 shrink-0 place-items-center rounded-full bg-brand-soft text-brand">
                    <Check className="size-3" strokeWidth={3} />
                  </span>
                  {point}
                </li>
              ))}
            </ul>
          </Section>
        )}

        {explanation.example && (
          <Section title="Worked example">
            <div className="rounded-xl border border-line p-4">
              <Markdown>{explanation.example}</Markdown>
            </div>
          </Section>
        )}

        {explanation.common_mistakes.length > 0 && (
          <Section title="Common mistakes">
            <ul className="space-y-2">
              {explanation.common_mistakes.map((mistake, index) => (
                <li key={index} className="flex gap-2.5 text-sm leading-relaxed text-ink">
                  <AlertCircle className="mt-0.5 size-4 shrink-0 text-bad" />
                  {mistake}
                </li>
              ))}
            </ul>
          </Section>
        )}

        {explanation.check_questions.length > 0 && (
          <Section title="Check yourself">
            <div className="space-y-2">
              {explanation.check_questions.map((item, index) => (
                <details key={index} className="group rounded-xl border border-line px-4 py-3">
                  <summary className="flex list-none items-center justify-between gap-3 text-sm font-medium text-ink [&::-webkit-details-marker]:hidden">
                    {item.question}
                    <span className="shrink-0 text-[13px] font-medium text-brand group-open:hidden">Show answer</span>
                  </summary>
                  <p className="mt-2 text-sm leading-relaxed text-ink-2">{item.answer}</p>
                </details>
              ))}
            </div>
          </Section>
        )}

        {explanation.related_topics.length > 0 && (
          <Section title="Explore next">
            <div className="flex flex-wrap gap-2">
              {explanation.related_topics.map((topic) => (
                <button key={topic} type="button" onClick={() => onTopic(topic)} className="rounded-full border border-line px-3 py-1.5 text-[13px] text-ink-2 transition-colors hover:border-line-strong hover:text-ink">
                  {topic}
                </button>
              ))}
            </div>
          </Section>
        )}

        <footer className="flex flex-wrap gap-2 border-t border-line pt-6">
          <ButtonLink to={`/practice?new=1&topic=${encodeURIComponent(explanation.topic)}`} variant="soft" icon={<ListChecks className="size-4" />}>
            Quiz me on this topic
          </ButtonLink>
        </footer>
      </div>
    </article>
  )
}

function SummariesTab({ presetDocs, selected, onSelect }: { presetDocs: string[]; selected: string | null; onSelect: (id: string | null) => void }) {
  const queryClient = useQueryClient()
  const celebrate = useCelebrate()
  const [docs, setDocs] = useState<string[]>(presetDocs)
  const [length, setLength] = useState<Summary['length']>('standard')
  const [focus, setFocus] = useState('')
  const [deleting, setDeleting] = useState(false)

  const list = useQuery({ queryKey: ['summaries'], queryFn: aiApi.summaries })
  const detail = useQuery({ queryKey: ['summary', selected], queryFn: () => aiApi.summary(selected!), enabled: Boolean(selected) })

  const create = useMutation({
    mutationFn: () => aiApi.createSummary({ document_ids: docs, length, focus: focus.trim() }),
    onSuccess: (summary) => {
      queryClient.setQueryData(['summary', summary.id], summary)
      void queryClient.invalidateQueries({ queryKey: ['summaries'] })
      onSelect(summary.id)
      celebrate(summary.rewards, { label: 'Summary created' })
    },
    onError: (error) => toast.error(errorMessage(error)),
  })
  const remove = useMutation({
    mutationFn: () => aiApi.deleteSummary(selected!),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['summaries'] })
      setDeleting(false)
      onSelect(null)
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    create.mutate()
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
      <div className="space-y-4">
        <Card className="p-5">
          <form onSubmit={submit} className="space-y-4">
            <div>
              <p className="mb-1.5 text-[13px] font-medium text-ink">Documents to summarise</p>
              <DocumentPicker value={docs} onChange={setDocs} />
            </div>
            <div>
              <p className="mb-1.5 text-[13px] font-medium text-ink">Depth</p>
              <Segmented
                className="w-full"
                label="Depth"
                value={length}
                onChange={setLength}
                options={[
                  { value: 'brief', label: 'Brief' },
                  { value: 'standard', label: 'Standard' },
                  { value: 'detailed', label: 'Detailed' },
                ]}
              />
            </div>
            <Field label="Focus (optional)" hint="Narrow the summary to one area.">
              {(id) => <Input id={id} value={focus} onChange={(event) => setFocus(event.target.value)} placeholder="e.g. the light-dependent reactions" maxLength={200} />}
            </Field>
            <Button type="submit" className="w-full" loading={create.isPending} disabled={docs.length === 0} icon={<Sparkles className="size-4" />}>
              Generate summary
            </Button>
          </form>
        </Card>
        <HistoryList items={list.data} loading={list.isPending} selected={selected} onSelect={onSelect} title={(item) => item.title} subtitle={(item) => item.document_titles.join(', ')} />
      </div>

      <Card className="min-h-96">
        {create.isPending ? (
          <Generating steps={['Reading your documents…', 'Finding the main ideas…', 'Writing your revision notes…', 'Adding key terms and exam tips…']} />
        ) : selected && detail.isPending ? (
          <div className="space-y-4 p-8">
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-24" />
            <Skeleton className="h-40" />
          </div>
        ) : selected && detail.data ? (
          <SummaryView summary={detail.data} onDelete={() => setDeleting(true)} />
        ) : (
          <EmptyState
            className="py-24"
            icon={<FileText className="size-5" />}
            title="Turn a document into revision notes"
            description="Pick one or more documents and generate a summary with key points, key terms and exam tips."
          />
        )}
      </Card>

      <ConfirmDialog open={deleting} onClose={() => setDeleting(false)} onConfirm={() => remove.mutate()} loading={remove.isPending} title="Delete this summary?" description="This cannot be undone." />
    </div>
  )
}

function ExplainTab({ presetTopic, presetDocs, selected, onSelect }: { presetTopic: string; presetDocs: string[]; selected: string | null; onSelect: (id: string | null) => void }) {
  const queryClient = useQueryClient()
  const celebrate = useCelebrate()
  const [topic, setTopic] = useState(presetTopic)
  const [level, setLevel] = useState<Explanation['level']>('standard')
  const [docs, setDocs] = useState<string[]>(presetDocs)
  const [deleting, setDeleting] = useState(false)

  const list = useQuery({ queryKey: ['explanations'], queryFn: aiApi.explanations })
  const detail = useQuery({ queryKey: ['explanation', selected], queryFn: () => aiApi.explanation(selected!), enabled: Boolean(selected) })

  const create = useMutation({
    mutationFn: (value: string) => aiApi.createExplanation({ topic: value.trim(), level, document_ids: docs }),
    onSuccess: (explanation) => {
      queryClient.setQueryData(['explanation', explanation.id], explanation)
      void queryClient.invalidateQueries({ queryKey: ['explanations'] })
      onSelect(explanation.id)
      celebrate(explanation.rewards, { label: 'Explanation ready' })
    },
    onError: (error) => toast.error(errorMessage(error)),
  })
  const remove = useMutation({
    mutationFn: () => aiApi.deleteExplanation(selected!),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['explanations'] })
      setDeleting(false)
      onSelect(null)
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    create.mutate(topic)
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
      <div className="space-y-4">
        <Card className="p-5">
          <form onSubmit={submit} className="space-y-4">
            <Field label="What should be explained?">
              {(id) => <Input id={id} value={topic} onChange={(event) => setTopic(event.target.value)} placeholder="e.g. The Calvin cycle" maxLength={200} />}
            </Field>
            <div>
              <p className="mb-1.5 text-[13px] font-medium text-ink">Level</p>
              <Segmented
                className="w-full"
                label="Level"
                value={level}
                onChange={setLevel}
                options={[
                  { value: 'simple', label: 'Simple' },
                  { value: 'standard', label: 'Standard' },
                  { value: 'advanced', label: 'Advanced' },
                ]}
              />
            </div>
            <div>
              <p className="mb-1.5 text-[13px] font-medium text-ink">Ground it in your material (optional)</p>
              <DocumentPicker value={docs} onChange={setDocs} optionalHint="None selected - the explanation will use general knowledge" />
            </div>
            <Button type="submit" className="w-full" loading={create.isPending} disabled={topic.trim().length < 2} icon={<Sparkles className="size-4" />}>
              Explain it
            </Button>
          </form>
        </Card>
        <HistoryList items={list.data} loading={list.isPending} selected={selected} onSelect={onSelect} title={(item) => item.topic} subtitle={(item) => `${item.level[0].toUpperCase()}${item.level.slice(1)}`} />
      </div>

      <Card className="min-h-96">
        {create.isPending ? (
          <Generating steps={['Looking through your material…', 'Working out the clearest way to explain it…', 'Writing the explanation…', 'Adding an example and self-check questions…']} />
        ) : selected && detail.isPending ? (
          <div className="space-y-4 p-8">
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-24" />
            <Skeleton className="h-40" />
          </div>
        ) : selected && detail.data ? (
          <ExplanationView
            explanation={detail.data}
            onDelete={() => setDeleting(true)}
            onTopic={(next) => {
              setTopic(next)
              create.mutate(next)
            }}
          />
        ) : (
          <EmptyState
            className="py-24"
            icon={<BookOpenText className="size-5" />}
            title="Stuck on something?"
            description="Type any topic and get it explained at the level you choose, with an example, common mistakes and questions to test yourself."
          />
        )}
      </Card>

      <ConfirmDialog open={deleting} onClose={() => setDeleting(false)} onConfirm={() => remove.mutate()} loading={remove.isPending} title="Delete this explanation?" description="This cannot be undone." />
    </div>
  )
}

export default function AIStudy() {
  const [params, setParams] = useSearchParams()
  const tab: Tab = params.get('tab') === 'explain' ? 'explain' : 'summaries'
  const presetDocs = (params.get('docs') ?? '').split(',').filter(Boolean)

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
      <PageHeader title="AI Study" description="Summaries and explanations written from your own material." />
      <DemoModeBanner />
      <Segmented
        className="mb-5"
        label="Mode"
        value={tab}
        onChange={(value) => update({ tab: value, id: null })}
        options={[
          { value: 'summaries', label: (<><FileText className="size-3.5" /> Summaries</>) },
          { value: 'explain', label: (<><Lightbulb className="size-3.5" /> Explain a topic</>) },
        ]}
      />
      {tab === 'summaries' ? (
        <SummariesTab presetDocs={presetDocs} selected={params.get('id')} onSelect={(id) => update({ id })} />
      ) : (
        <ExplainTab key={params.get('topic') ?? ''} presetTopic={params.get('topic') ?? ''} presetDocs={presetDocs} selected={params.get('id')} onSelect={(id) => update({ id })} />
      )}
    </div>
  )
}

import { useQuery } from '@tanstack/react-query'
import { Check, FileQuestion, FileText, Presentation, StickyNote } from 'lucide-react'
import { Link } from 'react-router-dom'
import { documentsApi } from '@/lib/api'
import type { Doc, DocKind } from '@/lib/types'
import { cn, plural } from '@/lib/utils'
import { Skeleton } from './ui/primitives'

export const KIND_LABEL: Record<DocKind, string> = {
  notes: 'Notes',
  slides: 'Slides',
  textbook: 'Textbook',
  question_paper: 'Question paper',
  other: 'Other',
}

export function KindIcon({ kind, className }: { kind: DocKind; className?: string }) {
  const Icon = { notes: StickyNote, slides: Presentation, textbook: FileText, question_paper: FileQuestion, other: FileText }[kind]
  return <Icon className={className} />
}

export function useDocuments() {
  return useQuery({ queryKey: ['documents'], queryFn: documentsApi.list })
}

interface Props {
  value: string[]
  onChange: (ids: string[]) => void
  max?: number
  /** Shown when nothing is selected and selection is optional. */
  optionalHint?: string
}

/** Multi-select list of the student's documents that have readable text. */
export function DocumentPicker({ value, onChange, max = 10, optionalHint }: Props) {
  const { data, isPending, isError } = useDocuments()
  if (isPending) return <Skeleton className="h-28" />
  if (isError) return <p className="text-sm text-bad-ink">Could not load your documents.</p>

  const usable = data.filter((doc: Doc) => doc.status === 'ready')
  if (usable.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-line-strong px-4 py-6 text-center text-sm text-ink-2">
        You have no documents with readable text yet.{' '}
        <Link to="/documents?upload=1" className="font-medium text-brand hover:underline">
          Upload study material
        </Link>{' '}
        first.
      </div>
    )
  }

  const toggle = (id: string) => {
    if (value.includes(id)) onChange(value.filter((item) => item !== id))
    else if (value.length < max) onChange([...value, id])
  }

  return (
    <div>
      <ul className="max-h-56 space-y-1 overflow-y-auto rounded-xl border border-line p-1.5">
        {usable.map((doc) => {
          const selected = value.includes(doc.id)
          return (
            <li key={doc.id}>
              <button
                type="button"
                role="checkbox"
                aria-checked={selected}
                onClick={() => toggle(doc.id)}
                className={cn(
                  'flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors',
                  selected ? 'bg-brand-soft' : 'hover:bg-surface-2',
                )}
              >
                <span
                  className={cn(
                    'grid size-4.5 shrink-0 place-items-center rounded-[5px] border transition-colors',
                    selected ? 'border-brand-solid bg-brand-solid text-white' : 'border-line-strong bg-surface',
                  )}
                >
                  {selected && <Check className="size-3" strokeWidth={3} />}
                </span>
                <KindIcon kind={doc.kind} className="size-4 shrink-0 text-ink-3" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-ink">{doc.title}</span>
                  <span className="block truncate text-xs text-ink-3">
                    {doc.subject} · {KIND_LABEL[doc.kind]} · {plural(doc.word_count, 'word')}
                  </span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      <p className="mt-1.5 text-xs text-ink-3">
        {value.length > 0 ? `${value.length} selected` : (optionalHint ?? 'Select at least one document')}
        {value.length >= max && ` (maximum ${max})`}
      </p>
    </div>
  )
}

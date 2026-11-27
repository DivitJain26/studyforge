import { useMemo, useRef, useState, type DragEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, Download, FileText, FolderOpen, Layers, ListChecks, Search, Trash2, Upload, UploadCloud, X } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { KIND_LABEL, KindIcon, useDocuments } from '@/components/DocumentPicker'
import { Button, ButtonLink, IconButton, Spinner } from '@/components/ui/Button'
import { ConfirmDialog, Modal } from '@/components/ui/Modal'
import { Badge, Card, EmptyState, ErrorState, Field, Input, PageHeader, Segmented, Select, Skeleton, Textarea } from '@/components/ui/primitives'
import { documentsApi } from '@/lib/api'
import { errorMessage } from '@/lib/http'
import { useCelebrate } from '@/lib/rewards'
import type { Doc, DocKind } from '@/lib/types'
import { cn, formatBytes, plural, timeAgo } from '@/lib/utils'

const ACCEPT = '.pdf,.pptx,.ppt,.docx,.txt,.md'
const ACCEPTED = /\.(pdf|pptx|ppt|docx|txt|md)$/i
const KINDS = Object.keys(KIND_LABEL) as DocKind[]

function StatusBadge({ doc }: { doc: Doc }) {
  if (doc.status === 'ready') return null
  return (
    <Badge tone={doc.status === 'failed' ? 'bad' : 'warn'}>
      <AlertTriangle className="size-3" />
      {doc.status === 'failed' ? 'Unreadable' : 'No text found'}
    </Badge>
  )
}

function SubjectInput({ id, value, onChange, subjects }: { id: string; value: string; onChange: (value: string) => void; subjects: string[] }) {
  return (
    <>
      <Input id={id} list={`${id}-subjects`} value={value} onChange={(event) => onChange(event.target.value)} placeholder="e.g. Biology" maxLength={60} />
      <datalist id={`${id}-subjects`}>
        {subjects.map((subject) => (
          <option key={subject} value={subject} />
        ))}
      </datalist>
    </>
  )
}

interface QueueItem {
  file: File
  state: 'waiting' | 'uploading' | 'done' | 'error'
  progress: number
  message?: string
}

/** Rendered only while open, so each opening starts with an empty queue. */
function UploadModal({ onClose, subjects }: { onClose: () => void; subjects: string[] }) {
  const queryClient = useQueryClient()
  const celebrate = useCelebrate()
  const [tab, setTab] = useState<'file' | 'notes'>('file')
  const [queue, setQueue] = useState<QueueItem[]>([])
  const [title, setTitle] = useState('')
  const [subject, setSubject] = useState('')
  const [kind, setKind] = useState<DocKind | ''>('')
  const [text, setText] = useState('')
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  const addFiles = (files: FileList | File[]) => {
    const incoming = Array.from(files)
    const rejected = incoming.filter((file) => !ACCEPTED.test(file.name))
    if (rejected.length) toast.error(`Unsupported file type: ${rejected.map((file) => file.name).join(', ')}`)
    const accepted = incoming.filter((file) => ACCEPTED.test(file.name)).map<QueueItem>((file) => ({ file, state: 'waiting', progress: 0 }))
    setQueue((current) => [...current, ...accepted].slice(0, 10))
  }

  const onDrop = (event: DragEvent) => {
    event.preventDefault()
    setDragging(false)
    if (!busy) addFiles(event.dataTransfer.files)
  }

  const patch = (index: number, changes: Partial<QueueItem>) => setQueue((current) => current.map((item, i) => (i === index ? { ...item, ...changes } : item)))

  const uploadAll = async () => {
    setBusy(true)
    let problems = 0
    for (let index = 0; index < queue.length; index++) {
      if (queue[index].state === 'done' || queue[index].progress >= 1) continue
      patch(index, { state: 'uploading', progress: 0, message: undefined })
      try {
        const doc = await documentsApi.upload(
          queue[index].file,
          { title: queue.length === 1 ? title.trim() : '', subject: subject.trim(), kind: kind || undefined },
          (fraction) => patch(index, { progress: fraction }),
        )
        if (doc.status === 'ready') {
          patch(index, { state: 'done', progress: 1 })
        } else {
          // Stored, but the AI cannot use it - keep the dialog open so the reason is seen.
          problems += 1
          patch(index, { state: 'error', progress: 1, message: doc.error ?? 'No readable text found' })
        }
        celebrate(doc.rewards, { label: `Uploaded “${doc.title}”` })
      } catch (error) {
        problems += 1
        patch(index, { state: 'error', message: errorMessage(error) })
      }
    }
    await queryClient.invalidateQueries({ queryKey: ['documents'] })
    setBusy(false)
    if (problems === 0) onClose()
  }

  const saveNote = useMutation({
    mutationFn: () => documentsApi.createNote({ title: title.trim(), text, subject: subject.trim(), kind: kind || 'notes' }),
    onSuccess: async (doc) => {
      celebrate(doc.rewards, { label: `Saved “${doc.title}”` })
      await queryClient.invalidateQueries({ queryKey: ['documents'] })
      onClose()
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const pending = queue.filter((item) => item.state === 'waiting' || (item.state === 'error' && item.progress < 1)).length
  const working = busy || saveNote.isPending

  return (
    <Modal
      open
      onClose={onClose}
      busy={working}
      title="Add study material"
      description="The text is extracted so the AI can build quizzes, flashcards and summaries from it."
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={working}>
            {queue.some((item) => item.state === 'done') ? 'Done' : 'Cancel'}
          </Button>
          {tab === 'file' ? (
            <Button onClick={uploadAll} loading={busy} disabled={pending === 0} icon={<Upload className="size-4" />}>
              Upload {pending > 1 ? `${pending} files` : ''}
            </Button>
          ) : (
            <Button onClick={() => saveNote.mutate()} loading={saveNote.isPending} disabled={title.trim().length < 1 || text.trim().length < 20}>
              Save notes
            </Button>
          )}
        </>
      }
    >
      <Segmented
        className="mb-5 w-full"
        label="Source"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'file', label: 'Upload files' },
          { value: 'notes', label: 'Paste notes' },
        ]}
      />

      {tab === 'file' ? (
        <>
          <div
            onDragOver={(event) => {
              event.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={cn(
              'flex flex-col items-center rounded-2xl border-2 border-dashed px-6 py-8 text-center transition-colors',
              dragging ? 'border-brand bg-brand-soft' : 'border-line-strong',
            )}
          >
            <UploadCloud className="size-8 text-ink-3" strokeWidth={1.6} />
            <p className="mt-3 text-sm font-medium text-ink">Drag files here, or</p>
            <Button variant="secondary" size="sm" className="mt-3" onClick={() => fileInput.current?.click()} disabled={busy}>
              Browse files
            </Button>
            <p className="mt-3 text-xs text-ink-3">PDF, PPTX, PPT, DOCX, TXT or MD · up to 10 files</p>
            <input
              ref={fileInput}
              type="file"
              multiple
              accept={ACCEPT}
              className="hidden"
              onChange={(event) => {
                if (event.target.files) addFiles(event.target.files)
                event.target.value = ''
              }}
            />
          </div>

          {queue.length > 0 && (
            <ul className="mt-4 space-y-2">
              {queue.map((item, index) => (
                <li key={`${item.file.name}-${index}`} className="rounded-xl border border-line px-3.5 py-2.5">
                  <div className="flex items-center gap-3">
                    <FileText className="size-4 shrink-0 text-ink-3" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink">{item.file.name}</p>
                      <p className={cn('text-xs', item.state === 'error' ? 'text-bad-ink' : 'text-ink-3')}>{item.message ?? formatBytes(item.file.size)}</p>
                    </div>
                    {item.state === 'uploading' && <Spinner className="size-4 text-brand" />}
                    {item.state === 'done' && <CheckCircle2 className="size-4.5 text-good" />}
                    {item.state === 'error' && <AlertTriangle className="size-4.5 text-bad" />}
                    {item.state === 'waiting' && !busy && (
                      <IconButton label="Remove" size="sm" onClick={() => setQueue((current) => current.filter((_, i) => i !== index))}>
                        <X className="size-4" />
                      </IconButton>
                    )}
                  </div>
                  {item.state === 'uploading' && (
                    <div className="mt-2 h-1 overflow-hidden rounded-full bg-brand-soft">
                      <div className="h-full rounded-full bg-brand-solid transition-[width]" style={{ width: `${Math.round(item.progress * 100)}%` }} />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <Field label="Notes" hint={`${text.trim().split(/\s+/).filter(Boolean).length} words`}>
          {(id) => <Textarea id={id} rows={9} value={text} onChange={(event) => setText(event.target.value)} placeholder="Paste or type your notes here…" />}
        </Field>
      )}

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        {(tab === 'notes' || queue.length === 1) && (
          <Field label="Title" className="sm:col-span-2" hint={tab === 'file' ? 'Optional - defaults to the file name.' : undefined}>
            {(id) => <Input id={id} value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} placeholder={tab === 'file' ? queue[0]?.file.name : 'Chapter 4 - Enzymes'} />}
          </Field>
        )}
        <Field label="Subject" hint="Groups your analytics by subject.">
          {(id) => <SubjectInput id={id} value={subject} onChange={setSubject} subjects={subjects} />}
        </Field>
        <Field label="Type">
          {(id) => (
            <Select id={id} value={kind} onChange={(event) => setKind(event.target.value as DocKind | '')}>
              {tab === 'file' && <option value="">Detect automatically</option>}
              {KINDS.map((value) => (
                <option key={value} value={value}>
                  {KIND_LABEL[value]}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
    </Modal>
  )
}

function DetailModal({ docId, onClose, subjects }: { docId: string | null; onClose: () => void; subjects: string[] }) {
  const { data: doc } = useQuery({ queryKey: ['document', docId], queryFn: () => documentsApi.get(docId!), enabled: Boolean(docId) })
  if (!docId) return null
  if (!doc) {
    return (
      <Modal open onClose={onClose} size="lg" title="Document">
        <Skeleton className="h-64" />
      </Modal>
    )
  }
  return <DetailDialog key={doc.id} doc={doc} onClose={onClose} subjects={subjects} />
}

function DetailDialog({ doc, onClose, subjects }: { doc: Doc; onClose: () => void; subjects: string[] }) {
  const queryClient = useQueryClient()
  const [form, setForm] = useState({ title: doc.title, subject: doc.subject, kind: doc.kind })
  const [confirming, setConfirming] = useState(false)

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['documents'] })
  const save = useMutation({
    mutationFn: () => documentsApi.update(doc.id, form),
    onSuccess: async (updated) => {
      queryClient.setQueryData(['document', doc.id], updated)
      await refresh()
      toast.success('Document updated')
    },
    onError: (error) => toast.error(errorMessage(error)),
  })
  const remove = useMutation({
    mutationFn: () => documentsApi.remove(doc.id),
    onSuccess: async () => {
      await refresh()
      onClose()
      toast.success('Document deleted')
    },
    onError: (error) => toast.error(errorMessage(error)),
  })
  const download = useMutation({ mutationFn: () => documentsApi.download(doc), onError: (error) => toast.error(errorMessage(error)) })

  const dirty = form.title !== doc.title || form.subject !== doc.subject || form.kind !== doc.kind

  return (
    <>
      <Modal
        open={!confirming}
        onClose={onClose}
        size="lg"
        title={doc.title}
        description={`${doc.filename ?? 'Pasted notes'} · ${formatBytes(doc.size)} · added ${timeAgo(doc.created_at)}`}
        footer={
          <>
            <Button variant="danger" onClick={() => setConfirming(true)} icon={<Trash2 className="size-4" />} className="mr-auto">
              Delete
            </Button>
            {doc.has_file && (
              <Button variant="secondary" onClick={() => download.mutate()} loading={download.isPending} icon={<Download className="size-4" />}>
                Download
              </Button>
            )}
            <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!dirty || !form.title.trim()}>
              Save changes
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          {doc.status !== 'ready' && (
            <div className="flex gap-3 rounded-xl bg-warn-soft px-4 py-3 text-[13px] leading-relaxed text-warn-ink">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              {doc.error}
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Title" className="sm:col-span-2">
              {(id) => <Input id={id} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} maxLength={160} />}
            </Field>
            <Field label="Subject">{(id) => <SubjectInput id={id} value={form.subject} onChange={(subject) => setForm({ ...form, subject })} subjects={subjects} />}</Field>
            <Field label="Type">
              {(id) => (
                <Select id={id} value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value as DocKind })}>
                  {KINDS.map((value) => (
                    <option key={value} value={value}>
                      {KIND_LABEL[value]}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
          {doc.status === 'ready' && (
            <>
              <div className="flex flex-wrap gap-2">
                <ButtonLink to={`/study?tab=summaries&docs=${doc.id}`} variant="soft" size="sm" icon={<FileText className="size-3.5" />}>
                  Summarise
                </ButtonLink>
                <ButtonLink to={`/practice?new=1&docs=${doc.id}`} variant="soft" size="sm" icon={<ListChecks className="size-3.5" />}>
                  Generate quiz
                </ButtonLink>
                <ButtonLink to={`/flashcards?new=1&docs=${doc.id}`} variant="soft" size="sm" icon={<Layers className="size-3.5" />}>
                  Make flashcards
                </ButtonLink>
              </div>
              <div>
                <p className="mb-1.5 text-[13px] font-medium text-ink">
                  Extracted text{' '}
                  <span className="font-normal text-ink-3">
                    · {plural(doc.word_count, 'word')}
                    {doc.page_count ? ` · ${plural(doc.page_count, doc.kind === 'slides' ? 'slide' : 'page')}` : ''}
                  </span>
                </p>
                <pre className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-xl border border-line bg-surface-2 p-4 font-sans text-[13px] leading-relaxed text-ink-2">
                  {doc.preview}
                  {doc.preview_truncated && '\n…'}
                </pre>
              </div>
            </>
          )}
        </div>
      </Modal>
      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={() => remove.mutate()}
        loading={remove.isPending}
        title="Delete this document?"
        description="The file and its extracted text are removed permanently. Quizzes, flashcards and summaries already generated from it are kept."
      />
    </>
  )
}

export default function Documents() {
  const { data, isPending, isError, error, refetch } = useDocuments()
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState('')
  const [kind, setKind] = useState<DocKind | 'all'>('all')
  const [subject, setSubject] = useState('all')
  const [selected, setSelected] = useState<string | null>(null)
  const uploading = params.get('upload') === '1'

  const setUploading = (open: boolean) => {
    const next = new URLSearchParams(params)
    if (open) next.set('upload', '1')
    else next.delete('upload')
    setParams(next, { replace: true })
  }

  const subjects = useMemo(() => [...new Set((data ?? []).map((doc) => doc.subject))].sort(), [data])
  const visible = useMemo(
    () =>
      (data ?? []).filter(
        (doc) =>
          (kind === 'all' || doc.kind === kind) &&
          (subject === 'all' || doc.subject === subject) &&
          (!search.trim() || doc.title.toLowerCase().includes(search.trim().toLowerCase())),
      ),
    [data, kind, subject, search],
  )

  return (
    <div>
      <PageHeader
        title="Documents"
        description="Your study material. Everything the AI generates is grounded in what you upload here."
        actions={
          <Button onClick={() => setUploading(true)} icon={<Upload className="size-4" />}>
            Add material
          </Button>
        }
      />

      {isPending ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((index) => (
            <Skeleton key={index} className="h-36" />
          ))}
        </div>
      ) : isError ? (
        <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} />
      ) : data.length === 0 ? (
        <Card>
          <EmptyState
            icon={<FolderOpen className="size-5" />}
            title="No study material yet"
            description="Upload lecture slides, notes, textbook chapters or past question papers - or paste your notes as text."
            action={
              <Button onClick={() => setUploading(true)} icon={<Upload className="size-4" />}>
                Add your first document
              </Button>
            }
          />
        </Card>
      ) : (
        <>
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <div className="relative min-w-52 flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
              <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by title" className="pl-9" aria-label="Search documents" />
            </div>
            <div className="w-44">
              <Select value={kind} onChange={(event) => setKind(event.target.value as DocKind | 'all')} aria-label="Filter by type">
                <option value="all">All types</option>
                {KINDS.map((value) => (
                  <option key={value} value={value}>
                    {KIND_LABEL[value]}
                  </option>
                ))}
              </Select>
            </div>
            {subjects.length > 1 && (
              <div className="w-44">
                <Select value={subject} onChange={(event) => setSubject(event.target.value)} aria-label="Filter by subject">
                  <option value="all">All subjects</option>
                  {subjects.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </Select>
              </div>
            )}
            <p className="ml-auto text-[13px] text-ink-3">{plural(visible.length, 'document')}</p>
          </div>

          {visible.length === 0 ? (
            <Card>
              <EmptyState icon={<Search className="size-5" />} title="Nothing matches" description="Try a different search or clear the filters." />
            </Card>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {visible.map((doc) => (
                <li key={doc.id}>
                  <Card className="group flex h-full flex-col transition-colors hover:border-line-strong">
                    <button type="button" onClick={() => setSelected(doc.id)} className="flex flex-1 items-start gap-3.5 p-4 text-left">
                      <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-ink-2">
                        <KindIcon kind={doc.kind} className="size-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-sm font-semibold leading-snug text-ink">{doc.title}</p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <Badge tone="brand">{doc.subject}</Badge>
                          <Badge>{KIND_LABEL[doc.kind]}</Badge>
                          <StatusBadge doc={doc} />
                        </div>
                        <p className="mt-2 text-xs text-ink-3">
                          {doc.status === 'ready' ? `${plural(doc.word_count, 'word')}${doc.page_count ? ` · ${plural(doc.page_count, doc.kind === 'slides' ? 'slide' : 'page')}` : ''} · ` : ''}
                          {timeAgo(doc.created_at)}
                        </p>
                      </div>
                    </button>
                    {doc.status === 'ready' && (
                      <div className="flex border-t border-line text-[13px] font-medium text-ink-2">
                        {[
                          { to: `/study?tab=summaries&docs=${doc.id}`, label: 'Summarise', icon: FileText },
                          { to: `/practice?new=1&docs=${doc.id}`, label: 'Quiz', icon: ListChecks },
                          { to: `/flashcards?new=1&docs=${doc.id}`, label: 'Flashcards', icon: Layers },
                        ].map((action) => (
                          <Link key={action.label} to={action.to} className="flex flex-1 items-center justify-center gap-1.5 py-2.5 transition-colors first:rounded-bl-2xl last:rounded-br-2xl hover:bg-surface-2 hover:text-ink [&+a]:border-l [&+a]:border-line">
                            <action.icon className="size-3.5" />
                            {action.label}
                          </Link>
                        ))}
                      </div>
                    )}
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {uploading && <UploadModal onClose={() => setUploading(false)} subjects={subjects} />}
      <DetailModal docId={selected} onClose={() => setSelected(null)} subjects={subjects} />
    </div>
  )
}

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Layers, Play, Sparkles, Trash2 } from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { DemoModeBanner, DemoTag } from '@/components/AiNotice'
import { DocumentPicker } from '@/components/DocumentPicker'
import { Generating } from '@/components/Generating'
import { Button, ButtonLink, IconButton } from '@/components/ui/Button'
import { ConfirmDialog, Modal } from '@/components/ui/Modal'
import { Badge, Card, EmptyState, ErrorState, Field, Input, PageHeader, Skeleton, Slider } from '@/components/ui/primitives'
import { studyApi } from '@/lib/api'
import { errorMessage } from '@/lib/http'
import { useCelebrate } from '@/lib/rewards'
import type { DeckSummary } from '@/lib/types'
import { plural, timeAgo } from '@/lib/utils'

/** Card stages use the blue ramp, light to dark: new -> learning -> mastered. */
const STAGES = [
  { key: 'new_count', label: 'New', color: 'var(--ord-1)' },
  { key: 'learning_count', label: 'Learning', color: 'var(--ord-2)' },
  { key: 'mastered_count', label: 'Mastered', color: 'var(--ord-4)' },
] as const

/** Rendered only while open, so every opening starts from the presets in the URL. */
function NewDeckModal({ onClose, presetDocs, presetTopic }: { onClose: () => void; presetDocs: string[]; presetTopic: string }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const celebrate = useCelebrate()
  const [docs, setDocs] = useState<string[]>(presetDocs)
  const [count, setCount] = useState(15)
  const [topic, setTopic] = useState(presetTopic)
  const [title, setTitle] = useState('')

  const generate = useMutation({
    mutationFn: () => studyApi.generateDeck({ document_ids: docs, count, topic: topic.trim(), title: title.trim() }),
    onSuccess: (deck) => {
      queryClient.setQueryData(['deck', deck.id], deck)
      void queryClient.invalidateQueries({ queryKey: ['decks'] })
      void queryClient.invalidateQueries({ queryKey: ['study-overview'] })
      celebrate(deck.rewards, { label: `${plural(deck.card_count, 'flashcard')} ready` })
      navigate(`/flashcards/${deck.id}`)
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  return (
    <Modal
      open
      onClose={onClose}
      busy={generate.isPending}
      title="New flashcard deck"
      description="Question-and-answer cards written from your documents, scheduled with spaced repetition."
      footer={
        !generate.isPending && (
          <>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={() => generate.mutate()} disabled={docs.length === 0} icon={<Sparkles className="size-4" />}>
              Generate {count} cards
            </Button>
          </>
        )
      }
    >
      {generate.isPending ? (
        <Generating steps={['Reading your documents…', 'Choosing what is worth remembering…', 'Writing one idea per card…', 'Adding hints…']} />
      ) : (
        <div className="space-y-5">
          <div>
            <p className="mb-1.5 text-[13px] font-medium text-ink">Source documents</p>
            <DocumentPicker value={docs} onChange={setDocs} />
          </div>
          <Field label="Number of cards">{(id) => <Slider id={id} min={5} max={50} value={count} onChange={setCount} />}</Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Focus topic (optional)">{(id) => <Input id={id} value={topic} onChange={(event) => setTopic(event.target.value)} placeholder="e.g. Cell membranes" maxLength={120} />}</Field>
            <Field label="Deck title (optional)">{(id) => <Input id={id} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Named automatically" maxLength={120} />}</Field>
          </div>
        </div>
      )}
    </Modal>
  )
}

function DeckCard({ deck, onDelete }: { deck: DeckSummary; onDelete: () => void }) {
  return (
    <Card className="flex flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge>{deck.subject}</Badge>
            {deck.due_count > 0 && <Badge tone="streak">{deck.due_count} due</Badge>}
            <DemoTag demo={deck.demo} />
          </div>
          <h3 className="mt-2.5 line-clamp-2 text-[15px] font-semibold leading-snug text-ink">{deck.title}</h3>
        </div>
        <IconButton label="Delete deck" size="sm" onClick={onDelete} className="-mr-1.5 -mt-1">
          <Trash2 className="size-4" />
        </IconButton>
      </div>
      <p className="mt-1.5 text-[13px] text-ink-3">
        {plural(deck.card_count, 'card')} · {deck.last_studied_at ? `studied ${timeAgo(deck.last_studied_at)}` : 'not studied yet'}
      </p>

      <div className="mt-4">
        <div className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-surface-2" role="img" aria-label={STAGES.map((stage) => `${stage.label}: ${deck[stage.key]}`).join(', ')}>
          {STAGES.filter((stage) => deck[stage.key] > 0).map((stage) => (
            <div key={stage.key} style={{ width: `${(100 * deck[stage.key]) / deck.card_count}%`, background: stage.color }} />
          ))}
        </div>
        <ul className="mt-2.5 flex gap-4 text-xs text-ink-2">
          {STAGES.map((stage) => (
            <li key={stage.key} className="flex items-center gap-1.5">
              <span className="size-2 rounded-[3px]" style={{ background: stage.color }} />
              {stage.label} <span className="font-semibold tabular-nums text-ink">{deck[stage.key]}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-5 flex justify-end border-t border-line pt-4">
        <ButtonLink to={`/flashcards/${deck.id}`} size="sm" variant={deck.due_count > 0 ? 'primary' : 'secondary'} icon={<Play className="size-3.5" />}>
          {deck.due_count > 0 ? `Study ${deck.due_count} due` : 'Open deck'}
        </ButtonLink>
      </div>
    </Card>
  )
}

export default function Flashcards() {
  const queryClient = useQueryClient()
  const [params, setParams] = useSearchParams()
  const [deleting, setDeleting] = useState<DeckSummary | null>(null)
  const creating = params.get('new') === '1'
  const decks = useQuery({ queryKey: ['decks'], queryFn: studyApi.decks })

  const setCreating = (open: boolean) => {
    const next = new URLSearchParams(params)
    if (open) next.set('new', '1')
    else for (const key of ['new', 'docs', 'topic']) next.delete(key)
    setParams(next, { replace: true })
  }

  const remove = useMutation({
    mutationFn: (id: string) => studyApi.deleteDeck(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['decks'] })
      void queryClient.invalidateQueries({ queryKey: ['study-overview'] })
      setDeleting(null)
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const due = (decks.data ?? []).reduce((sum, deck) => sum + deck.due_count, 0)

  return (
    <div>
      <PageHeader
        title="Flashcards"
        description={decks.data?.length ? (due > 0 ? `${plural(due, 'card')} due for review today.` : 'You are all caught up. New reviews will appear as cards come due.') : 'Spaced-repetition decks generated from your documents.'}
        actions={
          <Button onClick={() => setCreating(true)} icon={<Sparkles className="size-4" />}>
            New deck
          </Button>
        }
      />
      <DemoModeBanner />

      {decks.isPending ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-52" />
          ))}
        </div>
      ) : decks.isError ? (
        <ErrorState message={errorMessage(decks.error)} onRetry={() => void decks.refetch()} />
      ) : decks.data.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Layers className="size-5" />}
            title="No decks yet"
            description="Generate flashcards from your documents. Each card comes back for review just before you would forget it."
            action={
              <Button onClick={() => setCreating(true)} icon={<Sparkles className="size-4" />}>
                Create your first deck
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {decks.data.map((deck) => (
            <DeckCard key={deck.id} deck={deck} onDelete={() => setDeleting(deck)} />
          ))}
        </div>
      )}

      {creating && <NewDeckModal onClose={() => setCreating(false)} presetDocs={(params.get('docs') ?? '').split(',').filter(Boolean)} presetTopic={params.get('topic') ?? ''} />}
      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
        loading={remove.isPending}
        title="Delete this deck?"
        description={`“${deleting?.title}” and its review schedule will be removed. XP you earned from it is kept.`}
      />
    </div>
  )
}

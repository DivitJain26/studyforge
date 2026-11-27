import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, CheckCircle2, Eye, Layers, RotateCcw, Zap } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Badge, Card, EmptyState, ErrorState, ProgressBar, Segmented, Skeleton } from '@/components/ui/primitives'
import { studyApi } from '@/lib/api'
import { errorMessage } from '@/lib/http'
import { useCelebrate } from '@/lib/rewards'
import type { Deck, Flashcard, Rating } from '@/lib/types'
import { cn, formatDateTime, plural } from '@/lib/utils'

const RATINGS: { value: Rating; label: string; hint: string; className: string }[] = [
  { value: 'again', label: 'Again', hint: 'Forgot it', className: 'hover:border-bad hover:bg-bad-soft' },
  { value: 'hard', label: 'Hard', hint: 'Barely', className: 'hover:border-warn hover:bg-warn-soft' },
  { value: 'good', label: 'Good', hint: 'Recalled', className: 'hover:border-brand hover:bg-brand-soft' },
  { value: 'easy', label: 'Easy', hint: 'Instantly', className: 'hover:border-good hover:bg-good-soft' },
]

/** A card rated "again" comes back later in the same session, at most this many times. */
const MAX_REPEATS = 2

interface SessionProps {
  deck: Deck
  cards: Flashcard[]
  onFinished: () => void
}

function Session({ deck, cards, onFinished }: SessionProps) {
  const queryClient = useQueryClient()
  const celebrate = useCelebrate()
  const byId = useMemo(() => Object.fromEntries(cards.map((card) => [card.id, card])), [cards])
  const [queue, setQueue] = useState(() => cards.map((card) => card.id))
  const [position, setPosition] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [showHint, setShowHint] = useState(false)
  const [xp, setXp] = useState(0)
  const [tally, setTally] = useState<Record<Rating, number>>({ again: 0, hard: 0, good: 0, easy: 0 })
  const repeats = useRef<Record<string, number>>({})
  const shownAt = useRef(0)

  const done = position >= queue.length
  const card = done ? null : byId[queue[position]]

  // Time spent on a card is measured from the moment it appears.
  useEffect(() => {
    shownAt.current = Date.now()
  }, [position])

  const rate = useCallback(
    (rating: Rating) => {
      if (!card) return
      const seconds = Math.round((Date.now() - shownAt.current) / 1000)
      setTally((current) => ({ ...current, [rating]: current[rating] + 1 }))
      if (rating === 'again' && (repeats.current[card.id] ?? 0) < MAX_REPEATS) {
        repeats.current[card.id] = (repeats.current[card.id] ?? 0) + 1
        setQueue((current) => [...current, card.id])
      }
      setPosition((current) => current + 1)
      setFlipped(false)
      setShowHint(false)
      // The review is saved in the background so the next card appears instantly.
      studyApi
        .reviewCard(deck.id, { card_id: card.id, rating, duration_seconds: seconds })
        .then((result) => {
          setXp((current) => current + (result.rewards?.xp_gained ?? 0))
          celebrate(result.rewards, { quiet: true })
        })
        .catch((error) => toast.error(errorMessage(error, 'A review could not be saved.')))
    },
    [card, deck.id, celebrate],
  )

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (done || event.metaKey || event.ctrlKey || event.altKey) return
      if (event.key === ' ' || event.key === 'Enter') {
        event.preventDefault()
        setFlipped((current) => !current)
      } else if (flipped && '1234'.includes(event.key)) {
        rate(RATINGS[Number(event.key) - 1].value)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [done, flipped, rate])

  useEffect(() => {
    if (!done) return
    for (const key of ['decks', 'study-overview']) void queryClient.invalidateQueries({ queryKey: [key] })
    void queryClient.invalidateQueries({ queryKey: ['deck', deck.id] })
  }, [done, deck.id, queryClient])

  if (done) {
    const total = Object.values(tally).reduce((sum, value) => sum + value, 0)
    return (
      <Card className="mx-auto max-w-xl p-8 text-center">
        <div className="mx-auto grid size-14 place-items-center rounded-full bg-good-soft text-good">
          <CheckCircle2 className="size-7" />
        </div>
        <h2 className="mt-4 text-xl font-semibold tracking-tight text-ink">Session complete</h2>
        <p className="mt-1 text-sm text-ink-2">
          {plural(total, 'review')} done
          {xp > 0 && (
            <>
              {' · '}
              <span className="inline-flex items-center gap-1 font-semibold text-brand-ink">
                <Zap className="size-3.5" />+{xp} XP
              </span>
            </>
          )}
        </p>
        <dl className="mt-6 grid grid-cols-4 gap-2">
          {RATINGS.map((rating) => (
            <div key={rating.value} className="rounded-xl bg-surface-2 py-3">
              <dd className="text-lg font-semibold tabular-nums text-ink">{tally[rating.value]}</dd>
              <dt className="text-xs text-ink-3">{rating.label}</dt>
            </div>
          ))}
        </dl>
        <p className="mt-5 text-[13px] leading-relaxed text-ink-2">Each card has been rescheduled. Ones you found easy will stay away longer; the hard ones return soon.</p>
        <div className="mt-6 flex justify-center gap-2">
          <ButtonLink to="/flashcards" variant="secondary">
            All decks
          </ButtonLink>
          <Button onClick={onFinished}>Back to deck</Button>
        </div>
      </Card>
    )
  }

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-5">
        <div className="mb-2 flex justify-between text-[13px] text-ink-2">
          <span>
            Card <span className="font-semibold text-ink">{position + 1}</span> of {queue.length}
          </span>
          {xp > 0 && <span className="font-semibold text-brand-ink">+{xp} XP</span>}
        </div>
        <ProgressBar value={(position / queue.length) * 100} label="Session progress" />
      </div>

      <div className="flip-scene">
        <div
          role="button"
          tabIndex={0}
          aria-label={flipped ? 'Answer side. Press space to see the question again.' : 'Question side. Press space to reveal the answer.'}
          onClick={() => setFlipped((current) => !current)}
          className={cn('flip-card grid min-h-80 cursor-pointer', flipped && 'is-flipped')}
        >
          <div className="flip-face col-start-1 row-start-1 flex flex-col rounded-2xl border border-line bg-surface p-7 shadow-card">
            <div className="flex items-center justify-between">
              <Badge tone="brand">{card!.topic}</Badge>
              <span className="text-xs uppercase tracking-wider text-ink-3">Question</span>
            </div>
            <p className="my-auto py-6 text-center text-xl font-medium leading-snug text-ink">{card!.front}</p>
            <div className="flex min-h-9 items-center justify-center">
              {card!.hint &&
                (showHint ? (
                  <p className="text-[13px] text-ink-2">Hint: {card!.hint}</p>
                ) : (
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation()
                      setShowHint(true)
                    }}
                    className="rounded-lg px-2.5 py-1 text-[13px] font-medium text-ink-3 hover:bg-surface-2 hover:text-ink"
                  >
                    Show hint
                  </button>
                ))}
            </div>
          </div>
          <div className="flip-face flip-back col-start-1 row-start-1 flex flex-col rounded-2xl border border-line bg-surface p-7 shadow-card">
            <div className="flex items-center justify-between">
              <Badge tone="brand">{card!.topic}</Badge>
              <span className="text-xs uppercase tracking-wider text-ink-3">Answer</span>
            </div>
            <p className="my-auto py-6 text-center text-lg leading-relaxed text-ink">{card!.back}</p>
            <p className="text-center text-xs text-ink-3">{card!.front}</p>
          </div>
        </div>
      </div>

      <div className="mt-5">
        {flipped ? (
          <div className="animate-rise">
            <p className="mb-2.5 text-center text-[13px] text-ink-2">How well did you remember it?</p>
            <div className="grid grid-cols-4 gap-2">
              {RATINGS.map((rating, index) => (
                <button
                  key={rating.value}
                  type="button"
                  onClick={() => rate(rating.value)}
                  className={cn('rounded-xl border border-line bg-surface px-2 py-3 text-center transition-colors', rating.className)}
                >
                  <span className="block text-sm font-semibold text-ink">{rating.label}</span>
                  <span className="block text-xs text-ink-3">
                    {rating.hint} · {index + 1}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <Button size="lg" className="w-full" onClick={() => setFlipped(true)} icon={<Eye className="size-4" />}>
            Show answer
          </Button>
        )}
        <p className="mt-3 hidden text-center text-xs text-ink-3 sm:block">Space flips the card · 1-4 rates it</p>
      </div>
    </div>
  )
}

function CardList({ deck }: { deck: Deck }) {
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {deck.cards.map((card) => (
        <li key={card.id} className="rounded-2xl border border-line bg-surface p-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <Badge tone="brand">{card.topic}</Badge>
            <span className="text-xs text-ink-3">
              {card.stage === 'new' ? 'New' : card.due ? 'Due now' : `Due ${formatDateTime(card.due_at)}`}
              {card.stage === 'mastered' && ' · Mastered'}
            </span>
          </div>
          <p className="text-sm font-medium leading-snug text-ink">{card.front}</p>
          <p className="mt-2 border-t border-line pt-2 text-[13px] leading-relaxed text-ink-2">{card.back}</p>
        </li>
      ))}
    </ul>
  )
}

export default function DeckStudy() {
  const { deckId = '' } = useParams()
  const { data: deck, isPending, isError, error, refetch } = useQuery({ queryKey: ['deck', deckId], queryFn: () => studyApi.deck(deckId) })
  const [view, setView] = useState<'study' | 'cards'>('study')
  const [session, setSession] = useState<Flashcard[] | null>(null)

  if (isPending) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <Skeleton className="h-8 w-1/2" />
        <Skeleton className="h-80" />
      </div>
    )
  }
  if (isError) return <ErrorState message={errorMessage(error, 'This deck could not be loaded.')} onRetry={() => void refetch()} />

  const due = deck.cards.filter((card) => card.due).sort((a, b) => a.due_at.localeCompare(b.due_at))
  const next = deck.cards.filter((card) => !card.due).sort((a, b) => a.due_at.localeCompare(b.due_at))[0]

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <Link to="/flashcards" className="mb-2 inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-2 hover:text-ink">
            <ArrowLeft className="size-4" /> All decks
          </Link>
          <h1 className="truncate text-2xl font-semibold tracking-tight text-ink">{deck.title}</h1>
          <p className="mt-1 text-sm text-ink-2">
            {plural(deck.card_count, 'card')} · {deck.due_count} due · {deck.mastered_count} mastered
          </p>
        </div>
        {!session && (
          <Segmented
            label="View"
            value={view}
            onChange={setView}
            options={[
              { value: 'study', label: 'Study' },
              { value: 'cards', label: `Cards (${deck.card_count})` },
            ]}
          />
        )}
      </div>

      {session ? (
        <Session
          key={session.map((card) => card.id).join()}
          deck={deck}
          cards={session}
          onFinished={() => {
            setSession(null)
            void refetch()
          }}
        />
      ) : view === 'cards' ? (
        <CardList deck={deck} />
      ) : due.length > 0 ? (
        <Card className="mx-auto max-w-xl">
          <EmptyState
            icon={<Layers className="size-5" />}
            title={`${plural(due.length, 'card')} ready to review`}
            description="Read the question, recall the answer, then flip the card and rate how well you remembered it."
            action={
              <Button size="lg" onClick={() => setSession(due)}>
                Start session
              </Button>
            }
          />
        </Card>
      ) : (
        <Card className="mx-auto max-w-xl">
          <EmptyState
            icon={<CheckCircle2 className="size-5" />}
            title="All caught up"
            description={next ? `Nothing is due right now. The next card comes back ${formatDateTime(next.due_at)}.` : 'Nothing is due right now.'}
            action={
              <Button variant="secondary" onClick={() => setSession(deck.cards)} icon={<RotateCcw className="size-4" />}>
                Practise all cards anyway
              </Button>
            }
          />
        </Card>
      )}
    </div>
  )
}

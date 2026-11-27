import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, BookOpen, CalendarDays, Check, Clock, Flame, Lightbulb, ListChecks, RefreshCw, RotateCcw, Sparkles, Target, Undo2, X, type LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import { DemoModeBanner } from '@/components/AiNotice'
import { Generating } from '@/components/Generating'
import { Button, ButtonLink, IconButton } from '@/components/ui/Button'
import { Badge, Card, EmptyState, ErrorState, PageHeader, Skeleton } from '@/components/ui/primitives'
import { aiApi } from '@/lib/api'
import { errorMessage } from '@/lib/http'
import { actionTarget } from '@/lib/recommendations'
import type { RecItem } from '@/lib/types'
import { cn, formatMinutes, timeAgo } from '@/lib/utils'

const CATEGORY: Record<RecItem['category'], { label: string; icon: LucideIcon }> = {
  weak_topic: { label: 'Weak topic', icon: Target },
  practice: { label: 'Practice', icon: ListChecks },
  review: { label: 'Review', icon: RotateCcw },
  habit: { label: 'Habit', icon: Flame },
  planning: { label: 'Planning', icon: CalendarDays },
  content: { label: 'Material', icon: BookOpen },
}

const PRIORITY: Record<RecItem['priority'], { label: string; tone: 'streak' | 'brand' | 'neutral' }> = {
  high: { label: 'High priority', tone: 'streak' },
  medium: { label: 'Medium', tone: 'brand' },
  low: { label: 'Low', tone: 'neutral' },
}

function Recommendation({ item, onStatus, busy }: { item: RecItem; onStatus: (status: RecItem['status']) => void; busy: boolean }) {
  const category = CATEGORY[item.category]
  const priority = PRIORITY[item.priority]
  const target = actionTarget(item)
  const closed = item.status !== 'open'
  return (
    <li>
      <Card className={cn('p-5', closed && 'opacity-70')}>
        <div className="flex items-start gap-4">
          <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-ink-2">
            <category.icon className="size-5" strokeWidth={1.9} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone={priority.tone}>{priority.label}</Badge>
              <Badge>{category.label}</Badge>
              {item.subject && <Badge>{item.subject}</Badge>}
              {item.status === 'done' && (
                <Badge tone="good">
                  <Check className="size-3" /> Done
                </Badge>
              )}
              {item.status === 'dismissed' && <Badge>Dismissed</Badge>}
            </div>
            <h3 className={cn('mt-2 text-base font-semibold leading-snug text-ink', item.status === 'done' && 'line-through decoration-ink-3')}>{item.title}</h3>
            <p className="mt-1 text-sm leading-relaxed text-ink-2">{item.description}</p>
            {item.reason && (
              <p className="mt-2.5 flex gap-2 text-[13px] leading-relaxed text-ink-2">
                <Lightbulb className="mt-0.5 size-4 shrink-0 text-warn" />
                <span>
                  <span className="font-medium text-ink">Why: </span>
                  {item.reason}
                </span>
              </p>
            )}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {!closed && target && (
                <ButtonLink to={target.to} size="sm">
                  {target.label} <ArrowRight className="size-3.5" />
                </ButtonLink>
              )}
              {!closed ? (
                <Button size="sm" variant="secondary" onClick={() => onStatus('done')} disabled={busy} icon={<Check className="size-3.5" />}>
                  Mark done
                </Button>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => onStatus('open')} disabled={busy} icon={<Undo2 className="size-3.5" />}>
                  Reopen
                </Button>
              )}
              <span className="ml-auto flex items-center gap-1 text-xs text-ink-3">
                <Clock className="size-3.5" /> about {formatMinutes(item.estimated_minutes)}
              </span>
            </div>
          </div>
          {!closed && (
            <IconButton label="Dismiss" size="sm" onClick={() => onStatus('dismissed')} disabled={busy} className="-mr-1.5 -mt-1">
              <X className="size-4" />
            </IconButton>
          )}
        </div>
      </Card>
    </li>
  )
}

export default function Recommendations() {
  const queryClient = useQueryClient()
  const { data, isPending, isError, error, refetch } = useQuery({ queryKey: ['recommendations'], queryFn: aiApi.recommendations })

  const refresh = useMutation({
    mutationFn: aiApi.refreshRecommendations,
    onSuccess: (result) => queryClient.setQueryData(['recommendations'], result),
    onError: (failure) => toast.error(errorMessage(failure)),
  })
  const setStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: RecItem['status'] }) => aiApi.setRecommendationStatus(id, status),
    onSuccess: (result) => queryClient.setQueryData(['recommendations'], result),
    onError: (failure) => toast.error(errorMessage(failure)),
  })

  const open = data?.items.filter((item) => item.status === 'open') ?? []
  const closed = data?.items.filter((item) => item.status !== 'open') ?? []

  return (
    <div>
      <PageHeader
        title="Recommendations"
        description="Personalised suggestions from your accuracy, streak, study time and library."
        actions={
          data && (
            <Button variant="secondary" onClick={() => refresh.mutate()} loading={refresh.isPending} icon={<RefreshCw className="size-4" />}>
              Refresh
            </Button>
          )
        }
      />
      <DemoModeBanner />

      {isPending ? (
        <div className="space-y-4">
          <Skeleton className="h-20" />
          <Skeleton className="h-40" />
          <Skeleton className="h-40" />
        </div>
      ) : isError ? (
        <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} />
      ) : refresh.isPending ? (
        <Card>
          <Generating steps={['Reviewing your recent results…', 'Looking for patterns in what you miss…', 'Choosing the highest-value next steps…']} />
        </Card>
      ) : !data ? (
        <Card>
          <EmptyState
            icon={<Lightbulb className="size-5" />}
            title="No recommendations yet"
            description="The AI looks at your quiz accuracy by topic, your streak, your study time and the documents you have, then suggests what to do next."
            action={
              <Button onClick={() => refresh.mutate()} icon={<Sparkles className="size-4" />}>
                Generate recommendations
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="mx-auto max-w-3xl">
          <div className="mb-5 rounded-2xl bg-brand-soft p-5">
            <p className="text-[15px] font-medium leading-relaxed text-ink">{data.headline}</p>
            <p className="mt-1.5 text-xs text-ink-2">Generated {timeAgo(data.created_at)} · refresh after you study to get updated advice</p>
          </div>

          {open.length === 0 ? (
            <Card>
              <EmptyState icon={<Check className="size-5" />} title="All handled" description="You have dealt with every suggestion. Refresh to get new ones based on your latest activity." />
            </Card>
          ) : (
            <ul className="space-y-3">
              {open.map((item) => (
                <Recommendation key={item.id} item={item} busy={setStatus.isPending} onStatus={(status) => setStatus.mutate({ id: item.id, status })} />
              ))}
            </ul>
          )}

          {closed.length > 0 && (
            <>
              <h2 className="mb-3 mt-8 text-[13px] font-medium text-ink-3">Done and dismissed</h2>
              <ul className="space-y-3">
                {closed.map((item) => (
                  <Recommendation key={item.id} item={item} busy={setStatus.isPending} onStatus={(status) => setStatus.mutate({ id: item.id, status })} />
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  )
}

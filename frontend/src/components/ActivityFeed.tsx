import {
  Award,
  CalendarCheck,
  CalendarDays,
  FileText,
  FileUp,
  Goal,
  Layers,
  Lightbulb,
  ListChecks,
  Sparkles,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react'
import type { ActivityItem } from '@/lib/types'
import { timeAgo } from '@/lib/utils'

const ICONS: Record<string, LucideIcon> = {
  quiz_completed: ListChecks,
  flashcards_reviewed: Layers,
  plan_task_completed: CalendarCheck,
  document_uploaded: FileUp,
  summary_generated: FileText,
  explanation_generated: Lightbulb,
  quiz_generated: Sparkles,
  deck_generated: Sparkles,
  plan_created: CalendarDays,
  daily_goals_met: Goal,
  achievement_unlocked: Award,
  level_up: TrendingUp,
}

export function ActivityFeed({ items }: { items: ActivityItem[] }) {
  return (
    <ul className="space-y-1">
      {items.map((item) => {
        const Icon = ICONS[item.type] ?? Sparkles
        return (
          <li key={item.id} className="flex items-start gap-3 py-2">
            <div className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-surface-2 text-ink-2">
              <Icon className="size-4" strokeWidth={1.9} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] leading-snug text-ink">{item.title}</p>
              <p className="mt-0.5 text-xs text-ink-3">{timeAgo(item.at)}</p>
            </div>
            {item.xp > 0 && <span className="shrink-0 pt-0.5 text-xs font-semibold tabular-nums text-brand-ink">+{item.xp} XP</span>}
          </li>
        )
      })}
    </ul>
  )
}

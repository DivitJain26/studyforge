import {
  Award,
  BookOpen,
  Brain,
  CalendarCheck,
  Clock,
  Copy,
  Flag,
  Flame,
  Goal,
  Hash,
  Layers,
  Library,
  ListChecks,
  Lock,
  Mountain,
  Sparkles,
  Target,
  Timer,
  Trophy,
  type LucideIcon,
} from 'lucide-react'
import type { Achievement, AchievementDef, Tier } from '@/lib/types'
import { cn } from '@/lib/utils'

const ICONS: Record<string, LucideIcon> = {
  flag: Flag,
  'list-checks': ListChecks,
  trophy: Trophy,
  timer: Timer,
  hash: Hash,
  layers: Layers,
  mountain: Mountain,
  target: Target,
  brain: Brain,
  flame: Flame,
  copy: Copy,
  library: Library,
  'book-open': BookOpen,
  'calendar-check': CalendarCheck,
  goal: Goal,
  clock: Clock,
  sparkles: Sparkles,
  award: Award,
}

const TIER_COLOR: Record<Tier, string> = {
  bronze: 'var(--bronze)',
  silver: 'var(--silver)',
  gold: 'var(--gold)',
}

/** The round medallion for a badge. Locked badges are drawn muted with a lock. */
export function AchievementIcon({ achievement, locked = false, size = 44 }: { achievement: AchievementDef; locked?: boolean; size?: number }) {
  const Icon = locked ? Lock : (ICONS[achievement.icon] ?? Award)
  const color = TIER_COLOR[achievement.tier]
  return (
    <div
      className={cn('grid shrink-0 place-items-center rounded-full', locked && 'bg-surface-2 text-ink-3')}
      style={
        locked
          ? { width: size, height: size }
          : {
              width: size,
              height: size,
              color,
              background: `color-mix(in oklab, ${color} 14%, transparent)`,
              boxShadow: `inset 0 0 0 1.5px color-mix(in oklab, ${color} 55%, transparent)`,
            }
      }
      aria-hidden="true"
    >
      <Icon style={{ width: size * 0.45, height: size * 0.45 }} strokeWidth={1.9} />
    </div>
  )
}

export function AchievementCard({ achievement }: { achievement: Achievement }) {
  return (
    <div className={cn('flex gap-3 rounded-xl border border-line p-3.5', achievement.unlocked ? 'bg-surface' : 'bg-transparent')}>
      <AchievementIcon achievement={achievement} locked={!achievement.unlocked} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <p className={cn('truncate text-sm font-semibold', achievement.unlocked ? 'text-ink' : 'text-ink-2')}>{achievement.name}</p>
          <span className="shrink-0 text-xs capitalize text-ink-3">{achievement.tier}</span>
        </div>
        <p className="mt-0.5 text-[13px] leading-snug text-ink-2">{achievement.description}</p>
        {achievement.unlocked ? (
          <p className="mt-1.5 text-xs text-ink-3">
            Unlocked {achievement.unlocked_at ? new Date(achievement.unlocked_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : ''} · +{achievement.xp} XP
          </p>
        ) : (
          <div className="mt-2 flex items-center gap-2">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
              <div className="h-full rounded-full bg-ink-3" style={{ width: `${achievement.progress}%` }} />
            </div>
            <span className="text-xs tabular-nums text-ink-3">
              {achievement.current}/{achievement.target}
            </span>
          </div>
        )}
      </div>
    </div>
  )
}

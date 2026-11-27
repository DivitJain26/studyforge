import { useCallback, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Flame, Goal, TrendingUp, Zap } from 'lucide-react'
import { toast } from 'sonner'
import { AchievementIcon } from '@/components/AchievementBadge'
import type { Rewards } from './types'

function RewardToast({ icon, title, description }: { icon: ReactNode; title: string; description?: string }) {
  return (
    <div className="flex w-[340px] max-w-[calc(100vw-2rem)] items-center gap-3 rounded-xl border border-line bg-surface p-3.5 shadow-pop">
      <div className="shrink-0">{icon}</div>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-ink">{title}</p>
        {description && <p className="mt-0.5 text-[13px] leading-snug text-ink-2">{description}</p>}
      </div>
    </div>
  )
}

const bubble = 'grid size-10 place-items-center rounded-full'

/**
 * Returns a function that reacts to the `rewards` payload attached to any
 * XP-earning API response: refreshes progress data and shows toasts for XP,
 * streaks, daily goals, level-ups and newly unlocked badges.
 *
 * `quiet` skips the plain "+XP" toast (used for per-flashcard reviews, where
 * it would fire every few seconds) but still announces the milestones.
 */
export function useCelebrate() {
  const queryClient = useQueryClient()
  return useCallback(
    (rewards: Rewards | null | undefined, options: { quiet?: boolean; label?: string } = {}) => {
      for (const key of ['dashboard', 'analytics', 'achievements']) {
        void queryClient.invalidateQueries({ queryKey: [key] })
      }
      if (!rewards) return
      if (!options.quiet && rewards.xp_gained > 0) {
        toast.custom(() => (
          <RewardToast
            icon={<div className={`${bubble} bg-brand-soft text-brand`}><Zap className="size-5" /></div>}
            title={`+${rewards.xp_gained} XP`}
            description={options.label ?? `${rewards.level.xp_to_next} XP to level ${rewards.level.level + 1}`}
          />
        ))
      }
      if (rewards.streak.extended) {
        toast.custom(() => (
          <RewardToast
            icon={<div className={`${bubble} bg-streak-soft text-streak`}><Flame className="size-5" /></div>}
            title={rewards.streak.current === 1 ? 'Streak started' : `${rewards.streak.current}-day streak`}
            description={rewards.streak.current === 1 ? 'Study again tomorrow to keep it going.' : 'Today is counted. See you tomorrow.'}
          />
        ))
      }
      if (rewards.goals_completed) {
        toast.custom(() => (
          <RewardToast
            icon={<div className={`${bubble} bg-good-soft text-good`}><Goal className="size-5" /></div>}
            title="Daily goals complete"
            description="Every goal for today is met. Bonus XP added."
          />
        ))
      }
      if (rewards.level_up) {
        toast.custom(
          () => (
            <RewardToast
              icon={<div className={`${bubble} bg-brand-solid text-white`}><TrendingUp className="size-5" /></div>}
              title={`Level ${rewards.level.level} reached`}
              description={`You are now ${/^[aeiou]/i.test(rewards.level.title) ? 'an' : 'a'} ${rewards.level.title}.`}
            />
          ),
          { duration: 6000 },
        )
      }
      for (const achievement of rewards.new_achievements) {
        toast.custom(
          () => (
            <RewardToast
              icon={<AchievementIcon achievement={achievement} size={40} />}
              title={`Badge unlocked: ${achievement.name}`}
              description={`${achievement.description} · +${achievement.xp} XP`}
            />
          ),
          { duration: 6000 },
        )
      }
    },
    [queryClient],
  )
}

import { cn, scoreTone } from '@/lib/utils'

const TONE = { good: 'text-good-ink', warn: 'text-warn-ink', bad: 'text-bad-ink', neutral: 'text-ink-3' }

/** A percentage score, tinted by how good it is (the number itself always carries the meaning). */
export function ScoreText({ score, className }: { score: number | null; className?: string }) {
  return <span className={cn('font-semibold tabular-nums', TONE[scoreTone(score)], className)}>{score === null ? '–' : `${score}%`}</span>
}

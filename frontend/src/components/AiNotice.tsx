import { useQuery } from '@tanstack/react-query'
import { FlaskConical, Info } from 'lucide-react'
import { aiApi } from '@/lib/api'
import type { Coverage } from '@/lib/types'

export function useAiStatus() {
  return useQuery({ queryKey: ['ai-status'], queryFn: aiApi.status, staleTime: 5 * 60_000 })
}

/** Shown wherever content is generated while no AI key is configured on the server. */
export function DemoModeBanner() {
  const { data } = useAiStatus()
  if (!data?.demo) return null
  return (
    <div className="mb-5 flex items-start gap-3 rounded-xl border border-line bg-warn-soft px-4 py-3 text-[13px] leading-relaxed text-warn-ink">
      <FlaskConical className="mt-0.5 size-4 shrink-0" />
      <p>
        <span className="font-semibold">Demo mode.</span> No AI API key is configured, so content is produced by a simple offline generator
        (fill-in-the-blank questions, extracted sentences). Add <code className="font-mono text-xs">ANTHROPIC_API_KEY</code> or{' '}
        <code className="font-mono text-xs">OPENAI_API_KEY</code> to the backend <code className="font-mono text-xs">.env</code> for real AI output.
      </p>
    </div>
  )
}

/** Tells the student when only part of their material fitted into the request. */
export function CoverageNote({ coverage }: { coverage?: Coverage | null }) {
  if (!coverage?.truncated) return null
  const share = Math.round((100 * coverage.used_chars) / coverage.total_chars)
  return (
    <p className="flex items-start gap-2 rounded-lg bg-surface-2 px-3 py-2 text-[13px] text-ink-2">
      <Info className="mt-0.5 size-4 shrink-0" />
      The selected documents were too long to send in full, so about {share}% of the text (the start of each document) was used. Select fewer
      documents for complete coverage.
    </p>
  )
}

export function DemoTag({ demo }: { demo?: boolean }) {
  if (!demo) return null
  return <span className="rounded-md bg-warn-soft px-1.5 py-0.5 text-xs font-medium text-warn-ink">Demo</span>
}

import { Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'

/** Placeholder shown while the AI is working; rotates through status lines so a long wait still feels alive. */
export function Generating({ steps }: { steps: string[] }) {
  const [index, setIndex] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setIndex((current) => Math.min(current + 1, steps.length - 1)), 3500)
    return () => clearInterval(timer)
  }, [steps.length])
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center" role="status" aria-live="polite">
      <div className="relative mb-5 grid size-12 place-items-center rounded-2xl bg-brand-soft text-brand">
        <Sparkles className="size-5 animate-pulse" />
      </div>
      <p className="text-sm font-medium text-ink">{steps[index]}</p>
      <p className="mt-1 text-[13px] text-ink-3">Long documents can take a minute or two.</p>
      <div className="mt-6 w-full max-w-sm space-y-2.5">
        {[92, 78, 85, 60].map((width, row) => (
          <div key={row} className="h-2.5 animate-pulse rounded-full bg-surface-2" style={{ width: `${width}%`, animationDelay: `${row * 150}ms` }} />
        ))}
      </div>
    </div>
  )
}

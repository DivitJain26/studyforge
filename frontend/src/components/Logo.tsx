import { cn } from '@/lib/utils'

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn('size-8', className)} aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="var(--brand-solid)" />
      <rect x="7" y="8" width="13" height="16" rx="3" fill="#fff" opacity="0.45" />
      <rect x="12" y="8" width="13" height="16" rx="3" fill="#fff" />
      <path d="M16 18.5l2.2 2.2 3.8-4.4" fill="none" stroke="var(--brand-solid)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark />
      <span className="text-[17px] font-semibold tracking-tight text-ink">StudyForge</span>
    </span>
  )
}

import type { ReactNode } from 'react'
import { BarChart3, Flame, Layers, ListChecks } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Logo } from '@/components/Logo'

const POINTS = [
  { icon: ListChecks, title: 'Quizzes from your own material', text: 'MCQs and timed practice tests written from the notes, slides and past papers you upload.' },
  { icon: Layers, title: 'Flashcards that schedule themselves', text: 'Spaced repetition brings each card back just before you would forget it.' },
  { icon: BarChart3, title: 'Know exactly what to fix', text: 'Accuracy by subject and topic shows where the marks are being lost.' },
  { icon: Flame, title: 'A streak worth keeping', text: 'Daily goals, XP and levels reward real study - not just opening the app.' },
]

/** Two-column frame shared by the sign-in and sign-up pages. */
export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer: ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-bg lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <div className="flex flex-col px-6 py-8 sm:px-10">
        <Link to="/" className="self-start">
          <Logo />
        </Link>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
          <h1 className="text-2xl font-semibold tracking-tight text-ink">{title}</h1>
          <p className="mt-1.5 text-sm text-ink-2">{subtitle}</p>
          <div className="mt-8">{children}</div>
          <p className="mt-6 text-sm text-ink-2">{footer}</p>
        </div>
      </div>
      <aside className="relative hidden overflow-hidden border-l border-line bg-surface lg:flex lg:flex-col lg:justify-center lg:px-16">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-40 -top-40 size-[520px] rounded-full opacity-60 blur-3xl"
          style={{ background: 'radial-gradient(closest-side, var(--brand-soft), transparent)' }}
        />
        <div className="relative max-w-md">
          <p className="text-sm font-medium text-brand">Study smarter, every day</p>
          <h2 className="mt-3 text-3xl font-semibold leading-tight tracking-tight text-ink">Your course material, turned into a training plan.</h2>
          <ul className="mt-10 space-y-6">
            {POINTS.map((point) => (
              <li key={point.title} className="flex gap-4">
                <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
                  <point.icon className="size-5" strokeWidth={1.9} />
                </div>
                <div>
                  <p className="text-sm font-semibold text-ink">{point.title}</p>
                  <p className="mt-0.5 text-sm leading-relaxed text-ink-2">{point.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  )
}

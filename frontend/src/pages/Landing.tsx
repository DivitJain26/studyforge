import {
  ArrowRight,
  BarChart3,
  CalendarDays,
  Check,
  FileText,
  Flame,
  Layers,
  ListChecks,
  Moon,
  Sparkles,
  Sun,
  Target,
  Trophy,
  Upload,
  Zap,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { Logo } from '@/components/Logo'
import { ButtonLink, IconButton } from '@/components/ui/Button'
import { ProgressBar, Ring } from '@/components/ui/primitives'
import { useAuth } from '@/context/AuthContext'
import { useTheme } from '@/context/ThemeContext'
import { cn } from '@/lib/utils'

const FEATURES = [
  { icon: ListChecks, title: 'MCQs and practice tests', text: 'Exam-style questions written from your material, with an explanation for every answer. Practise freely or sit a timed test.' },
  { icon: Layers, title: 'Flashcards with spaced repetition', text: 'Cards are scheduled for the moment you are about to forget them, so revision time goes where it is needed.' },
  { icon: FileText, title: 'Summaries and explanations', text: 'Condense a 60-slide deck into revision notes, or have any topic explained at the level you choose.' },
  { icon: CalendarDays, title: 'A plan built around you', text: 'Tell it your exam date and daily time. Get a day-by-day schedule that gives your weak topics more room.' },
  { icon: BarChart3, title: 'Analytics that point somewhere', text: 'Accuracy by subject, topic and difficulty over time - so you always know what to fix next.' },
  { icon: Trophy, title: 'Streaks, XP and badges', text: 'Progress you can see. Rewards are tied to real study, never to just opening the app.' },
]

const STEPS = [
  { icon: Upload, title: 'Upload your material', text: 'PDFs, PowerPoint decks, Word documents, plain notes and past question papers.' },
  { icon: Sparkles, title: 'Generate what you need', text: 'Quizzes, flashcards, summaries, explanations and a study plan - grounded in what you uploaded.' },
  { icon: Target, title: 'Practise and track', text: 'Every answer feeds your analytics and recommendations, and keeps your streak alive.' },
]

/** A static, illustrative slice of the dashboard for the hero. */
function ProductPreview() {
  const week = [true, true, true, true, true, false, false]
  const bars = [38, 62, 45, 80, 70, 96, 54]
  return (
    <div className="relative mx-auto mt-16 max-w-5xl">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-10 -top-10 h-64 rounded-full opacity-70 blur-3xl"
        style={{ background: 'radial-gradient(closest-side, var(--brand-soft), transparent)' }}
      />
      <div className="relative rounded-3xl border border-line bg-surface p-3 shadow-pop sm:p-4" aria-hidden="true">
        <div className="grid gap-3 sm:grid-cols-3 sm:gap-4">
          <div className="rounded-2xl border border-line p-5">
            <div className="flex items-center justify-between">
              <p className="text-[13px] font-medium text-ink-2">Study streak</p>
              <Flame className="size-4 text-streak" fill="currentColor" />
            </div>
            <p className="mt-3 text-4xl font-semibold tracking-tight text-ink">
              12 <span className="text-base font-medium text-ink-3">days</span>
            </p>
            <div className="mt-4 flex gap-1.5">
              {week.map((done, index) => (
                <div key={index} className="flex flex-1 flex-col items-center gap-1.5">
                  <div className={cn('grid size-7 place-items-center rounded-full', done ? 'bg-streak text-white' : 'bg-surface-2')}>{done && <Check className="size-3.5" strokeWidth={3} />}</div>
                  <span className="text-[10px] text-ink-3">{'MTWTFSS'[index]}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-2xl border border-line p-5">
            <div className="flex items-center justify-between">
              <p className="text-[13px] font-medium text-ink-2">Level 7 · Scholar</p>
              <Zap className="size-4 text-brand" />
            </div>
            <p className="mt-3 text-4xl font-semibold tracking-tight text-ink">
              1,840 <span className="text-base font-medium text-ink-3">XP</span>
            </p>
            <ProgressBar value={68} className="mt-5" />
            <p className="mt-2 text-xs text-ink-3">160 XP to level 8</p>
          </div>
          <div className="rounded-2xl border border-line p-5">
            <p className="text-[13px] font-medium text-ink-2">Today&apos;s goals</p>
            <div className="mt-3 flex items-center justify-between">
              {[
                { value: 100, label: 'Questions', text: '20/20' },
                { value: 60, label: 'Cards', text: '9/15' },
                { value: 83, label: 'Minutes', text: '25/30' },
              ].map((goal) => (
                <div key={goal.label} className="flex flex-col items-center gap-2">
                  <Ring value={goal.value} size={62} stroke={5} tone={goal.value >= 100 ? 'good' : 'brand'}>
                    <span className="text-[11px] font-semibold tabular-nums text-ink">{goal.text}</span>
                  </Ring>
                  <span className="text-[11px] text-ink-3">{goal.label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="mt-3 grid gap-3 sm:mt-4 sm:grid-cols-5 sm:gap-4">
          <div className="rounded-2xl border border-line p-5 sm:col-span-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">Cell Respiration · Medium</p>
            <p className="mt-2 text-[15px] font-medium leading-snug text-ink">Where in the cell does the Krebs cycle take place?</p>
            <div className="mt-4 grid gap-2">
              {['Cytoplasm', 'Mitochondrial matrix', 'Inner mitochondrial membrane', 'Thylakoid lumen'].map((option, index) => (
                <div
                  key={option}
                  className={cn(
                    'flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-sm',
                    index === 1 ? 'border-good bg-good-soft text-good-ink' : 'border-line text-ink-2',
                  )}
                >
                  <span className={cn('grid size-6 place-items-center rounded-md text-xs font-semibold', index === 1 ? 'bg-good text-white' : 'bg-surface-2 text-ink-3')}>
                    {index === 1 ? <Check className="size-3.5" strokeWidth={3} /> : 'ABCD'[index]}
                  </span>
                  {option}
                </div>
              ))}
            </div>
          </div>
          <div className="flex flex-col rounded-2xl border border-line p-5 sm:col-span-2">
            <p className="text-[13px] font-medium text-ink-2">XP this week</p>
            <div className="mt-4 flex flex-1 items-end gap-2.5">
              {bars.map((height, index) => (
                <div key={index} className="flex flex-1 flex-col items-center gap-2">
                  <div className="flex h-28 w-full items-end justify-center">
                    <div className="w-full max-w-5 rounded-t-[4px]" style={{ height: `${height}%`, background: 'var(--series-1)' }} />
                  </div>
                  <span className="text-[10px] text-ink-3">{'MTWTFSS'[index]}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function Landing() {
  const { user } = useAuth()
  const { theme, toggle } = useTheme()
  const primary = user ? { to: '/dashboard', label: 'Open dashboard' } : { to: '/signup', label: 'Get started free' }

  return (
    <div className="min-h-dvh bg-bg">
      <header className="sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-5">
          <Link to="/">
            <Logo />
          </Link>
          <nav className="ml-4 hidden items-center gap-6 text-sm text-ink-2 md:flex" aria-label="Sections">
            <a href="#features" className="hover:text-ink">Features</a>
            <a href="#how" className="hover:text-ink">How it works</a>
            <a href="#motivation" className="hover:text-ink">Motivation</a>
          </nav>
          <div className="flex-1" />
          <IconButton label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} onClick={toggle}>
            {theme === 'dark' ? <Sun className="size-4.5" /> : <Moon className="size-4.5" />}
          </IconButton>
          {!user && (
            <ButtonLink to="/signin" variant="ghost" className="hidden sm:inline-flex">
              Sign in
            </ButtonLink>
          )}
          <ButtonLink to={primary.to}>{user ? primary.label : 'Get started'}</ButtonLink>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-5 pb-20 pt-16 sm:pt-24">
          <div className="mx-auto max-w-3xl text-center">
            <p className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-1.5 text-[13px] font-medium text-ink-2">
              <Sparkles className="size-3.5 text-brand" /> An AI study coach built on your own notes
            </p>
            <h1 className="mt-6 text-balance text-4xl font-semibold leading-[1.08] tracking-tight text-ink sm:text-6xl">
              Turn your notes into exam&#8209;ready practice.
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-pretty text-lg leading-relaxed text-ink-2">
              Upload lecture slides, notes and past papers. StudyForge writes the quizzes, flashcards and summaries, tracks what you get wrong, and
              tells you what to study next.
            </p>
            <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
              <ButtonLink to={primary.to} size="lg" icon={null}>
                {primary.label} <ArrowRight className="size-4" />
              </ButtonLink>
              {!user && (
                <ButtonLink to="/signin" size="lg" variant="secondary">
                  I have an account
                </ButtonLink>
              )}
            </div>
            <p className="mt-5 text-[13px] text-ink-3">Works with PDF, PPT and PPTX, DOCX, TXT and pasted notes.</p>
          </div>
          <ProductPreview />
        </section>

        <section id="features" className="border-y border-line bg-surface py-20">
          <div className="mx-auto max-w-6xl px-5">
            <div className="max-w-2xl">
              <p className="text-sm font-medium text-brand">Everything for revision, in one place</p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight text-ink">One upload. Six ways to study it.</h2>
            </div>
            <div className="mt-12 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((feature) => (
                <div key={feature.title}>
                  <div className="grid size-11 place-items-center rounded-xl bg-brand-soft text-brand">
                    <feature.icon className="size-5" strokeWidth={1.9} />
                  </div>
                  <h3 className="mt-4 text-base font-semibold text-ink">{feature.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-2">{feature.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="how" className="mx-auto max-w-6xl px-5 py-20">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-brand">How it works</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-ink">From a folder of files to a daily routine.</h2>
          </div>
          <ol className="mt-12 grid gap-5 md:grid-cols-3">
            {STEPS.map((step, index) => (
              <li key={step.title} className="rounded-2xl border border-line bg-surface p-6">
                <div className="flex items-center justify-between">
                  <div className="grid size-11 place-items-center rounded-xl bg-surface-2 text-ink">
                    <step.icon className="size-5" strokeWidth={1.9} />
                  </div>
                  <span className="font-mono text-sm text-ink-3">0{index + 1}</span>
                </div>
                <h3 className="mt-5 text-base font-semibold text-ink">{step.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-2">{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="motivation" className="border-t border-line bg-surface py-20">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 lg:grid-cols-2">
            <div>
              <p className="text-sm font-medium text-streak">Motivation that respects your time</p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight text-ink">A streak you earn by studying, not by logging in.</h2>
              <p className="mt-4 text-base leading-relaxed text-ink-2">
                A day only counts when you do real work: finish a quiz, complete a task from your plan, or review a handful of flashcards. XP scales
                with what you get right, and levels take longer the further you go.
              </p>
              <ul className="mt-7 space-y-3.5">
                {[
                  'Daily goals you set yourself, with a bonus for hitting all of them',
                  'Badges for milestones that mean something - 100 questions, a perfect score, a 30-day streak',
                  'Your study day follows your own time zone, so late-night sessions still count',
                ].map((line) => (
                  <li key={line} className="flex gap-3 text-sm text-ink">
                    <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-good-soft text-good">
                      <Check className="size-3" strokeWidth={3} />
                    </span>
                    {line}
                  </li>
                ))}
              </ul>
            </div>
            <div className="grid gap-4 sm:grid-cols-2" aria-hidden="true">
              {[
                { icon: Flame, tone: 'var(--streak)', title: 'On Fire', text: 'Reach a 7-day study streak', tier: 'Silver' },
                { icon: Target, tone: 'var(--gold)', title: 'Flawless', text: 'Score 100% on a quiz', tier: 'Gold' },
                { icon: Layers, tone: 'var(--bronze)', title: 'Card Shark', text: 'Review 50 flashcards', tier: 'Bronze' },
                { icon: Trophy, tone: 'var(--silver)', title: 'Quiz Regular', text: 'Complete 10 quizzes', tier: 'Silver' },
              ].map((badge) => (
                <div key={badge.title} className="flex items-center gap-4 rounded-2xl border border-line bg-bg p-5">
                  <div
                    className="grid size-12 shrink-0 place-items-center rounded-full"
                    style={{
                      color: badge.tone,
                      background: `color-mix(in oklab, ${badge.tone} 14%, transparent)`,
                      boxShadow: `inset 0 0 0 1.5px color-mix(in oklab, ${badge.tone} 55%, transparent)`,
                    }}
                  >
                    <badge.icon className="size-5" strokeWidth={1.9} />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-ink">{badge.title}</p>
                    <p className="text-[13px] text-ink-2">{badge.text}</p>
                    <p className="mt-1 text-xs text-ink-3">{badge.tier}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-20">
          <div className="rounded-3xl border border-line bg-surface px-6 py-14 text-center sm:px-12">
            <h2 className="mx-auto max-w-xl text-balance text-3xl font-semibold tracking-tight text-ink">Your next exam is already in your notes.</h2>
            <p className="mx-auto mt-3 max-w-lg text-base text-ink-2">Upload one document and take your first quiz in a couple of minutes.</p>
            <div className="mt-8 flex justify-center">
              <ButtonLink to={primary.to} size="lg">
                {primary.label} <ArrowRight className="size-4" />
              </ButtonLink>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-8 text-[13px] text-ink-3">
          <Logo className="[&_svg]:size-6 [&>span]:text-sm" />
          <p>Built for students. Study material stays in your own account.</p>
        </div>
      </footer>
    </div>
  )
}

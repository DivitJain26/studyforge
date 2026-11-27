import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  BarChart3,
  CalendarDays,
  Flame,
  FolderOpen,
  Layers,
  LayoutDashboard,
  Lightbulb,
  ListChecks,
  LogOut,
  Menu,
  Moon,
  Sparkles,
  Sun,
  User as UserIcon,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Logo } from '@/components/Logo'
import { IconButton } from '@/components/ui/Button'
import { ProgressBar } from '@/components/ui/primitives'
import { useAuth } from '@/context/AuthContext'
import { useTheme } from '@/context/ThemeContext'
import { progressApi } from '@/lib/api'
import { cn, compact, initials } from '@/lib/utils'

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
}

const NAV: { heading?: string; items: NavItem[] }[] = [
  {
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/analytics', label: 'Analytics', icon: BarChart3 },
    ],
  },
  {
    heading: 'Study',
    items: [
      { to: '/documents', label: 'Documents', icon: FolderOpen },
      { to: '/study', label: 'AI Study', icon: Sparkles },
      { to: '/practice', label: 'Practice', icon: ListChecks },
      { to: '/flashcards', label: 'Flashcards', icon: Layers },
    ],
  },
  {
    heading: 'Plan',
    items: [
      { to: '/plan', label: 'Study Plan', icon: CalendarDays },
      { to: '/recommendations', label: 'Recommendations', icon: Lightbulb },
    ],
  },
]

export const AVATAR_BG: Record<string, string> = {
  indigo: '#5b5bd6',
  blue: '#2370cd',
  teal: '#0e8f83',
  amber: '#b7791f',
  rose: '#c43d6b',
  violet: '#7c4dcc',
}

export function Avatar({ name, color, size = 32 }: { name: string; color: string; size?: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full font-semibold text-white"
      style={{ width: size, height: size, background: AVATAR_BG[color] ?? AVATAR_BG.blue, fontSize: size * 0.38 }}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  )
}

/** Shared by every page that shows level/streak; cached, so it costs one request. */
export function useDashboard() {
  return useQuery({ queryKey: ['dashboard'], queryFn: progressApi.dashboard })
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { data } = useDashboard()
  return (
    <div className="flex h-full flex-col">
      <Link to="/dashboard" className="flex h-16 items-center px-5" onClick={onNavigate}>
        <Logo />
      </Link>
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-2" aria-label="Main">
        {NAV.map((group, index) => (
          <div key={index}>
            {group.heading && <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-ink-3">{group.heading}</p>}
            <ul className="space-y-0.5">
              {group.items.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                        isActive ? 'bg-brand-soft text-brand-ink' : 'text-ink-2 hover:bg-surface-2 hover:text-ink',
                      )
                    }
                  >
                    <item.icon className="size-4.5 shrink-0" strokeWidth={1.9} />
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      {data && (
        <Link to="/profile" onClick={onNavigate} className="m-3 rounded-xl border border-line p-3.5 transition-colors hover:bg-surface-2">
          <div className="flex items-baseline justify-between">
            <p className="text-sm font-semibold text-ink">Level {data.level.level}</p>
            <p className="text-xs text-ink-3">{data.level.title}</p>
          </div>
          <ProgressBar value={data.level.progress} className="mt-2.5 h-1.5" label="Progress to next level" />
          <p className="mt-2 text-xs text-ink-3">
            {data.level.xp_to_next.toLocaleString()} XP to level {data.level.level + 1}
          </p>
        </Link>
      )}
    </div>
  )
}

function UserMenu() {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !ref.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])

  if (!user) return null
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
        className="rounded-full ring-offset-2 ring-offset-bg transition hover:ring-2 hover:ring-line-strong"
      >
        <Avatar name={user.name} color={user.avatar_color} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-11 z-40 w-60 animate-pop rounded-xl border border-line bg-surface p-1.5 shadow-pop">
          <div className="px-3 py-2.5">
            <p className="truncate text-sm font-semibold text-ink">{user.name}</p>
            <p className="truncate text-[13px] text-ink-3">{user.email}</p>
          </div>
          <div className="my-1 h-px bg-line" />
          <Link role="menuitem" to="/profile" onClick={() => setOpen(false)} className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-ink-2 hover:bg-surface-2 hover:text-ink">
            <UserIcon className="size-4" /> Profile and goals
          </Link>
          <button
            role="menuitem"
            type="button"
            onClick={async () => {
              await signOut()
              navigate('/')
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-ink-2 hover:bg-surface-2 hover:text-ink"
          >
            <LogOut className="size-4" /> Sign out
          </button>
        </div>
      )}
    </div>
  )
}

export function AppLayout() {
  const [drawer, setDrawer] = useState(false)
  const { theme, toggle } = useTheme()
  const { data } = useDashboard()
  const location = useLocation()

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [location.pathname])

  return (
    <div className="min-h-dvh bg-bg">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 border-r border-line bg-surface lg:block">
        <Sidebar />
      </aside>

      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 animate-fade bg-black/50" onClick={() => setDrawer(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] border-r border-line bg-surface shadow-pop">
            <IconButton label="Close menu" className="absolute right-3 top-3.5" onClick={() => setDrawer(false)}>
              <X className="size-5" />
            </IconButton>
            <Sidebar onNavigate={() => setDrawer(false)} />
          </aside>
        </div>
      )}

      <div className="lg:pl-60">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-line bg-bg/85 px-4 backdrop-blur-md sm:px-6">
          <IconButton label="Open menu" className="lg:hidden" onClick={() => setDrawer(true)}>
            <Menu className="size-5" />
          </IconButton>
          <Link to="/dashboard" className="lg:hidden">
            <Logo className="[&>span]:hidden sm:[&>span]:inline" />
          </Link>
          <div className="flex-1" />
          {data && (
            <>
              <Link
                to="/dashboard"
                title={data.streak.today_done ? 'Streak secured for today' : data.streak.at_risk ? 'Study today to keep your streak' : 'Current study streak'}
                className={cn(
                  'flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold tabular-nums transition-colors',
                  data.streak.current > 0 ? 'border-transparent bg-streak-soft text-streak' : 'border-line text-ink-3 hover:text-ink-2',
                )}
              >
                <Flame className="size-4" fill={data.streak.today_done ? 'currentColor' : 'none'} />
                {data.streak.current}
                <span className="sr-only">day streak</span>
              </Link>
              <Link to="/profile" title="Total experience points" className="flex h-9 items-center gap-1.5 rounded-full border border-line px-3 text-sm font-semibold tabular-nums text-ink transition-colors hover:bg-surface-2">
                <Zap className="size-4 text-brand" />
                {compact(data.level.xp)}
                <span className="font-normal text-ink-3">XP</span>
              </Link>
            </>
          )}
          <IconButton label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} onClick={toggle}>
            {theme === 'dark' ? <Sun className="size-4.5" /> : <Moon className="size-4.5" />}
          </IconButton>
          <UserMenu />
        </header>
        <main className="mx-auto w-full max-w-[1200px] px-4 py-6 sm:px-6 sm:py-8">
          <div key={location.pathname} className="animate-rise">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}

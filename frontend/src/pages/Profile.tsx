import { useEffect, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Flame, LogOut, Moon, Sun, Zap } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { AchievementCard } from '@/components/AchievementBadge'
import { Avatar, AVATAR_BG, useDashboard } from '@/components/layout/AppLayout'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader, Field, Input, PageHeader, ProgressBar, Segmented, Skeleton, Slider, Textarea } from '@/components/ui/primitives'
import { useAuth } from '@/context/AuthContext'
import { useTheme } from '@/context/ThemeContext'
import { authApi, progressApi } from '@/lib/api'
import { errorMessage, fieldErrors, tokenStore } from '@/lib/http'
import type { GoalSettings, User } from '@/lib/types'
import { cn } from '@/lib/utils'

function AccountSection() {
  const { user, setUser } = useAuth()
  if (!user) return null
  return <AccountForm user={user} onSaved={setUser} />
}

function AccountForm({ user, onSaved }: { user: User; onSaved: (user: User) => void }) {
  const [form, setForm] = useState({ name: user.name, bio: user.bio, education_level: user.education_level, target_exam: user.target_exam, avatar_color: user.avatar_color })

  const save = useMutation({
    mutationFn: () => authApi.updateMe({ ...form, name: form.name.trim() }),
    onSuccess: (updated) => {
      onSaved(updated)
      toast.success('Profile saved')
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const dirty = (Object.keys(form) as (keyof typeof form)[]).some((key) => form[key] !== user[key])
  const submit = (event: FormEvent) => {
    event.preventDefault()
    save.mutate()
  }

  return (
    <Card className="p-6">
      <CardHeader title="Account" description="How you appear in StudyForge." />
      <form onSubmit={submit} className="mt-5 space-y-4">
        <div className="flex items-center gap-4">
          <Avatar name={form.name || user.name} color={form.avatar_color} size={56} />
          <div>
            <p className="mb-2 text-[13px] font-medium text-ink">Avatar colour</p>
            <div className="flex gap-2" role="radiogroup" aria-label="Avatar colour">
              {Object.entries(AVATAR_BG).map(([name, color]) => (
                <button
                  key={name}
                  type="button"
                  role="radio"
                  aria-checked={form.avatar_color === name}
                  aria-label={name}
                  onClick={() => setForm({ ...form, avatar_color: name })}
                  className={cn('grid size-7 place-items-center rounded-full text-white ring-offset-2 ring-offset-surface transition', form.avatar_color === name && 'ring-2 ring-ink')}
                  style={{ background: color }}
                >
                  {form.avatar_color === name && <Check className="size-3.5" strokeWidth={3} />}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name">{(id) => <Input id={id} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} maxLength={80} />}</Field>
          <Field label="Email" hint="Used to sign in.">
            {(id) => <Input id={id} value={user.email} disabled readOnly />}
          </Field>
          <Field label="Studying">
            {(id) => <Input id={id} value={form.education_level} onChange={(event) => setForm({ ...form, education_level: event.target.value })} placeholder="e.g. 2nd year BSc Biology" maxLength={80} />}
          </Field>
          <Field label="Target exam">
            {(id) => <Input id={id} value={form.target_exam} onChange={(event) => setForm({ ...form, target_exam: event.target.value })} placeholder="e.g. Finals, June" maxLength={120} />}
          </Field>
        </div>
        <Field label="About" hint={`${form.bio.length}/280`}>
          {(id) => <Textarea id={id} rows={3} value={form.bio} onChange={(event) => setForm({ ...form, bio: event.target.value })} maxLength={280} placeholder="What are you working towards?" />}
        </Field>
        <div className="flex justify-end">
          <Button type="submit" loading={save.isPending} disabled={!dirty || form.name.trim().length < 2}>
            Save profile
          </Button>
        </div>
      </form>
    </Card>
  )
}

function GoalsSection() {
  const { data } = useQuery({ queryKey: ['goals'], queryFn: progressApi.goals })
  return (
    <Card className="scroll-mt-24 p-6" id="goals">
      <CardHeader title="Daily goals" description="Hit all of them in a day for bonus XP. Set a goal to 0 to switch it off." />
      {data ? <GoalsForm key={JSON.stringify(data.goals)} settings={data} /> : <Skeleton className="mt-5 h-40" />}
    </Card>
  )
}

const GOAL_ROWS = [
  { key: 'questions', label: 'Questions answered', max: 100, suffix: '' },
  { key: 'flashcards', label: 'Flashcards reviewed', max: 100, suffix: '' },
  { key: 'minutes', label: 'Minutes studied', max: 180, suffix: ' min' },
] as const

function GoalsForm({ settings }: { settings: GoalSettings }) {
  const queryClient = useQueryClient()
  const [goals, setGoals] = useState(settings.goals)

  const save = useMutation({
    mutationFn: () => progressApi.setGoals(goals),
    onSuccess: (result) => {
      queryClient.setQueryData(['goals'], result)
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      toast.success('Daily goals updated')
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const unchanged = GOAL_ROWS.every((row) => goals[row.key] === settings.goals[row.key])
  const allOff = GOAL_ROWS.every((row) => goals[row.key] === 0)
  return (
    <div className="mt-5 space-y-5">
      {GOAL_ROWS.map((row) => (
        <Field key={row.key} label={row.label}>
          {(id) => (
            <Slider id={id} min={0} max={Math.min(settings.limits[row.key], row.max)} step={5} value={goals[row.key]} onChange={(value) => setGoals({ ...goals, [row.key]: value })} suffix={row.suffix} />
          )}
        </Field>
      ))}
      {allOff && <p className="text-[13px] text-warn-ink">Keep at least one goal above zero.</p>}
      <div className="flex justify-end">
        <Button onClick={() => save.mutate()} loading={save.isPending} disabled={unchanged || allOff}>
          Save goals
        </Button>
      </div>
    </div>
  )
}

function BadgesSection() {
  const { data, isPending } = useQuery({ queryKey: ['achievements'], queryFn: progressApi.achievements })
  return (
    <Card className="scroll-mt-24 p-6" id="badges">
      <CardHeader title="Badges" description={data ? `${data.unlocked} of ${data.total} unlocked` : 'Milestones you have reached'} />
      {isPending || !data ? (
        <Skeleton className="mt-5 h-64" />
      ) : (
        <ul className="mt-5 grid gap-3 sm:grid-cols-2">
          {[...data.items].sort((a, b) => Number(b.unlocked) - Number(a.unlocked) || b.progress - a.progress).map((achievement) => (
            <li key={achievement.id}>
              <AchievementCard achievement={achievement} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function PasswordSection() {
  const [form, setForm] = useState({ current_password: '', new_password: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const change = useMutation({
    mutationFn: () => authApi.changePassword(form),
    onSuccess: (tokens) => {
      tokenStore.set(tokens) // other sessions were signed out; this one continues
      setForm({ current_password: '', new_password: '' })
      setErrors({})
      toast.success('Password changed. Other devices have been signed out.')
    },
    onError: (error) => {
      const fields = fieldErrors(error)
      setErrors(fields)
      if (Object.keys(fields).length === 0) toast.error(errorMessage(error))
    },
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    change.mutate()
  }
  return (
    <Card className="p-6">
      <CardHeader title="Password" />
      <form onSubmit={submit} className="mt-5 space-y-4">
        <Field label="Current password" error={errors.current_password}>
          {(id) => <Input id={id} type="password" autoComplete="current-password" value={form.current_password} onChange={(event) => setForm({ ...form, current_password: event.target.value })} />}
        </Field>
        <Field label="New password" error={errors.new_password} hint="At least 8 characters, with letters and numbers or symbols.">
          {(id) => <Input id={id} type="password" autoComplete="new-password" value={form.new_password} onChange={(event) => setForm({ ...form, new_password: event.target.value })} />}
        </Field>
        <div className="flex justify-end">
          <Button type="submit" variant="secondary" loading={change.isPending} disabled={!form.current_password || form.new_password.length < 8}>
            Change password
          </Button>
        </div>
      </form>
    </Card>
  )
}

export default function Profile() {
  const { user, signOut } = useAuth()
  const { theme, setTheme } = useTheme()
  const { data } = useDashboard()
  const navigate = useNavigate()
  const location = useLocation()

  // Support links such as /profile#goals from the dashboard.
  useEffect(() => {
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' })
  }, [location.hash])

  if (!user) return null
  return (
    <div>
      <PageHeader title="Profile" description="Your account, daily goals and the badges you have earned." />

      <Card className="mb-5 p-6">
        <div className="flex flex-wrap items-center gap-5">
          <Avatar name={user.name} color={user.avatar_color} size={64} />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-xl font-semibold tracking-tight text-ink">{user.name}</h2>
            <p className="truncate text-sm text-ink-2">
              {user.email} · joined {new Date(user.created_at).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
            </p>
          </div>
          {data && (
            <div className="flex gap-6">
              <div>
                <p className="flex items-center gap-1.5 text-xs text-ink-3">
                  <Zap className="size-3.5 text-brand" /> Level
                </p>
                <p className="text-xl font-semibold text-ink">
                  {data.level.level} <span className="text-sm font-normal text-ink-2">{data.level.title}</span>
                </p>
              </div>
              <div>
                <p className="flex items-center gap-1.5 text-xs text-ink-3">
                  <Flame className="size-3.5 text-streak" /> Streak
                </p>
                <p className="text-xl font-semibold text-ink">
                  {data.streak.current} <span className="text-sm font-normal text-ink-2">best {data.streak.longest}</span>
                </p>
              </div>
            </div>
          )}
        </div>
        {data && (
          <div className="mt-5">
            <div className="mb-1.5 flex justify-between text-xs text-ink-3">
              <span>{data.level.xp.toLocaleString()} XP</span>
              <span>
                {data.level.xp_to_next} XP to level {data.level.level + 1}
              </span>
            </div>
            <ProgressBar value={data.level.progress} label="Progress to next level" />
          </div>
        )}
      </Card>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <div className="space-y-5">
          <AccountSection />
          <PasswordSection />
          <Card className="p-6">
            <CardHeader title="Appearance and session" />
            <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
              <Segmented
                label="Theme"
                value={theme}
                onChange={setTheme}
                options={[
                  { value: 'light', label: (<><Sun className="size-3.5" /> Light</>) },
                  { value: 'dark', label: (<><Moon className="size-3.5" /> Dark</>) },
                ]}
              />
              <Button
                variant="danger"
                icon={<LogOut className="size-4" />}
                onClick={async () => {
                  await signOut()
                  navigate('/')
                }}
              >
                Sign out
              </Button>
            </div>
            <p className="mt-4 text-xs text-ink-3">Your study day follows this device&apos;s time zone ({Intl.DateTimeFormat().resolvedOptions().timeZone}).</p>
          </Card>
        </div>
        <div className="space-y-5">
          <GoalsSection />
          <BadgesSection />
        </div>
      </div>
    </div>
  )
}

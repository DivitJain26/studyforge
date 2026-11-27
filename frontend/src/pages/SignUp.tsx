import { useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/primitives'
import { useAuth } from '@/context/AuthContext'
import { errorMessage, fieldErrors } from '@/lib/http'
import { AuthShell } from './AuthShell'

export default function SignUp() {
  const { signUp } = useAuth()
  const location = useLocation()
  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (key: keyof typeof form) => (event: { target: { value: string } }) => setForm({ ...form, [key]: event.target.value })

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    setErrors({})
    setBusy(true)
    try {
      await signUp(form.name.trim(), form.email.trim(), form.password)
    } catch (caught) {
      const fields = fieldErrors(caught)
      setErrors(fields)
      if (Object.keys(fields).length === 0) setError(errorMessage(caught, 'Could not create your account. Please try again.'))
      setBusy(false)
    }
  }

  return (
    <AuthShell
      title="Create your account"
      subtitle="Free to use. Bring your notes and start practising in minutes."
      footer={
        <>
          Already have an account?{' '}
          <Link to="/signin" state={location.state} className="font-medium text-brand hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Name" error={errors.name}>
          {(id) => <Input id={id} autoComplete="name" required autoFocus value={form.name} onChange={set('name')} placeholder="Alex Morgan" />}
        </Field>
        <Field label="Email" error={errors.email}>
          {(id) => <Input id={id} type="email" autoComplete="email" required value={form.email} onChange={set('email')} placeholder="you@example.com" />}
        </Field>
        <Field label="Password" error={errors.password} hint="At least 8 characters, with letters and numbers or symbols.">
          {(id) => <Input id={id} type="password" autoComplete="new-password" required minLength={8} value={form.password} onChange={set('password')} />}
        </Field>
        {error && (
          <p role="alert" className="rounded-lg bg-bad-soft px-3 py-2 text-[13px] text-bad-ink">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!form.name || !form.email || form.password.length < 8}>
          Create account
        </Button>
      </form>
    </AuthShell>
  )
}

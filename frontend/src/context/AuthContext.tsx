import axios from 'axios'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { authApi, progressApi } from '@/lib/api'
import { SESSION_ENDED_EVENT, tokenStore } from '@/lib/http'
import type { AuthSession, User } from '@/lib/types'

interface AuthValue {
  user: User | null
  /** True while a stored session is being verified on first load. */
  loading: boolean
  /** The stored session could not be verified because the server is unreachable. */
  unreachable: boolean
  retry: () => void
  signIn: (email: string, password: string) => Promise<void>
  signUp: (name: string, email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  setUser: (user: User) => void
}

const AuthContext = createContext<AuthValue | null>(null)

/** Streaks follow the student's local calendar, so the backend needs their time zone. */
function syncTimezone() {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone
  if (timezone) progressApi.setTimezone(timezone).catch(() => undefined)
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [hasSession, setHasSession] = useState(() => Boolean(tokenStore.refresh))

  const me = useQuery({
    queryKey: ['me'],
    queryFn: authApi.me,
    enabled: hasSession,
    staleTime: Infinity,
    retry: false,
  })

  useEffect(() => {
    if (me.isSuccess) syncTimezone()
  }, [me.isSuccess])

  const endSession = useCallback(() => {
    tokenStore.clear()
    setHasSession(false)
    queryClient.clear()
  }, [queryClient])

  // The HTTP layer fires this when a refresh token is rejected (expired or revoked).
  useEffect(() => {
    const onEnded = () => {
      endSession()
      toast.info('Your session has ended. Please sign in again.')
    }
    window.addEventListener(SESSION_ENDED_EVENT, onEnded)
    return () => window.removeEventListener(SESSION_ENDED_EVENT, onEnded)
  }, [endSession])

  const startSession = useCallback(
    (session: AuthSession) => {
      queryClient.clear()
      tokenStore.set(session)
      queryClient.setQueryData(['me'], session.user)
      setHasSession(true)
    },
    [queryClient],
  )

  // Only a real answer from the server (401, account deleted) ends the session;
  // a network failure must not sign the student out.
  const rejected = me.isError && axios.isAxiosError(me.error) && Boolean(me.error.response)
  const active = hasSession && !rejected

  // Stored tokens the server no longer accepts are useless: drop them.
  useEffect(() => {
    if (hasSession && rejected) tokenStore.clear()
  }, [hasSession, rejected])

  const value = useMemo<AuthValue>(
    () => ({
      user: active ? (me.data ?? null) : null,
      loading: active && me.isPending,
      unreachable: active && me.isError,
      retry: () => void me.refetch(),
      signIn: async (email, password) => startSession(await authApi.signin({ email, password })),
      signUp: async (name, email, password) => startSession(await authApi.signup({ name, email, password })),
      signOut: async () => {
        const refresh = tokenStore.refresh
        if (refresh) await authApi.logout(refresh).catch(() => undefined) // revoke server-side, best effort
        endSession()
      },
      setUser: (user) => queryClient.setQueryData(['me'], user),
    }),
    [active, me, startSession, endSession, queryClient],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}

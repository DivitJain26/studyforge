import axios, { AxiosError, type AxiosRequestConfig, type InternalAxiosRequestConfig } from 'axios'
import type { Tokens } from './types'

/**
 * Where each microservice lives.
 *
 * With no configuration every service is reached on the current origin under
 * /api/<service> - the Vite dev proxy (or an nginx / Vercel-rewrite gateway)
 * routes the prefix to the right backend. Setting VITE_*_SERVICE_URL points a
 * service at its own deployment instead.
 */
const origin = (value: string | undefined) => (value ?? '').trim().replace(/\/+$/, '')

export const SERVICES = {
  auth: `${origin(import.meta.env.VITE_AUTH_SERVICE_URL)}/api/auth`,
  documents: `${origin(import.meta.env.VITE_DOCUMENT_SERVICE_URL)}/api/documents`,
  ai: `${origin(import.meta.env.VITE_AI_SERVICE_URL)}/api/ai`,
  study: `${origin(import.meta.env.VITE_STUDY_SERVICE_URL)}/api/study`,
  progress: `${origin(import.meta.env.VITE_PROGRESS_SERVICE_URL)}/api/progress`,
} as const

// --- Token storage ----------------------------------------------------------

const ACCESS_KEY = 'sf.access'
const REFRESH_KEY = 'sf.refresh'
export const SESSION_ENDED_EVENT = 'sf:session-ended'

export const tokenStore = {
  get access() {
    return localStorage.getItem(ACCESS_KEY)
  },
  get refresh() {
    return localStorage.getItem(REFRESH_KEY)
  },
  set(tokens: Tokens) {
    localStorage.setItem(ACCESS_KEY, tokens.access)
    localStorage.setItem(REFRESH_KEY, tokens.refresh)
  },
  clear() {
    localStorage.removeItem(ACCESS_KEY)
    localStorage.removeItem(REFRESH_KEY)
  },
}

// --- Axios instance with transparent token refresh --------------------------

export const http = axios.create({ headers: { Accept: 'application/json' } })

http.interceptors.request.use((config) => {
  const token = tokenStore.access
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

let refreshing: Promise<string> | null = null

/** Exchange the refresh token for a new pair. Concurrent callers share one request. */
function refreshAccessToken(): Promise<string> {
  if (!refreshing) {
    const refresh = tokenStore.refresh
    refreshing = (
      refresh
        ? axios.post<Tokens>(`${SERVICES.auth}/refresh`, { refresh }).then((response) => {
            tokenStore.set(response.data)
            return response.data.access
          })
        : Promise.reject(new Error('No refresh token'))
    ).finally(() => {
      refreshing = null
    })
  }
  return refreshing
}

type RetriableConfig = InternalAxiosRequestConfig & { _retried?: boolean }

http.interceptors.response.use(undefined, async (error: AxiosError) => {
  const config = error.config as RetriableConfig | undefined
  const isAuthCall = config?.url?.startsWith(SERVICES.auth) && /\/(signin|signup|refresh|logout)$/.test(config.url ?? '')
  if (error.response?.status !== 401 || !config || config._retried || isAuthCall) {
    throw error
  }
  config._retried = true
  try {
    const access = await refreshAccessToken()
    config.headers.Authorization = `Bearer ${access}`
    return await http.request(config)
  } catch {
    tokenStore.clear()
    window.dispatchEvent(new Event(SESSION_ENDED_EVENT))
    throw error
  }
})

export async function request<T>(config: AxiosRequestConfig): Promise<T> {
  const response = await http.request<T>(config)
  return response.data
}

/** A message fit to show the user, whatever went wrong. */
export function errorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { detail?: unknown } | undefined
    if (typeof data?.detail === 'string' && data.detail) return data.detail
    if (error.response?.status === 413) return 'That file is too large for the server to accept.'
    if (error.code === 'ERR_NETWORK' || !error.response) {
      return 'Cannot reach the server. Check that the backend services are running.'
    }
    if (error.response.status >= 500) return 'The server ran into a problem. Please try again.'
  }
  return fallback
}

/** Per-field validation messages from a 400 response, if any. */
export function fieldErrors(error: unknown): Record<string, string> {
  if (!axios.isAxiosError(error)) return {}
  const errors = (error.response?.data as { errors?: Record<string, unknown> } | undefined)?.errors
  if (!errors || typeof errors !== 'object') return {}
  const out: Record<string, string> = {}
  for (const [field, value] of Object.entries(errors)) {
    out[field] = Array.isArray(value) ? String(value[0]) : String(value)
  }
  return out
}

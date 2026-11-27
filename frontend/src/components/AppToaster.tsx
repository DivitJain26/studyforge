import type { CSSProperties } from 'react'
import { Toaster } from 'sonner'
import { useTheme } from '@/context/ThemeContext'

/** Toast container. Plain toasts (success, error, info) take the app's surface colours; reward toasts bring their own markup. */
export function AppToaster() {
  const { theme } = useTheme()
  return (
    <Toaster
      theme={theme}
      position="bottom-right"
      gap={10}
      toastOptions={{ duration: 4000 }}
      style={
        {
          '--normal-bg': 'var(--surface)',
          '--normal-text': 'var(--text)',
          '--normal-border': 'var(--border)',
          '--border-radius': '12px',
          fontFamily: 'var(--font-sans)',
        } as CSSProperties
      }
    />
  )
}

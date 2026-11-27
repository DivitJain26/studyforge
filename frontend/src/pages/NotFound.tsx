import { Compass } from 'lucide-react'
import { ButtonLink } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/primitives'

export default function NotFound() {
  return (
    <div className="grid min-h-dvh place-items-center bg-bg">
      <EmptyState
        icon={<Compass className="size-5" />}
        title="Page not found"
        description="That address does not lead anywhere in StudyForge."
        action={<ButtonLink to="/dashboard">Go to dashboard</ButtonLink>}
      />
    </div>
  )
}

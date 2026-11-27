import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { cn } from '@/lib/utils'

/** Renders AI-written Markdown. react-markdown never injects raw HTML, so model output is safe to show. */
export function Markdown({ children, className }: { children: string; className?: string }) {
  return (
    <div className={cn('prose-sf', className)}>
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{children}</ReactMarkdown>
    </div>
  )
}

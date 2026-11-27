import type { RecItem } from './types'

/** Where a recommendation's call-to-action leads, with the topic carried along to pre-fill the form. */
export function actionTarget(item: Pick<RecItem, 'action' | 'topic'>): { to: string; label: string } | null {
  const topic = item.topic ? `&topic=${encodeURIComponent(item.topic)}` : ''
  switch (item.action) {
    case 'quiz':
      return { to: `/practice?new=1${topic}`, label: 'Generate a quiz' }
    case 'flashcards':
      return { to: `/flashcards?new=1${topic}`, label: 'Make flashcards' }
    case 'explain':
      return { to: `/study?tab=explain${topic}`, label: 'Explain this topic' }
    case 'summary':
      return { to: '/study?tab=summaries', label: 'Create a summary' }
    case 'plan':
      return { to: '/plan?new=1', label: 'Create a study plan' }
    case 'upload':
      return { to: '/documents?upload=1', label: 'Upload material' }
    default:
      return null
  }
}

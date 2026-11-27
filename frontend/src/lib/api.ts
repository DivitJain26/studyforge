import { request, SERVICES, http } from './http'
import type {
  AchievementList,
  ActivityItem,
  AiStatus,
  Analytics,
  Attempt,
  AttemptSummary,
  AuthSession,
  CheckResult,
  Dashboard,
  Deck,
  DeckSummary,
  Doc,
  DocKind,
  Explanation,
  ExplanationListItem,
  Flashcard,
  GoalSettings,
  Quiz,
  QuizMode,
  QuizSummary,
  Rating,
  Recommendations,
  StudyOverview,
  StudyPlan,
  StudyPlanSummary,
  Summary,
  SummaryListItem,
  Tokens,
  User,
  WithRewards,
} from './types'

const { auth, documents, ai, study, progress } = SERVICES

// --- Auth service -----------------------------------------------------------

export const authApi = {
  signup: (data: { name: string; email: string; password: string }) =>
    request<AuthSession>({ method: 'POST', url: `${auth}/signup`, data }),
  signin: (data: { email: string; password: string }) =>
    request<AuthSession>({ method: 'POST', url: `${auth}/signin`, data }),
  logout: (refresh: string) => request<void>({ method: 'POST', url: `${auth}/logout`, data: { refresh } }),
  me: () => request<User>({ url: `${auth}/me` }),
  updateMe: (data: Partial<Pick<User, 'name' | 'bio' | 'education_level' | 'target_exam' | 'avatar_color'>>) =>
    request<User>({ method: 'PATCH', url: `${auth}/me`, data }),
  changePassword: (data: { current_password: string; new_password: string }) =>
    request<Tokens>({ method: 'POST', url: `${auth}/change-password`, data }),
}

// --- Document service -------------------------------------------------------

export interface DocMeta {
  title?: string
  subject?: string
  kind?: DocKind
}

export const documentsApi = {
  list: () => request<Doc[]>({ url: documents }),
  get: (id: string) => request<Doc>({ url: `${documents}/${id}` }),
  upload: (file: File, meta: DocMeta, onProgress?: (fraction: number) => void) => {
    const form = new FormData()
    form.append('file', file)
    for (const [key, value] of Object.entries(meta)) if (value) form.append(key, value)
    return request<Doc & WithRewards>({
      method: 'POST',
      url: documents,
      data: form,
      onUploadProgress: (event) => onProgress?.(event.total ? event.loaded / event.total : 0),
    })
  },
  createNote: (data: { title: string; text: string; subject?: string; kind?: DocKind }) =>
    request<Doc & WithRewards>({ method: 'POST', url: documents, data }),
  update: (id: string, data: DocMeta) => request<Doc>({ method: 'PATCH', url: `${documents}/${id}`, data }),
  remove: (id: string) => request<void>({ method: 'DELETE', url: `${documents}/${id}` }),
  download: async (doc: Doc) => {
    const response = await http.get<Blob>(`${documents}/${doc.id}/download`, { responseType: 'blob' })
    const url = URL.createObjectURL(response.data)
    const link = document.createElement('a')
    link.href = url
    link.download = doc.filename ?? doc.title
    link.click()
    URL.revokeObjectURL(url)
  },
}

// --- AI service -------------------------------------------------------------

export interface PlanRequest {
  goal: string
  days: number
  minutes_per_day: number
  start_date: string
  exam_date: string | null
  focus: string
  document_ids: string[]
}

export const aiApi = {
  status: () => request<AiStatus>({ url: `${ai}/status` }),

  summaries: () => request<SummaryListItem[]>({ url: `${ai}/summaries` }),
  summary: (id: string) => request<Summary>({ url: `${ai}/summaries/${id}` }),
  createSummary: (data: { document_ids: string[]; length: Summary['length']; focus: string }) =>
    request<Summary & WithRewards>({ method: 'POST', url: `${ai}/summaries`, data }),
  deleteSummary: (id: string) => request<void>({ method: 'DELETE', url: `${ai}/summaries/${id}` }),

  explanations: () => request<ExplanationListItem[]>({ url: `${ai}/explanations` }),
  explanation: (id: string) => request<Explanation>({ url: `${ai}/explanations/${id}` }),
  createExplanation: (data: { topic: string; level: Explanation['level']; document_ids: string[] }) =>
    request<Explanation & WithRewards>({ method: 'POST', url: `${ai}/explanations`, data }),
  deleteExplanation: (id: string) => request<void>({ method: 'DELETE', url: `${ai}/explanations/${id}` }),

  plans: () => request<StudyPlanSummary[]>({ url: `${ai}/study-plans` }),
  plan: (id: string) => request<StudyPlan>({ url: `${ai}/study-plans/${id}` }),
  createPlan: (data: PlanRequest) => request<StudyPlan & WithRewards>({ method: 'POST', url: `${ai}/study-plans`, data }),
  deletePlan: (id: string) => request<void>({ method: 'DELETE', url: `${ai}/study-plans/${id}` }),
  toggleTask: (planId: string, taskId: string, done: boolean) =>
    request<StudyPlan & WithRewards>({ method: 'PATCH', url: `${ai}/study-plans/${planId}/tasks/${taskId}`, data: { done } }),

  // Before any recommendations exist the server answers 200 with an empty body,
  // which axios hands back as "" rather than null. Normalise it so callers can
  // rely on "null means none yet".
  recommendations: () => request<Recommendations | ''>({ url: `${ai}/recommendations` }).then((data) => data || null),
  refreshRecommendations: () => request<Recommendations>({ method: 'POST', url: `${ai}/recommendations/refresh` }),
  setRecommendationStatus: (itemId: string, status: 'open' | 'done' | 'dismissed') =>
    request<Recommendations>({ method: 'PATCH', url: `${ai}/recommendations/items/${itemId}`, data: { status } }),
}

// --- Study service (quizzes, attempts, flashcards) ----------------------------

export interface QuizRequest {
  document_ids: string[]
  count: number
  difficulty: 'easy' | 'medium' | 'hard' | 'mixed'
  mode: QuizMode
  topic: string
  title: string
  time_limit_minutes: number | null
}

export const studyApi = {
  overview: () => request<StudyOverview>({ url: `${study}/overview` }),

  quizzes: () => request<QuizSummary[]>({ url: `${study}/quizzes` }),
  quiz: (id: string) => request<Quiz>({ url: `${study}/quizzes/${id}` }),
  generateQuiz: (data: QuizRequest) => request<Quiz & WithRewards>({ method: 'POST', url: `${study}/quizzes/generate`, data }),
  deleteQuiz: (id: string) => request<void>({ method: 'DELETE', url: `${study}/quizzes/${id}` }),
  checkAnswer: (quizId: string, question_id: string, selected_index: number) =>
    request<CheckResult>({ method: 'POST', url: `${study}/quizzes/${quizId}/check`, data: { question_id, selected_index } }),
  submitAttempt: (quizId: string, data: { answers: { question_id: string; selected_index: number | null }[]; duration_seconds: number }) =>
    request<Attempt & WithRewards>({ method: 'POST', url: `${study}/quizzes/${quizId}/attempts`, data }),
  attempts: (limit = 30) => request<AttemptSummary[]>({ url: `${study}/attempts`, params: { limit } }),
  attempt: (id: string) => request<Attempt>({ url: `${study}/attempts/${id}` }),

  decks: () => request<DeckSummary[]>({ url: `${study}/decks` }),
  deck: (id: string) => request<Deck>({ url: `${study}/decks/${id}` }),
  generateDeck: (data: { document_ids: string[]; count: number; topic: string; title: string }) =>
    request<Deck & WithRewards>({ method: 'POST', url: `${study}/decks/generate`, data }),
  deleteDeck: (id: string) => request<void>({ method: 'DELETE', url: `${study}/decks/${id}` }),
  reviewCard: (deckId: string, data: { card_id: string; rating: Rating; duration_seconds: number }) =>
    request<{ card: Flashcard; deck: DeckSummary } & WithRewards>({ method: 'POST', url: `${study}/decks/${deckId}/reviews`, data }),
}

// --- Progress service (gamification + analytics) ------------------------------

export const progressApi = {
  dashboard: () => request<Dashboard>({ url: `${progress}/dashboard` }),
  analytics: (days: number) => request<Analytics>({ url: `${progress}/analytics`, params: { days } }),
  achievements: () => request<AchievementList>({ url: `${progress}/achievements` }),
  goals: () => request<GoalSettings>({ url: `${progress}/goals` }),
  setGoals: (data: GoalSettings['goals']) => request<GoalSettings>({ method: 'PUT', url: `${progress}/goals`, data }),
  setTimezone: (timezone: string) => request<{ timezone: string }>({ method: 'PUT', url: `${progress}/settings`, data: { timezone } }),
  activity: (limit = 30) => request<ActivityItem[]>({ url: `${progress}/activity`, params: { limit } }),
}

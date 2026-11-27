// Shapes of the JSON returned by the backend services.

export interface User {
  id: string
  name: string
  email: string
  bio: string
  education_level: string
  target_exam: string
  avatar_color: string
  created_at: string
}

export interface Tokens {
  access: string
  refresh: string
}

export interface AuthSession extends Tokens {
  user: User
}

// --- Gamification -----------------------------------------------------------

export interface LevelInfo {
  xp: number
  level: number
  title: string
  xp_into_level: number
  xp_for_level: number
  xp_to_next: number
  progress: number
}

export type Tier = 'bronze' | 'silver' | 'gold'

export interface AchievementDef {
  id: string
  name: string
  description: string
  icon: string
  tier: Tier
  xp: number
  target: number
}

export interface Achievement extends AchievementDef {
  unlocked: boolean
  unlocked_at: string | null
  current: number
  progress: number
}

export interface StreakState {
  current: number
  longest: number
  today_done: boolean
  at_risk: boolean
  last_active_date: string | null
}

/** Returned by any action that earns XP, so the UI can celebrate it. */
export interface Rewards {
  xp_gained: number
  level: LevelInfo
  level_up: boolean
  new_achievements: AchievementDef[]
  streak: StreakState & { extended: boolean }
  goals_completed: boolean
}

export interface WithRewards {
  rewards: Rewards | null
}

export interface Goal {
  key: 'questions' | 'flashcards' | 'minutes'
  label: string
  target: number
  value: number
  progress: number
  done: boolean
}

export interface GoalSettings {
  goals: { questions: number; flashcards: number; minutes: number }
  limits: { questions: number; flashcards: number; minutes: number }
}

export interface DayStats {
  date: string
  xp: number
  questions: number
  correct: number
  incorrect: number
  accuracy: number | null
  quizzes: number
  flashcards: number
  minutes: number
  plan_tasks: number
  qualified: boolean
  goals_met: boolean
}

export interface ScoreRow {
  id: string
  attempt_id: string | null
  date: string
  created_at: string
  title: string
  subject: string
  mode: QuizMode
  score: number
  total: number
  correct: number
}

export interface SubjectStat {
  subject: string
  total: number
  correct: number
  accuracy: number | null
}

export interface TopicStat extends SubjectStat {
  topic: string
}

export interface ActivityItem {
  id: string
  type: string
  title: string
  xp: number
  at: string
  subject?: string | null
}

export interface Dashboard {
  level: LevelInfo
  streak: StreakState & { week: { date: string; qualified: boolean; today: boolean }[]; rule: string }
  today: {
    date: string
    xp: number
    questions: number
    flashcards: number
    minutes: number
    goals: Goal[]
    goals_met: boolean
    goals_bonus_xp: number
  }
  accuracy: {
    overall: number | null
    questions: number
    correct: number
    last7: number | null
    previous7: number | null
    delta: number | null
  }
  week: DayStats[]
  quiz_performance: ScoreRow[]
  subjects: SubjectStat[]
  weak_topics: TopicStat[]
  recent_activity: ActivityItem[]
  achievements: { unlocked: number; total: number; recent: Achievement[]; next: Achievement[] }
  totals: { quizzes: number; flashcards: number; minutes: number; documents: number; active_days: number }
}

export interface PeriodSummary {
  xp: number
  questions: number
  correct: number
  accuracy: number | null
  quizzes: number
  flashcards: number
  minutes: number
  active_days: number
  average_score: number | null
}

export interface Analytics {
  range: { days: number; start: string; end: string }
  summary: PeriodSummary
  previous: PeriodSummary
  daily: DayStats[]
  scores: ScoreRow[]
  subjects: SubjectStat[]
  topics: TopicStat[]
  difficulty: { difficulty: Difficulty; total: number; correct: number; accuracy: number | null }[]
  flashcard_ratings: Record<Rating, number>
  heatmap: { date: string; xp: number; qualified: boolean; minutes: number }[]
}

export interface AchievementList {
  unlocked: number
  total: number
  items: Achievement[]
}

// --- Documents --------------------------------------------------------------

export type DocKind = 'notes' | 'slides' | 'textbook' | 'question_paper' | 'other'

export interface Doc {
  id: string
  title: string
  filename: string | null
  content_type: string
  size: number
  kind: DocKind
  subject: string
  status: 'ready' | 'failed' | 'empty'
  error: string | null
  char_count: number
  word_count: number
  page_count: number | null
  has_file: boolean
  created_at: string
  preview?: string
  preview_truncated?: boolean
}

// --- AI ---------------------------------------------------------------------

export interface AiStatus {
  provider: string
  model: string
  demo: boolean
}

export interface Coverage {
  total_chars: number
  used_chars: number
  truncated: boolean
}

export interface GenerationMeta {
  provider: string
  model: string
  demo: boolean
  coverage?: Coverage | null
}

export interface Summary extends GenerationMeta {
  id: string
  title: string
  overview: string
  key_points: string[]
  sections: { heading: string; content: string }[]
  key_terms: { term: string; definition: string }[]
  exam_tips: string[]
  length: 'brief' | 'standard' | 'detailed'
  document_ids: string[]
  document_titles: string[]
  created_at: string
}

export type SummaryListItem = Pick<Summary, 'id' | 'title' | 'overview' | 'length' | 'document_titles' | 'created_at' | 'demo'>

export interface Explanation extends GenerationMeta {
  id: string
  topic: string
  summary: string
  explanation: string
  analogy: string
  key_points: string[]
  example: string
  common_mistakes: string[]
  check_questions: { question: string; answer: string }[]
  related_topics: string[]
  level: 'simple' | 'standard' | 'advanced'
  document_titles: string[]
  created_at: string
}

export type ExplanationListItem = Pick<Explanation, 'id' | 'topic' | 'summary' | 'level' | 'created_at' | 'demo'>

export type TaskType = 'read' | 'practice' | 'flashcards' | 'review' | 'test'

export interface PlanTask {
  id: string
  title: string
  description: string
  type: TaskType
  duration_minutes: number
  topic: string
  done: boolean
  completed_at: string | null
}

export interface PlanDay {
  day: number
  date: string
  focus: string
  tasks: PlanTask[]
}

export interface StudyPlanSummary extends GenerationMeta {
  id: string
  title: string
  overview: string
  goal: string
  minutes_per_day: number
  start_date: string
  end_date?: string
  exam_date: string | null
  days_count: number
  tasks_total: number
  tasks_done: number
  document_ids: string[]
  document_titles: string[]
  created_at: string
}

export interface StudyPlan extends StudyPlanSummary {
  days: PlanDay[]
  tips: string[]
}

export type RecAction = 'quiz' | 'flashcards' | 'explain' | 'summary' | 'plan' | 'upload' | 'none'

export interface RecItem {
  id: string
  title: string
  description: string
  reason: string
  category: 'weak_topic' | 'practice' | 'review' | 'habit' | 'planning' | 'content'
  priority: 'high' | 'medium' | 'low'
  action: RecAction
  topic: string
  subject: string
  estimated_minutes: number
  status: 'open' | 'done' | 'dismissed'
}

export interface Recommendations extends GenerationMeta {
  id: string
  headline: string
  items: RecItem[]
  created_at: string
}

// --- Quizzes ----------------------------------------------------------------

export type QuizMode = 'practice' | 'test'
export type Difficulty = 'easy' | 'medium' | 'hard'

export interface Question {
  id: string
  question: string
  options: string[]
  topic: string
  difficulty: Difficulty
}

export interface QuizSummary extends GenerationMeta {
  id: string
  title: string
  subject: string
  mode: QuizMode
  difficulty: Difficulty | 'mixed'
  topic: string
  time_limit_minutes: number | null
  question_count: number
  attempts_count: number
  best_score: number | null
  last_score: number | null
  last_attempt_at: string | null
  document_titles: string[]
  topics: string[]
  created_at: string
}

export interface Quiz extends QuizSummary {
  questions: Question[]
}

export interface CheckResult {
  question_id: string
  correct: boolean
  correct_index: number
  explanation: string
}

export interface AttemptAnswer {
  question_id: string
  question: string
  options: string[]
  selected_index: number | null
  correct_index: number
  correct: boolean
  explanation: string
  topic: string
  difficulty: Difficulty
}

export interface AttemptSummary {
  id: string
  quiz_id: string
  quiz_title: string
  subject: string
  mode: QuizMode
  total: number
  correct: number
  answered: number
  score: number
  duration_seconds: number
  topics: { topic: string; total: number; correct: number }[]
  difficulties: { difficulty: Difficulty; total: number; correct: number }[]
  created_at: string
}

export interface Attempt extends AttemptSummary {
  answers: AttemptAnswer[]
}

// --- Flashcards -------------------------------------------------------------

export type Rating = 'again' | 'hard' | 'good' | 'easy'

export interface Flashcard {
  id: string
  front: string
  back: string
  hint: string
  topic: string
  interval_days: number
  reviews: number
  due_at: string
  stage: 'new' | 'learning' | 'mastered'
  due: boolean
}

export interface DeckSummary extends GenerationMeta {
  id: string
  title: string
  subject: string
  card_count: number
  due_count: number
  new_count: number
  learning_count: number
  mastered_count: number
  document_titles: string[]
  created_at: string
  last_studied_at: string | null
}

export interface Deck extends DeckSummary {
  cards: Flashcard[]
}

export interface StudyOverview {
  quizzes: number
  decks: number
  cards: number
  cards_due: number
  cards_mastered: number
}

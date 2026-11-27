import { lazy, Suspense } from 'react'
import { WifiOff } from 'lucide-react'
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { AppLayout } from './components/layout/AppLayout'
import { LogoMark } from './components/Logo'
import { Button } from './components/ui/Button'
import { EmptyState } from './components/ui/primitives'
import { useAuth } from './context/AuthContext'
import Landing from './pages/Landing'
import NotFound from './pages/NotFound'
import SignIn from './pages/SignIn'
import SignUp from './pages/SignUp'

// The signed-in app is split per page so the landing page stays small and
// the charting library is only downloaded where charts are shown.
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Documents = lazy(() => import('./pages/Documents'))
const AIStudy = lazy(() => import('./pages/AIStudy'))
const Practice = lazy(() => import('./pages/Practice'))
const QuizRunner = lazy(() => import('./pages/QuizRunner'))
const AttemptReview = lazy(() => import('./pages/AttemptReview'))
const Flashcards = lazy(() => import('./pages/Flashcards'))
const DeckStudy = lazy(() => import('./pages/DeckStudy'))
const Analytics = lazy(() => import('./pages/Analytics'))
const StudyPlan = lazy(() => import('./pages/StudyPlan'))
const Recommendations = lazy(() => import('./pages/Recommendations'))
const Profile = lazy(() => import('./pages/Profile'))

function Splash() {
  return (
    <div className="grid min-h-dvh place-items-center bg-bg">
      <LogoMark className="size-10 animate-pulse" />
    </div>
  )
}

function PageFallback() {
  return <div className="h-[60vh] animate-pulse rounded-2xl bg-surface-2/60" />
}

/** Gate for every signed-in page: unauthenticated visitors are sent to sign in and returned afterwards. */
function Protected() {
  const { user, loading, unreachable, retry } = useAuth()
  const location = useLocation()
  if (loading) return <Splash />
  if (unreachable) {
    return (
      <div className="grid min-h-dvh place-items-center bg-bg">
        <EmptyState
          icon={<WifiOff className="size-5" />}
          title="Cannot reach StudyForge"
          description="The server did not respond. Check your connection (or that the backend services are running) and try again."
          action={<Button onClick={retry}>Try again</Button>}
        />
      </div>
    )
  }
  if (!user) return <Navigate to="/signin" replace state={{ from: location.pathname + location.search }} />
  return <Outlet />
}

/** Sign-in and sign-up are pointless once authenticated. */
function GuestOnly() {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <Splash />
  if (user) return <Navigate to={(location.state as { from?: string } | null)?.from ?? '/dashboard'} replace />
  return <Outlet />
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route element={<GuestOnly />}>
        <Route path="/signin" element={<SignIn />} />
        <Route path="/signup" element={<SignUp />} />
      </Route>
      <Route element={<Protected />}>
        <Route element={<AppLayout />}>
          <Route
            element={
              <Suspense fallback={<PageFallback />}>
                <Outlet />
              </Suspense>
            }
          >
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/documents" element={<Documents />} />
            <Route path="/study" element={<AIStudy />} />
            <Route path="/practice" element={<Practice />} />
            <Route path="/practice/attempts/:attemptId" element={<AttemptReview />} />
            <Route path="/practice/:quizId" element={<QuizRunner />} />
            <Route path="/flashcards" element={<Flashcards />} />
            <Route path="/flashcards/:deckId" element={<DeckStudy />} />
            <Route path="/analytics" element={<Analytics />} />
            <Route path="/plan" element={<StudyPlan />} />
            <Route path="/recommendations" element={<Recommendations />} />
            <Route path="/profile" element={<Profile />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}

from django.urls import path

from . import views

urlpatterns = [
    path("overview", views.OverviewView.as_view()),
    path("quizzes", views.QuizListView.as_view()),
    path("quizzes/generate", views.QuizGenerateView.as_view()),
    path("quizzes/<str:quiz_id>", views.QuizDetailView.as_view()),
    path("quizzes/<str:quiz_id>/check", views.QuizCheckView.as_view()),
    path("quizzes/<str:quiz_id>/attempts", views.QuizAttemptCreateView.as_view()),
    path("attempts", views.AttemptListView.as_view()),
    path("attempts/<str:attempt_id>", views.AttemptDetailView.as_view()),
    path("decks", views.DeckListView.as_view()),
    path("decks/generate", views.DeckGenerateView.as_view()),
    path("decks/<str:deck_id>", views.DeckDetailView.as_view()),
    path("decks/<str:deck_id>/reviews", views.DeckReviewView.as_view()),
]

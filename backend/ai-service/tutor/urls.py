from django.urls import path

from . import views

urlpatterns = [
    path("status", views.StatusView.as_view()),
    # Raw generation, consumed by the study service (which owns quizzes and decks).
    path("generate/mcqs", views.GenerateMcqsView.as_view()),
    path("generate/flashcards", views.GenerateFlashcardsView.as_view()),
    # AI study material owned by this service.
    path("summaries", views.SummaryListCreateView.as_view()),
    path("summaries/<str:item_id>", views.SummaryDetailView.as_view()),
    path("explanations", views.ExplanationListCreateView.as_view()),
    path("explanations/<str:item_id>", views.ExplanationDetailView.as_view()),
    path("study-plans", views.StudyPlanListCreateView.as_view()),
    path("study-plans/<str:plan_id>", views.StudyPlanDetailView.as_view()),
    path("study-plans/<str:plan_id>/tasks/<str:task_id>", views.StudyPlanTaskView.as_view()),
    path("recommendations", views.RecommendationsView.as_view()),
    path("recommendations/refresh", views.RecommendationsRefreshView.as_view()),
    path("recommendations/items/<str:item_id>", views.RecommendationItemView.as_view()),
]

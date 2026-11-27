from django.urls import path

from . import views

urlpatterns = [
    path("events", views.EventView.as_view()),  # internal: called by the other services
    path("dashboard", views.DashboardView.as_view()),
    path("analytics", views.AnalyticsView.as_view()),
    path("achievements", views.AchievementsView.as_view()),
    path("goals", views.GoalsView.as_view()),
    path("settings", views.SettingsView.as_view()),
    path("activity", views.ActivityView.as_view()),
    path("snapshot", views.SnapshotView.as_view()),
]

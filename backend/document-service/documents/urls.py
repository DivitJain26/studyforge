from django.urls import path

from . import views

urlpatterns = [
    path("", views.DocumentListCreateView.as_view()),
    path("/texts", views.DocumentTextsView.as_view()),
    path("/<str:doc_id>", views.DocumentDetailView.as_view()),
    path("/<str:doc_id>/text", views.DocumentTextView.as_view()),
    path("/<str:doc_id>/download", views.DocumentDownloadView.as_view()),
]

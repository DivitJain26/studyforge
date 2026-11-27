from django.urls import include, path

from core.views import health

urlpatterns = [
    path("health", health),
    path("api/documents/health", health),
    path("api/documents", include("documents.urls")),
]

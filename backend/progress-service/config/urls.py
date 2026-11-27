from django.urls import include, path

from core.views import health

urlpatterns = [
    path("health", health),
    path("api/progress/health", health),
    path("api/progress/", include("progress.urls")),
]

from django.urls import include, path

from core.views import health

urlpatterns = [
    path("health", health),
    path("api/study/health", health),
    path("api/study/", include("study.urls")),
]

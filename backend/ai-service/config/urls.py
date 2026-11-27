from django.urls import include, path

from core.views import health

urlpatterns = [
    path("health", health),
    path("api/ai/health", health),
    path("api/ai/", include("tutor.urls")),
]

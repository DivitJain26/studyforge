from django.urls import include, path

from core.views import health

urlpatterns = [
    path("health", health),
    path("api/auth/health", health),
    path("api/auth/", include("accounts.urls")),
]

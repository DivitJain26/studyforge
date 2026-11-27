"""HTTP client for talking to the other microservices."""
import logging

import requests
from django.conf import settings

from .exceptions import ServiceUnavailable, UpstreamError

logger = logging.getLogger(__name__)


def call_service(service, method, path, *, request=None, internal=False, json=None, params=None, timeout=60):
    """Call a sibling service and return its JSON body.

    request   forward the end user's Authorization header (acts on their behalf)
    internal  authenticate as a trusted service with the shared internal key
    """
    url = settings.SERVICE_URLS[service].rstrip("/") + path
    headers = {"Accept": "application/json"}
    if request is not None and request.headers.get("Authorization"):
        headers["Authorization"] = request.headers["Authorization"]
    if internal:
        headers["X-Service-Key"] = settings.INTERNAL_SERVICE_KEY
    try:
        response = requests.request(method, url, headers=headers, json=json, params=params, timeout=timeout)
    except requests.RequestException as exc:
        logger.warning("Call to %s service failed: %s", service, exc)
        raise ServiceUnavailable(f"The {service} service is not reachable right now.") from exc
    if response.status_code >= 400:
        try:
            detail = response.json().get("detail") or response.text[:300]
        except ValueError:
            detail = f"The {service} service returned an error ({response.status_code})."
        raise UpstreamError(response.status_code, detail)
    if response.status_code == 204 or not response.content:
        return None
    return response.json()


def emit_event(user_id, event_type, meta=None):
    """Report a study activity to the progress service (XP, streaks, analytics).

    Gamification must never break the action that triggered it, so failures are
    logged and swallowed; the caller then simply gets no rewards payload.
    """
    try:
        return call_service(
            "progress",
            "POST",
            "/api/progress/events",
            internal=True,
            json={"user_id": str(user_id), "type": event_type, "meta": meta or {}},
            timeout=15,
        )
    except Exception as exc:  # noqa: BLE001 - deliberately broad, see docstring
        logger.warning("Could not record %s event: %s", event_type, exc)
        return None

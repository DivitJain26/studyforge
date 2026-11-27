"""One error shape for the whole API: {"detail": "...", "errors": {field: [..]}}."""
import logging

from bson.errors import InvalidId
from pymongo.errors import PyMongoError
from rest_framework import status
from rest_framework.exceptions import APIException, ValidationError
from rest_framework.response import Response
from rest_framework.views import exception_handler as drf_exception_handler

logger = logging.getLogger(__name__)


class ServiceUnavailable(APIException):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    default_detail = "A required service is temporarily unavailable."
    default_code = "service_unavailable"


class UpstreamError(APIException):
    """An error returned by another microservice, passed on to the caller."""

    def __init__(self, status_code, detail):
        self.status_code = status_code if 400 <= status_code < 500 else status.HTTP_502_BAD_GATEWAY
        super().__init__(detail=detail, code="upstream_error")


def _first_message(errors):
    if isinstance(errors, dict):
        for field, value in errors.items():
            message = _first_message(value)
            if message:
                return message if field in ("non_field_errors", "detail") else f"{field}: {message}"
    elif isinstance(errors, (list, tuple)):
        for value in errors:
            message = _first_message(value)
            if message:
                return message
    elif errors:
        return str(errors)
    return ""


def exception_handler(exc, context):
    if isinstance(exc, InvalidId):
        return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
    if isinstance(exc, PyMongoError):
        logger.exception("MongoDB error")
        return Response(
            {"detail": "The database is unavailable. Please try again shortly."},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    response = drf_exception_handler(exc, context)
    if response is None:
        return None
    if isinstance(exc, ValidationError):
        response.data = {
            "detail": _first_message(response.data) or "Invalid input.",
            "errors": response.data,
        }
    elif isinstance(response.data, dict) and "detail" in response.data:
        response.data = {"detail": str(response.data["detail"])}
    else:
        response.data = {"detail": _first_message(response.data) or "Request failed."}
    return response

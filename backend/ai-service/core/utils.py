"""Small helpers for working with MongoDB documents."""
from datetime import date, datetime, timezone

from bson import ObjectId
from bson.errors import InvalidId
from rest_framework.exceptions import NotFound


def utcnow():
    return datetime.now(timezone.utc)


def oid(value):
    """Parse an id from a URL/body; an unparseable id is simply 'not found'."""
    try:
        return ObjectId(str(value))
    except (InvalidId, TypeError) as exc:
        raise NotFound("Not found.") from exc


def serialize(value):
    """Recursively convert a MongoDB document into JSON-safe data."""
    if isinstance(value, dict):
        out = {}
        for key, item in value.items():
            out["id" if key == "_id" else key] = serialize(item)
        return out
    if isinstance(value, (list, tuple)):
        return [serialize(item) for item in value]
    if isinstance(value, ObjectId):
        return str(value)
    if isinstance(value, datetime):
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value.isoformat().replace("+00:00", "Z")
    if isinstance(value, date):
        return value.isoformat()
    return value

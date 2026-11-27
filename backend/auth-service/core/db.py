"""MongoDB access shared by every view in this service.

A single lazily-created MongoClient is reused for the lifetime of the process
(important on serverless platforms, where a warm instance serves many requests).
"""
import logging
from functools import lru_cache

from django.conf import settings
from pymongo import MongoClient

logger = logging.getLogger(__name__)

_index_builders = []
_indexes_ready = False


def register_indexes(builder):
    """Register a callable(db) that creates this service's indexes on first use."""
    _index_builders.append(builder)
    return builder


@lru_cache(maxsize=1)
def get_client():
    return MongoClient(
        settings.MONGODB_URI,
        serverSelectionTimeoutMS=8000,
        tz_aware=True,
        appname=f"studyforge-{settings.SERVICE_NAME}",
    )


def get_db():
    global _indexes_ready
    db = get_client()[settings.MONGODB_DB_NAME]
    if not _indexes_ready:
        _indexes_ready = True
        for builder in _index_builders:
            try:
                builder(db)
            except Exception:  # an index problem must never take the API down
                logger.exception("Could not create MongoDB indexes")
    return db


def col(name):
    return get_db()[name]

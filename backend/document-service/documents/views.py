import re

import gridfs
from django.conf import settings
from django.http import StreamingHttpResponse
from pymongo import ASCENDING, DESCENDING
from rest_framework import status
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from core.clients import emit_event
from core.db import col, get_db, register_indexes
from core.utils import oid, serialize, utcnow

from .extract import SUPPORTED_EXTENSIONS, ExtractionError, clean_text, extension_of, extract
from .serializers import DocumentMetaSerializer, NoteSerializer, TextsRequestSerializer

PREVIEW_CHARS = 1200
LIST_PROJECTION = {"text": 0}


@register_indexes
def _indexes(db):
    db.documents.create_index([("user_id", ASCENDING), ("created_at", DESCENDING)])


def _files():
    return gridfs.GridFS(get_db(), collection="uploads")


def _public(doc, with_preview=False):
    data = serialize({k: v for k, v in doc.items() if k not in ("text", "file_id", "user_id")})
    data["has_file"] = bool(doc.get("file_id"))
    if with_preview:
        text = doc.get("text") or ""
        data["preview"] = text[:PREVIEW_CHARS]
        data["preview_truncated"] = len(text) > PREVIEW_CHARS
    return data


def _get_owned(request, doc_id, projection=None):
    doc = col("documents").find_one({"_id": oid(doc_id), "user_id": request.user.id}, projection)
    if doc is None:
        raise NotFound("Document not found.")
    return doc


def _default_kind(ext):
    return "slides" if ext in (".ppt", ".pptx") else "notes"


def _title_from_filename(filename):
    stem = re.sub(r"\.[A-Za-z0-9]+$", "", filename)
    return re.sub(r"[_\-]+", " ", stem).strip()[:160] or "Untitled document"


class DocumentListCreateView(APIView):
    def get(self, request):
        query = {"user_id": request.user.id}
        if request.query_params.get("kind"):
            query["kind"] = request.query_params["kind"]
        if request.query_params.get("subject"):
            query["subject"] = request.query_params["subject"]
        search = request.query_params.get("q", "").strip()
        if search:
            query["title"] = {"$regex": re.escape(search), "$options": "i"}
        docs = col("documents").find(query, LIST_PROJECTION).sort("created_at", DESCENDING).limit(500)
        return Response([_public(doc) for doc in docs])

    def post(self, request):
        upload = request.FILES.get("file")
        if upload is not None:
            return self._create_from_file(request, upload)
        return self._create_from_text(request)

    def _create_from_text(self, request):
        serializer = NoteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        text = clean_text(data["text"])
        doc = self._base(request, data, title=data["title"], kind=data.get("kind") or "notes")
        doc.update(
            {"filename": None, "content_type": "text/plain", "size": len(text.encode()), "file_id": None}
        )
        return self._store(request, doc, text, pages=None)

    def _create_from_file(self, request, upload):
        serializer = DocumentMetaSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        ext = extension_of(upload.name)
        if ext not in SUPPORTED_EXTENSIONS:
            raise ValidationError({"file": ["Unsupported file type. Upload a PDF, PPTX, PPT, DOCX, TXT or MD file."]})
        if upload.size > settings.MAX_UPLOAD_MB * 1024 * 1024:
            raise ValidationError({"file": [f"File is too large (limit {settings.MAX_UPLOAD_MB} MB)."]})
        if upload.size == 0:
            raise ValidationError({"file": ["This file is empty."]})
        raw = upload.read()

        doc = self._base(
            request,
            data,
            title=data.get("title") or _title_from_filename(upload.name),
            kind=data.get("kind") or _default_kind(ext),
        )
        doc.update(
            {
                "filename": upload.name[:200],
                "content_type": upload.content_type or "application/octet-stream",
                "size": upload.size,
            }
        )
        try:
            result = extract(upload.name, raw)
            text, pages, error = result.text, result.pages, None
        except ExtractionError as exc:
            text, pages, error = "", None, str(exc)
        # The original file is kept in GridFS so it can be downloaded again later.
        doc["file_id"] = _files().put(raw, filename=upload.name, content_type=doc["content_type"], user_id=request.user.id)
        return self._store(request, doc, text, pages, error=error)

    @staticmethod
    def _base(request, data, title, kind):
        return {
            "user_id": request.user.id,
            "title": title.strip(),
            "subject": (data.get("subject") or "").strip() or "General",
            "kind": kind,
            "created_at": utcnow(),
        }

    @staticmethod
    def _store(request, doc, text, pages, error=None):
        if error:
            doc_status = "failed"
        elif not text:
            doc_status = "empty"
            error = (
                "No selectable text was found. Scanned or image-only files need OCR first - "
                "AI features cannot use this document."
            )
        else:
            doc_status = "ready"
        doc.update(
            {
                "status": doc_status,
                "error": error,
                "text": text,
                "char_count": len(text),
                "word_count": len(text.split()),
                "page_count": pages,
            }
        )
        doc["_id"] = col("documents").insert_one(doc).inserted_id
        body = _public(doc, with_preview=True)
        if doc_status == "ready":
            body["rewards"] = emit_event(
                request.user.id,
                "document_uploaded",
                {"document_id": str(doc["_id"]), "title": doc["title"], "subject": doc["subject"], "kind": doc["kind"]},
            )
        return Response(body, status=status.HTTP_201_CREATED)


class DocumentDetailView(APIView):
    def get(self, request, doc_id):
        return Response(_public(_get_owned(request, doc_id), with_preview=True))

    def patch(self, request, doc_id):
        doc = _get_owned(request, doc_id)
        serializer = DocumentMetaSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        changes = {k: v.strip() if isinstance(v, str) else v for k, v in serializer.validated_data.items()}
        if "title" in changes and not changes["title"]:
            raise ValidationError({"title": ["Title cannot be empty."]})
        if "subject" in changes and not changes["subject"]:
            changes["subject"] = "General"
        if changes:
            col("documents").update_one({"_id": doc["_id"]}, {"$set": changes})
            doc.update(changes)
        return Response(_public(doc, with_preview=True))

    def delete(self, request, doc_id):
        doc = _get_owned(request, doc_id, {"file_id": 1})
        if doc.get("file_id"):
            _files().delete(doc["file_id"])
        col("documents").delete_one({"_id": doc["_id"]})
        return Response(status=status.HTTP_204_NO_CONTENT)


class DocumentTextView(APIView):
    def get(self, request, doc_id):
        doc = _get_owned(request, doc_id)
        return Response({"id": str(doc["_id"]), "title": doc["title"], "text": doc.get("text", "")})


class DocumentTextsView(APIView):
    """Full extracted text of several documents at once (used by the AI service)."""

    def post(self, request):
        serializer = TextsRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        ids = [oid(value) for value in serializer.validated_data["ids"]]
        found = {
            doc["_id"]: doc
            for doc in col("documents").find({"_id": {"$in": ids}, "user_id": request.user.id})
        }
        missing = [str(i) for i in ids if i not in found]
        if missing:
            raise NotFound("One or more of the selected documents no longer exist.")
        return Response(
            [
                {
                    "id": str(doc["_id"]),
                    "title": doc["title"],
                    "subject": doc["subject"],
                    "kind": doc["kind"],
                    "status": doc["status"],
                    "text": doc.get("text", ""),
                }
                for doc in (found[i] for i in ids)
            ]
        )


class DocumentDownloadView(APIView):
    def get(self, request, doc_id):
        doc = _get_owned(request, doc_id, {"file_id": 1, "filename": 1, "content_type": 1})
        if not doc.get("file_id"):
            raise NotFound("This document has no original file to download.")
        try:
            grid_out = _files().get(doc["file_id"])
        except gridfs.NoFile as exc:
            raise NotFound("The original file is no longer available.") from exc
        response = StreamingHttpResponse(iter(lambda: grid_out.read(255 * 1024), b""), content_type=doc["content_type"])
        safe_name = re.sub(r'[^A-Za-z0-9._ \-]', "_", doc["filename"] or "document")
        response["Content-Disposition"] = f'attachment; filename="{safe_name}"'
        response["Content-Length"] = str(grid_out.length)
        return response

"""Fetches the student's documents and packs them into the prompt."""
from dataclasses import dataclass

from django.conf import settings
from rest_framework.exceptions import ValidationError

from core.clients import call_service

KIND_LABELS = {
    "notes": "notes",
    "slides": "lecture slides",
    "textbook": "textbook / reading",
    "question_paper": "past question paper",
    "other": "other material",
}


@dataclass
class Sources:
    docs: list  # [{id, title, subject, kind, text}] - text possibly shortened
    prompt: str  # the <documents> block for the model
    coverage: dict  # {total_chars, used_chars, truncated}

    @property
    def ids(self):
        return [doc["id"] for doc in self.docs]

    @property
    def titles(self):
        return [doc["title"] for doc in self.docs]

    def common_subject(self):
        subjects = {doc["subject"] for doc in self.docs if doc["subject"] and doc["subject"] != "General"}
        return subjects.pop() if len(subjects) == 1 else ""

    @property
    def has_question_papers(self):
        return any(doc["kind"] == "question_paper" for doc in self.docs)


def _escape(value):
    return str(value).replace('"', "'").replace("<", "(").replace(">", ")")


def load_sources(request, document_ids, budget=None, required=True):
    """Load documents (as the requesting user) and build the prompt block.

    If the documents exceed the character budget each one is shortened in
    proportion to its length; `coverage` reports exactly how much was used so
    the UI can tell the student.
    """
    if not document_ids:
        if required:
            raise ValidationError({"document_ids": ["Select at least one document."]})
        return Sources([], "", {"total_chars": 0, "used_chars": 0, "truncated": False})

    # Sorted so the same selection always produces the same prompt prefix (cacheable).
    ids = sorted(set(document_ids))
    docs = call_service("documents", "POST", "/api/documents/texts", request=request, json={"ids": ids})
    usable = [doc for doc in docs if doc["status"] == "ready" and doc["text"].strip()]
    if not usable:
        raise ValidationError(
            {"document_ids": ["None of the selected documents contain readable text."]}
        )

    budget = budget or settings.AI_MAX_SOURCE_CHARS
    total = sum(len(doc["text"]) for doc in usable)
    truncated = total > budget
    if truncated:
        for doc in usable:
            share = max(2000, int(budget * len(doc["text"]) / total))
            doc["text"] = doc["text"][:share]
    used = sum(len(doc["text"]) for doc in usable)

    blocks = []
    for index, doc in enumerate(usable, start=1):
        blocks.append(
            f'<document index="{index}" title="{_escape(doc["title"])}" '
            f'type="{KIND_LABELS.get(doc["kind"], "material")}" subject="{_escape(doc["subject"])}">\n'
            f'{doc["text"]}\n</document>'
        )
    prompt = "<documents>\n" + "\n\n".join(blocks) + "\n</documents>"
    return Sources(usable, prompt, {"total_chars": total, "used_chars": used, "truncated": truncated})

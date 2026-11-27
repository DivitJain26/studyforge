import math
import random
import uuid
from collections import defaultdict

from pymongo import ASCENDING, DESCENDING
from rest_framework import status
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from core.clients import call_service, emit_event
from core.db import col, register_indexes
from core.utils import oid, serialize, utcnow

from . import srs
from .serializers import (
    AttemptSerializer,
    CheckSerializer,
    DeckGenerateSerializer,
    QuizGenerateSerializer,
    ReviewSerializer,
)

# AI generation can take a while for large documents.
AI_TIMEOUT_SECONDS = 600
MAX_ATTEMPT_SECONDS = 6 * 60 * 60
MAX_CARD_SECONDS = 180  # a card left open in a background tab is not study time


@register_indexes
def _indexes(db):
    db.quizzes.create_index([("user_id", ASCENDING), ("created_at", DESCENDING)])
    db.attempts.create_index([("user_id", ASCENDING), ("created_at", DESCENDING)])
    db.attempts.create_index([("quiz_id", ASCENDING)])
    db.decks.create_index([("user_id", ASCENDING), ("created_at", DESCENDING)])


def _validated(serializer_class, request):
    serializer = serializer_class(data=request.data)
    serializer.is_valid(raise_exception=True)
    return serializer.validated_data


def _owned(collection, request, item_id, label):
    doc = col(collection).find_one({"_id": oid(item_id), "user_id": request.user.id})
    if doc is None:
        raise NotFound(f"{label} not found.")
    return doc


def _generation_meta(result):
    return {key: result.get(key) for key in ("provider", "model", "demo", "coverage")}


# --- Quizzes ------------------------------------------------------------------------


def _quiz_summary(quiz):
    data = serialize({k: v for k, v in quiz.items() if k not in ("questions", "user_id")})
    data["topics"] = sorted({q["topic"] for q in quiz.get("questions", [])})
    return data


def _quiz_for_taking(quiz):
    """The quiz as the student sees it while answering: no answer key."""
    data = _quiz_summary(quiz)
    data["questions"] = [
        {"id": q["id"], "question": q["question"], "options": q["options"], "topic": q["topic"], "difficulty": q["difficulty"]}
        for q in quiz["questions"]
    ]
    return data


class QuizListView(APIView):
    def get(self, request):
        query = {"user_id": request.user.id}
        if request.query_params.get("mode") in ("practice", "test"):
            query["mode"] = request.query_params["mode"]
        quizzes = col("quizzes").find(query).sort("created_at", DESCENDING).limit(200)
        return Response([_quiz_summary(quiz) for quiz in quizzes])


class QuizGenerateView(APIView):
    def post(self, request):
        data = _validated(QuizGenerateSerializer, request)
        result = call_service(
            "ai",
            "POST",
            "/api/ai/generate/mcqs",
            request=request,
            json={k: data[k] for k in ("document_ids", "count", "difficulty", "mode", "topic")},
            timeout=AI_TIMEOUT_SECONDS,
        )
        questions = []
        for raw in result["questions"]:
            # Models favour certain answer positions; shuffling removes that tell.
            order = list(range(len(raw["options"])))
            random.shuffle(order)
            questions.append(
                {
                    "id": uuid.uuid4().hex[:12],
                    "question": raw["question"],
                    "options": [raw["options"][i] for i in order],
                    "correct_index": order.index(raw["correct_index"]),
                    "explanation": raw["explanation"],
                    "topic": raw["topic"],
                    "difficulty": raw["difficulty"],
                }
            )
        time_limit = None
        if data["mode"] == "test":
            time_limit = data["time_limit_minutes"] or math.ceil(len(questions) * 1.25)
        quiz = {
            "user_id": request.user.id,
            "title": data["title"].strip() or result["title"],
            "subject": result["subject"],
            "mode": data["mode"],
            "difficulty": data["difficulty"],
            "topic": data["topic"],
            "time_limit_minutes": time_limit,
            "document_ids": result["document_ids"],
            "document_titles": result["document_titles"],
            "questions": questions,
            "question_count": len(questions),
            "attempts_count": 0,
            "best_score": None,
            "last_score": None,
            "last_attempt_at": None,
            "created_at": utcnow(),
            **_generation_meta(result),
        }
        quiz["_id"] = col("quizzes").insert_one(quiz).inserted_id
        rewards = emit_event(
            request.user.id,
            "quiz_generated",
            {"quiz_id": str(quiz["_id"]), "title": quiz["title"], "subject": quiz["subject"], "mode": quiz["mode"]},
        )
        return Response({**_quiz_for_taking(quiz), "rewards": rewards}, status=status.HTTP_201_CREATED)


class QuizDetailView(APIView):
    def get(self, request, quiz_id):
        return Response(_quiz_for_taking(_owned("quizzes", request, quiz_id, "Quiz")))

    def delete(self, request, quiz_id):
        quiz = _owned("quizzes", request, quiz_id, "Quiz")
        col("quizzes").delete_one({"_id": quiz["_id"]})
        # Past attempts are kept: they are part of the student's history.
        return Response(status=status.HTTP_204_NO_CONTENT)


class QuizCheckView(APIView):
    """Instant feedback on one question. Practice mode only - tests reveal answers at the end."""

    def post(self, request, quiz_id):
        data = _validated(CheckSerializer, request)
        quiz = _owned("quizzes", request, quiz_id, "Quiz")
        if quiz["mode"] != "practice":
            raise PermissionDenied("Answers to a practice test are revealed after you submit it.")
        question = next((q for q in quiz["questions"] if q["id"] == data["question_id"]), None)
        if question is None:
            raise NotFound("Question not found.")
        return Response(
            {
                "question_id": question["id"],
                "correct": data["selected_index"] == question["correct_index"],
                "correct_index": question["correct_index"],
                "explanation": question["explanation"],
            }
        )


def _breakdown(rows, key):
    groups = defaultdict(lambda: {"total": 0, "correct": 0})
    for row in rows:
        groups[row[key]]["total"] += 1
        groups[row[key]]["correct"] += 1 if row["correct"] else 0
    return [{key: name, **counts} for name, counts in sorted(groups.items())]


class QuizAttemptCreateView(APIView):
    def post(self, request, quiz_id):
        data = _validated(AttemptSerializer, request)
        quiz = _owned("quizzes", request, quiz_id, "Quiz")
        selected = {a["question_id"]: a["selected_index"] for a in data["answers"]}
        unknown = set(selected) - {q["id"] for q in quiz["questions"]}
        if unknown:
            raise ValidationError({"answers": ["Some answers do not belong to this quiz."]})

        rows = []
        for question in quiz["questions"]:
            choice = selected.get(question["id"])
            rows.append(
                {
                    "question_id": question["id"],
                    "question": question["question"],
                    "options": question["options"],
                    "selected_index": choice,
                    "correct_index": question["correct_index"],
                    "correct": choice is not None and choice == question["correct_index"],
                    "explanation": question["explanation"],
                    "topic": question["topic"],
                    "difficulty": question["difficulty"],
                }
            )
        total = len(rows)
        correct = sum(1 for row in rows if row["correct"])
        score = round(100 * correct / total) if total else 0
        now = utcnow()
        attempt = {
            "user_id": request.user.id,
            "quiz_id": quiz["_id"],
            "quiz_title": quiz["title"],
            "subject": quiz["subject"],
            "mode": quiz["mode"],
            "total": total,
            "correct": correct,
            "answered": sum(1 for row in rows if row["selected_index"] is not None),
            "score": score,
            "duration_seconds": min(data["duration_seconds"], MAX_ATTEMPT_SECONDS),
            "answers": rows,
            "topics": _breakdown(rows, "topic"),
            "difficulties": _breakdown(rows, "difficulty"),
            "created_at": now,
        }
        attempt["_id"] = col("attempts").insert_one(attempt).inserted_id
        col("quizzes").update_one(
            {"_id": quiz["_id"]},
            {
                "$inc": {"attempts_count": 1},
                "$set": {"last_score": score, "last_attempt_at": now},
                "$max": {"best_score": score},
            },
        )
        rewards = emit_event(
            request.user.id,
            "quiz_completed",
            {
                "quiz_id": str(quiz["_id"]),
                "attempt_id": str(attempt["_id"]),
                "title": quiz["title"],
                "subject": quiz["subject"],
                "mode": quiz["mode"],
                "total": total,
                "correct": correct,
                "score": score,
                "duration_seconds": attempt["duration_seconds"],
                "topics": attempt["topics"],
                "difficulties": attempt["difficulties"],
            },
        )
        return Response({**_attempt_public(attempt), "rewards": rewards}, status=status.HTTP_201_CREATED)


def _attempt_public(attempt, full=True):
    data = serialize({k: v for k, v in attempt.items() if k != "user_id"})
    if not full:
        data.pop("answers", None)
    return data


class AttemptListView(APIView):
    def get(self, request):
        query = {"user_id": request.user.id}
        if request.query_params.get("quiz_id"):
            query["quiz_id"] = oid(request.query_params["quiz_id"])
        try:
            limit = min(max(int(request.query_params.get("limit", 30)), 1), 200)
        except ValueError:
            limit = 30
        attempts = col("attempts").find(query, {"answers": 0}).sort("created_at", DESCENDING).limit(limit)
        return Response([_attempt_public(attempt, full=False) for attempt in attempts])


class AttemptDetailView(APIView):
    def get(self, request, attempt_id):
        return Response(_attempt_public(_owned("attempts", request, attempt_id, "Attempt")))


# --- Flashcards ---------------------------------------------------------------------


def _deck_counts(deck, now):
    cards = deck.get("cards", [])
    stages = [srs.card_stage(card) for card in cards]
    return {
        "card_count": len(cards),
        "due_count": sum(1 for card in cards if card["due_at"] <= now),
        "new_count": stages.count("new"),
        "learning_count": stages.count("learning"),
        "mastered_count": stages.count("mastered"),
    }


def _deck_public(deck, full=True):
    now = utcnow()
    data = serialize({k: v for k, v in deck.items() if k not in ("cards", "user_id")})
    data.update(_deck_counts(deck, now))
    if full:
        data["cards"] = [
            {**serialize(card), "stage": srs.card_stage(card), "due": card["due_at"] <= now}
            for card in deck["cards"]
        ]
    return data


class DeckListView(APIView):
    def get(self, request):
        decks = col("decks").find({"user_id": request.user.id}).sort("created_at", DESCENDING).limit(200)
        return Response([_deck_public(deck, full=False) for deck in decks])


class DeckGenerateView(APIView):
    def post(self, request):
        data = _validated(DeckGenerateSerializer, request)
        result = call_service(
            "ai",
            "POST",
            "/api/ai/generate/flashcards",
            request=request,
            json={k: data[k] for k in ("document_ids", "count", "topic")},
            timeout=AI_TIMEOUT_SECONDS,
        )
        now = utcnow()
        deck = {
            "user_id": request.user.id,
            "title": data["title"].strip() or result["title"],
            "subject": result["subject"],
            "topic": data["topic"],
            "document_ids": result["document_ids"],
            "document_titles": result["document_titles"],
            "cards": [
                {"id": uuid.uuid4().hex[:12], **card, **srs.new_card_state(now)} for card in result["cards"]
            ],
            "created_at": now,
            "last_studied_at": None,
            **_generation_meta(result),
        }
        deck["_id"] = col("decks").insert_one(deck).inserted_id
        rewards = emit_event(
            request.user.id,
            "deck_generated",
            {"deck_id": str(deck["_id"]), "title": deck["title"], "subject": deck["subject"]},
        )
        return Response({**_deck_public(deck), "rewards": rewards}, status=status.HTTP_201_CREATED)


class DeckDetailView(APIView):
    def get(self, request, deck_id):
        return Response(_deck_public(_owned("decks", request, deck_id, "Deck")))

    def delete(self, request, deck_id):
        deck = _owned("decks", request, deck_id, "Deck")
        col("decks").delete_one({"_id": deck["_id"]})
        return Response(status=status.HTTP_204_NO_CONTENT)


class DeckReviewView(APIView):
    """Record how well one card was recalled and reschedule it."""

    def post(self, request, deck_id):
        data = _validated(ReviewSerializer, request)
        deck = _owned("decks", request, deck_id, "Deck")
        card = next((c for c in deck["cards"] if c["id"] == data["card_id"]), None)
        if card is None:
            raise NotFound("Card not found.")
        now = utcnow()
        card.update(srs.schedule(card, data["rating"], now))
        deck["last_studied_at"] = now
        col("decks").update_one(
            {"_id": deck["_id"], "cards.id": card["id"]},
            {"$set": {"cards.$": card, "last_studied_at": now}},
        )
        rewards = emit_event(
            request.user.id,
            "flashcard_reviewed",
            {
                "deck_id": str(deck["_id"]),
                "title": deck["title"],
                "subject": deck["subject"],
                "topic": card.get("topic", ""),
                "rating": data["rating"],
                "duration_seconds": min(data["duration_seconds"], MAX_CARD_SECONDS),
            },
        )
        return Response(
            {
                "card": {**serialize(card), "stage": srs.card_stage(card), "due": card["due_at"] <= now},
                "deck": _deck_public(deck, full=False),
                "rewards": rewards,
            }
        )


class OverviewView(APIView):
    """Counts for the dashboard: how much there is to practise right now."""

    def get(self, request):
        now = utcnow()
        decks = list(col("decks").find({"user_id": request.user.id}, {"cards.due_at": 1, "cards.reviews": 1, "cards.interval_days": 1}))
        cards = [card for deck in decks for card in deck.get("cards", [])]
        return Response(
            {
                "quizzes": col("quizzes").count_documents({"user_id": request.user.id}),
                "decks": len(decks),
                "cards": len(cards),
                "cards_due": sum(1 for card in cards if card["due_at"] <= now),
                "cards_mastered": sum(1 for card in cards if srs.card_stage(card) == "mastered"),
            }
        )

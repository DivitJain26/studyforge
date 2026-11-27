import logging

from pymongo import ASCENDING, DESCENDING
from rest_framework import status
from rest_framework.exceptions import NotFound
from rest_framework.response import Response
from rest_framework.views import APIView

from core.clients import call_service, emit_event
from core.db import col, register_indexes
from core.utils import oid, serialize, utcnow

from . import tasks
from .llm import provider_status
from .serializers import (
    ExplanationRequestSerializer,
    FlashcardRequestSerializer,
    McqRequestSerializer,
    RecommendationStatusSerializer,
    StudyPlanRequestSerializer,
    SummaryRequestSerializer,
    TaskToggleSerializer,
)
from .sources import load_sources

logger = logging.getLogger(__name__)

# The planner only needs the shape of the material, not every word of it.
PLAN_SOURCE_CHARS = 60_000


@register_indexes
def _indexes(db):
    for name in ("summaries", "explanations", "study_plans", "recommendations", "generations"):
        db[name].create_index([("user_id", ASCENDING), ("created_at", DESCENDING)])


def _validated(serializer_class, request):
    serializer = serializer_class(data=request.data)
    serializer.is_valid(raise_exception=True)
    return serializer.validated_data


def _owned(collection, request, item_id, label):
    doc = col(collection).find_one({"_id": oid(item_id), "user_id": request.user.id})
    if doc is None:
        raise NotFound(f"{label} not found.")
    return doc


def _public(doc):
    return serialize({k: v for k, v in doc.items() if k != "user_id"})


def _snapshot(request):
    """The student's performance summary from the progress service (best effort)."""
    try:
        return call_service("progress", "GET", "/api/progress/snapshot", request=request, timeout=15)
    except Exception as exc:  # noqa: BLE001 - personalisation is optional
        logger.warning("Could not load progress snapshot: %s", exc)
        return {}


class StatusView(APIView):
    def get(self, request):
        return Response(provider_status())


class GenerateMcqsView(APIView):
    def post(self, request):
        data = _validated(McqRequestSerializer, request)
        sources = load_sources(request, data["document_ids"])
        result = tasks.generate_mcqs(
            request, sources, count=data["count"], difficulty=data["difficulty"], mode=data["mode"], topic=data["topic"]
        )
        return Response({**result, "document_ids": sources.ids, "document_titles": sources.titles})


class GenerateFlashcardsView(APIView):
    def post(self, request):
        data = _validated(FlashcardRequestSerializer, request)
        sources = load_sources(request, data["document_ids"])
        result = tasks.generate_flashcards(request, sources, count=data["count"], topic=data["topic"])
        return Response({**result, "document_ids": sources.ids, "document_titles": sources.titles})


# --- Summaries ----------------------------------------------------------------------


class SummaryListCreateView(APIView):
    def get(self, request):
        projection = {"sections": 0, "key_terms": 0, "exam_tips": 0, "key_points": 0}
        docs = col("summaries").find({"user_id": request.user.id}, projection).sort("created_at", DESCENDING).limit(100)
        return Response([_public(doc) for doc in docs])

    def post(self, request):
        data = _validated(SummaryRequestSerializer, request)
        sources = load_sources(request, data["document_ids"])
        result = tasks.generate_summary(request, sources, length=data["length"], focus=data["focus"])
        doc = {
            **result,
            "user_id": request.user.id,
            "length": data["length"],
            "focus": data["focus"],
            "document_ids": sources.ids,
            "document_titles": sources.titles,
            "created_at": utcnow(),
        }
        doc["_id"] = col("summaries").insert_one(doc).inserted_id
        rewards = emit_event(request.user.id, "summary_generated", {"summary_id": str(doc["_id"]), "title": doc["title"]})
        return Response({**_public(doc), "rewards": rewards}, status=status.HTTP_201_CREATED)


class SummaryDetailView(APIView):
    def get(self, request, item_id):
        return Response(_public(_owned("summaries", request, item_id, "Summary")))

    def delete(self, request, item_id):
        doc = _owned("summaries", request, item_id, "Summary")
        col("summaries").delete_one({"_id": doc["_id"]})
        return Response(status=status.HTTP_204_NO_CONTENT)


# --- Explanations -------------------------------------------------------------------


class ExplanationListCreateView(APIView):
    def get(self, request):
        projection = {"topic": 1, "summary": 1, "level": 1, "created_at": 1, "demo": 1, "document_titles": 1}
        docs = col("explanations").find({"user_id": request.user.id}, projection).sort("created_at", DESCENDING).limit(100)
        return Response([_public(doc) for doc in docs])

    def post(self, request):
        data = _validated(ExplanationRequestSerializer, request)
        sources = load_sources(request, data["document_ids"], required=False)
        result = tasks.generate_explanation(request, sources, topic=data["topic"], level=data["level"])
        doc = {
            **result,
            "user_id": request.user.id,
            "requested_topic": data["topic"],
            "level": data["level"],
            "document_ids": sources.ids,
            "document_titles": sources.titles,
            "created_at": utcnow(),
        }
        doc["_id"] = col("explanations").insert_one(doc).inserted_id
        rewards = emit_event(
            request.user.id, "explanation_generated", {"explanation_id": str(doc["_id"]), "topic": doc["topic"]}
        )
        return Response({**_public(doc), "rewards": rewards}, status=status.HTTP_201_CREATED)


class ExplanationDetailView(APIView):
    def get(self, request, item_id):
        return Response(_public(_owned("explanations", request, item_id, "Explanation")))

    def delete(self, request, item_id):
        doc = _owned("explanations", request, item_id, "Explanation")
        col("explanations").delete_one({"_id": doc["_id"]})
        return Response(status=status.HTTP_204_NO_CONTENT)


# --- Study plans --------------------------------------------------------------------


def _plan_progress(plan):
    all_tasks = [task for day in plan.get("days", []) for task in day["tasks"]]
    return {"tasks_total": len(all_tasks), "tasks_done": sum(1 for task in all_tasks if task["done"])}


def _plan_public(plan, full=True):
    data = _public(plan)
    data.update(_plan_progress(plan))
    data["days_count"] = len(plan.get("days", []))
    if plan.get("days"):
        data["end_date"] = plan["days"][-1]["date"]
    if not full:
        for key in ("days", "tips", "coverage"):
            data.pop(key, None)
    return data


class StudyPlanListCreateView(APIView):
    def get(self, request):
        plans = col("study_plans").find({"user_id": request.user.id}).sort("created_at", DESCENDING).limit(30)
        return Response([_plan_public(plan, full=False) for plan in plans])

    def post(self, request):
        data = _validated(StudyPlanRequestSerializer, request)
        start_date = data["start_date"] or utcnow().date()
        sources = load_sources(request, data["document_ids"], budget=PLAN_SOURCE_CHARS, required=False)
        snapshot = _snapshot(request)
        result = tasks.generate_study_plan(
            request,
            sources,
            goal=data["goal"],
            days=data["days"],
            minutes_per_day=data["minutes_per_day"],
            start_date=start_date,
            exam_date=data["exam_date"],
            focus=data["focus"],
            snapshot={k: snapshot[k] for k in ("accuracy", "weak_topics", "strong_topics", "subjects") if k in snapshot},
        )
        plan = {
            **result,
            "user_id": request.user.id,
            "goal": data["goal"],
            "minutes_per_day": data["minutes_per_day"],
            "start_date": start_date.isoformat(),
            "exam_date": data["exam_date"].isoformat() if data["exam_date"] else None,
            "focus": data["focus"],
            "document_ids": sources.ids,
            "document_titles": sources.titles,
            "created_at": utcnow(),
        }
        plan["_id"] = col("study_plans").insert_one(plan).inserted_id
        rewards = emit_event(request.user.id, "plan_created", {"plan_id": str(plan["_id"]), "title": plan["title"]})
        return Response({**_plan_public(plan), "rewards": rewards}, status=status.HTTP_201_CREATED)


class StudyPlanDetailView(APIView):
    def get(self, request, plan_id):
        return Response(_plan_public(_owned("study_plans", request, plan_id, "Study plan")))

    def delete(self, request, plan_id):
        plan = _owned("study_plans", request, plan_id, "Study plan")
        col("study_plans").delete_one({"_id": plan["_id"]})
        return Response(status=status.HTTP_204_NO_CONTENT)


class StudyPlanTaskView(APIView):
    def patch(self, request, plan_id, task_id):
        done = _validated(TaskToggleSerializer, request)["done"]
        plan = _owned("study_plans", request, plan_id, "Study plan")
        task = next((t for day in plan["days"] for t in day["tasks"] if t["id"] == task_id), None)
        if task is None:
            raise NotFound("Task not found.")
        first_completion = done and not task.get("rewarded")
        task["done"] = done
        task["completed_at"] = utcnow() if done else None
        if first_completion:
            task["rewarded"] = True  # XP is granted once, however often the box is toggled
        col("study_plans").update_one({"_id": plan["_id"]}, {"$set": {"days": plan["days"]}})
        rewards = None
        if first_completion:
            rewards = emit_event(
                request.user.id,
                "plan_task_completed",
                {
                    "plan_id": str(plan["_id"]),
                    "plan_title": plan["title"],
                    "title": task["title"],
                    "task_type": task["type"],
                    "topic": task["topic"],
                    "duration_seconds": task["duration_minutes"] * 60,
                },
            )
        return Response({**_plan_public(plan), "rewards": rewards})


# --- Recommendations ----------------------------------------------------------------


def _latest_recommendations(request):
    return col("recommendations").find_one({"user_id": request.user.id}, sort=[("created_at", DESCENDING)])


class RecommendationsView(APIView):
    def get(self, request):
        doc = _latest_recommendations(request)
        return Response(_public(doc) if doc else None)


class RecommendationsRefreshView(APIView):
    def post(self, request):
        snapshot = _snapshot(request)
        try:
            library = call_service("documents", "GET", "/api/documents", request=request, timeout=15)
        except Exception as exc:  # noqa: BLE001 - recommendations still work without the library
            logger.warning("Could not load document list: %s", exc)
            library = []
        documents = [
            {"title": d["title"], "subject": d["subject"], "type": d["kind"]}
            for d in library[:40]
            if d["status"] == "ready"
        ]
        plan = col("study_plans").find_one({"user_id": request.user.id}, sort=[("created_at", DESCENDING)])
        plan_summary = None
        if plan:
            today = utcnow().date().isoformat()
            plan_summary = {
                "title": plan["title"],
                "goal": plan["goal"],
                "exam_date": plan["exam_date"],
                **_plan_progress(plan),
                "overdue_tasks": sum(
                    1 for day in plan["days"] if day["date"] < today for task in day["tasks"] if not task["done"]
                ),
            }
        result = tasks.generate_recommendations(request, snapshot=snapshot, documents=documents, plan=plan_summary)
        doc = {**result, "user_id": request.user.id, "created_at": utcnow()}
        doc["_id"] = col("recommendations").insert_one(doc).inserted_id
        return Response(_public(doc), status=status.HTTP_201_CREATED)


class RecommendationItemView(APIView):
    def patch(self, request, item_id):
        new_status = _validated(RecommendationStatusSerializer, request)["status"]
        doc = _latest_recommendations(request)
        if doc is None or not any(item["id"] == item_id for item in doc["items"]):
            raise NotFound("Recommendation not found.")
        for item in doc["items"]:
            if item["id"] == item_id:
                item["status"] = new_status
        col("recommendations").update_one({"_id": doc["_id"]}, {"$set": {"items": doc["items"]}})
        return Response(_public(doc))

"""Generation tasks: prompt + schema + provider call + validation of the result.

Models are constrained to the JSON schema, but schemas cannot express things
like "exactly four options", so every result is checked and cleaned here
before anything is stored or shown to a student.
"""
import uuid
from datetime import timedelta

from . import mock, prompts, schemas
from .llm import AIError, generate


def _clean(value):
    return value.strip() if isinstance(value, str) else ""


def _clean_list(values):
    return [v.strip() for v in values or [] if isinstance(v, str) and v.strip()]


def _result(generation, sources, **data):
    return {**data, **generation.meta(), "coverage": sources.coverage}


def generate_mcqs(request, sources, *, count, difficulty, mode, topic):
    generation = generate(
        "mcqs",
        user_id=request.user.id,
        system=prompts.SYSTEM,
        sources=sources.prompt,
        instructions=prompts.mcqs(count, difficulty, mode, topic, sources.has_question_papers),
        schema=schemas.MCQS,
        mock=lambda: mock.mcqs(sources.docs, count, difficulty, topic),
    )
    questions = []
    for raw in generation.data.get("questions", []):
        options = _clean_list(raw.get("options"))
        index = raw.get("correct_index")
        if (
            len(options) != 4
            or len({o.lower() for o in options}) != 4
            or not isinstance(index, int)
            or not 0 <= index < 4
            or not _clean(raw.get("question"))
        ):
            continue  # an unusable question is dropped rather than shown with a wrong key
        questions.append(
            {
                "question": _clean(raw["question"]),
                "options": options,
                "correct_index": index,
                "explanation": _clean(raw.get("explanation")),
                "topic": _clean(raw.get("topic"))[:60] or "General",
                "difficulty": raw.get("difficulty") if raw.get("difficulty") in ("easy", "medium", "hard") else "medium",
            }
        )
    if not questions:
        raise AIError("The AI did not produce any usable questions. Please try again.")
    return _result(
        generation,
        sources,
        title=_clean(generation.data.get("title"))[:120] or "Practice questions",
        subject=sources.common_subject() or _clean(generation.data.get("subject"))[:60] or "General",
        questions=questions[:count],
    )


def generate_flashcards(request, sources, *, count, topic):
    generation = generate(
        "flashcards",
        user_id=request.user.id,
        system=prompts.SYSTEM,
        sources=sources.prompt,
        instructions=prompts.flashcards(count, topic),
        schema=schemas.FLASHCARDS,
        mock=lambda: mock.flashcards(sources.docs, count, topic),
    )
    cards = [
        {
            "front": _clean(raw.get("front")),
            "back": _clean(raw.get("back")),
            "hint": _clean(raw.get("hint")),
            "topic": _clean(raw.get("topic"))[:60] or "General",
        }
        for raw in generation.data.get("cards", [])
        if _clean(raw.get("front")) and _clean(raw.get("back"))
    ]
    if not cards:
        raise AIError("The AI did not produce any usable flashcards. Please try again.")
    return _result(
        generation,
        sources,
        title=_clean(generation.data.get("title"))[:120] or "Flashcards",
        subject=sources.common_subject() or _clean(generation.data.get("subject"))[:60] or "General",
        cards=cards[:count],
    )


def generate_summary(request, sources, *, length, focus):
    generation = generate(
        "summary",
        user_id=request.user.id,
        system=prompts.SYSTEM,
        sources=sources.prompt,
        instructions=prompts.summary(length, focus),
        schema=schemas.SUMMARY,
        mock=lambda: mock.summary(sources.docs, length, focus),
    )
    data = generation.data
    if not _clean(data.get("overview")) and not data.get("key_points"):
        raise AIError("The AI returned an empty summary. Please try again.")
    return _result(
        generation,
        sources,
        title=_clean(data.get("title"))[:160] or "Summary",
        overview=_clean(data.get("overview")),
        key_points=_clean_list(data.get("key_points")),
        sections=[
            {"heading": _clean(s.get("heading")), "content": _clean(s.get("content"))}
            for s in data.get("sections", [])
            if _clean(s.get("content"))
        ],
        key_terms=[
            {"term": _clean(t.get("term")), "definition": _clean(t.get("definition"))}
            for t in data.get("key_terms", [])
            if _clean(t.get("term")) and _clean(t.get("definition"))
        ],
        exam_tips=_clean_list(data.get("exam_tips")),
    )


def generate_explanation(request, sources, *, topic, level):
    generation = generate(
        "explanation",
        user_id=request.user.id,
        system=prompts.SYSTEM,
        sources=sources.prompt,
        instructions=prompts.explanation(topic, level, bool(sources.docs)),
        schema=schemas.EXPLANATION,
        mock=lambda: mock.explanation(sources.docs, topic, level),
    )
    data = generation.data
    if not _clean(data.get("explanation")):
        raise AIError("The AI returned an empty explanation. Please try again.")
    return _result(
        generation,
        sources,
        topic=_clean(data.get("topic"))[:160] or topic,
        summary=_clean(data.get("summary")),
        explanation=_clean(data.get("explanation")),
        analogy=_clean(data.get("analogy")),
        key_points=_clean_list(data.get("key_points")),
        example=_clean(data.get("example")),
        common_mistakes=_clean_list(data.get("common_mistakes")),
        check_questions=[
            {"question": _clean(q.get("question")), "answer": _clean(q.get("answer"))}
            for q in data.get("check_questions", [])
            if _clean(q.get("question"))
        ],
        related_topics=_clean_list(data.get("related_topics"))[:6],
    )


TASK_TYPES = {"read", "practice", "flashcards", "review", "test"}


def generate_study_plan(request, sources, *, goal, days, minutes_per_day, start_date, exam_date, focus, snapshot):
    generation = generate(
        "study_plan",
        user_id=request.user.id,
        system=prompts.SYSTEM,
        sources=sources.prompt,
        instructions=prompts.study_plan(
            goal=goal,
            days=days,
            minutes_per_day=minutes_per_day,
            start_date=start_date.isoformat(),
            exam_date=exam_date.isoformat() if exam_date else None,
            focus=focus,
            snapshot=snapshot,
            has_documents=bool(sources.docs),
        ),
        schema=schemas.STUDY_PLAN,
        mock=lambda: mock.study_plan(sources.docs, days, minutes_per_day, goal, focus, snapshot),
    )
    data = generation.data
    plan_days = []
    for position, raw in enumerate(data.get("days", [])[:days]):
        tasks = []
        for task in raw.get("tasks", []):
            if not _clean(task.get("title")):
                continue
            minutes = task.get("duration_minutes")
            tasks.append(
                {
                    "id": uuid.uuid4().hex[:12],
                    "title": _clean(task["title"])[:200],
                    "description": _clean(task.get("description")),
                    "type": task.get("type") if task.get("type") in TASK_TYPES else "read",
                    "duration_minutes": min(max(minutes, 5), 240) if isinstance(minutes, int) else 20,
                    "topic": _clean(task.get("topic"))[:80],
                    "done": False,
                    "completed_at": None,
                }
            )
        if tasks:
            plan_days.append(
                {
                    "day": position + 1,
                    "date": (start_date + timedelta(days=position)).isoformat(),
                    "focus": _clean(raw.get("focus"))[:120] or f"Day {position + 1}",
                    "tasks": tasks,
                }
            )
    if not plan_days:
        raise AIError("The AI returned an empty study plan. Please try again.")
    return _result(
        generation,
        sources,
        title=_clean(data.get("title"))[:160] or "Study plan",
        overview=_clean(data.get("overview")),
        days=plan_days,
        tips=_clean_list(data.get("tips")),
    )


CATEGORIES = {"weak_topic", "practice", "review", "habit", "planning", "content"}
ACTIONS = {"quiz", "flashcards", "explain", "summary", "plan", "upload", "none"}


def generate_recommendations(request, *, snapshot, documents, plan):
    generation = generate(
        "recommendations",
        user_id=request.user.id,
        system=prompts.SYSTEM,
        instructions=prompts.recommendations(snapshot, documents, plan),
        schema=schemas.RECOMMENDATIONS,
        mock=lambda: mock.recommendations(snapshot, documents, plan),
    )
    items = []
    for raw in generation.data.get("recommendations", [])[:8]:
        if not _clean(raw.get("title")):
            continue
        minutes = raw.get("estimated_minutes")
        items.append(
            {
                "id": uuid.uuid4().hex[:12],
                "title": _clean(raw["title"])[:160],
                "description": _clean(raw.get("description")),
                "reason": _clean(raw.get("reason")),
                "category": raw.get("category") if raw.get("category") in CATEGORIES else "practice",
                "priority": raw.get("priority") if raw.get("priority") in ("high", "medium", "low") else "medium",
                "action": raw.get("action") if raw.get("action") in ACTIONS else "none",
                "topic": _clean(raw.get("topic"))[:80],
                "subject": _clean(raw.get("subject"))[:60],
                "estimated_minutes": min(max(minutes, 1), 480) if isinstance(minutes, int) else 15,
                "status": "open",
            }
        )
    if not items:
        raise AIError("The AI did not return any recommendations. Please try again.")
    return {
        "headline": _clean(generation.data.get("headline")),
        "items": items,
        **generation.meta(),
    }


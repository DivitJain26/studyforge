"""Read models: dashboard, analytics and the snapshot the AI service personalises from."""
from collections import defaultdict
from datetime import timedelta

from pymongo import DESCENDING

from core.db import col
from core.utils import serialize

from . import rules
from .engine import get_profile, local_today, streak_state

MIN_QUESTIONS_FOR_TOPIC_RANKING = 3
HEATMAP_DAYS = 112  # 16 weeks
DAY_FIELDS = ("xp", "questions", "correct", "quizzes", "flashcards", "seconds", "plan_tasks")
RATINGS = ("again", "hard", "good", "easy")


def pct(correct, total):
    return round(100 * correct / total) if total else None


def _days(user_id, start, end):
    """Daily stats for every date in [start, end], zero-filled where nothing happened."""
    stored = {
        row["date"]: row
        for row in col("daily_stats").find(
            {"user_id": user_id, "date": {"$gte": start.isoformat(), "$lte": end.isoformat()}}
        )
    }
    out = []
    cursor = start
    while cursor <= end:
        row = stored.get(cursor.isoformat(), {})
        day = {"date": cursor.isoformat(), **{field: row.get(field, 0) for field in DAY_FIELDS}}
        day["minutes"] = round(day.pop("seconds") / 60)
        day["incorrect"] = day["questions"] - day["correct"]
        day["accuracy"] = pct(day["correct"], day["questions"])
        day["qualified"] = bool(row.get("qualified"))
        day["goals_met"] = bool(row.get("goals_met"))
        day["ratings"] = {rating: row.get(f"fc_{rating}", 0) for rating in RATINGS}
        out.append(day)
        cursor += timedelta(days=1)
    return out


def _sum(days, field):
    return sum(day[field] for day in days)


def _topic_rows(user_id):
    rows = []
    for row in col("topic_stats").find({"user_id": user_id}):
        rows.append(
            {
                "topic": row["topic"],
                "subject": row["subject"],
                "total": row.get("total", 0),
                "correct": row.get("correct", 0),
                "accuracy": pct(row.get("correct", 0), row.get("total", 0)),
            }
        )
    return rows


def _by_subject(topic_rows):
    subjects = defaultdict(lambda: {"total": 0, "correct": 0})
    for row in topic_rows:
        subjects[row["subject"]]["total"] += row["total"]
        subjects[row["subject"]]["correct"] += row["correct"]
    out = [{"subject": name, **counts, "accuracy": pct(counts["correct"], counts["total"])} for name, counts in subjects.items()]
    return sorted(out, key=lambda row: -row["total"])


def _ranked(topic_rows, weakest):
    eligible = [row for row in topic_rows if row["total"] >= MIN_QUESTIONS_FOR_TOPIC_RANKING]
    return sorted(eligible, key=lambda row: (row["accuracy"], -row["total"]) if weakest else (-row["accuracy"], -row["total"]))


def _quiz_events(user_id, start=None, end=None, limit=0):
    query = {"user_id": user_id, "type": "quiz_completed"}
    if start and end:
        query["date"] = {"$gte": start.isoformat(), "$lte": end.isoformat()}
    cursor = col("events").find(query).sort("created_at", DESCENDING)
    if limit:
        cursor = cursor.limit(limit)
    return list(cursor)


def _score_row(event):
    meta = event.get("meta", {})
    return {
        "id": str(event["_id"]),
        "attempt_id": meta.get("attempt_id"),
        "date": event["date"],
        "created_at": serialize(event["created_at"]),
        "title": meta.get("title", ""),
        "subject": meta.get("subject", ""),
        "mode": meta.get("mode", "practice"),
        "score": meta.get("score", 0),
        "total": meta.get("total", 0),
        "correct": meta.get("correct", 0),
    }


def _activity(user_id, limit):
    events = col("events").find({"user_id": user_id}).sort("updated_at", DESCENDING).limit(limit)
    return [
        {
            "id": str(event["_id"]),
            "type": event["type"],
            "title": event.get("title", ""),
            "xp": event.get("xp", 0),
            "at": serialize(event.get("updated_at") or event["created_at"]),
            "subject": event.get("meta", {}).get("subject"),
        }
        for event in events
    ]


def _achievement_rows(profile):
    unlocked = {entry["id"]: entry["unlocked_at"] for entry in profile.get("achievements", [])}
    rows = []
    for achievement in rules.ACHIEVEMENTS:
        current = min(achievement.metric(profile), achievement.target)
        rows.append(
            {
                **achievement.public(),
                "unlocked": achievement.id in unlocked,
                "unlocked_at": serialize(unlocked.get(achievement.id)),
                "current": achievement.target if achievement.id in unlocked else current,
                "progress": 100 if achievement.id in unlocked else round(100 * current / achievement.target),
            }
        )
    return rows


def activity(user_id, limit):
    return _activity(user_id, limit)


def achievements(user_id):
    rows = _achievement_rows(get_profile(user_id))
    return {"unlocked": sum(1 for row in rows if row["unlocked"]), "total": len(rows), "items": rows}


def dashboard(user_id):
    profile = get_profile(user_id)
    today = local_today(profile)
    days = _days(user_id, today - timedelta(days=13), today)
    last7, prev7 = days[7:], days[:7]
    today_row = days[-1]
    today_stats = col("daily_stats").find_one({"user_id": user_id, "date": today.isoformat()}) or {}
    totals = profile.get("totals", {})
    topic_rows = _topic_rows(user_id)
    goals = rules.goal_progress(profile.get("goals", {}), today_stats)
    last7_accuracy = pct(_sum(last7, "correct"), _sum(last7, "questions"))
    prev7_accuracy = pct(_sum(prev7, "correct"), _sum(prev7, "questions"))
    achievement_rows = _achievement_rows(profile)
    recent_badges = sorted(
        (row for row in achievement_rows if row["unlocked"]), key=lambda row: row["unlocked_at"], reverse=True
    )
    next_badges = sorted(
        (row for row in achievement_rows if not row["unlocked"]), key=lambda row: -row["progress"]
    )
    return {
        "level": rules.level_info(profile["xp"]),
        "streak": {
            **streak_state(profile, today),
            "week": [{"date": day["date"], "qualified": day["qualified"], "today": day["date"] == today.isoformat()} for day in last7],
            "rule": f"A day counts when you finish a quiz, complete a plan task, or review {rules.STREAK_FLASHCARDS} flashcards.",
        },
        "today": {
            "date": today.isoformat(),
            "xp": today_row["xp"],
            "questions": today_row["questions"],
            "flashcards": today_row["flashcards"],
            "minutes": today_row["minutes"],
            "goals": goals,
            "goals_met": bool(today_stats.get("goals_met")),
            "goals_bonus_xp": rules.DAILY_GOALS_BONUS_XP,
        },
        "accuracy": {
            "overall": pct(totals.get("correct", 0), totals.get("questions", 0)),
            "questions": totals.get("questions", 0),
            "correct": totals.get("correct", 0),
            "last7": last7_accuracy,
            "previous7": prev7_accuracy,
            "delta": last7_accuracy - prev7_accuracy if last7_accuracy is not None and prev7_accuracy is not None else None,
        },
        "week": last7,
        "quiz_performance": [_score_row(event) for event in reversed(_quiz_events(user_id, limit=12))],
        "subjects": _by_subject(topic_rows)[:6],
        "weak_topics": _ranked(topic_rows, weakest=True)[:5],
        "recent_activity": _activity(user_id, 8),
        "achievements": {
            "unlocked": len(recent_badges),
            "total": len(achievement_rows),
            "recent": recent_badges[:3],
            "next": next_badges[:3],
        },
        "totals": {
            "quizzes": totals.get("quizzes", 0),
            "flashcards": totals.get("flashcards", 0),
            "minutes": totals.get("seconds", 0) // 60,
            "documents": totals.get("documents", 0),
            "active_days": totals.get("active_days", 0),
        },
    }


def _period_summary(days, scores):
    questions, correct = _sum(days, "questions"), _sum(days, "correct")
    return {
        "xp": _sum(days, "xp"),
        "questions": questions,
        "correct": correct,
        "accuracy": pct(correct, questions),
        "quizzes": _sum(days, "quizzes"),
        "flashcards": _sum(days, "flashcards"),
        "minutes": _sum(days, "minutes"),
        "active_days": sum(1 for day in days if day["qualified"]),
        "average_score": round(sum(s["score"] for s in scores) / len(scores)) if scores else None,
    }


def analytics(user_id, range_days):
    profile = get_profile(user_id)
    today = local_today(profile)
    start = today - timedelta(days=range_days - 1)
    previous_start = start - timedelta(days=range_days)
    history = _days(user_id, min(previous_start, today - timedelta(days=HEATMAP_DAYS - 1)), today)
    by_date = {day["date"]: day for day in history}

    def span(first, length):
        return [by_date[(first + timedelta(days=offset)).isoformat()] for offset in range(length)]

    current, previous = span(start, range_days), span(previous_start, range_days)
    events = _quiz_events(user_id, previous_start, today)
    scores = [_score_row(event) for event in reversed(events) if event["date"] >= start.isoformat()]
    previous_scores = [_score_row(event) for event in events if event["date"] < start.isoformat()]

    # Topic, subject and difficulty accuracy for the selected period only, so every
    # chart on the page describes the same slice of time.
    topics = defaultdict(lambda: {"total": 0, "correct": 0})
    difficulties = defaultdict(lambda: {"total": 0, "correct": 0})
    for event in events:
        if event["date"] < start.isoformat():
            continue
        meta = event.get("meta", {})
        subject = meta.get("subject") or "General"
        for row in meta.get("topics", []):
            topics[(subject, row["topic"])]["total"] += row["total"]
            topics[(subject, row["topic"])]["correct"] += row["correct"]
        for row in meta.get("difficulties", []):
            difficulties[row["difficulty"]]["total"] += row["total"]
            difficulties[row["difficulty"]]["correct"] += row["correct"]
    topic_rows = [
        {"subject": subject, "topic": topic, **counts, "accuracy": pct(counts["correct"], counts["total"])}
        for (subject, topic), counts in topics.items()
    ]
    heatmap = span(today - timedelta(days=HEATMAP_DAYS - 1), HEATMAP_DAYS)
    return {
        "range": {"days": range_days, "start": start.isoformat(), "end": today.isoformat()},
        "summary": _period_summary(current, scores),
        "previous": _period_summary(previous, previous_scores),
        "daily": current,
        "scores": scores,
        "subjects": _by_subject(topic_rows),
        "topics": sorted(topic_rows, key=lambda row: (row["accuracy"], -row["total"])),
        "difficulty": [
            {"difficulty": name, **difficulties[name], "accuracy": pct(difficulties[name]["correct"], difficulties[name]["total"])}
            for name in ("easy", "medium", "hard")
            if difficulties[name]["total"]
        ],
        "flashcard_ratings": {rating: sum(day["ratings"][rating] for day in current) for rating in RATINGS},
        "heatmap": [
            {"date": day["date"], "xp": day["xp"], "qualified": day["qualified"], "minutes": day["minutes"]}
            for day in heatmap
        ],
    }


def snapshot(user_id):
    """A compact performance summary, small enough to hand to a language model."""
    profile = get_profile(user_id)
    today = local_today(profile)
    days = _days(user_id, today - timedelta(days=13), today)
    last7 = days[7:]
    totals = profile.get("totals", {})
    topic_rows = _topic_rows(user_id)
    streak = streak_state(profile, today)
    today_stats = col("daily_stats").find_one({"user_id": user_id, "date": today.isoformat()}) or {}
    slim = lambda row: {k: row[k] for k in ("topic", "subject", "total", "accuracy")}  # noqa: E731
    return {
        "today": today.isoformat(),
        "level": rules.level_for_xp(profile["xp"]),
        "streak": {k: streak[k] for k in ("current", "longest", "today_done", "at_risk")},
        "totals": {
            "quizzes": totals.get("quizzes", 0),
            "practice_tests": totals.get("tests", 0),
            "questions": totals.get("questions", 0),
            "flashcards": totals.get("flashcards", 0),
            "minutes_studied": totals.get("seconds", 0) // 60,
            "active_days": totals.get("active_days", 0),
        },
        "accuracy": {
            "overall": pct(totals.get("correct", 0), totals.get("questions", 0)),
            "last_7_days": pct(_sum(last7, "correct"), _sum(last7, "questions")),
            "previous_7_days": pct(_sum(days[:7], "correct"), _sum(days[:7], "questions")),
        },
        "last_7_days": {
            "questions": _sum(last7, "questions"),
            "flashcards": _sum(last7, "flashcards"),
            "minutes": _sum(last7, "minutes"),
            "days_studied": sum(1 for day in last7 if day["qualified"]),
        },
        "daily_goals": [
            {k: row[k] for k in ("label", "target", "value", "done")}
            for row in rules.goal_progress(profile.get("goals", {}), today_stats)
        ],
        "subjects": [{k: row[k] for k in ("subject", "total", "accuracy")} for row in _by_subject(topic_rows)[:8]],
        "weak_topics": [slim(row) for row in _ranked(topic_rows, weakest=True)[:6] if row["accuracy"] < 75],
        "strong_topics": [slim(row) for row in _ranked(topic_rows, weakest=False)[:4] if row["accuracy"] >= 80],
        "recent_scores": [
            {k: row[k] for k in ("date", "title", "mode", "score", "total")}
            for row in (_score_row(event) for event in _quiz_events(user_id, limit=8))
        ],
    }

"""Applies study events to a student's progress.

Other services report what happened ("quiz_completed", "flashcard_reviewed",
...). This module turns each event into XP, daily statistics, streak updates,
daily-goal bonuses and achievement unlocks, and returns the rewards so the UI
can celebrate them.
"""
from datetime import timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pymongo import ASCENDING, DESCENDING, ReturnDocument

from core.db import col, register_indexes
from core.utils import utcnow

from . import rules

MAX_EVENT_SECONDS = 6 * 60 * 60

TOTAL_KEYS_BY_EVENT = {
    "document_uploaded": "documents",
    "summary_generated": "summaries",
    "explanation_generated": "explanations",
    "plan_created": "plans",
}


@register_indexes
def _indexes(db):
    db.profiles.create_index([("user_id", ASCENDING)], unique=True)
    db.daily_stats.create_index([("user_id", ASCENDING), ("date", ASCENDING)], unique=True)
    db.topic_stats.create_index([("user_id", ASCENDING), ("subject", ASCENDING), ("topic", ASCENDING)], unique=True)
    db.events.create_index([("user_id", ASCENDING), ("updated_at", DESCENDING)])
    db.events.create_index([("user_id", ASCENDING), ("type", ASCENDING), ("date", ASCENDING)])
    db.events.create_index([("user_id", ASCENDING), ("key", ASCENDING)])


def get_profile(user_id):
    return col("profiles").find_one_and_update(
        {"user_id": user_id},
        {
            "$setOnInsert": {
                "user_id": user_id,
                "xp": 0,
                "streak_current": 0,
                "streak_longest": 0,
                "last_active_date": None,
                "totals": {},
                "achievements": [],
                "goals": dict(rules.DEFAULT_GOALS),
                "timezone": "UTC",
                "created_at": utcnow(),
            }
        },
        upsert=True,
        return_document=ReturnDocument.AFTER,
    )


def local_today(profile, now=None):
    """Today's date where the student lives - streaks follow their calendar, not UTC."""
    try:
        zone = ZoneInfo(profile.get("timezone") or "UTC")
    except (ZoneInfoNotFoundError, ValueError):
        zone = ZoneInfo("UTC")
    return (now or utcnow()).astimezone(zone).date()


def streak_state(profile, today):
    """The streak as it stands today (a streak silently lapses after a missed day)."""
    last = profile.get("last_active_date")
    current = profile.get("streak_current", 0)
    today_done = last == today.isoformat()
    alive = today_done or last == (today - timedelta(days=1)).isoformat()
    if not alive:
        current = 0
    return {
        "current": current,
        "longest": profile.get("streak_longest", 0),
        "today_done": today_done,
        "at_risk": alive and not today_done and current > 0,
        "last_active_date": last,
    }


def _describe(event_type, meta):
    title = meta.get("title") or meta.get("topic") or ""
    if event_type == "quiz_completed":
        kind = "practice test" if meta.get("mode") == "test" else "quiz"
        return f"Scored {meta.get('score', 0)}% on {kind} “{title}”"
    return {
        "plan_task_completed": f"Completed plan task “{title}”",
        "document_uploaded": f"Uploaded “{title}”",
        "summary_generated": f"Summarised “{title}”",
        "explanation_generated": f"Studied an explanation of “{title}”",
        "quiz_generated": f"Generated {'practice test' if meta.get('mode') == 'test' else 'quiz'} “{title}”",
        "deck_generated": f"Created flashcard deck “{title}”",
        "plan_created": f"Created study plan “{title}”",
    }.get(event_type, event_type.replace("_", " ").capitalize())


def _log_event(user_id, event_type, title, xp, meta, today, now):
    col("events").insert_one(
        {
            "user_id": user_id,
            "type": event_type,
            "title": title,
            "xp": xp,
            "meta": meta,
            "date": today.isoformat(),
            "created_at": now,
            "updated_at": now,
        }
    )


def process_event(user_id, event_type, meta):
    now = utcnow()
    profile = get_profile(user_id)
    level_before = rules.level_for_xp(profile["xp"])
    today = local_today(profile, now)
    date_key = today.isoformat()

    xp = rules.event_xp(event_type, meta)
    seconds = min(max(int(meta.get("duration_seconds") or 0), 0), MAX_EVENT_SECONDS)
    daily = {"xp": xp}
    totals = {}

    if event_type == "quiz_completed":
        total, correct = int(meta.get("total", 0)), int(meta.get("correct", 0))
        daily.update(questions=total, correct=correct, quizzes=1, seconds=seconds)
        totals.update(questions=total, correct=correct, quizzes=1, seconds=seconds)
        if meta.get("mode") == "test":
            totals["tests"] = 1
        if total >= 5 and meta.get("score", 0) >= rules.HIGH_SCORE:
            totals["high_scores"] = 1
        if total >= 5 and correct == total:
            totals["perfect_scores"] = 1
        subject = meta.get("subject") or "General"
        for row in meta.get("topics", []):
            col("topic_stats").update_one(
                {"user_id": user_id, "subject": subject, "topic": row["topic"]},
                {"$inc": {"total": row["total"], "correct": row["correct"]}, "$set": {"updated_at": now}},
                upsert=True,
            )
    elif event_type == "flashcard_reviewed":
        rating = meta.get("rating") if meta.get("rating") in rules.FLASHCARD_XP else "good"
        daily.update({"flashcards": 1, f"fc_{rating}": 1, "seconds": seconds})
        totals.update(flashcards=1, seconds=seconds)
    elif event_type == "plan_task_completed":
        daily.update(plan_tasks=1, seconds=seconds)
        totals.update(plan_tasks=1, seconds=seconds)
    elif event_type in TOTAL_KEYS_BY_EVENT:
        totals[TOTAL_KEYS_BY_EVENT[event_type]] = 1

    day = col("daily_stats").find_one_and_update(
        {"user_id": user_id, "date": date_key},
        {"$inc": daily},
        upsert=True,
        return_document=ReturnDocument.AFTER,
    )

    # Activity feed. Flashcard reviews arrive one card at a time, so they are
    # folded into a single entry per deck per day instead of flooding the feed.
    if event_type == "flashcard_reviewed":
        key = f"cards:{date_key}:{meta.get('deck_id')}"
        entry = col("events").find_one_and_update(
            {"user_id": user_id, "key": key},
            {
                "$inc": {"xp": xp, "meta.count": 1},
                "$set": {"updated_at": now},
                "$setOnInsert": {
                    "type": "flashcards_reviewed",
                    "date": date_key,
                    "created_at": now,
                    "meta.deck_id": meta.get("deck_id"),
                    "meta.title": meta.get("title"),
                    "meta.subject": meta.get("subject"),
                },
            },
            upsert=True,
            return_document=ReturnDocument.AFTER,
        )
        count = entry["meta"]["count"]
        col("events").update_one(
            {"_id": entry["_id"]},
            {"$set": {"title": f"Reviewed {count} flashcard{'s' if count != 1 else ''} in “{meta.get('title', 'deck')}”"}},
        )
    else:
        _log_event(user_id, event_type, _describe(event_type, meta), xp, meta, today, now)

    profile_set = {}
    xp_gained = xp

    # Streak: the first qualifying activity of a (local) day extends it.
    streak_extended = False
    if not day.get("qualified") and rules.day_qualifies(day):
        col("daily_stats").update_one({"_id": day["_id"]}, {"$set": {"qualified": True}})
        continues = profile.get("last_active_date") == (today - timedelta(days=1)).isoformat()
        current = profile.get("streak_current", 0) + 1 if continues else 1
        profile_set.update(
            streak_current=current,
            streak_longest=max(profile.get("streak_longest", 0), current),
            last_active_date=date_key,
        )
        totals["active_days"] = 1
        streak_extended = True

    # Daily goals: a one-off bonus the moment every goal for the day is met.
    goals_completed = False
    if not day.get("goals_met") and rules.goals_complete(profile.get("goals", {}), day):
        col("daily_stats").update_one(
            {"_id": day["_id"]}, {"$set": {"goals_met": True}, "$inc": {"xp": rules.DAILY_GOALS_BONUS_XP}}
        )
        totals["goal_days"] = 1
        xp_gained += rules.DAILY_GOALS_BONUS_XP
        goals_completed = True
        _log_event(user_id, "daily_goals_met", "Completed every daily goal", rules.DAILY_GOALS_BONUS_XP, {}, today, now)

    update = {"$inc": {"xp": xp_gained, **{f"totals.{key}": value for key, value in totals.items()}}}
    if profile_set:
        update["$set"] = profile_set
    profile = col("profiles").find_one_and_update({"user_id": user_id}, update, return_document=ReturnDocument.AFTER)

    # Achievements. Their XP can lift the level far enough to unlock another one
    # (the level badges), hence the loop.
    unlocked = []
    for _ in range(3):
        owned = {entry["id"] for entry in profile.get("achievements", [])}
        fresh = [a for a in rules.ACHIEVEMENTS if a.id not in owned and a.metric(profile) >= a.target]
        if not fresh:
            break
        bonus = sum(rules.TIER_XP[a.tier] for a in fresh)
        profile = col("profiles").find_one_and_update(
            {"user_id": user_id},
            {
                "$push": {"achievements": {"$each": [{"id": a.id, "unlocked_at": now} for a in fresh]}},
                "$inc": {"xp": bonus},
            },
            return_document=ReturnDocument.AFTER,
        )
        col("daily_stats").update_one({"_id": day["_id"]}, {"$inc": {"xp": bonus}})
        xp_gained += bonus
        for achievement in fresh:
            _log_event(
                user_id,
                "achievement_unlocked",
                f"Unlocked the “{achievement.name}” badge",
                rules.TIER_XP[achievement.tier],
                {"achievement_id": achievement.id, "tier": achievement.tier},
                today,
                now,
            )
        unlocked.extend(fresh)

    info = rules.level_info(profile["xp"])
    level_up = info["level"] > level_before
    if level_up:
        _log_event(user_id, "level_up", f"Reached level {info['level']} - {info['title']}", 0, {"level": info["level"]}, today, now)

    streak = streak_state(profile, today)
    return {
        "xp_gained": xp_gained,
        "level": info,
        "level_up": level_up,
        "new_achievements": [achievement.public() for achievement in unlocked],
        "streak": {**streak, "extended": streak_extended},
        "goals_completed": goals_completed,
    }

"""The rules of the game: XP, levels, streaks, daily goals and achievements.

Everything that defines how progress is rewarded lives in this one module so it
can be tuned without touching the plumbing in engine.py.
"""
from dataclasses import dataclass
from typing import Callable

# --- XP -----------------------------------------------------------------------------

FLASHCARD_XP = {"again": 1, "hard": 2, "good": 3, "easy": 3}
FLAT_XP = {
    "plan_task_completed": 15,
    "document_uploaded": 10,
    "plan_created": 10,
    "summary_generated": 8,
    "explanation_generated": 5,
    "quiz_generated": 5,
    "deck_generated": 5,
}
DAILY_GOALS_BONUS_XP = 40
HIGH_SCORE = 90


def event_xp(event_type, meta):
    if event_type == "quiz_completed":
        xp = 10 + 5 * int(meta.get("correct", 0))
        if meta.get("mode") == "test":
            xp = round(xp * 1.25)  # timed tests are harder than open practice
        if meta.get("total", 0) >= 5 and meta.get("score", 0) >= HIGH_SCORE:
            xp += 25
        return xp
    if event_type == "flashcard_reviewed":
        return FLASHCARD_XP.get(meta.get("rating"), 2)
    return FLAT_XP.get(event_type, 0)


# --- Levels -------------------------------------------------------------------------
# Going from level n to n+1 costs 100 + 50*(n-1) XP, so early levels come quickly
# and later ones take sustained work.

LEVEL_TITLES = [(1, "Novice"), (3, "Apprentice"), (6, "Scholar"), (10, "Adept"), (15, "Expert"), (20, "Master"), (30, "Sage")]


def xp_for_level(level):
    """Total XP required to reach `level`."""
    return 100 * (level - 1) + 25 * (level - 1) * (level - 2)


def level_for_xp(xp):
    level = 1
    while xp >= xp_for_level(level + 1):
        level += 1
    return level


def level_title(level):
    return next(title for minimum, title in reversed(LEVEL_TITLES) if level >= minimum)


def level_info(xp):
    level = level_for_xp(xp)
    start, end = xp_for_level(level), xp_for_level(level + 1)
    return {
        "xp": xp,
        "level": level,
        "title": level_title(level),
        "xp_into_level": xp - start,
        "xp_for_level": end - start,
        "xp_to_next": end - xp,
        "progress": round(100 * (xp - start) / (end - start)),
    }


# --- Streaks and daily goals -----------------------------------------------------------
# A day counts toward the streak once it contains a meaningful study activity:
# a completed quiz or test, a completed study-plan task, or at least
# STREAK_FLASHCARDS flashcards reviewed. Uploading files or generating content
# earns XP but is not studying, so it does not keep a streak alive.

STREAK_FLASHCARDS = 5


def day_qualifies(day):
    return (
        day.get("quizzes", 0) >= 1
        or day.get("plan_tasks", 0) >= 1
        or day.get("flashcards", 0) >= STREAK_FLASHCARDS
    )


DEFAULT_GOALS = {"questions": 20, "flashcards": 15, "minutes": 30}
GOAL_LABELS = {"questions": "Questions answered", "flashcards": "Flashcards reviewed", "minutes": "Minutes studied"}
GOAL_LIMITS = {"questions": 200, "flashcards": 300, "minutes": 480}


def goal_progress(goals, day):
    """Today's progress toward each enabled goal (a target of 0 disables a goal)."""
    values = {
        "questions": day.get("questions", 0),
        "flashcards": day.get("flashcards", 0),
        "minutes": day.get("seconds", 0) // 60,
    }
    rows = []
    for key in ("questions", "flashcards", "minutes"):
        target = goals.get(key, DEFAULT_GOALS[key])
        if target <= 0:
            continue
        rows.append(
            {
                "key": key,
                "label": GOAL_LABELS[key],
                "target": target,
                "value": values[key],
                "progress": min(100, round(100 * values[key] / target)),
                "done": values[key] >= target,
            }
        )
    return rows


def goals_complete(goals, day):
    rows = goal_progress(goals, day)
    return bool(rows) and all(row["done"] for row in rows)


# --- Achievements -------------------------------------------------------------------

TIER_XP = {"bronze": 25, "silver": 50, "gold": 100}


@dataclass(frozen=True)
class Achievement:
    id: str
    name: str
    description: str
    icon: str  # icon name understood by the frontend
    tier: str
    metric: Callable[[dict], int]  # reads the current value from a profile
    target: int

    def public(self):
        return {
            "id": self.id,
            "name": self.name,
            "description": self.description,
            "icon": self.icon,
            "tier": self.tier,
            "xp": TIER_XP[self.tier],
            "target": self.target,
        }


def _total(key):
    return lambda profile: profile.get("totals", {}).get(key, 0)


def _level(profile):
    return level_for_xp(profile.get("xp", 0))


def _longest_streak(profile):
    return profile.get("streak_longest", 0)


ACHIEVEMENTS = [
    Achievement("first_quiz", "First Steps", "Complete your first quiz", "flag", "bronze", _total("quizzes"), 1),
    Achievement("quiz_10", "Quiz Regular", "Complete 10 quizzes", "list-checks", "silver", _total("quizzes"), 10),
    Achievement("quiz_50", "Quiz Veteran", "Complete 50 quizzes", "trophy", "gold", _total("quizzes"), 50),
    Achievement("test_5", "Exam Ready", "Complete 5 timed practice tests", "timer", "silver", _total("tests"), 5),
    Achievement("questions_100", "Century", "Answer 100 questions", "hash", "bronze", _total("questions"), 100),
    Achievement("questions_500", "Deep Practice", "Answer 500 questions", "layers", "silver", _total("questions"), 500),
    Achievement("questions_2000", "Relentless", "Answer 2,000 questions", "mountain", "gold", _total("questions"), 2000),
    Achievement("perfect_1", "Flawless", "Score 100% on a quiz of 5 or more questions", "target", "silver", _total("perfect_scores"), 1),
    Achievement("high_5", "Sharp Mind", "Score 90% or higher on 5 quizzes", "brain", "silver", _total("high_scores"), 5),
    Achievement("streak_3", "Warming Up", "Reach a 3-day study streak", "flame", "bronze", _longest_streak, 3),
    Achievement("streak_7", "On Fire", "Reach a 7-day study streak", "flame", "silver", _longest_streak, 7),
    Achievement("streak_30", "Unbreakable", "Reach a 30-day study streak", "flame", "gold", _longest_streak, 30),
    Achievement("cards_50", "Card Shark", "Review 50 flashcards", "copy", "bronze", _total("flashcards"), 50),
    Achievement("cards_500", "Memory Palace", "Review 500 flashcards", "library", "gold", _total("flashcards"), 500),
    Achievement("docs_5", "Librarian", "Upload 5 documents", "book-open", "bronze", _total("documents"), 5),
    Achievement("plan_10", "Planner", "Complete 10 study plan tasks", "calendar-check", "silver", _total("plan_tasks"), 10),
    Achievement("goals_7", "Goal Getter", "Hit every daily goal on 7 different days", "goal", "silver", _total("goal_days"), 7),
    Achievement("hours_10", "Ten Hours In", "Study for 10 hours in total", "clock", "silver", lambda p: _total("seconds")(p) // 3600, 10),
    Achievement("level_5", "Rising Scholar", "Reach level 5", "sparkles", "bronze", _level, 5),
    Achievement("level_10", "Adept", "Reach level 10", "award", "gold", _level, 10),
]
ACHIEVEMENTS_BY_ID = {achievement.id: achievement for achievement in ACHIEVEMENTS}

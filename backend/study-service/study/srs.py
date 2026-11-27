"""Spaced repetition scheduling (a compact SM-2 variant).

Each card carries an ease factor and an interval. Rating a card moves its next
due date: "again" brings it back within minutes, "hard"/"good"/"easy" push it
out by growing intervals, so well-known cards fade away and weak ones recur.
"""
from datetime import timedelta

MIN_EASE = 1.3
MAX_INTERVAL_DAYS = 365
MASTERED_INTERVAL_DAYS = 21
RELEARN_MINUTES = 10


def new_card_state(now):
    return {
        "ease": 2.5,
        "interval_days": 0,
        "repetitions": 0,
        "reviews": 0,
        "lapses": 0,
        "due_at": now,
        "last_reviewed_at": None,
    }


def schedule(card, rating, now):
    """Return the scheduling fields of `card` after it was rated at `now`."""
    ease = card.get("ease", 2.5)
    interval = card.get("interval_days", 0)
    repetitions = card.get("repetitions", 0)
    lapses = card.get("lapses", 0)

    if rating == "again":
        ease = max(MIN_EASE, ease - 0.2)
        interval, repetitions, lapses = 0, 0, lapses + 1
        due_at = now + timedelta(minutes=RELEARN_MINUTES)
    else:
        repetitions += 1
        if rating == "hard":
            ease = max(MIN_EASE, ease - 0.15)
            interval = max(1, round(interval * 1.2))
        elif rating == "good":
            interval = 1 if interval == 0 else 3 if interval < 3 else round(interval * ease)
        else:  # easy
            ease += 0.15
            interval = 4 if interval == 0 else round(max(interval, 1) * ease * 1.3)
        interval = min(interval, MAX_INTERVAL_DAYS)
        due_at = now + timedelta(days=interval)

    return {
        "ease": round(ease, 2),
        "interval_days": interval,
        "repetitions": repetitions,
        "reviews": card.get("reviews", 0) + 1,
        "lapses": lapses,
        "due_at": due_at,
        "last_reviewed_at": now,
    }


def card_stage(card):
    if card.get("reviews", 0) == 0:
        return "new"
    if card.get("interval_days", 0) >= MASTERED_INTERVAL_DAYS:
        return "mastered"
    return "learning"

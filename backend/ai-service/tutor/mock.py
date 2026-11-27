"""Offline demo generator.

Used when no AI API key is configured so the whole product can be tried end to
end. It builds study material with simple text heuristics (keyword frequency,
fill-in-the-blank questions); the output has the same shape as the real
provider's but nowhere near the quality. Responses are flagged `demo: true`.
"""
import random
import re
from collections import Counter

from rest_framework.exceptions import ValidationError

STOPWORDS = set(
    """a about above after again against all also am an and any are as at be because been before being
    below between both but by can cannot could did do does doing down during each few for from further
    had has have having he her here hers him his how however i if in into is it its itself just may
    might more most must my no nor not of off on once only or other our out over own page same she
    should slide so some such than that the their them then there these they this those through to
    too under until up use used using very was we were what when where which while who whom why will
    with within without would you your called known many much often one two three first second also
    thus therefore hence since make makes made like well even still every example examples speaker
    notes""".split()
)

_MARKER = re.compile(r"\[(?:Page|Slide) \d+\]|Speaker notes:")
_WORD = re.compile(r"[A-Za-z][A-Za-z\-']{3,}")


def _sentences(text):
    text = _MARKER.sub(" ", text)
    out = []
    for raw in re.split(r"(?<=[.!?])\s+|\n+", text):
        sentence = re.sub(r"\s+", " ", raw).strip(" -•*\t")
        if 6 <= len(sentence.split()) <= 45:
            out.append(sentence)
    return out


def _keywords(text, limit=60):
    words = [w.lower() for w in _WORD.findall(_MARKER.sub(" ", text))]
    counts = Counter(w for w in words if w not in STOPWORDS and len(w) >= 5)
    return [word for word, _ in counts.most_common(limit)]


def _rng(docs, salt=""):
    return random.Random(f"{salt}:{sum(len(d['text']) for d in docs)}:{len(docs)}")


def _corpus(docs):
    return "\n".join(doc["text"] for doc in docs)


def _pairs(docs, topic=""):
    """(doc, sentence) pairs, those mentioning the requested topic first."""
    pairs = [(doc, sentence) for doc in docs for sentence in _sentences(doc["text"])]
    if topic:
        needles = [w.lower() for w in _WORD.findall(topic)]
        hits = [p for p in pairs if any(n in p[1].lower() for n in needles)]
        rest = [p for p in pairs if p not in hits]
        return hits, rest
    return pairs, []


def _cloze_items(docs, count, topic, salt):
    """Pick sentences and blank out their most distinctive keyword."""
    keywords = _keywords(_corpus(docs))
    if len(keywords) < 4:
        raise ValidationError(
            {"document_ids": ["There is not enough text in the selected documents to generate questions."]}
        )
    rank = {word: position for position, word in enumerate(keywords)}
    rng = _rng(docs, salt)
    primary, secondary = _pairs(docs, topic)
    rng.shuffle(primary)
    rng.shuffle(secondary)
    items, seen = [], set()
    for doc, sentence in primary + secondary:
        candidates = [w for w in _WORD.findall(sentence) if w.lower() in rank]
        if not candidates:
            continue
        answer = min(candidates, key=lambda w: rank[w.lower()])
        if (answer.lower(), sentence[:40]) in seen:
            continue
        seen.add((answer.lower(), sentence[:40]))
        blanked = re.sub(rf"\b{re.escape(answer)}\b", "_____", sentence, count=1)
        pool = [k for k in keywords if k != answer.lower() and k not in sentence.lower()]
        if len(pool) < 3:
            continue
        distractors = rng.sample(pool[:30], 3)
        if answer[0].isupper():
            distractors = [d.capitalize() for d in distractors]
        items.append({"doc": doc, "sentence": sentence, "blanked": blanked, "answer": answer, "distractors": distractors})
        if len(items) >= count:
            break
    if not items:
        raise ValidationError(
            {"document_ids": ["There is not enough text in the selected documents to generate questions."]}
        )
    return items


def _title(docs, suffix):
    return f"{docs[0]['title']}{' and more' if len(docs) > 1 else ''} - {suffix}"[:80]


def _subject(docs):
    return next((d["subject"] for d in docs if d["subject"] and d["subject"] != "General"), "General")


def mcqs(docs, count, difficulty, topic):
    levels = ["easy", "medium", "hard"]
    questions = []
    for index, item in enumerate(_cloze_items(docs, count, topic, "mcq")):
        questions.append(
            {
                "question": f"Which term completes the statement? “{item['blanked']}”",
                "options": [item["answer"], *item["distractors"]],
                "correct_index": 0,
                "explanation": f"From “{item['doc']['title']}”: {item['sentence']}",
                "topic": (topic or item["doc"]["title"])[:40],
                "difficulty": levels[index % 3] if difficulty == "mixed" else difficulty,
            }
        )
    return {"title": _title(docs, "practice"), "subject": _subject(docs), "questions": questions}


def flashcards(docs, count, topic):
    cards = []
    for item in _cloze_items(docs, count, topic, "cards"):
        cards.append(
            {
                "front": item["blanked"],
                "back": f"{item['answer']} - {item['sentence']}",
                "hint": f"Starts with “{item['answer'][0].upper()}”, {len(item['answer'])} letters",
                "topic": (topic or item["doc"]["title"])[:40],
            }
        )
    return {"title": _title(docs, "flashcards"), "subject": _subject(docs), "cards": cards}


def summary(docs, length, focus):
    limits = {"brief": (5, 3), "standard": (8, 5), "detailed": (12, 8)}
    point_count, section_sentences = limits[length]
    keywords = _keywords(_corpus(docs), 30)
    weights = {word: len(keywords) - i for i, word in enumerate(keywords)}
    scored = []
    for doc in docs:
        for position, sentence in enumerate(_sentences(doc["text"])):
            score = sum(weights.get(w.lower(), 0) for w in set(_WORD.findall(sentence)))
            if focus and any(f.lower() in sentence.lower() for f in _WORD.findall(focus)):
                score *= 2
            scored.append((score / (len(sentence.split()) ** 0.5), position, sentence))
    if not scored:
        raise ValidationError({"document_ids": ["There is not enough text to summarise."]})
    top = [s for _, _, s in sorted(scored, reverse=True)[:point_count]]
    all_sentences = [s for _, _, s in scored]
    terms = []
    for word in keywords[:8]:
        sentence = next((s for s in all_sentences if re.search(rf"\b{word}\b", s, re.I)), None)
        if sentence:
            terms.append({"term": word.capitalize(), "definition": sentence})
    return {
        "title": _title(docs, "summary"),
        "overview": " ".join(all_sentences[:3]),
        "key_points": top,
        "sections": [
            {"heading": doc["title"], "content": "\n".join(f"- {s}" for s in _sentences(doc["text"])[:section_sentences])}
            for doc in docs
        ],
        "key_terms": terms,
        "exam_tips": [
            f"Make sure you can define and use these terms: {', '.join(k.capitalize() for k in keywords[:5])}.",
            "Turn each key point above into a question and answer it from memory.",
            "Generate a practice quiz from this material to check what has stuck.",
        ],
    }


def explanation(docs, topic, level):
    needles = [w.lower() for w in _WORD.findall(topic)] or [topic.lower()]
    relevant = [s for doc in docs for s in _sentences(doc["text"]) if any(n in s.lower() for n in needles)]
    if relevant:
        body = "\n\n".join(relevant[:6])
        short = relevant[0]
    else:
        body = (
            f"Demo mode can only quote your documents, and none of the selected material mentions “{topic}”. "
            "Add an AI API key (see the README) to get a real explanation of any topic."
        )
        short = f"No passage about “{topic}” was found in the selected documents."
    return {
        "topic": topic.strip().title(),
        "summary": short,
        "explanation": body,
        "analogy": "",
        "key_points": relevant[:4],
        "example": "",
        "common_mistakes": [],
        "check_questions": [
            {"question": f"In your own words, what is {topic}?", "answer": short},
        ],
        "related_topics": [k.capitalize() for k in _keywords(_corpus(docs), 12) if k not in needles][:4],
    }


def study_plan(docs, days, minutes_per_day, goal, focus, snapshot):
    weak = [t["topic"] for t in (snapshot or {}).get("weak_topics", [])]
    topics = [t.strip() for t in re.split(r"[,;\n]", focus or "") if t.strip()]
    topics += [w for w in weak if w not in topics]
    topics += [d["title"] for d in docs if d["title"] not in topics]
    topics = topics or ["Core concepts"]
    third = max(10, minutes_per_day // 3)
    plan_days = []
    for day in range(1, days + 1):
        topic = topics[(day - 1) % len(topics)]
        final_stretch = days >= 4 and day > days - 2
        if final_stretch:
            tasks = [
                {"title": "Take a timed practice test", "description": "Sit a full practice test across every topic under exam conditions.", "type": "test", "duration_minutes": minutes_per_day - third, "topic": "All topics"},
                {"title": "Review every wrong answer", "description": "Read the explanation for each question you missed and note the pattern.", "type": "review", "duration_minutes": third, "topic": "All topics"},
            ]
            focus_label = "Exam rehearsal"
        else:
            tasks = [
                {"title": f"Study {topic}", "description": f"Read your material or an AI summary on {topic} and note the key ideas.", "type": "read", "duration_minutes": third, "topic": topic},
                {"title": f"Practise MCQs on {topic}", "description": f"Answer a 10-question practice set on {topic} and read every explanation.", "type": "practice", "duration_minutes": third, "topic": topic},
                {"title": "Review due flashcards", "description": "Clear today's due flashcards to keep earlier topics fresh.", "type": "flashcards", "duration_minutes": max(5, minutes_per_day - 2 * third), "topic": topic},
            ]
            focus_label = topic
        plan_days.append({"day": day, "focus": focus_label, "tasks": tasks})
    return {
        "title": f"{days}-day plan: {goal}"[:80],
        "overview": f"A rotation through {len(topics)} topic(s) with daily active recall, ending in exam rehearsal. "
        "This is a demo plan built from simple rules - add an AI API key for a plan tailored to your material.",
        "days": plan_days,
        "tips": [
            "Study at the same time each day so the streak takes care of itself.",
            "Always read the explanation for questions you got wrong before moving on.",
            "If a day is missed, do not double up - pick up where the plan left off.",
        ],
    }


def recommendations(snapshot, documents, plan):
    snapshot = snapshot or {}
    totals = snapshot.get("totals", {})
    items = []

    def add(title, description, reason, category, priority, action, topic="", subject="", minutes=15):
        items.append(
            {"title": title, "description": description, "reason": reason, "category": category,
             "priority": priority, "action": action, "topic": topic, "subject": subject,
             "estimated_minutes": minutes}
        )

    if not documents:
        add("Upload your first study material", "Add notes, slides or a past paper so quizzes and flashcards can be generated from it.",
            "Your library is empty.", "content", "high", "upload", minutes=5)
    for weak in snapshot.get("weak_topics", [])[:2]:
        add(f"Strengthen {weak['topic']}", f"Get {weak['topic']} explained again, then take a short quiz on it.",
            f"Your accuracy on {weak['topic']} is {weak['accuracy']}% over {weak['total']} questions.",
            "weak_topic", "high", "quiz", weak["topic"], weak.get("subject", ""), 20)
    if documents and not totals.get("quizzes"):
        add("Take your first practice quiz", "Generate a 10-question quiz from one of your documents to set a baseline.",
            "You have not completed a quiz yet.", "practice", "high", "quiz", minutes=10)
    streak = snapshot.get("streak", {})
    if streak.get("at_risk"):
        add("Keep your streak alive", "Finish one quiz or review 5 flashcards today.",
            f"Your {streak.get('current', 0)}-day streak ends tonight if you do not study.", "habit", "high", "flashcards", minutes=10)
    elif not streak.get("current"):
        add("Start a study streak", "Complete one quiz or review 5 flashcards today, then repeat tomorrow.",
            "You do not have an active streak.", "habit", "medium", "quiz", minutes=10)
    if documents and not totals.get("flashcards"):
        add("Build a flashcard deck", "Create flashcards from your material and review them daily.",
            "You have not reviewed any flashcards yet.", "review", "medium", "flashcards", minutes=10)
    if not plan:
        add("Create a study plan", "Tell the planner your goal and exam date to get a day-by-day schedule.",
            "You do not have a study plan yet.", "planning", "medium", "plan", minutes=5)
    accuracy = snapshot.get("accuracy", {}).get("overall")
    if accuracy is not None and accuracy >= 85 and totals.get("questions", 0) >= 20:
        add("Raise the difficulty", "Your accuracy is high - switch to hard questions or a timed practice test.",
            f"Overall accuracy is {accuracy}%.", "practice", "low", "quiz", minutes=20)
    if documents and len(items) < 4:
        add("Summarise a document", "Generate revision notes for a document you have not studied recently.",
            "Summaries make a quick warm-up before practice.", "review", "low", "summary", minutes=10)
    headline = (
        "Here is where to focus next, based on your activity so far."
        if totals.get("questions")
        else "Welcome - a few first steps will get your study engine running."
    )
    return {"headline": headline + " (Demo mode: rule-based suggestions.)", "recommendations": items[:6]}


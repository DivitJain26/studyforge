#!/usr/bin/env python
"""End-to-end smoke test for the running backend.

Start the services (python backend/run_all.py), then:

    python backend/smoke_test.py

It signs up a throwaway user and walks through every feature: auth, uploads
(text, PPTX, PDF), AI generation, quizzes, flashcards, study plans,
recommendations, gamification and analytics. It works with any AI provider,
including the offline demo one. Service URLs can be overridden with the same
environment variables the services use (AUTH_SERVICE_URL, ...).
"""
import io
import os
import sys
import uuid

import requests

URLS = {
    "auth": os.environ.get("AUTH_SERVICE_URL", "http://localhost:8001"),
    "documents": os.environ.get("DOCUMENT_SERVICE_URL", "http://localhost:8002"),
    "ai": os.environ.get("AI_SERVICE_URL", "http://localhost:8003"),
    "study": os.environ.get("STUDY_SERVICE_URL", "http://localhost:8004"),
    "progress": os.environ.get("PROGRESS_SERVICE_URL", "http://localhost:8005"),
}

NOTES = """Photosynthesis is the process by which green plants convert light energy into chemical energy stored in glucose.
The light-dependent reactions take place in the thylakoid membranes of the chloroplast.
Chlorophyll absorbs mainly red and blue wavelengths of light and reflects green light.
The Calvin cycle occurs in the stroma and uses ATP and NADPH to fix carbon dioxide into sugars.
Rubisco is the enzyme that catalyses the first step of carbon fixation in the Calvin cycle.
Water molecules are split during photolysis, releasing oxygen as a by-product.
Stomata are small pores on the leaf surface that regulate gas exchange and transpiration.
The rate of photosynthesis is limited by light intensity, carbon dioxide concentration and temperature.
Cellular respiration releases the energy stored in glucose and produces carbon dioxide and water.
Mitochondria are the organelles in which aerobic respiration generates most of the ATP in a cell."""

checks = 0


def check(condition, label):
    global checks
    if not condition:
        print(f"  FAIL  {label}")
        sys.exit(1)
    checks += 1
    print(f"  ok    {label}")


class Client:
    def __init__(self):
        self.token = None

    def call(self, service, method, path, expect=None, **kwargs):
        headers = kwargs.pop("headers", {})
        if self.token:
            headers.setdefault("Authorization", f"Bearer {self.token}")
        response = requests.request(method, URLS[service] + path, headers=headers, timeout=300, **kwargs)
        if expect is not None and response.status_code != expect:
            print(f"  FAIL  {method} {path} -> {response.status_code} (expected {expect}): {response.text[:400]}")
            sys.exit(1)
        return response


def minimal_pdf(text):
    """A tiny valid one-page PDF containing `text` (no PDF library needed)."""
    stream = f"BT /F1 12 Tf 72 720 Td ({text}) Tj ET".encode()
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length " + str(len(stream)).encode() + b" >>\nstream\n" + stream + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out = io.BytesIO()
    out.write(b"%PDF-1.4\n")
    offsets = []
    for number, body in enumerate(objects, start=1):
        offsets.append(out.tell())
        out.write(f"{number} 0 obj\n".encode() + body + b"\nendobj\n")
    xref = out.tell()
    out.write(f"xref\n0 {len(objects) + 1}\n".encode())
    out.write(b"0000000000 65535 f \n")
    for offset in offsets:
        out.write(f"{offset:010d} 00000 n \n".encode())
    out.write(f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode())
    return out.getvalue()


def minimal_pptx():
    from pptx import Presentation

    presentation = Presentation()
    slide = presentation.slides.add_slide(presentation.slide_layouts[1])
    slide.shapes.title.text = "Enzymes"
    slide.placeholders[1].text = (
        "Enzymes are biological catalysts that lower the activation energy of reactions.\n"
        "The substrate binds to the active site of the enzyme forming a complex.\n"
        "High temperature denatures enzymes by changing the shape of the active site.\n"
        "Competitive inhibitors compete with the substrate for the active site of an enzyme."
    )
    buffer = io.BytesIO()
    presentation.save(buffer)
    return buffer.getvalue()


def main():
    api = Client()
    email = f"smoke-{uuid.uuid4().hex[:10]}@example.com"
    password = "Sm0ke-test-pass"

    print("Auth")
    check(api.call("auth", "GET", "/api/auth/me").status_code == 401, "protected route rejects anonymous requests")
    check(api.call("auth", "POST", "/api/auth/signup", json={"name": "S", "email": "bad", "password": "x"}).status_code == 400, "signup validates input")
    session = api.call("auth", "POST", "/api/auth/signup", expect=201, json={"name": "Smoke Tester", "email": email, "password": password}).json()
    check(session["user"]["email"] == email and "password" not in session["user"], "signup returns the user without the password hash")
    check(api.call("auth", "POST", "/api/auth/signup", json={"name": "Smoke Tester", "email": email, "password": password}).status_code == 400, "duplicate email is rejected")
    check(api.call("auth", "POST", "/api/auth/signin", json={"email": email, "password": "wrong-pass-1"}).status_code == 401, "wrong password is rejected")
    session = api.call("auth", "POST", "/api/auth/signin", expect=200, json={"email": email, "password": password}).json()
    api.token = session["access"]
    check(api.call("auth", "GET", "/api/auth/me", expect=200).json()["name"] == "Smoke Tester", "access token works")
    check(api.call("auth", "PATCH", "/api/auth/me", expect=200, json={"target_exam": "Finals"}).json()["target_exam"] == "Finals", "profile can be updated")
    rotated = api.call("auth", "POST", "/api/auth/refresh", expect=200, json={"refresh": session["refresh"]}).json()
    check(api.call("auth", "POST", "/api/auth/refresh", json={"refresh": session["refresh"]}).status_code == 401, "a refresh token cannot be reused")
    api.token = rotated["access"]
    check(api.call("progress", "POST", "/api/progress/events", json={"user_id": "x", "type": "quiz_completed"}).status_code in (401, 403), "internal endpoint is closed to users")

    print("Progress settings")
    api.call("progress", "PUT", "/api/progress/settings", expect=200, json={"timezone": "Asia/Kolkata"})
    check(api.call("progress", "PUT", "/api/progress/settings", json={"timezone": "Mars/Olympus"}).status_code == 400, "unknown time zone is rejected")
    goals = api.call("progress", "PUT", "/api/progress/goals", expect=200, json={"questions": 5, "flashcards": 5, "minutes": 0}).json()
    check(goals["goals"]["questions"] == 5, "daily goals can be changed")

    print("Documents")
    note = api.call("documents", "POST", "/api/documents", expect=201, json={"title": "Photosynthesis notes", "subject": "Biology", "kind": "notes", "text": NOTES}).json()
    check(note["status"] == "ready" and note["word_count"] > 50, "pasted notes are stored")
    check(note["rewards"] and note["rewards"]["xp_gained"] >= 10, "uploading awards XP through the progress service")
    pptx = api.call("documents", "POST", "/api/documents", expect=201, files={"file": ("Enzymes lecture.pptx", minimal_pptx())}, data={"subject": "Biology"}).json()
    check(pptx["status"] == "ready" and pptx["kind"] == "slides" and pptx["page_count"] == 1, "PPTX text is extracted")
    pdf = api.call("documents", "POST", "/api/documents", expect=201, files={"file": ("past-paper.pdf", minimal_pdf("Explain the role of Rubisco in the Calvin cycle."), "application/pdf")}, data={"kind": "question_paper", "subject": "Biology"}).json()
    check(pdf["status"] == "ready" and "Rubisco" in pdf["preview"], "PDF text is extracted")
    check(api.call("documents", "POST", "/api/documents", files={"file": ("virus.exe", b"MZ")}).status_code == 400, "unsupported file types are rejected")
    broken = api.call("documents", "POST", "/api/documents", expect=201, files={"file": ("broken.pdf", b"not really a pdf")}).json()
    check(broken["status"] == "failed" and broken["error"], "a corrupt file is stored as failed with a reason")
    check(len(api.call("documents", "GET", "/api/documents", expect=200).json()) == 4, "documents are listed")
    check(len(api.call("documents", "GET", "/api/documents?kind=slides", expect=200).json()) == 1, "documents can be filtered")
    download = api.call("documents", "GET", f"/api/documents/{pdf['id']}/download", expect=200)
    check(download.content.startswith(b"%PDF"), "the original file can be downloaded")
    check(api.call("documents", "PATCH", f"/api/documents/{pptx['id']}", expect=200, json={"title": "Enzymes"}).json()["title"] == "Enzymes", "documents can be renamed")
    api.call("documents", "DELETE", f"/api/documents/{broken['id']}", expect=204)
    doc_ids = [note["id"], pptx["id"]]

    print("AI study")
    ai_status = api.call("ai", "GET", "/api/ai/status", expect=200).json()
    print(f"        provider: {ai_status['provider']} ({ai_status['model']})")
    summary = api.call("ai", "POST", "/api/ai/summaries", expect=201, json={"document_ids": doc_ids, "length": "brief"}).json()
    check(summary["key_points"] and summary["overview"], "summary is generated")
    check(api.call("ai", "GET", f"/api/ai/summaries/{summary['id']}", expect=200).json()["title"] == summary["title"], "summary is stored")
    explanation = api.call("ai", "POST", "/api/ai/explanations", expect=201, json={"topic": "Calvin cycle", "level": "simple", "document_ids": [note["id"]]}).json()
    check(explanation["explanation"], "topic explanation is generated")
    check(api.call("ai", "POST", "/api/ai/summaries", json={"document_ids": []}).status_code == 400, "generation requires documents")

    print("Quizzes")
    quiz = api.call("study", "POST", "/api/study/quizzes/generate", expect=201, json={"document_ids": doc_ids, "count": 6, "difficulty": "mixed", "mode": "practice"}).json()
    questions = quiz["questions"]
    check(len(questions) >= 3 and all(len(q["options"]) == 4 for q in questions), "MCQs are generated with four options each")
    check(all("correct_index" not in q for q in questions), "the answer key is not sent to the browser")
    key = {}
    for question in questions:
        result = api.call("study", "POST", f"/api/study/quizzes/{quiz['id']}/check", expect=200, json={"question_id": question["id"], "selected_index": 0}).json()
        key[question["id"]] = result["correct_index"]
    answers = [{"question_id": q["id"], "selected_index": key[q["id"]]} for q in questions]
    answers[-1]["selected_index"] = (key[questions[-1]["id"]] + 1) % 4  # one deliberate mistake
    attempt = api.call("study", "POST", f"/api/study/quizzes/{quiz['id']}/attempts", expect=201, json={"answers": answers, "duration_seconds": 240}).json()
    check(attempt["correct"] == len(questions) - 1, "attempt is graded on the server")
    check(attempt["rewards"]["xp_gained"] > 0 and attempt["rewards"]["streak"]["current"] == 1, "finishing a quiz awards XP and starts the streak")
    check(any(a["id"] == "first_quiz" for a in attempt["rewards"]["new_achievements"]), "first quiz unlocks an achievement")
    review = api.call("study", "GET", f"/api/study/attempts/{attempt['id']}", expect=200).json()
    check(review["answers"][0]["explanation"], "attempt review includes explanations")
    test = api.call("study", "POST", "/api/study/quizzes/generate", expect=201, json={"document_ids": doc_ids, "count": 5, "mode": "test"}).json()
    check(test["time_limit_minutes"] and test["mode"] == "test", "practice tests are timed")
    check(api.call("study", "POST", f"/api/study/quizzes/{test['id']}/check", json={"question_id": test["questions"][0]["id"], "selected_index": 0}).status_code == 403, "tests do not reveal answers early")
    blank = api.call("study", "POST", f"/api/study/quizzes/{test['id']}/attempts", expect=201, json={"answers": [], "duration_seconds": 30}).json()
    check(blank["score"] == 0 and blank["answered"] == 0, "unanswered questions count as wrong")
    check(len(api.call("study", "GET", "/api/study/attempts", expect=200).json()) == 2, "attempt history is listed")

    print("Flashcards")
    deck = api.call("study", "POST", "/api/study/decks/generate", expect=201, json={"document_ids": doc_ids, "count": 8}).json()
    check(deck["card_count"] >= 5 and deck["due_count"] == deck["card_count"], "flashcards are generated and due")
    rewards, bonus_paid = None, 0
    for card, rating in zip(deck["cards"][:6], ["good", "easy", "again", "hard", "good", "good"]):
        rewards = api.call("study", "POST", f"/api/study/decks/{deck['id']}/reviews", expect=200, json={"card_id": card["id"], "rating": rating, "duration_seconds": 12}).json()
        bonus_paid += 1 if rewards["rewards"]["goals_completed"] else 0
    check(rewards["deck"]["due_count"] == deck["card_count"] - 6, "reviewed cards are rescheduled into the future")
    check(bonus_paid == 1, "meeting every daily goal pays a bonus exactly once")
    overview = api.call("study", "GET", "/api/study/overview", expect=200).json()
    check(overview["quizzes"] == 2 and overview["decks"] == 1, "study overview counts content")

    print("Study plan")
    plan = api.call("ai", "POST", "/api/ai/study-plans", expect=201, json={"goal": "Pass the biology final", "days": 5, "minutes_per_day": 45, "start_date": "2026-01-05", "document_ids": doc_ids}).json()
    check(len(plan["days"]) == 5 and plan["days"][0]["date"] == "2026-01-05" and plan["days"][4]["date"] == "2026-01-09", "study plan has dated days")
    task = plan["days"][0]["tasks"][0]
    toggled = api.call("ai", "PATCH", f"/api/ai/study-plans/{plan['id']}/tasks/{task['id']}", expect=200, json={"done": True}).json()
    check(toggled["tasks_done"] == 1 and toggled["rewards"]["xp_gained"] >= 15, "completing a plan task awards XP")
    api.call("ai", "PATCH", f"/api/ai/study-plans/{plan['id']}/tasks/{task['id']}", expect=200, json={"done": False})
    again = api.call("ai", "PATCH", f"/api/ai/study-plans/{plan['id']}/tasks/{task['id']}", expect=200, json={"done": True}).json()
    check(again["rewards"] is None, "re-ticking a task does not award XP twice")

    print("Recommendations")
    recs = api.call("ai", "POST", "/api/ai/recommendations/refresh", expect=201).json()
    check(len(recs["items"]) >= 1, "recommendations are generated from progress data")
    item = recs["items"][0]
    updated = api.call("ai", "PATCH", f"/api/ai/recommendations/items/{item['id']}", expect=200, json={"status": "done"}).json()
    check(updated["items"][0]["status"] == "done", "recommendations can be marked done")
    check(api.call("ai", "GET", "/api/ai/recommendations", expect=200).json()["id"] == recs["id"], "latest recommendations are stored")

    print("Dashboard and analytics")
    dashboard = api.call("progress", "GET", "/api/progress/dashboard", expect=200).json()
    check(dashboard["level"]["xp"] > 100 and dashboard["level"]["level"] >= 2, "XP and level are tracked")
    check(dashboard["streak"]["current"] == 1 and dashboard["streak"]["today_done"], "streak is tracked")
    check(dashboard["today"]["goals_met"] and all(goal["done"] for goal in dashboard["today"]["goals"]), "daily goal progress is tracked")
    check(dashboard["accuracy"]["questions"] == len(questions) + 5, "MCQ accuracy counts every question")
    check(len(dashboard["quiz_performance"]) == 2 and dashboard["subjects"], "quiz and subject performance are reported")
    check(len(dashboard["recent_activity"]) >= 5, "recent activity is recorded")
    analytics = api.call("progress", "GET", "/api/progress/analytics?days=30", expect=200).json()
    check(len(analytics["daily"]) == 30 and analytics["summary"]["quizzes"] == 2, "analytics covers the selected range")
    check(analytics["topics"] and analytics["difficulty"] and len(analytics["heatmap"]) == 112, "topic, difficulty and heatmap data are present")
    check(sum(analytics["flashcard_ratings"].values()) == 6, "flashcard ratings are counted")
    achievements = api.call("progress", "GET", "/api/progress/achievements", expect=200).json()
    check(achievements["unlocked"] >= 1 and achievements["total"] >= 15, "achievements are listed with progress")
    snapshot = api.call("progress", "GET", "/api/progress/snapshot", expect=200).json()
    check(snapshot["totals"]["quizzes"] == 2, "AI snapshot summarises progress")

    print("Isolation and logout")
    other = Client()
    other.token = other.call("auth", "POST", "/api/auth/signup", expect=201, json={"name": "Other User", "email": f"other-{uuid.uuid4().hex[:8]}@example.com", "password": password}).json()["access"]
    check(other.call("documents", "GET", f"/api/documents/{note['id']}").status_code == 404, "users cannot read each other's documents")
    check(other.call("study", "GET", f"/api/study/quizzes/{quiz['id']}").status_code == 404, "users cannot read each other's quizzes")
    check(other.call("ai", "POST", "/api/ai/summaries", json={"document_ids": [note["id"]]}).status_code == 404, "users cannot generate from each other's documents")
    api.call("auth", "POST", "/api/auth/logout", expect=204, json={"refresh": rotated["refresh"]})
    check(api.call("auth", "POST", "/api/auth/refresh", json={"refresh": rotated["refresh"]}).status_code == 401, "logout revokes the refresh token")

    print(f"\nAll {checks} checks passed.")


if __name__ == "__main__":
    main()

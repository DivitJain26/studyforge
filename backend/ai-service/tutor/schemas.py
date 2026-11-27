"""JSON Schemas for structured model output.

Both Claude's structured outputs and OpenAI's strict mode require every object
to list all properties as required and to set additionalProperties to false,
and neither supports length/range constraints - those are enforced in tasks.py.
"""

STR = {"type": "string"}
INT = {"type": "integer"}


def obj(**properties):
    return {
        "type": "object",
        "properties": properties,
        "required": list(properties),
        "additionalProperties": False,
    }


def arr(items):
    return {"type": "array", "items": items}


def enum(*values):
    return {"type": "string", "enum": list(values)}


MCQS = obj(
    title=STR,
    subject=STR,
    questions=arr(
        obj(
            question=STR,
            options=arr(STR),
            correct_index=INT,
            explanation=STR,
            topic=STR,
            difficulty=enum("easy", "medium", "hard"),
        )
    ),
)

FLASHCARDS = obj(
    title=STR,
    subject=STR,
    cards=arr(obj(front=STR, back=STR, hint=STR, topic=STR)),
)

SUMMARY = obj(
    title=STR,
    overview=STR,
    key_points=arr(STR),
    sections=arr(obj(heading=STR, content=STR)),
    key_terms=arr(obj(term=STR, definition=STR)),
    exam_tips=arr(STR),
)

EXPLANATION = obj(
    topic=STR,
    summary=STR,
    explanation=STR,
    analogy=STR,
    key_points=arr(STR),
    example=STR,
    common_mistakes=arr(STR),
    check_questions=arr(obj(question=STR, answer=STR)),
    related_topics=arr(STR),
)

STUDY_PLAN = obj(
    title=STR,
    overview=STR,
    days=arr(
        obj(
            day=INT,
            focus=STR,
            tasks=arr(
                obj(
                    title=STR,
                    description=STR,
                    type=enum("read", "practice", "flashcards", "review", "test"),
                    duration_minutes=INT,
                    topic=STR,
                )
            ),
        )
    ),
    tips=arr(STR),
)

RECOMMENDATIONS = obj(
    headline=STR,
    recommendations=arr(
        obj(
            title=STR,
            description=STR,
            reason=STR,
            category=enum("weak_topic", "practice", "review", "habit", "planning", "content"),
            priority=enum("high", "medium", "low"),
            action=enum("quiz", "flashcards", "explain", "summary", "plan", "upload", "none"),
            topic=STR,
            subject=STR,
            estimated_minutes=INT,
        )
    ),
)

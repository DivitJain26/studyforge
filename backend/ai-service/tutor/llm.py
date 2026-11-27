"""The single place where a language model is called.

Three interchangeable providers return JSON that matches a JSON Schema:

  anthropic  Claude via the official SDK, using structured outputs
  openai     OpenAI chat completions with a strict JSON schema
  mock       an offline, rule-based generator so the app runs without any key
"""
import json
import logging
import os
import time
from dataclasses import dataclass, field
from functools import lru_cache

from django.conf import settings
from rest_framework import status
from rest_framework.exceptions import APIException

from core.db import col
from core.utils import utcnow

logger = logging.getLogger(__name__)

FALLBACK_BETA = "server-side-fallback-2026-07-01"


class AIError(APIException):
    status_code = status.HTTP_502_BAD_GATEWAY
    default_detail = "The AI provider could not complete this request."
    default_code = "ai_error"

    def __init__(self, detail=None, status_code=None):
        super().__init__(detail=detail)
        if status_code:
            self.status_code = status_code


@dataclass
class Generation:
    data: dict
    provider: str
    model: str
    usage: dict = field(default_factory=dict)

    @property
    def demo(self):
        return self.provider == "mock"

    def meta(self):
        return {"provider": self.provider, "model": self.model, "demo": self.demo}


def resolve_provider():
    choice = settings.AI_PROVIDER
    if choice in ("anthropic", "claude"):
        return "anthropic"
    if choice in ("openai", "mock"):
        return choice
    if os.environ.get("ANTHROPIC_API_KEY") or os.environ.get("ANTHROPIC_AUTH_TOKEN"):
        return "anthropic"
    if os.environ.get("OPENAI_API_KEY"):
        return "openai"
    return "mock"


def provider_status():
    provider = resolve_provider()
    model = {"anthropic": settings.ANTHROPIC_MODEL, "openai": settings.OPENAI_MODEL}.get(provider, "offline-demo")
    return {"provider": provider, "model": model, "demo": provider == "mock"}


def generate(task, *, user_id, system, instructions, schema, mock, sources=""):
    """Run one generation task and return a Generation.

    sources       the (large, reusable) study material; sent first so that
                  follow-up requests over the same documents hit the prompt cache
    instructions  the task-specific request
    mock          zero-argument callable producing the offline demo result
    """
    provider = resolve_provider()
    started = time.monotonic()
    if provider == "anthropic":
        result = _anthropic(system, sources, instructions, schema)
    elif provider == "openai":
        result = _openai(task, system, sources, instructions, schema)
    else:
        result = Generation(mock(), "mock", "offline-demo")
    _log(task, user_id, result, time.monotonic() - started)
    return result


def _log(task, user_id, result, seconds):
    try:
        col("generations").insert_one(
            {
                "user_id": user_id,
                "task": task,
                "provider": result.provider,
                "model": result.model,
                "usage": result.usage,
                "seconds": round(seconds, 2),
                "created_at": utcnow(),
            }
        )
    except Exception:  # noqa: BLE001 - usage logging is best effort
        logger.exception("Could not log generation")


def _parse(text):
    try:
        data = json.loads(text)
    except (TypeError, ValueError) as exc:
        raise AIError("The AI returned a response that could not be read. Please try again.") from exc
    if not isinstance(data, dict):
        raise AIError("The AI returned an unexpected response. Please try again.")
    return data


# --- Anthropic (Claude) -----------------------------------------------------------


@lru_cache(maxsize=1)
def _anthropic_client():
    import anthropic

    return anthropic.Anthropic()  # credentials come from ANTHROPIC_API_KEY


def _anthropic(system, sources, instructions, schema):
    import anthropic

    content = []
    if sources:
        # Cache breakpoint after the documents: generating a quiz and then
        # flashcards from the same material re-reads them at a fraction of the cost.
        content.append({"type": "text", "text": sources, "cache_control": {"type": "ephemeral"}})
    content.append({"type": "text", "text": instructions})

    output_config = {"format": {"type": "json_schema", "schema": schema}}
    if settings.ANTHROPIC_EFFORT and settings.ANTHROPIC_EFFORT != "none":
        output_config["effort"] = settings.ANTHROPIC_EFFORT
    params = {
        "model": settings.ANTHROPIC_MODEL,
        "max_tokens": settings.AI_MAX_OUTPUT_TOKENS,
        "system": system,
        "messages": [{"role": "user", "content": content}],
        "output_config": output_config,
    }
    client = _anthropic_client()
    if settings.ANTHROPIC_REFUSAL_FALLBACK:
        open_stream = client.beta.messages.stream
        params.update(betas=[FALLBACK_BETA], fallbacks="default")
    else:
        open_stream = client.messages.stream

    try:
        # Streaming keeps long generations clear of HTTP timeouts.
        with open_stream(**params) as stream:
            message = stream.get_final_message()
    except anthropic.AuthenticationError as exc:
        raise AIError("The Anthropic API key was rejected. Check ANTHROPIC_API_KEY.") from exc
    except anthropic.PermissionDeniedError as exc:
        raise AIError(f"The Anthropic API key is not allowed to do this: {exc.message}") from exc
    except anthropic.NotFoundError as exc:
        raise AIError(f"Model '{settings.ANTHROPIC_MODEL}' was not found. Check ANTHROPIC_MODEL.") from exc
    except anthropic.BadRequestError as exc:
        raise AIError(f"The AI request was rejected: {exc.message}") from exc
    except anthropic.RateLimitError as exc:
        raise AIError("The AI provider is rate limiting requests. Try again in a minute.", 503) from exc
    except anthropic.APIStatusError as exc:
        raise AIError(f"The AI provider returned an error ({exc.status_code}). Please try again.") from exc
    except anthropic.APIConnectionError as exc:
        raise AIError("Could not reach the AI provider. Check the network connection.", 503) from exc

    if message.stop_reason == "refusal":
        raise AIError("The AI declined to generate content for this material.", 422)
    if message.stop_reason == "max_tokens":
        raise AIError("The result was too long to finish. Ask for fewer items or select less material.", 422)
    text = next((block.text for block in message.content if block.type == "text"), None)
    usage = message.usage
    return Generation(
        _parse(text),
        "anthropic",
        message.model,
        {
            "input_tokens": usage.input_tokens,
            "output_tokens": usage.output_tokens,
            "cache_read_input_tokens": getattr(usage, "cache_read_input_tokens", None),
            "cache_creation_input_tokens": getattr(usage, "cache_creation_input_tokens", None),
        },
    )


# --- OpenAI -----------------------------------------------------------------------


@lru_cache(maxsize=1)
def _openai_client():
    import openai

    return openai.OpenAI()  # credentials come from OPENAI_API_KEY


def _openai(task, system, sources, instructions, schema):
    import openai

    user_content = f"{sources}\n\n{instructions}" if sources else instructions
    try:
        completion = _openai_client().chat.completions.create(
            model=settings.OPENAI_MODEL,
            messages=[{"role": "system", "content": system}, {"role": "user", "content": user_content}],
            response_format={
                "type": "json_schema",
                "json_schema": {"name": task, "schema": schema, "strict": True},
            },
        )
    except openai.AuthenticationError as exc:
        raise AIError("The OpenAI API key was rejected. Check OPENAI_API_KEY.") from exc
    except openai.NotFoundError as exc:
        raise AIError(f"Model '{settings.OPENAI_MODEL}' was not found. Check OPENAI_MODEL.") from exc
    except openai.BadRequestError as exc:
        raise AIError(f"The AI request was rejected: {exc.message}") from exc
    except openai.RateLimitError as exc:
        raise AIError("The AI provider is rate limiting requests. Try again in a minute.", 503) from exc
    except openai.APIStatusError as exc:
        raise AIError(f"The AI provider returned an error ({exc.status_code}). Please try again.") from exc
    except openai.APIConnectionError as exc:
        raise AIError("Could not reach the AI provider. Check the network connection.", 503) from exc

    choice = completion.choices[0]
    if getattr(choice.message, "refusal", None):
        raise AIError("The AI declined to generate content for this material.", 422)
    if choice.finish_reason == "length":
        raise AIError("The result was too long to finish. Ask for fewer items or select less material.", 422)
    usage = completion.usage
    return Generation(
        _parse(choice.message.content),
        "openai",
        completion.model,
        {"input_tokens": usage.prompt_tokens, "output_tokens": usage.completion_tokens} if usage else {},
    )

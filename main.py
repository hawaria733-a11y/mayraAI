from __future__ import annotations

import logging
from typing import Any

import httpx
from dotenv import load_dotenv

from livekit.agents import Agent, AgentSession, JobContext, WorkerOptions, cli, function_tool
from livekit.plugins import google, silero

from mayra_prompt import MAYRA_PROMPT


logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("mayra-ai")

load_dotenv(".env.local")


def _compact(text: str, limit: int = 320) -> str:
    cleaned = " ".join(text.split())
    if len(cleaned) <= limit:
        return cleaned
    clipped = cleaned[:limit].rsplit(" ", 1)[0].rstrip()
    return f"{clipped}..."


def _extract_duckduckgo_answer(data: dict[str, Any]) -> tuple[str, str]:
    answer = data.get("AbstractText") or data.get("Answer") or ""
    source = data.get("AbstractURL") or "https://duckduckgo.com"

    if answer:
        return str(answer), str(source)

    related_topics = data.get("RelatedTopics") or []
    if isinstance(related_topics, list):
        for topic in related_topics:
            if not isinstance(topic, dict):
                continue

            if topic.get("Text"):
                return str(topic["Text"]), str(topic.get("FirstURL") or source)

            nested_topics = topic.get("Topics")
            if isinstance(nested_topics, list):
                for nested in nested_topics:
                    if isinstance(nested, dict) and nested.get("Text"):
                        return str(nested["Text"]), str(nested.get("FirstURL") or source)

    return "", str(source)


async def search_duckduckgo(query: str) -> str:
    async with httpx.AsyncClient(
        timeout=5.0,
        headers={"User-Agent": "Mayra/1.0"},
    ) as client:
        response = await client.get(
            "https://api.duckduckgo.com/",
            params={
                "q": query,
                "format": "json",
                "no_html": 1,
                "skip_disambig": 1,
            },
        )
        response.raise_for_status()
        data = response.json()

    answer, source = _extract_duckduckgo_answer(data)
    if not answer:
        answer = "No direct DuckDuckGo answer found."

    return f"DuckDuckGo result: {_compact(answer)}\nSource: {source}"


async def search_wikipedia(query: str) -> str:
    async with httpx.AsyncClient(
        timeout=5.0,
        headers={"User-Agent": "Mayra/1.0"},
    ) as client:
        response = await client.get(
            "https://en.wikipedia.org/w/api.php",
            params={
                "action": "query",
                "prop": "extracts",
                "exintro": 1,
                "explaintext": 1,
                "titles": query,
                "format": "json",
                "redirects": 1,
            },
        )
        response.raise_for_status()
        data = response.json()

    pages = (data.get("query") or {}).get("pages") or {}
    answer = ""
    source = "https://en.wikipedia.org"

    if isinstance(pages, dict):
        for page_id, page in pages.items():
            if page_id == "-1" or not isinstance(page, dict):
                continue
            answer = str(page.get("extract") or "")
            source = f"https://en.wikipedia.org/?curid={page_id}"
            break

    if not answer:
        answer = "No Wikipedia extract found."

    return f"Wikipedia result: {_compact(answer)}\nSource: {source}"


class MayraAgent(Agent):
    def __init__(self) -> None:
        super().__init__(instructions=MAYRA_PROMPT)

    @function_tool(description="Search DuckDuckGo for fresh factual context and return a concise summary.")
    async def search_duckduckgo(self, query: str) -> str:
        return await search_duckduckgo(query)

    @function_tool(description="Look up a topic on Wikipedia and return a concise encyclopedia summary.")
    async def search_wikipedia(self, query: str) -> str:
        return await search_wikipedia(query)


async def entrypoint(ctx: JobContext):
    logger.info("Starting agent for room: %s", ctx.room.name)

    vad = silero.VAD(
        min_endpointing_delay=0.1,
        threshold=0.3,
    )

    model = google.realtime.RealtimeModel(
        model="gemini-2.0-flash-exp",
        instructions=MAYRA_PROMPT,
        temperature=0.2,
    )

    session = AgentSession(
        vad=vad,
        llm=model,
        allow_interruptions=True,
        min_endpointing_delay=0.1,
    )

    agent = MayraAgent()
    await session.start(agent, room=ctx.room)
    session.say("MAYRA is ready. Aryan Sir mode active.", allow_interruptions=True)


if __name__ == "__main__":
    cli.run_app(WorkerOptions(entrypoint_fnc=entrypoint))

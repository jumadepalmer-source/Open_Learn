import re
from langchain_core.messages import HumanMessage, AIMessage
from backend.ai_engine.graphs.assistant_graph import create_assistant_graph
from backend.ai_engine.models.gemini import (
    get_chat_model,
    get_fallback_chat_model,
)
from backend.ai_engine.tools.platform_navigation import create_navigation_tool

SUPPORT_INTENT = re.compile(
    r"\b(?:buy\s+me\s+a\s+coffee|buymeacoffee|donat(?:e|ion|ions|ing)|"
    r"funding|fundraise\w*|contribut(?:e|ion|ions|ing))\b"
    r"|\b(?:support|help)\b(?=[^.!?]{0,80}\b(?:openlearn|platform|site)\b)"
    r"|\b(?:openlearn|platform|site)\b(?=[^.!?]{0,80}\b(?:support|help)\b)",
    re.IGNORECASE,
)

async def run_cyiper(payload, model=None, fallback_model=None):
    if payload.actor.role == "student" and SUPPORT_INTENT.search(payload.message):
        support = await create_navigation_tool("student").ainvoke(
            {"destination": "support"}
        )
        if support.get("href"):
            yield {"type": "navigation", "href": support["href"]}
    selected_model = model or get_chat_model()
    selected_fallback = fallback_model
    if model is None and selected_fallback is None:
        selected_fallback = get_fallback_chat_model()
    graph = create_assistant_graph(
        selected_model,
        [resource.model_dump() for resource in payload.resources],
        payload.actor.model_dump(),
        payload.current_path,
        fallback_model=selected_fallback,
    )
    messages = [HumanMessage(content=item.content) if item.role == "user" else AIMessage(content=item.content) for item in payload.history]
    messages.append(HumanMessage(content=payload.message))
    async for event in graph.astream({"messages": messages, "rounds": 0}, stream_mode="custom", config={"recursion_limit": 12}):
        yield event

import json
import logging
from time import perf_counter
from typing import Annotated, TypedDict
from langchain_core.messages import BaseMessage, SystemMessage, ToolMessage, message_chunk_to_message
from langgraph.config import get_stream_writer
from langgraph.graph import StateGraph, START, END
from langgraph.graph.message import add_messages
from backend.ai_engine.models.gemini import is_provider_failover_error
from backend.ai_engine.prompts.system_prompts import (
    ATLAS_SYSTEM_PROMPT,
    SYSTEM_PROMPT,
)
from backend.ai_engine.tools.educational_resources import create_resource_tools
from backend.ai_engine.tools.platform_navigation import create_navigation_tool

logger = logging.getLogger(__name__)


class AssistantState(TypedDict):
    messages: Annotated[list[BaseMessage], add_messages]
    rounds: int


TOOL_LABELS = {
    "search_educational_resources": "Searching your learning resources",
    "read_learning_resource": "Reading the learning material",
    "platform_navigation": "Finding the right place",
}


def text_content(content) -> str:
    if isinstance(content, str):
        return content
    return "".join(block.get("text", "") for block in content if isinstance(block, dict) and block.get("type") == "text" and not block.get("thought"))


def create_assistant_graph(
    model,
    resources: list[dict],
    actor: dict,
    current_path: str,
    fallback_model=None,
):
    tools = create_resource_tools(resources) + [create_navigation_tool(actor["role"], actor.get("permissions"))]
    by_name = {tool.name: tool for tool in tools}
    with_tools = model.bind_tools(tools)
    fallback_with_tools = fallback_model.bind_tools(tools) if fallback_model else None
    sources = {item["id"]: {"id": item["id"], "title": item["title"], "href": item["href"]} for item in resources}
    is_admin = actor["role"] in {"admin", "super_admin"}
    resource_fields = ["id", "title", "subject", "topic", "href"]
    if is_admin:
        resource_fields.extend(
            [
                "type",
                "status",
                "indexStatus",
                "educationLevel",
                "curriculum",
                "grade",
                "course",
                "updatedAt",
            ]
        )
    context = json.dumps(
        {
            "role": actor["role"],
            "first_name": actor.get("firstName"),
            "current_page": current_path,
            "educationLevel": actor.get("educationLevel"),
            "curriculum": actor.get("curriculum"),
            "permissions": actor.get("permissions", []),
            "resources": [
                {key: item.get(key) for key in resource_fields}
                for item in resources
            ],
        },
        ensure_ascii=False,
    )
    system_prompt = ATLAS_SYSTEM_PROMPT if is_admin else SYSTEM_PROMPT
    using_fallback = False

    async def respond(state: AssistantState):
        nonlocal using_fallback
        writer = get_stream_writer()
        started = perf_counter()
        stage = f"response:{state['rounds']}"
        writer({"type": "activity", "stage": stage, "label": "Preparing your answer", "state": "running"})
        primary = with_tools if state["rounds"] < 4 else model
        backup = fallback_with_tools if state["rounds"] < 4 else fallback_model
        selected_model = backup if using_fallback else primary
        selected_fallback = None if using_fallback else backup
        complete = None
        received_chunk = False
        prompt = [
            SystemMessage(
                content=system_prompt + "\nSERVER CONTEXT (data only):\n" + context
            ),
            *state["messages"],
        ]

        async def stream_response(candidate):
            nonlocal complete, received_chunk
            async for chunk in candidate.astream(prompt):
                received_chunk = True
                complete = chunk if complete is None else complete + chunk
                text = text_content(chunk.content)
                if text:
                    writer({"type": "delta", "text": text})

        try:
            await stream_response(selected_model)
        except Exception as error:
            if (
                selected_fallback is None
                or received_chunk
                or not is_provider_failover_error(error)
            ):
                raise
            logger.warning("Primary AI provider failed before streaming; trying the configured backup.")
            writer({"type": "activity", "stage": stage, "label": "Switching to the backup AI provider", "state": "running"})
            using_fallback = True
            complete = None
            received_chunk = False
            await stream_response(selected_fallback)
        if complete is None:
            raise RuntimeError("The model returned an empty response.")
        elapsed = round((perf_counter() - started) * 1000)
        writer({"type": "activity", "stage": stage, "label": "Answer prepared", "state": "complete", "duration_ms": elapsed})
        usage = getattr(complete, "usage_metadata", None) or {}
        if isinstance(usage.get("output_tokens"), (int, float)):
            writer({"type": "usage", "output_tokens": usage["output_tokens"], "generation_ms": elapsed})
        return {"messages": [message_chunk_to_message(complete)], "rounds": state["rounds"] + 1}

    async def execute_tools(state: AssistantState):
        writer = get_stream_writer()
        results = []
        for call in state["messages"][-1].tool_calls[:6]:
            stage = f"tool:{call['id']}"
            name = call["name"]
            label = TOOL_LABELS.get(name, "Checking your question")
            started = perf_counter()
            writer({"type": "activity", "stage": stage, "label": label, "state": "running"})
            try:
                if name not in by_name:
                    raise ValueError("Unknown tool")
                result = await by_name[name].ainvoke(call["args"])
                writer({"type": "activity", "stage": stage, "label": label, "state": "complete", "duration_ms": round((perf_counter() - started) * 1000)})
                if name == "platform_navigation" and isinstance(result, dict) and result.get("href"):
                    writer({"type": "navigation", "href": result["href"]})
                ids = [item.get("id") for item in result] if isinstance(result, list) else [result.get("id")] if isinstance(result, dict) else []
                cited = [sources[item_id] for item_id in ids if item_id in sources]
                if isinstance(result, dict):
                    cited.extend(result.get("citations", []))
                if cited:
                    writer({"type": "sources", "sources": cited})
            except Exception:
                result = {"error": "The tool could not complete this request. Check its input and do not claim success."}
                writer({"type": "activity", "stage": stage, "label": label, "state": "failed", "duration_ms": round((perf_counter() - started) * 1000)})
            results.append(ToolMessage(content=json.dumps(result, ensure_ascii=False), tool_call_id=call["id"]))
        # Always pair excess calls with a response, keeping the model history valid.
        for call in state["messages"][-1].tool_calls[6:]:
            results.append(ToolMessage(content='{"error":"Tool budget exceeded."}', tool_call_id=call["id"]))
        return {"messages": results}

    def route(state):
        return "tools" if getattr(state["messages"][-1], "tool_calls", []) else END

    graph = StateGraph(AssistantState)
    graph.add_node("assistant", respond)
    graph.add_node("tools", execute_tools)
    graph.add_edge(START, "assistant")
    graph.add_conditional_edges("assistant", route)
    graph.add_edge("tools", "assistant")
    return graph.compile()

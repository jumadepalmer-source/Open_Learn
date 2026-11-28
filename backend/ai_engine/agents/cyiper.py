from langchain_core.messages import HumanMessage, AIMessage
from backend.ai_engine.graphs.assistant_graph import create_assistant_graph
from backend.ai_engine.models.gemini import get_chat_model


async def run_cyiper(payload, model=None):
    graph = create_assistant_graph(model or get_chat_model(), [resource.model_dump() for resource in payload.resources], payload.actor.model_dump(), payload.current_path)
    messages = [HumanMessage(content=item.content) if item.role == "user" else AIMessage(content=item.content) for item in payload.history]
    messages.append(HumanMessage(content=payload.message))
    async for event in graph.astream({"messages": messages, "rounds": 0}, stream_mode="custom", config={"recursion_limit": 12}):
        yield event

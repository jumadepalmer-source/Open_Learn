import asyncio
import json
import logging
from backend.ai_engine.agents.cyiper import run_cyiper

logger = logging.getLogger("cyiper")


async def stream_answer(payload, request):
    """Structured public events, with cancellation propagated to model execution."""
    assistant_name = "Cyiper" if payload.actor.role == "student" else "Atlas"
    yield json.dumps({"type": "activity", "stage": "context", "label": "Checking your platform context", "state": "complete"}) + "\n"
    try:
        async with asyncio.timeout(100):
            async for event in run_cyiper(payload):
                if await request.is_disconnected():
                    return
                yield json.dumps(event, ensure_ascii=False) + "\n"
        yield json.dumps({"type": "done"}) + "\n"
    except asyncio.CancelledError:
        raise
    except TimeoutError:
        yield json.dumps({"type": "error", "message": f"{assistant_name} took too long to respond. Please try a shorter question.", "code": "timeout"}) + "\n"
    except Exception as error:
        # Do not send provider error strings, credentials, prompt content, or traces.
        logger.warning("%s execution failed: %s", assistant_name, type(error).__name__)
        yield json.dumps({"type": "error", "message": f"{assistant_name} could not complete this response. Please try again shortly.", "code": "model_error"}) + "\n"

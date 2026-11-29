"""Run independently from the project root: python -m backend.ai_engine.main."""
import asyncio
import secrets
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request, HTTPException, Depends
from fastapi.responses import StreamingResponse
from starlette.concurrency import run_in_threadpool
from backend.ai_engine.config.settings import get_settings
from backend.ai_engine.services.schemas import AssistantRequest
from backend.ai_engine.services.assistant_service import stream_answer
from backend.ai_engine.services.extraction import extract_document
from backend.ai_engine.services.knowledge import IndexRequest, QueryRequest, index_sections, embed_query
from backend.ai_engine.services.transcription import transcribe_audio
from backend.ai_engine.services.staff_writing import WritingRequest, compose_staff_content

settings = get_settings()
semaphore = asyncio.Semaphore(settings.max_concurrent)


async def authorize(request: Request):
    if len(settings.service_token) < 32:
        raise HTTPException(503, "Configure a service token of at least 32 characters.")
    actual = request.headers.get("authorization", "")
    if not secrets.compare_digest(actual, f"Bearer {settings.service_token}"):
        raise HTTPException(401, "Unauthorized service request.")


app = FastAPI(title="Cyiper AI Engine", docs_url=None, redoc_url=None, openapi_url=None)


@app.middleware("http")
async def bound_request_size(request: Request, call_next):
    # Also count streaming bodies; Content-Length can be absent or dishonest.
    maximum = 20 * 1024 * 1024 if request.url.path == "/v1/extract" else 6 * 1024 * 1024 if request.url.path == "/v1/transcribe" else 2 * 1024 * 1024
    size = request.headers.get("content-length", "0") or "0"
    if not size.isdecimal() or int(size) > maximum:
        from starlette.responses import JSONResponse
        return JSONResponse({"detail": "Request too large."}, status_code=413)
    total = 0
    original_receive = request._receive
    async def receive():
        nonlocal total
        message = await original_receive()
        total += len(message.get("body", b""))
        if total > maximum:
            raise HTTPException(413, "Request too large.")
        return message
    request._receive = receive
    return await call_next(request)


@app.get("/health")
async def health():
    return {
        "status": "ok",
        "assistant": "Cyiper",
        "model_configured": bool(settings.api_key or settings.groq_api_key),
        "gemini_features_configured": bool(settings.api_key),
        "service_configured": len(settings.service_token) >= 32,
    }


@app.post("/v1/assistant/stream", dependencies=[Depends(authorize)])
async def assistant(payload: AssistantRequest, request: Request):
    if payload.actor.role == "admin" and "resources" not in payload.actor.permissions:
        raise HTTPException(403, "Atlas is available to staff with resource access.")
    assistant_name = "Cyiper" if payload.actor.role == "student" else "Atlas"
    if settings.provider == "google_genai" and not (
        settings.api_key or settings.groq_api_key
    ):
        raise HTTPException(503, "Configure GEMINI_API_KEY or GROQ_API_KEY in the AI service.")
    async def body():
        try:
            await asyncio.wait_for(semaphore.acquire(), timeout=5)
        except TimeoutError:
            import json
            message = (
                "Cyiper is helping other learners. Please try again in a moment."
                if assistant_name == "Cyiper"
                else "Atlas is assisting another administrator. Please try again in a moment."
            )
            yield json.dumps({"type": "error", "code": "busy", "message": message}) + "\n"
            return
        try:
            async for event in stream_answer(payload, request):
                yield event
        finally:
            semaphore.release()
    return StreamingResponse(body(), media_type="application/x-ndjson", headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})


@app.post("/v1/extract", dependencies=[Depends(authorize)])
async def extract(request: Request):
    body = await request.body()
    if not body or len(body) > 20 * 1024 * 1024:
        raise HTTPException(413, "Files must be between 1 byte and 20 MB.")
    try:
        return await run_in_threadpool(extract_document, body, request.headers.get("content-type", "").split(";")[0])
    except Exception:
        raise HTTPException(422, "This document has no readable text, is encrypted, or uses an unsupported format. Add a text transcript for scans or video.") from None


@app.post("/v1/staff/compose", dependencies=[Depends(authorize)])
async def compose(payload: WritingRequest):
    if payload.actor.role not in {"admin", "super_admin"} or (payload.actor.role == "admin" and "resources" not in payload.actor.permissions):
        raise HTTPException(403, "Resource writing help is restricted to authorized staff.")
    async with semaphore:
        try:
            return {"draft": await compose_staff_content(payload)}
        except Exception:
            raise HTTPException(503, "AI writing help is temporarily unavailable. Your existing content has not changed.") from None


@app.post("/v1/knowledge/index", dependencies=[Depends(authorize)])
async def index_knowledge(payload: IndexRequest):
    async with semaphore:
        try:
            return await run_in_threadpool(index_sections, payload)
        except Exception:
            raise HTTPException(503, "Document embeddings are temporarily unavailable.") from None


@app.post("/v1/knowledge/query", dependencies=[Depends(authorize)])
async def query_knowledge(payload: QueryRequest):
    async with semaphore:
        try:
            return await run_in_threadpool(embed_query, payload)
        except Exception:
            raise HTTPException(503, "Semantic search is temporarily unavailable.") from None


@app.post("/v1/transcribe", dependencies=[Depends(authorize)])
async def transcribe(request: Request):
    body = await request.body()
    mime_type = request.headers.get("content-type", "").split(";")[0]
    if not body or len(body) > 6 * 1024 * 1024 or mime_type not in {"audio/webm", "audio/mp4", "audio/ogg", "audio/wav"}:
        raise HTTPException(422, "Use a supported recording of up to 6 MB.")
    async with semaphore:
        try:
            return {"transcript": await run_in_threadpool(transcribe_audio, body, mime_type)}
        except Exception:
            raise HTTPException(503, "Your recording could not be transcribed. Please try again.") from None


def run():
    import argparse
    parser = argparse.ArgumentParser(description="Run the Cyiper AI service or verify its build.")
    parser.add_argument("--check", action="store_true", help="Validate Python modules, dependencies, and the ASGI entry point without calling Gemini.")
    args = parser.parse_args()
    if args.check:
        import ast
        from pathlib import Path
        from fastapi.testclient import TestClient
        for module in Path(__file__).parent.rglob("*.py"):
            ast.parse(module.read_text(encoding="utf-8"), filename=str(module))
        with TestClient(app) as client:
            response = client.get("/health")
            if response.status_code != 200 or response.json().get("status") != "ok":
                raise RuntimeError("The Python ASGI entry point did not pass its build check.")
        print("Cyiper Python build check passed: modules, dependencies, and executable service entry point.")
        return
    import uvicorn
    uvicorn.run(app, host=settings.host, port=settings.port, reload=False)


if __name__ == "__main__":
    run()

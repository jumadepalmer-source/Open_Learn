import asyncio
import json
import unittest
from io import BytesIO
from unittest.mock import patch
from dataclasses import replace
from langchain_core.messages import AIMessageChunk
from docx import Document
from fastapi.testclient import TestClient
from backend.ai_engine.agents.cyiper import run_cyiper
from backend.ai_engine.graphs.assistant_graph import text_content
from backend.ai_engine.models.gemini import get_chat_models,is_provider_failover_error
from backend.ai_engine.services.schemas import AssistantRequest
from backend.ai_engine.services.extraction import extract_text
from backend.ai_engine.tools.educational_resources import create_resource_tools
from backend.ai_engine.tools.platform_navigation import create_navigation_tool
from backend.ai_engine.main import app,settings

RESOURCE={"id":"allowed","title":"Quadratic equations","description":"Worked factorisation examples.","subject":"Mathematics","topic":"Algebra","type":"notes","educationLevel":"Secondary","href":"/dashboard/library/allowed","text":"x² - 5x + 6 = (x - 2)(x - 3). The roots are 2 and 3."}

class ToolModel:
    def __init__(self): self.calls=0
    def bind_tools(self,tools): self.tools=tools;return self
    async def astream(self,messages):
        self.calls+=1
        if self.calls==1:
            yield AIMessageChunk(content="",tool_call_chunks=[{"name":"search_educational_resources","args":'{"query":"quadratic"}',"id":"search-1","index":0}])
        elif self.calls==2:
            yield AIMessageChunk(content="",tool_call_chunks=[{"name":"read_learning_resource","args":'{"resource_id":"allowed"}',"id":"read-1","index":0}])
        else:
            yield AIMessageChunk(content="The roots are ")
            yield AIMessageChunk(content="2 and 3. [Read the resource](/dashboard/library/allowed)")

class DirectReplyModel:
    def __init__(self): self.calls=0
    def bind_tools(self, tools): return self
    async def astream(self, messages):
        self.calls+=1
        yield AIMessageChunk(content="Yes, support is optional.")

class PromptCaptureModel:
    def bind_tools(self, tools): return self
    async def astream(self, messages):
        self.messages=messages
        yield AIMessageChunk(content="I can help review this resource.")

class RateLimitedModel:
    def __init__(self): self.calls=0
    def bind_tools(self, tools): return self
    async def astream(self, messages):
        self.calls+=1
        error=RuntimeError("rate limited")
        error.status_code=429
        raise error
        yield AIMessageChunk(content="")

class PartialRateLimitedModel:
    def bind_tools(self, tools): return self
    async def astream(self, messages):
        yield AIMessageChunk(content="Partial answer.")
        error=RuntimeError("rate limited")
        error.status_code=429
        raise error

class CyiperGraphTests(unittest.IsolatedAsyncioTestCase):
    async def test_real_langgraph_orchestrates_tools_and_streams_deltas(self):
        request=AssistantRequest(message="Explain factorisation",actor={"id":"student-1","role":"student"},resources=[RESOURCE])
        model=ToolModel()
        events=[event async for event in run_cyiper(request,model=model)]
        self.assertEqual(model.calls,3)
        self.assertEqual("".join(event["text"] for event in events if event["type"]=="delta"),"The roots are 2 and 3. [Read the resource](/dashboard/library/allowed)")
        sources=[event for event in events if event["type"]=="sources"]
        self.assertTrue(sources)
        self.assertTrue(all(source["id"]=="allowed" for event in sources for source in event["sources"]))
        self.assertTrue(any(event.get("state")=="complete" and event.get("stage","").startswith("tool:") for event in events))
    async def test_tools_cannot_read_outside_authorized_snapshot(self):
        search,read=create_resource_tools([RESOURCE])
        self.assertIn("error",await read.ainvoke({"resource_id":"private-draft"}))
        self.assertEqual((await search.ainvoke({"query":"factorisation"}))[0]["id"],"allowed")
    async def test_admin_can_filter_authorized_resource_snapshot_by_status(self):
        draft={**RESOURCE,"id":"draft-id","status":"draft"}
        search,_=create_resource_tools([RESOURCE,draft])
        result=await search.ainvoke({"query":"quadratic","status":"draft"})
        self.assertEqual([item["id"] for item in result],["draft-id"])
    async def test_admin_prompt_is_atlas_specific_and_includes_resource_management_context(self):
        request=AssistantRequest(
            message="Review this draft",
            actor={"id":"admin-1","role":"super_admin","permissions":["resources"]},
            resources=[{**RESOURCE,"status":"draft","indexStatus":"ready"}],
        )
        model=PromptCaptureModel()
        [event async for event in run_cyiper(request,model=model)]
        system_message=model.messages[0].content
        self.assertIn("You are Atlas",system_message)
        self.assertIn('"status": "draft"',system_message)
        self.assertIn("You cannot create, edit, publish, archive or",system_message)
        self.assertNotIn("You are Cyiper",system_message)
    async def test_student_navigation_excludes_administration(self):
        result=await create_navigation_tool("student").ainvoke({"destination":"users"})
        self.assertNotIn("href",result)
        self.assertNotIn("users",result["available_destinations"])
    async def test_student_navigation_includes_optional_support(self):
        tool = create_navigation_tool("student")
        result = await tool.ainvoke({"destination": "support"})
        self.assertEqual(result["href"], "/dashboard/support")
        self.assertIn("Buy me a coffee", result["instructions"])
        staff_result = await create_navigation_tool("admin").ainvoke(
            {"destination": "support"}
        )
        self.assertNotIn("href", staff_result)
        self.assertNotIn("support", staff_result["available_destinations"])
    async def test_support_questions_emit_a_verified_navigation_action(self):
        request = AssistantRequest(
            message="Is there a Buy Me a Coffee link?",
            actor={"id": "student-1", "role": "student"},
        )
        events = [
            event
            async for event in run_cyiper(request, model=DirectReplyModel())
        ]
        self.assertIn(
            {"type": "navigation", "href": "/dashboard/support"},
            events,
        )
    async def test_provider_quota_error_uses_backup_before_any_streamed_chunk(self):
        request=AssistantRequest(message="Explain factorisation",actor={"id":"student-1","role":"student"},resources=[RESOURCE])
        primary=RateLimitedModel()
        fallback=ToolModel()
        events=[event async for event in run_cyiper(request,model=primary,fallback_model=fallback)]
        self.assertEqual(primary.calls,1)
        self.assertEqual(fallback.calls,3)
        self.assertIn({"type":"delta","text":"The roots are "},events)
        self.assertTrue(any(event.get("label")=="Switching to the backup AI provider" for event in events))
    async def test_provider_error_after_streaming_does_not_duplicate_partial_answer(self):
        request=AssistantRequest(message="Find a physics resource",actor={"id":"student-1","role":"student"})
        fallback=DirectReplyModel()
        with self.assertRaises(RuntimeError):
            [event async for event in run_cyiper(request,model=PartialRateLimitedModel(),fallback_model=fallback)]
        self.assertEqual(fallback.calls,0)

class ChatModelConfigurationTests(unittest.TestCase):
    def test_groq_is_used_when_no_gemini_key_is_configured(self):
        backup=object()
        configured=replace(settings,provider="google_genai",api_key="",groq_api_key="test-key")
        with patch("backend.ai_engine.models.gemini.get_settings",return_value=configured), \
             patch("backend.ai_engine.models.gemini._create_gemini_model",return_value=None), \
             patch("backend.ai_engine.models.gemini._create_groq_model",return_value=backup):
            get_chat_models.cache_clear()
            try:
                primary,fallback=get_chat_models()
            finally:
                get_chat_models.cache_clear()
        self.assertIs(primary,backup)
        self.assertIsNone(fallback)

    def test_invalid_gemini_key_errors_trigger_failover(self):
        self.assertTrue(is_provider_failover_error(RuntimeError("API key not valid.")))
        self.assertFalse(is_provider_failover_error(RuntimeError("Invalid request payload.")))

class ExtractionAndBoundaryTests(unittest.TestCase):
    def test_private_reasoning_blocks_are_not_streamed(self):
        self.assertEqual(text_content([{"type":"reasoning","text":"private"},{"type":"text","text":"public"},{"type":"text","text":"hidden","thought":True}]),"public")
    def test_docx_extraction_includes_paragraphs_and_tables(self):
        document=Document();document.add_paragraph("A learning resource")
        table=document.add_table(rows=1,cols=2);table.cell(0,0).text="Force";table.cell(0,1).text="Mass times acceleration"
        output=BytesIO();document.save(output)
        text=extract_text(output.getvalue(),"application/vnd.openxmlformats-officedocument.wordprocessingml.document")
        self.assertIn("A learning resource",text);self.assertIn("Mass times acceleration",text)
    def test_invalid_documents_fail_explicitly(self):
        with self.assertRaises(Exception): extract_text(b"not a PDF","application/pdf")
    def test_request_context_is_bounded(self):
        with self.assertRaises(Exception): AssistantRequest(message="a"*4001,actor={"id":"s","role":"student"})
        with self.assertRaises(Exception): AssistantRequest(message="test",actor={"id":"s","role":"owner"})
    def test_private_api_requires_service_authentication(self):
        configured=replace(settings,provider="google_genai",service_token="test-service-token-with-at-least-32-characters",api_key="",groq_api_key="")
        with patch("backend.ai_engine.main.settings",configured),TestClient(app) as client:
            payload={"message":"Hello","actor":{"id":"student-1","role":"student"}}
            self.assertEqual(client.post("/v1/assistant/stream",json=payload).status_code,401)
            response=client.post("/v1/assistant/stream",json=payload,headers={"Authorization":f"Bearer {configured.service_token}"})
            self.assertEqual(response.status_code,503)
            admin_payload={"message":"Review drafts","actor":{"id":"admin-1","role":"admin","permissions":["resources"]}}
            denied_payload={"message":"Review drafts","actor":{"id":"admin-2","role":"admin","permissions":[]}}
            self.assertEqual(client.post("/v1/assistant/stream",json=denied_payload,headers={"Authorization":f"Bearer {configured.service_token}"}).status_code,403)
            self.assertEqual(client.post("/v1/assistant/stream",json=admin_payload,headers={"Authorization":f"Bearer {configured.service_token}"}).status_code,503)
            self.assertEqual(client.get("/docs").status_code,404)
            health=client.get("/health").json()
            self.assertNotIn(configured.service_token,json.dumps(health))
    def test_extraction_requires_the_same_service_boundary(self):
        configured=replace(settings,service_token="test-service-token-with-at-least-32-characters")
        with patch("backend.ai_engine.main.settings",configured),TestClient(app) as client:
            self.assertEqual(client.post("/v1/extract",content=b"text").status_code,401)
            self.assertEqual(client.post("/v1/extract",content=b"bad",headers={"Authorization":f"Bearer {configured.service_token}","Content-Type":"application/pdf"}).status_code,422)

if __name__=="__main__": unittest.main()

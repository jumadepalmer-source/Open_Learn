import unittest
from io import BytesIO
from pptx import Presentation
from openpyxl import Workbook
from backend.ai_engine.services.extraction import extract_document
from backend.ai_engine.services.knowledge import KnowledgeSection, split_sections
from backend.ai_engine.tools.platform_navigation import create_navigation_tool


class KnowledgeTests(unittest.TestCase):
    def test_slides_keep_text_and_slide_locations(self):
        presentation = Presentation()
        slide = presentation.slides.add_slide(presentation.slide_layouts[1])
        slide.shapes.title.text = "Photosynthesis"
        slide.placeholders[1].text = "Plants use light energy."
        output = BytesIO(); presentation.save(output)
        result = extract_document(output.getvalue(), "application/vnd.openxmlformats-officedocument.presentationml.presentation")
        self.assertIn("light energy", result["text"])
        self.assertEqual(result["sections"][0]["section"], "Slide 1")

    def test_spreadsheets_keep_sheet_names_and_cached_values(self):
        workbook = Workbook(); workbook.active.title = "Physics results"
        workbook.active.append(["Mass", "Acceleration", "Force"])
        workbook.active.append([2, 3, 6])
        output = BytesIO(); workbook.save(output); workbook.close()
        result = extract_document(output.getvalue(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
        self.assertIn("Mass | Acceleration | Force", result["text"])
        self.assertIn("Physics results", result["sections"][0]["section"])

    def test_csv_and_transcripts_have_readable_content(self):
        result = extract_document(b"Name,Score\nAmina,85", "text/csv")
        self.assertIn("Amina | 85", result["text"])
        self.assertEqual(extract_document(b"WEBVTT\n\n00:00.000 --> 00:02.000\nHello learner", "text/vtt")["sections"][0]["section"], "Transcript")

    def test_html_excludes_hidden_script_and_navigation(self):
        result = extract_document(b"<html><script>private()</script><nav>Menu</nav><h1>Force</h1><p>F = ma.</p></html>", "text/html")
        self.assertIn("F = ma", result["text"])
        self.assertNotIn("private", result["text"])
        self.assertNotIn("Menu", result["text"])

    def test_chunks_overlap_and_preserve_source_locations(self):
        section = KnowledgeSection(text="A force changes motion. " * 250, page=7, section="Page 7")
        chunks = split_sections([section])
        self.assertGreater(len(chunks), 1)
        self.assertTrue(all(item["page"] == 7 and item["section"] == "Page 7" for item in chunks))
        self.assertTrue(all(len(item["content"]) <= 1800 for item in chunks))


class PermissionNavigationTests(unittest.IsolatedAsyncioTestCase):
    async def test_limited_staff_get_only_their_allowed_workflows(self):
        navigation = create_navigation_tool("admin", ["feedback"])
        self.assertNotIn("href", await navigation.ainvoke({"destination": "upload"}))
        self.assertNotIn("href", await navigation.ainvoke({"destination": "invitations"}))
        self.assertEqual((await navigation.ainvoke({"destination": "security"}))["href"], "/dashboard/admin/security")

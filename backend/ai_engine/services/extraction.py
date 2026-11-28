"""Bounded text extraction, retaining the location needed for real citations."""
from io import BytesIO, StringIO
from zipfile import ZipFile
from html.parser import HTMLParser
import csv
import re
from pypdf import PdfReader
from docx import Document
from pptx import Presentation
from openpyxl import load_workbook

MAX_TEXT = 300000
MAX_SECTIONS = 300
OPENXML = "application/vnd.openxmlformats-officedocument."


class PageText(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts = []
        self.hidden = 0

    def handle_starttag(self, tag, attrs):
        if tag in {"script", "style", "noscript", "svg", "nav", "footer"}:
            self.hidden += 1
        if tag in {"p", "div", "br", "h1", "h2", "h3", "li", "tr"}:
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if tag in {"script", "style", "noscript", "svg", "nav", "footer"}:
            self.hidden = max(0, self.hidden - 1)

    def handle_data(self, data):
        if not self.hidden:
            self.parts.append(data)


def extract_document(body: bytes, content_type: str) -> dict:
    if not body or len(body) > 20 * 1024 * 1024:
        raise ValueError("Document size is outside the supported range.")
    sections = []
    count = 0

    def add(text, section=None, page=None):
        nonlocal count
        text = str(text).replace("\x00", "").strip()[:MAX_TEXT - count]
        if text and len(sections) < MAX_SECTIONS:
            sections.append({"text": text, "section": section, "page": page})
            count += len(text)

    if content_type.startswith(OPENXML):
        with ZipFile(BytesIO(body)) as archive:
            entries = archive.infolist()
            if len(entries) > 3000 or sum(item.file_size for item in entries) > 50 * 1024 * 1024:
                raise ValueError("The expanded document is too large.")
            if any(item.flag_bits & 1 for item in entries):
                raise ValueError("Encrypted archives are not supported.")
    if content_type == "application/pdf":
        pdf = PdfReader(BytesIO(body))
        if pdf.is_encrypted:
            raise ValueError("Password-protected PDFs are not supported.")
        for index, page in enumerate(pdf.pages[:200], 1):
            add(page.extract_text() or "", f"Page {index}", index)
            if count >= MAX_TEXT:
                break
    elif content_type == OPENXML + "wordprocessingml.document":
        document = Document(BytesIO(body))
        # DOCX has no reliable physical pagination; cite paragraph/table sections.
        for index, paragraph in enumerate(document.paragraphs, 1):
            add(paragraph.text, f"Paragraph {index}")
        for index, table in enumerate(document.tables, 1):
            add("\n".join(" | ".join(cell.text for cell in row.cells) for row in table.rows), f"Table {index}")
    elif content_type == OPENXML + "presentationml.presentation":
        presentation = Presentation(BytesIO(body))
        for index, slide in enumerate(presentation.slides, 1):
            parts = []
            for shape in slide.shapes:
                if shape.has_text_frame:
                    parts.append(shape.text)
                if shape.has_table:
                    parts.extend(" | ".join(cell.text for cell in row.cells) for row in shape.table.rows)
            if slide.has_notes_slide:
                parts.append(slide.notes_slide.notes_text_frame.text)
            add("\n".join(parts), f"Slide {index}")
            if count >= MAX_TEXT:
                break
    elif content_type == OPENXML + "spreadsheetml.sheet":
        workbook = load_workbook(BytesIO(body), read_only=True, data_only=True, keep_links=False)
        try:
            for sheet in workbook.worksheets[:30]:
                rows = []
                for index, row in enumerate(sheet.iter_rows(max_col=40, max_row=5000, values_only=True), 1):
                    cells = [str(cell)[:1000] if cell is not None else "" for cell in row]
                    if any(cells):
                        rows.append(f"Row {index}: " + " | ".join(cells))
                    if len(rows) >= 100:
                        add("\n".join(rows), f"Sheet {sheet.title}, rows {max(1,index-99)}–{index}")
                        rows = []
                    if count >= MAX_TEXT:
                        break
                if rows:
                    add("\n".join(rows), f"Sheet {sheet.title}")
                if count >= MAX_TEXT:
                    break
        finally:
            workbook.close()
    elif content_type in {"text/csv", "application/csv"}:
        rows = []
        for index, row in enumerate(csv.reader(StringIO(body.decode("utf-8-sig"))), 1):
            rows.append(f"Row {index}: " + " | ".join(cell[:1000] for cell in row[:40]))
            if len(rows) == 100:
                add("\n".join(rows), f"Rows {index-99}–{index}")
                rows = []
            if count >= MAX_TEXT or index >= 5000:
                break
        if rows:
            add("\n".join(rows), "CSV rows")
    elif content_type in {"text/plain", "text/markdown", "text/vtt", "application/x-subrip"}:
        text = body.decode("utf-8-sig")
        add(text, "Transcript" if content_type in {"text/vtt", "application/x-subrip"} else "Document text")
    elif content_type == "text/html":
        parser = PageText()
        parser.feed(body.decode("utf-8", errors="replace"))
        add(re.sub(r"[ \t]+", " ", "".join(parser.parts)), "Linked page")
    else:
        raise ValueError("This format has no supported text extractor. Add a transcript for video or scanned images.")
    return {"text": "\n\n".join(item["text"] for item in sections)[:MAX_TEXT], "sections": sections, "truncated": count >= MAX_TEXT or len(sections) >= MAX_SECTIONS}


def extract_text(body: bytes, content_type: str) -> str:
    return extract_document(body, content_type)["text"]

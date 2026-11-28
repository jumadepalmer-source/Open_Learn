"""Render original university lessons to editable Office files and text-based PDFs."""
import argparse
import json
from pathlib import Path
import re
import textwrap
from docx import Document
from docx.shared import Inches, Pt
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from pptx import Presentation
from pptx.util import Pt as SlidePt


def plain(value):
    return re.sub(r"\[([^]]+)\]\(([^)]+)\)", r"\1: \2", value).replace("`", "")


def pdf(path, title, content):
    lines = []
    for paragraph in (title + "\nOpenLearn original university practice\n\n" + plain(content)).splitlines():
        lines.extend(textwrap.wrap(paragraph.lstrip("# "), width=90, break_long_words=True) or [""])
    pages = [lines[index:index + 49] for index in range(0, len(lines), 49)]
    objects = [b"<< /Type /Catalog /Pages 2 0 R >>", b"", b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
    page_ids = []
    for number, page in enumerate(pages, 1):
        page_id = len(objects) + 1
        stream_id = page_id + 1
        page_ids.append(page_id)
        body = ["BT /F1 10 Tf 13 TL 45 790 Td"]
        for line in page + [f"OpenLearn | Page {number} of {len(pages)}"]:
            escaped = line.encode("cp1252", "replace").decode("cp1252").replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
            body.append(f"({escaped}) Tj T*")
        body.append("ET")
        data = "\n".join(body).encode("cp1252")
        objects.extend([
            f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents {stream_id} 0 R >>".encode(),
            f"<< /Length {len(data)} >>\nstream\n".encode() + data + b"\nendstream",
        ])
    objects[1] = f"<< /Type /Pages /Count {len(page_ids)} /Kids [{' '.join(f'{page_id} 0 R' for page_id in page_ids)}] >>".encode()
    output = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for index, obj in enumerate(objects, 1):
        offsets.append(len(output))
        output.extend(f"{index} 0 obj\n".encode() + obj + b"\nendobj\n")
    xref = len(output)
    output.extend(f"xref\n0 {len(objects)+1}\n0000000000 65535 f \n".encode())
    for offset in offsets[1:]:
        output.extend(f"{offset:010d} 00000 n \n".encode())
    output.extend(f"trailer\n<< /Size {len(objects)+1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode())
    path.write_bytes(output)


def spreadsheet(path, row):
    book = Workbook()
    data = book.active
    data.title = "Data"
    if "ridge" in row["id"]:
        data.append(["x (centred)", "y (centred)"])
        for values in [(-1, -1), (0, 1), (1, 0)]:
            data.append(values)
        models = book.create_sheet("Models")
        models.append(["Lambda", "Ridge slope", "Training SSE", "Penalized objective"])
        for index, penalty in enumerate([0, .5, 1, 2, 4], 2):
            models.append([penalty, f"=SUMPRODUCT(Data!A2:A4,Data!B2:B4)/(SUMSQ(Data!A2:A4)+A{index})",
                           f"=(Data!B2-B{index}*Data!A2)^2+(Data!B3-B{index}*Data!A3)^2+(Data!B4-B{index}*Data!A4)^2",
                           f"=C{index}+A{index}*B{index}^2"])
    else:
        data.append(["Observation", "Measurement"])
        for index, value in enumerate([8, 9, 10, 11, 12], 1):
            data.append([index, value])
        summary = book.create_sheet("Summary")
        for values in [("Statistic", "Formula / result"), ("n", "=COUNT(Data!B2:B6)"), ("Mean", "=AVERAGE(Data!B2:B6)"),
                       ("Sample variance", "=VAR.S(Data!B2:B6)"), ("Sample standard deviation", "=STDEV.S(Data!B2:B6)"),
                       ("Standard error", "=B5/SQRT(B2)"), ("t critical, 95%, df=4", 2.7764451052),
                       ("Lower confidence bound", "=B3-B7*B6"), ("Upper confidence bound", "=B3+B7*B6")]:
            summary.append(values)
    guide = book.create_sheet("Guide")
    for line in (row["title"] + "\n" + plain(row["content"])).splitlines():
        guide.append([line])
    for sheet in book:
        sheet.freeze_panes = "A2"
        for cell in sheet[1]:
            cell.font = Font(bold=True, color="FFFFFF")
            cell.fill = PatternFill("solid", fgColor="17377A")
        for column in ["A", "B", "C", "D"]:
            sheet.column_dimensions[column].width = 36
    book.save(path)
    book.close()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("manifest")
    parser.add_argument("output")
    args = parser.parse_args()
    output = Path(args.output)
    output.mkdir(parents=True, exist_ok=True)
    rows = json.loads(Path(args.manifest).read_text(encoding="utf-8"))
    for row in rows:
        path = output / Path(row["fileName"]).name
        if path.suffix == ".docx":
            document = Document()
            document.styles["Normal"].font.name = "Calibri"
            document.styles["Normal"].font.size = Pt(11)
            document.add_heading(row["title"], 0)
            document.add_paragraph(row["grade"] + " | " + row["course"])
            document.add_paragraph("OpenLearn original university notes")
            for line in plain(row["content"]).splitlines():
                if line.startswith("## "):
                    document.add_heading(line[3:], 1)
                elif line.strip():
                    document.add_paragraph(line)
            document.save(path)
        elif path.suffix == ".pdf":
            pdf(path, row["title"], row["content"])
        elif path.suffix == ".xlsx":
            spreadsheet(path, row)
        elif path.suffix == ".pptx":
            presentation = Presentation()
            for title, body in [
                ("Damped vibrations", "Bachelor's degree | Engineering mathematics\nOpenLearn original revision"),
                ("Model and units", "m*u'' + c*u' + k*u = F(t)\nEach term has force units.\nState the linear spring and damping assumptions."),
                ("Characteristic roots", "m*r^2+c*r+k=0\nCompare c^2 with 4*m*k.\nUnderdamped, critical or overdamped response."),
                ("Worked example", "m=1, c=2, k=5; F=0\nRoots: -1 +/- 2i\nu(t)=exp(-t)*(A*cos(2t)+B*sin(2t))"),
                ("Check initial conditions", "u(0)=1, u'(0)=0\nA=1 and B=0.5\nCheck -A+2*B=0."),
                ("Energy and numerical checks", "Energy derivative: -c*(u')^2\nCritical damping: c=2*sqrt(m*k)\nCompare numerical time steps with the analytic response."),
                ("Further study", "MIT OpenCourseWare: Differential Equations\nhttps://ocw.mit.edu/courses/18-03sc-differential-equations-fall-2011/")]:
                slide = presentation.slides.add_slide(presentation.slide_layouts[1])
                slide.shapes.title.text = title
                slide.placeholders[1].text = body
                for paragraph in slide.placeholders[1].text_frame.paragraphs:
                    paragraph.font.size = SlidePt(22)
            presentation.save(path)
    print(f"Prepared {len(rows)} university learning files.")


if __name__ == "__main__":
    main()

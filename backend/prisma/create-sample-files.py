"""Generate original, clearly labelled demo educational files for the seed."""
from pathlib import Path
from docx import Document
from pptx import Presentation
from pptx.util import Inches, Pt
from openpyxl import Workbook
from pypdf import PdfWriter
from PIL import Image, ImageDraw, ImageFont
import subprocess

root = Path(__file__).parent / "samples"
root.mkdir(exist_ok=True)
doc = Document(); doc.add_heading("Sample mock exam: algebra", 0)
doc.add_paragraph("Original demonstration material. Grade 10 · 30 minutes · 20 marks.")
for question in ["1. Factorise x² − 5x + 6. (5 marks)", "2. Solve x² − 7x + 12 = 0. (5 marks)", "3. State the quadratic formula and explain the discriminant. (5 marks)", "4. Verify that x = 3 is a root of x² − 7x + 12. (5 marks)"]:
    doc.add_paragraph(question)
doc.save(root / "sample-algebra-mock.docx")
slides = Presentation()
for title, body in [("Force and motion", "Original OpenLearn sample · Grade 10"), ("Newton's second law", "Force = mass × acceleration\nF = ma\n2 kg × 3 m/s² = 6 N"), ("Try the relationship", "If the acceleration stays constant, doubling the mass doubles the required force.")]:
    slide = slides.slides.add_slide(slides.slide_layouts[1]); slide.shapes.title.text = title; slide.placeholders[1].text = body
slides.save(root / "sample-force-and-motion.pptx")
book = Workbook(); sheet = book.active; sheet.title = "Force calculations"
for row in [["Mass (kg)", "Acceleration (m/s²)", "Force (N)"], [1, 3, 3], [2, 3, 6], [4, 3, 12]]:
    sheet.append(row)
book.save(root / "sample-force-calculations.xlsx"); book.close()
# A tiny, original silent MP4 has a visible transcript stored with its resource.
try:
    import imageio_ffmpeg
    image = Image.new("RGB", (960, 540), "#f4f7fc"); draw = ImageDraw.Draw(image)
    font_path = Path("C:/Windows/Fonts/arial.ttf")
    font = ImageFont.truetype(str(font_path), 42) if font_path.exists() else ImageFont.load_default(size=36)
    small = ImageFont.truetype(str(font_path), 25) if font_path.exists() else ImageFont.load_default(size=24)
    draw.rounded_rectangle((60, 55, 900, 485), radius=25, fill="white", outline="#d8e1ef", width=2)
    draw.text((100, 95), "OpenLearn · sample video", font=small, fill="#1b377a")
    draw.text((100, 175), "Force and motion", font=font, fill="#122033")
    draw.text((100, 255), "F = mass × acceleration", font=font, fill="#1b377a")
    draw.text((100, 340), "2 kg × 3 m/s² = 6 N", font=small, fill="#475569")
    draw.text((100, 410), "Original demonstration clip · 6 seconds · no audio", font=small, fill="#64748b")
    frame = root / "sample-video-frame.png"; image.save(frame)
    subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-loop", "1", "-i", str(frame), "-t", "6", "-r", "24", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(root / "sample-force-and-motion.mp4")], check=True, capture_output=True)
    frame.unlink()
except ImportError:
    pass
print("Original labelled sample document, slide, spreadsheet, and available video files generated.")

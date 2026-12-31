"""Export the Lunar Station photo pages, boards and full-bleed PDF.

Requires Playwright (with Chromium), Pillow and PyMuPDF. Photo source files
are preserved in docs/assets; all other board sources are standalone HTML.
"""
from __future__ import annotations

import html
import os
from pathlib import Path
from tempfile import TemporaryDirectory

import fitz
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SOURCE = Path(os.environ.get("LUNAR_OUTPUT_DIR", ROOT / "work/lunar-station"))
PHOTO_SOURCE = ROOT / "docs/assets/lunar-station/photo-sources"
EXHIBIT = ROOT / "apps/web/public/exhibits/arch_lunar_station"
ANALYSIS = EXHIBIT / "analysis"
PAGES = EXHIBIT / "pages"

# The old pages 10 and 12 (floor plans and sections) are intentionally omitted.
BOARDS = ["01-organization", "03-elevations", "05-axon", "06-phasing", "07-circulation",
          "08-research", "09-moon-operations", "10-interfaces", "11-sources"]
REFERENCES = [
    "https://commons.wikimedia.org/wiki/File:Reveley_Plan_of_Houses_of_Inspection_c._1791.png",
    "https://commons.wikimedia.org/wiki/File:Eastern_State_Penitentiary_Floor_Plan_1836.png",
    "https://pure.tudelft.nl/ws/files/74381243/buildings_10_00117.pdf",
    "https://www.nasa.gov/moonbase-systems/",
    "https://www.nasa.gov/moonbase/pressurized-rover/",
]

# The original Unreal captures contain a red editor diagnostic in a few cases.
# Framing those images slightly lower removes the diagnostic without modifying
# the original image. All nine montage entries have their own caption.
SINGLES = [
    ("01-greenhouse", "greenhouse.webp", "Ecology sector · Greenhouse", False),
    ("02-inner-facade", "inner-facade.webp", "Glass facade facing the inner ring", True),
    ("03-inner-ring", "inner-ring.webp", "Inner ring structure", True),
    ("04-ring-structure", "ring-structure.webp", "Ring structures", False),
]
GRID = [
    (PHOTO_SOURCE / "lunar-base-architecture.webp", "Lunar base architecture", False),
    (PHOTO_SOURCE / "core.webp", "Central core", True),
    (PHOTO_SOURCE / "control-room.webp", "Control room", False),
    (PHOTO_SOURCE / "connector-eco-residence.webp", "Ecology / residence connector", True),
    (EXHIBIT / "img/04-residence-ecology-link.webp", "Residence / ecology link", False),
    (EXHIBIT / "img/06-command-tower.webp", "Command tower", False),
    (PHOTO_SOURCE / "hibernation-cabins.webp", "Hibernation cabins", True),
    (PHOTO_SOURCE / "medical-room.webp", "Medical room · Wake-up area", True),
    (EXHIBIT / "img/08-central-void.webp", "Central ring void", False),
]


def photo_html(items: list[tuple[Path, str, bool]], grid: bool = False) -> str:
    tiles = "".join(
        f'<div class="tile"><img class="{"lower" if lower else ""}" '
        f'src="{html.escape(path.resolve().as_uri(), quote=True)}" alt="">'
        f'<span class="caption">{html.escape(caption)}</span></div>'
        for path, caption, lower in items
    )
    return ("<!doctype html><html lang='en'><head><meta charset='utf-8'><style>"
            "*{box-sizing:border-box}html,body{margin:0;width:1920px;height:1080px;background:#111}"
            ".page{width:1920px;height:1080px;overflow:hidden;display:grid}"
            ".page.grid{grid-template-columns:repeat(3,640px);grid-template-rows:repeat(3,360px)}"
            ".tile{position:relative;overflow:hidden;min-width:0;min-height:0}"
            ".tile img{position:absolute;width:100%;height:100%;object-fit:cover;inset:0}"
            ".tile img.lower{width:114%;height:114%;left:-7%;top:auto;bottom:0}"
            ".caption{position:absolute;left:22px;bottom:20px;color:white;"
            "font:500 25px/1.2 'Helvetica Neue',Helvetica,Arial,sans-serif;"
            "padding:8px 12px;background:rgba(12,15,14,.72)}"
            ".grid .caption{left:13px;bottom:12px;font-size:22px;padding:6px 9px}"
            "</style></head><body><main class='page " + ("grid" if grid else "") + "'>" + tiles + "</main></body></html>")


def main() -> None:
    if any(not (SOURCE / f"{slug}.html").is_file() for slug in BOARDS):
        raise FileNotFoundError("Generate all boards first with python scripts/lunar-station-diagrams.py")
    for directory in (ANALYSIS, PAGES):
        directory.mkdir(parents=True, exist_ok=True)
    photos = [(slug, [(PHOTO_SOURCE / filename, caption, lower)], False)
              for slug, filename, caption, lower in SINGLES]
    photos.append(("05-spaces-grid", GRID, True))
    for _, entries, _ in photos:
        for path, _, _ in entries:
            if not path.is_file():
                raise FileNotFoundError(path)

    pdf = fitz.open()
    try:
        with TemporaryDirectory(prefix="lunar-station-export-") as temp, sync_playwright() as playwright:
            temp_path = Path(temp)
            browser = playwright.chromium.launch()
            try:
                page = browser.new_page(viewport={"width": 1920, "height": 1080}, device_scale_factor=1.5)
                page.emulate_media(media="screen")
                for slug, entries, grid in photos:
                    document = temp_path / f"{slug}.html"
                    document.write_text(photo_html(entries, grid), encoding="utf-8")
                    page.goto(document.as_uri(), wait_until="load")
                    page.evaluate("Promise.all(Array.from(document.images, image => image.decode()))")
                    png = temp_path / f"{slug}.png"
                    page.locator(".page").screenshot(path=png)
                    with Image.open(png) as rendered:
                        if rendered.size != (2880, 1620):
                            raise RuntimeError(f"Unexpected size for {slug}: {rendered.size}")
                        rendered.convert("RGB").save(PAGES / f"{slug}.webp", format="WEBP", quality=94, method=6)
                        # Embed photo pages as high-quality JPEGs: Chrome's PDF
                        # exporter otherwise expands WebP inputs into very large
                        # lossless streams. Analysis pages remain vector PDFs.
                        jpg = temp_path / f"{slug}.jpg"
                        rendered.convert("RGB").save(jpg, format="JPEG", quality=95, subsampling=0)
                    pdf_page = pdf.new_page(width=1440, height=810)
                    pdf_page.insert_image(pdf_page.rect, filename=jpg, keep_proportion=False)
                    print(slug, flush=True)

                for slug in BOARDS:
                    board = SOURCE / f"{slug}.html"
                    page.goto(board.resolve().as_uri() + "?motion=static", wait_until="networkidle")
                    page.evaluate("document.fonts.ready")
                    svg = page.locator("svg").first
                    svg.evaluate("el => { el.style.width = '1920px'; el.style.height = '1080px'; }")
                    png = temp_path / f"{slug}.png"
                    svg.screenshot(path=png, omit_background=True)
                    with Image.open(png) as rendered:
                        if rendered.size != (2880, 1620):
                            raise RuntimeError(f"Unexpected size for {board.name}: {rendered.size}")
                        rendered.convert("RGB").save(ANALYSIS / f"{slug}.webp", format="WEBP", quality=92, method=6)
                    board_pdf = temp_path / f"{slug}.pdf"
                    page.pdf(path=board_pdf, width="1920px", height="1080px", print_background=True,
                             margin={"top": "0", "right": "0", "bottom": "0", "left": "0"})
                    with fitz.open(board_pdf) as rendered:
                        if len(rendered) != 1:
                            raise RuntimeError(f"Unexpected PDF page count for {board.name}")
                        pdf.insert_pdf(rendered)
                    print(slug, flush=True)
            finally:
                browser.close()

        source_page = pdf[-1]
        x_scale, y_scale = source_page.rect.width / 1920, source_page.rect.height / 1080
        for i, url in enumerate(REFERENCES):
            top = 209 + 155 * i
            source_page.insert_link({"kind": fitz.LINK_URI,
                                     "from": fitz.Rect(105*x_scale, top*y_scale,
                                                       1810*x_scale, (top+145)*y_scale),
                                     "uri": url})
        pdf.set_metadata({"title": "Lunar Station Analysis", "author": "LizzardKevin SPACE"})
        pdf.save(SOURCE / "lunar_station_analysis.pdf", garbage=4, deflate=True)
    finally:
        pdf.close()


if __name__ == "__main__":
    main()

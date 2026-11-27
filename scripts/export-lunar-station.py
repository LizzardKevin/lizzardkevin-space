"""Export the Lunar Station boards and their companion full-bleed PDF.

Requires Playwright (with Chromium), Pillow and PyMuPDF. The HTML sources are
standalone, so no running web server or remote resources are needed.
"""

from __future__ import annotations

from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory

import fitz
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "docs/design/lunar-station"
EXHIBIT = ROOT / "apps/web/public/exhibits/arch_lunar_station"
ANALYSIS = EXHIBIT / "analysis"
REFERENCES = [
    "https://www.ucl.ac.uk/laws/research/research-projects/bentham-project/about-jeremy-bentham/panopticon",
    "https://easternstate.org/about/history-of-eastern-state-penitentiary",
    "https://www.nasa.gov/moonbase-systems/",
    "https://www.nasa.gov/moonbase/pressurized-rover/",
]


def main() -> None:
    boards = sorted(SOURCE.glob("[0-9][0-9]-*.html"))
    photos = sorted((EXHIBIT / "img").glob("[0-9][0-9]-*.webp"))
    if len(boards) != 11 or len(photos) != 8:
        raise RuntimeError(f"Expected 11 diagrams and 8 views, found {len(boards)} and {len(photos)}")

    ANALYSIS.mkdir(parents=True, exist_ok=True)
    pdf = fitz.open()
    try:
        # The original Unreal captures stay first in the same order as the gallery.
        for photo in photos:
            with Image.open(photo) as image, BytesIO() as encoded:
                image.convert("RGB").save(encoded, format="JPEG", quality=95, subsampling=0)
                page = pdf.new_page(width=1440, height=810)
                page.insert_image(page.rect, stream=encoded.getvalue(), keep_proportion=False)

        with TemporaryDirectory(prefix="lunar-station-export-") as temp, sync_playwright() as playwright:
            browser = playwright.chromium.launch()
            try:
                page = browser.new_page(viewport={"width": 1920, "height": 1080}, device_scale_factor=1.5)
                page.emulate_media(media="screen")
                for board in boards:
                    page.goto(board.resolve().as_uri() + "?motion=static", wait_until="networkidle")
                    page.evaluate("document.fonts.ready")
                    svg = page.locator("svg").first
                    svg.evaluate("el => { el.style.width = '1920px'; el.style.height = '1080px'; }")
                    png = Path(temp) / f"{board.stem}.png"
                    svg.screenshot(path=png, omit_background=True)
                    with Image.open(png) as image:
                        if image.size != (2880, 1620):
                            raise RuntimeError(f"Unexpected size for {board.name}: {image.size}")
                        image.convert("RGB").save(ANALYSIS / f"{board.stem}.webp", format="WEBP", quality=92, method=6)

                    # Chrome retains the SVG paths and type as vector PDF content.
                    board_pdf = Path(temp) / f"{board.stem}.pdf"
                    page.pdf(path=board_pdf, width="1920px", height="1080px", print_background=True,
                             margin={"top": "0", "right": "0", "bottom": "0", "left": "0"})
                    with fitz.open(board_pdf) as rendered:
                        if len(rendered) != 1:
                            raise RuntimeError(f"Unexpected PDF page count for {board.name}")
                        pdf.insert_pdf(rendered)
                    print(board.stem, flush=True)
            finally:
                browser.close()

        # Preserve direct reference links on the PDF source page.
        source_page = pdf[-1]
        x_scale, y_scale = source_page.rect.width / 1920, source_page.rect.height / 1080
        for i, url in enumerate(REFERENCES):
            top = 239 + 175 * i
            source_page.insert_link({"kind": fitz.LINK_URI,
                                     "from": fitz.Rect(105*x_scale, top*y_scale,
                                                       1810*x_scale, (top+135)*y_scale),
                                     "uri": url})
        pdf.set_metadata({"title": "Lunar Station Analysis", "author": "LizzardKevin SPACE"})
        pdf.save(EXHIBIT / "lunar_station_analysis.pdf", garbage=4, deflate=True)
    finally:
        pdf.close()


if __name__ == "__main__":
    main()

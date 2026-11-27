"""Render the diagram axonometrics from the exhibit's existing focus GLB.

Run the web app's Vite server first; use --url if it is not on port 5197.
Requires Playwright, Chromium and Pillow. Temporary files are created only
when those names are free and are removed when the render exits.
"""

from __future__ import annotations

import argparse
from io import BytesIO
from pathlib import Path
import sys

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "apps/web"
OUTPUT = ROOT / "docs/assets/lunar-station"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:5197")
    parser.add_argument("--browser", help="optional path to a Chromium-compatible browser")
    args = parser.parse_args()
    script = WEB / ".lunar-diagram-render.js"
    document = WEB / ".lunar-diagram-render.html"
    if script.exists() or document.exists():
        raise RuntimeError("Temporary renderer paths are already in use; preserve them and choose another worktree.")

    created = []
    try:
        with script.open("x", encoding="utf-8") as output:
            created.append(script)
            output.write((ROOT / "scripts/lunar-station-model-render.js").read_text(encoding="utf-8"))
        with document.open("x", encoding="utf-8") as output:
            created.append(document)
            output.write('<!doctype html><meta charset="utf-8">'
                         '<style>html,body{margin:0;background:transparent;overflow:hidden}'
                         'canvas{display:block}</style>'
                         '<script type="module" src="/.lunar-diagram-render.js"></script>')
        with sync_playwright() as playwright:
            options = {"executable_path": args.browser} if args.browser else {}
            if sys.platform == "win32":
                options["args"] = ["--use-angle=d3d11"]
            browser = playwright.chromium.launch(**options)
            try:
                page = browser.new_page(viewport={"width": 1800, "height": 1300}, device_scale_factor=1)
                for mode in ("full", "core", "life", "ghost"):
                    page.goto(f"{args.url.rstrip('/')}/.lunar-diagram-render.html?mode={mode}",
                              wait_until="domcontentloaded")
                    page.wait_for_function("window.__LUNAR_READY__ === true", timeout=60000)
                    with Image.open(BytesIO(page.screenshot(omit_background=True))) as captured:
                        captured.crop((280, 215, 1530, 1030)).save(OUTPUT / f"axon-{mode}.png")
                    print(mode, flush=True)
            finally:
                browser.close()
    finally:
        for temporary_file in created:
            temporary_file.unlink(missing_ok=True)


if __name__ == "__main__":
    main()

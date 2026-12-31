"""Extract the shaped title for Three. Requires fonttools 4.63, Brotli 1.2 and uharfbuzz 0.57."""
import hashlib
import io
import json
from pathlib import Path

import uharfbuzz as hb
from fontTools.pens.basePen import BasePen
from fontTools.ttLib import TTFont


ROOT = Path(__file__).resolve().parents[1] / "apps/web"
SOURCE = ROOT / "public/fonts/space-ink/SPACE-Ink.woff2"
OUTPUT = ROOT / "src/lobby/spaceInkTitle.generated.json"


class Outline(BasePen):
    """Keep exact quadratic Béziers. A segment stores either an endpoint or a control and endpoint."""
    def __init__(self, glyphs):
        super().__init__(glyphs)
        self.loops = []

    def _moveTo(self, p):
        self.loops.append([p])

    def _lineTo(self, p):
        self.loops[-1].append(p)

    def _qCurveToOne(self, control, end):
        self.loops[-1].append((*control, *end))


def generate():
    font = TTFont(SOURCE, recalcTimestamp=False, recalcBBoxes=False)
    assert font["name"].getDebugName(1) == "SPACE Ink" and font["OS/2"].usWeightClass == 400
    glyphs = font.getGlyphSet()
    font.flavor = None
    stream = io.BytesIO()
    font.save(stream)
    shaper = hb.Font(hb.Face(stream.getvalue()))
    rows, outlines = {}, {}
    for text in ["LizzardKevin", "SPACE"]:
        run = hb.Buffer()
        run.add_str(text)
        run.guess_segment_properties()
        hb.shape(shaper, run, {"kern": True, "calt": True})
        x = 0
        rows[text] = []
        for info, pos in zip(run.glyph_infos, run.glyph_positions):
            name = font.getGlyphName(info.codepoint)
            key = text[info.cluster]
            if name != font.getBestCmap()[ord(key)]:
                key += ".alt"
            pen = Outline(glyphs)
            glyphs[name].draw(pen)
            outlines[key] = pen.loops
            rows[text].append({"key": key, "x": x + pos.x_offset, "y": pos.y_offset})
            x += pos.x_advance
    data = {
        "source": f"SPACE Ink {font['name'].getDebugName(5)} · /fonts/space-ink/OFL.txt",
        "sha256": hashlib.sha256(SOURCE.read_bytes()).hexdigest(),
        "units": font["head"].unitsPerEm, "cap": font["OS/2"].sCapHeight,
        "rows": rows, "outlines": outlines,
    }
    OUTPUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n",
                      encoding="utf-8", newline="\n")


if __name__ == "__main__":
    generate()

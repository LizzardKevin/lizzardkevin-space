"""Regenerate the phone's first-screen face with fontTools 4.63 and Brotli 1.2.

Run python apps/web/tools/subset-mobile-ink.py after updating the official
SPACE Ink file or catalogue. --check compares against the tracked subset.
"""
from pathlib import Path
from io import BytesIO
import sys
import json
from fontTools import subset
from fontTools.ttLib import TTFont

web = Path(__file__).resolve().parents[1]
source = web / "public/fonts/space-ink/SPACE-Ink.woff2"
target = web / "src/mobile/entry-ink.woff2"
text = (web / "src/generated/exhibitLabels.generated.ts").read_text(encoding="utf-8")
text += (web / "src/mobile/studioCatalogue.ts").read_text(encoding="utf-8")
text += "中关于我作品个人简介开发日志播放收起返回声音陀螺仪·，。！：－（）「」"
# Include the physical desk inscriptions and standee lines. The full face
# remains available for custom text supplied by the visitor.
studio = web / "studio"
text += json.dumps(json.loads((studio / "assembly.json").read_text(encoding="utf-8"))["voices"], ensure_ascii=False)
for src in ["Web/id-badge.mjs", "Web/id-sticker.mjs", "Web/station.mjs", "Web/standee.mjs", "Loose/knight.mjs",
            "Controls/Glass/Source/music-label.mjs", "Archive/objects.mjs"]:
    text += (studio / src).read_text(encoding="utf-8")
font = TTFont(source, recalcTimestamp=False)
options = subset.Options()
options.layout_features = ["*"]  # preserve calt and kerning, including unencoded forms
options.name_IDs = ["*"]
options.name_languages = ["*"]
sub = subset.Subsetter(options=options)
sub.populate(unicodes=set(map(ord, text)) | set(range(32, 127)))
sub.subset(font)
data = BytesIO()
font.save(data)
if "--check" in sys.argv:
    if data.getvalue() != target.read_bytes():
        raise SystemExit("Regenerate entry-ink.woff2 with apps/web/tools/subset-mobile-ink.py")
else:
    target.write_bytes(data.getvalue())
print(f"{len(font.getGlyphOrder())} glyphs, {data.tell()} bytes")

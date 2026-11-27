#!/usr/bin/env python3
"""Full-bleed architectural boards based on the exported Lunar Station model.

Plan and section paths are exact triangle-plane intersections. The axonometric
line images are rendered from the focus GLB; phasing and interface assemblies
are explanatory interpretations of the same model, rather than construction
documents. Outputs are editable, self-contained HTML/SVG files.
"""
from __future__ import annotations

import base64
import html
import math
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "docs/assets/lunar-station"
OUT = ROOT / "docs/design/lunar-station"
OUT.mkdir(parents=True, exist_ok=True)
MESH = np.load(DATA / "geometry-slices.npz")

PAPER = "#ffffff"
INK = "#202423"
TEXT = "#4b5451"
SOFT = "#8b9691"
RULE = "#d7dedb"
LIGHT = "#edf0ee"
ACCENT = "#667d72"
SANS = "'Segoe UI', 'Microsoft YaHei', sans-serif"
MONO = "'Consolas', 'Microsoft YaHei', monospace"
SECTORS = {
    "RSD": ("居住", "RESIDENCE", "#718896", 0, 90),
    "MFT": ("制造", "MANUFACTURE", "#a47c70", 90, 180),
    "SCN": ("科研", "SCIENCE", "#a49470", 180, 270),
    "ECO": ("生态", "ECOLOGY", "#7c907c", 270, 360),
}


def text(x, y, content, size=24, fill=INK, weight=400, family=SANS, anchor="start", spacing=None):
    letter = f' letter-spacing="{spacing}"' if spacing is not None else ""
    return (f'<text x="{x:.1f}" y="{y:.1f}" fill="{fill}" font-family="{family}" '
            f'font-size="{size}" font-weight="{weight}" text-anchor="{anchor}"{letter}>'
            f'{html.escape(str(content))}</text>')


def paragraph(x, y, lines, size=22, fill=TEXT, leading=34):
    return "".join(text(x, y + i * leading, line, size, fill) for i, line in enumerate(lines))


def path(points, close=False):
    if not points:
        return ""
    return "M " + " L ".join(f"{x:.1f},{y:.1f}" for x, y in points) + (" Z" if close else "")


def line(x1, y1, x2, y2, color=RULE, width=1, extra=""):
    return f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" stroke="{color}" stroke-width="{width}" {extra}/>'


def header(title, subtitle):
    return text(96, 105, title, 48, INK, 600) + text(98, 150, subtitle, 21, TEXT)


def image(name, x, y, width, height):
    encoded = base64.b64encode((DATA / name).read_bytes()).decode("ascii")
    return (f'<image href="data:image/png;base64,{encoded}" x="{x}" y="{y}" '
            f'width="{width}" height="{height}" preserveAspectRatio="xMidYMid meet"/>')


def line_paths(arr, transform):
    return " ".join(path([transform(*seg[0]), transform(*seg[1])]) for seg in arr)


def arc(cx, cy, radius, a0, a1, color, width=5, opacity=.8):
    points = [(cx + radius * math.cos(math.radians(a)), cy - radius * math.sin(math.radians(a)))
              for a in np.linspace(a0, a1, 42)]
    return (f'<path d="{path(points)}" fill="none" stroke="{color}" '
            f'stroke-opacity="{opacity}" stroke-width="{width}"/>')


def plan(key, cx, cy, radius, sector_marks=False, cut_lines=False):
    scale = radius / 112
    def project(x, y):
        return cx + (x + 30) * scale, cy - (y + 30) * scale
    seg = MESH[key].reshape(-1, 2, 2)
    cats = MESH[key + "_cat"]
    out = []
    if cut_lines:
        for sign in (1, -1):
            start = project(-111, -30 + sign * -81)
            end = project(51, -30 + sign * 81)
            out.append(f'<path d="{path([start, end])}" fill="none" stroke="{SOFT}" stroke-width="1.15" stroke-dasharray="9 9"/>')
    for cat, color, width, opacity in [(0, INK, 1.3, .78), (1, "#9da7a3", 1.0, .7), (2, "#626d69", .9, .68)]:
        out.append(f'<path d="{line_paths(seg[cats == cat], project)}" fill="none" stroke="{color}" stroke-width="{width}" stroke-opacity="{opacity}"/>')
    if sector_marks:
        for _, (_, _, color, a0, a1) in SECTORS.items():
            out.append(arc(cx, cy, radius * .83, a0 + 3, a1 - 3, color, 5, .75))
    return "".join(out)


def floor_intervals(key, level):
    segments = MESH[key].reshape(-1, 2, 2)
    mask = ((np.abs(segments[:, 0, 1] - segments[:, 1, 1]) < .06)
            & (np.abs(segments[:, :, 1].mean(axis=1) - level) < .2))
    intervals = np.sort(segments[mask, :, 0], axis=1)
    intervals = intervals[np.argsort(intervals[:, 0])]
    merged = []
    for lo, hi in intervals:
        if not merged or lo > merged[-1][1] + .35:
            merged.append([float(lo), float(hi)])
        else:
            merged[-1][1] = max(merged[-1][1], float(hi))
    return [(a, b) for a, b in merged if b - a > .6]


def section(key, base_y, center=960, scale=6.4, dimensions=True, left_code=None, right_code=None):
    def project(x, z):
        return center + x * scale, base_y - z * scale
    out = []
    for level in (1.5, 6.5, 11.5, 16.5):
        x0, y = project(-100, level)
        x1, _ = project(100, level)
        out.append(line(x0, y, x1, y, LIGHT, 1, 'stroke-dasharray="6 8"'))
    segments = MESH[key].reshape(-1, 2, 2)
    cats = MESH[key + "_cat"]
    for cat, color, width, opacity in [(0, INK, 1.8, .9), (1, "#99a39f", 1.15, .8), (2, "#555f5b", 1.3, .8)]:
        out.append(f'<path d="{line_paths(segments[cats == cat], project)}" fill="none" stroke="{color}" stroke-width="{width}" stroke-opacity="{opacity}"/>')
    for level in (1.5, 6.5, 11.5, 16.5):
        for lo, hi in floor_intervals(key, level):
            xlo, yy = project(lo, level)
            xhi, _ = project(hi, level)
            out.append(f'<rect x="{xlo:.1f}" y="{yy-3.2:.1f}" width="{max(1,xhi-xlo):.1f}" height="6.4" fill="{INK}"/>')
            code = left_code if (lo + hi) < 0 else right_code
            if code:
                out.append(line(xlo, yy-4, xhi, yy-4, SECTORS[code][2], 2.2))
        if dimensions:
            _, y = project(0, level)
            out.append(text(center + 105*scale, y + 6, f"+{level:g} m", 18, TEXT, 400, MONO))
    return "".join(out)


def sector_label(x, y, code, detail=""):
    zh, en, color, _, _ = SECTORS[code]
    return (f'<circle cx="{x}" cy="{y-7}" r="5" fill="{color}"/>'
            + text(x+19, y, zh, 25, INK, 600)
            + text(x+91, y, en, 15, TEXT, 500, MONO, spacing=".03em")
            + (text(x+19, y+30, detail, 19, TEXT) if detail else ""))


def callout(x, y, title, detail, points, anchor="start"):
    out = [f'<path d="{path(points)}" fill="none" stroke="{SOFT}" stroke-width="1.3"/>']
    px, py = points[-1]
    out.append(f'<circle cx="{px}" cy="{py}" r="3.5" fill="{INK}"/>')
    out.append(text(x, y, title, 26, INK, 600, SANS, anchor))
    for i, row in enumerate(detail):
        out.append(text(x, y + 32 + i*29, row, 19, TEXT, 400, SANS, anchor))
    return "".join(out)


def board_organization():
    out = [header("四个区域，共享一个中枢", "空间组织  /  A shared core for life and work")]
    out.append(text(102, 278, "中央与环形主体", 28, INK, 600))
    out.append(paragraph(102, 324, ["入口与垂直交通汇聚于中央；", "四个功能区沿环形主体分布。"], 21, TEXT, 35))
    for y, code, detail in [(493, "RSD", "日常生活与休憩"), (600, "ECO", "植物与生态空间"),
                            (707, "SCN", "观测与研究"), (814, "MFT", "制造与维护")]:
        out.append(sector_label(106, y, code, detail))
    out.append(plan("plan1", 1265, 610, 455, sector_marks=True, cut_lines=True))
    out.append(text(112, 970, "+X  →     +Y  ↑", 16, TEXT, 400, MONO))
    return "".join(out)


def board_floors():
    out = [header("四层平面", "同一尺度下的环形空间与楼层连接  /  Floor plans")]
    for i, cx in enumerate((260, 725, 1190, 1655)):
        out.append(plan(f"plan{i}", cx, 540, 212, sector_marks=True))
        out.append(line(cx-175, 813, cx+175, 813, RULE, 1))
        out.append(text(cx-170, 860, f"楼面  +{1.5+i*5:.1f} m", 24, INK, 600))
        out.append(text(cx-170, 896, f"CUT  +{3+i*5:.1f} m", 17, TEXT, 400, MONO))
    return "".join(out)


def board_elevations():
    out = [header("建筑立面", "两个正交方向的空间轮廓  /  Orthographic elevations")]
    for name, y, zh, en in [("elevation-y-mono.png", 185, "沿 +Y 观察", "VIEW ALONG +Y"), ("elevation-x-mono.png", 595, "沿 +X 观察", "VIEW ALONG +X")]:
        out.append(text(115, y+69, zh, 25, INK, 600))
        out.append(text(115, y+102, en, 15, TEXT, 400, MONO))
        out.append(image(name, 340, y-8, 1450, 410))
    out.append(line(100, 575, 1820, 575, LIGHT, 1))
    return "".join(out)


def board_sections():
    out = [header("剖面中的楼层与功能", "沿对角线剖开四个区域  /  Sections through the sectors")]
    out.append(sector_label(170, 238, "SCN"))
    out.append(sector_label(1395, 238, "RSD"))
    out.append(section("diagonal_a", 514, left_code="SCN", right_code="RSD"))
    out.append(line(105, 566, 1815, 566, LIGHT, 1))
    out.append(sector_label(170, 665, "MFT"))
    out.append(sector_label(1395, 665, "ECO"))
    out.append(section("diagonal_b", 941, left_code="MFT", right_code="ECO"))
    return "".join(out)


def board_axon():
    out = [header("由中枢生长的空间站", "建筑轴测  /  Core, sectors and shared circulation")]
    out.append(image("axon-full.png", 340, 220, 1130, 737))
    out.append(callout(100, 310, "中央环形中庭", ["围合的共享空间", "组织各区域之间的联系"], [(285, 320), (420, 320), (865, 535)]))
    out.append(callout(100, 683, "入口与垂直交通", ["月球车停靠在底层；", "电梯连接各层与指挥塔"], [(285, 694), (440, 694), (908, 642)]))
    out.append(callout(1515, 310, "指挥塔", ["最高处的环向视野", "用于观察与协调"], [(1495, 320), (1405, 320), (1030, 410)]))
    out.append(callout(1515, 690, "外部连接", ["管道通向运载火箭", "发射基地"], [(1495, 699), (1430, 699), (1370, 854)]))
    for i, code in enumerate(("RSD", "ECO", "SCN", "MFT")):
        zh, en, color, _, _ = SECTORS[code]
        x = 1518 + (i % 2)*154
        y = 500 + (i // 2)*58
        out.append(f'<circle cx="{x}" cy="{y-6}" r="4.5" fill="{color}"/>')
        out.append(text(x+15, y, zh, 21, INK, 600))
        out.append(text(x+15, y+20, en, 12, TEXT, 400, MONO))
    return "".join(out)


def board_phasing():
    out = [header("分期建设，持续生长", "由共享骨架逐步接入功能模块  /  Phased construction")]
    configs = [
        (55, "core", "中枢先行", "入口、交通骨架与连接节点", "为基础设施与后续接入预留空间。"),
        (690, "life", "形成生活单元", "居住和生态区域接入中枢", "配合生命保障组织日常使用。"),
        (1325, "full", "扩展工作能力", "科研与制造区域继续接入", "共享交通、能源和维护系统。"),
    ]
    for i, (x, mode, title, line1, line2) in enumerate(configs):
        out.append(image(f"axon-{mode}.png", x, 270, 540, 352))
        out.append(line(x+15, 685, x+525, 685, RULE, 1))
        out.append(text(x+15, 741, title, 29, INK, 600))
        out.append(text(x+15, 784, line1, 21, TEXT))
        out.append(text(x+15, 818, line2, 21, TEXT))
        if i < 2:
            out.append(f'<path d="M {x+558},478 h 35" fill="none" stroke="{SOFT}" stroke-width="1.4" marker-end="url(#arrow)"/>')
    return "".join(out)


def board_circulation():
    out = [header("从月面到指挥塔", "到达、换乘与纵向联系  /  Arrival and circulation")]
    out.append(f'<g opacity=".63">{image("axon-ghost.png", 65, 245, 1040, 678)}</g>')
    out.append(f'<path d="M 986,850 L 790,750 L 630,700 L 630,392" fill="none" stroke="{ACCENT}" stroke-width="3.5" stroke-linejoin="round" marker-end="url(#arrow-accent)"/>')
    for x, y in [(986,850), (790,750), (630,700), (630,392)]:
        out.append(f'<circle cx="{x}" cy="{y}" r="6" fill="{ACCENT}" stroke="white" stroke-width="2"/>')
    out.append(line(1280, 310, 1280, 875, RULE, 2))
    items = [
        (330, "指挥塔", "环向观察与调度"),
        (493, "垂直电梯", "连接各层与环形主体"),
        (656, "入口层", "月球车停靠与舱内外转换"),
        (819, "外部管道", "通往运载火箭发射基地"),
    ]
    for y, title, desc in items:
        out.append(f'<circle cx="1280" cy="{y-9}" r="7" fill="{ACCENT}"/>')
        out.append(text(1310, y, title, 27, INK, 600))
        out.append(text(1310, y+36, desc, 20, TEXT))
    return "".join(out)


def board_research():
    out = [header("从集中观察到共享中枢", "历史先例与空间组织  /  Observation and circulation")]
    centers, cy = (365, 960, 1555), 510
    x = centers[0]
    out.append(f'<circle cx="{x}" cy="{cy}" r="194" fill="none" stroke="{INK}" stroke-width="2.5"/>')
    out.append(f'<circle cx="{x}" cy="{cy}" r="139" fill="none" stroke="{INK}" stroke-width="1.8"/>')
    for a in np.linspace(0, math.tau, 24, endpoint=False):
        out.append(line(x+139*math.cos(a), cy+139*math.sin(a), x+194*math.cos(a), cy+194*math.sin(a), INK, 1.2))
        if int(round(a*24/math.tau)) % 3 == 0:
            out.append(line(x+34*math.cos(a), cy+34*math.sin(a), x+136*math.cos(a), cy+136*math.sin(a), RULE, 1))
    out.append(f'<circle cx="{x}" cy="{cy}" r="37" fill="#edf1ee" stroke="{ACCENT}" stroke-width="2"/>')
    x = centers[1]
    for a in np.linspace(0, math.tau, 7, endpoint=False):
        dx, dy = math.cos(a), math.sin(a); px, py = -dy, dx
        points = [(x+dx*r+px*w,cy+dy*r+py*w) for r,w in [(45,-23),(195,-23),(195,23),(45,23)]]
        out.append(f'<path d="{path(points, True)}" fill="#f6f7f6" stroke="{INK}" stroke-width="2"/>')
        for r in (76, 112, 148, 184):
            out.append(line(x+dx*r-px*23, cy+dy*r-py*23, x+dx*r+px*23, cy+dy*r+py*23, RULE, 1))
    out.append(f'<circle cx="{x}" cy="{cy}" r="44" fill="#edf1ee" stroke="{ACCENT}" stroke-width="2"/>')
    out.append(plan("plan1", centers[2], cy, 242, sector_marks=True))
    labels = [
        ("Bentham · Panopticon", "圆环、外围单元与中心观察", "UCL BENTHAM PROJECT"),
        ("Eastern State", "七翼围绕中心节点展开", "EASTERN STATE PENITENTIARY"),
        ("Lunar Station", "环形联系与四区协作", "ARRIVAL · CIRCULATION · OBSERVATION"),
    ]
    for x, (title, desc, source) in zip(centers, labels):
        out.append(line(x-225, 780, x+225, 780, RULE, 1))
        out.append(text(x-225, 830, title, 26, INK, 600))
        out.append(text(x-225, 870, desc, 20, TEXT))
        out.append(text(x-225, 913, source, 14, TEXT, 400, MONO))
    return "".join(out)


def board_moon():
    out = [header("月面环境中的空间策略", "空间形态、交通与长期使用  /  Lunar operations")]
    out.append(image("axon-full.png", 70, 250, 1050, 685))
    items = [
        ("受控到达", ["月球车与外部管道汇入入口层；", "规划气闸与除尘缓冲。"]),
        ("共享骨架", ["电梯连接入口、环廊与指挥塔；", "各功能区接入共同交通。"]),
        ("环境与维护", ["气密、遮蔽、热控与生命保障", "共同支持月面长期使用。"]),
    ]
    for i, (title, lines) in enumerate(items):
        y = 315 + i*205
        out.append(line(1180, y-34, 1800, y-34, RULE, 1))
        out.append(text(1180, y+12, title, 29, INK, 600))
        out.append(paragraph(1180, y+57, lines, 21, TEXT, 34))
    return "".join(out)


def iso(x, y, z, ox, oy, scale):
    return ox + (x-y)*scale, oy + (x+y)*scale*.5 - z*scale


def wedge(a0, a1, inner, outer, z, ox, oy, scale):
    angles = np.linspace(math.radians(a0), math.radians(a1), 40)
    p1 = [iso(outer*math.cos(a), outer*math.sin(a), z, ox, oy, scale) for a in angles]
    p2 = [iso(inner*math.cos(a), inner*math.sin(a), z, ox, oy, scale) for a in angles[::-1]]
    return p1+p2


def board_interfaces():
    out = [header("一个接口，多次扩展", "结构、密封与设备连接  /  Modular interface")]
    out.append(f'<g opacity=".72">{image("axon-ghost.png", 65, 235, 760, 496)}</g>')
    out.append(text(100, 786, "共享中枢", 28, INK, 600))
    out.append(paragraph(100, 826, ["中央交通与共同设施", "为各区域提供连接基础。"], 21, TEXT))
    # A core, a sealed service connection and a curved sector are separated
    # along one axis; the outlines retain the architectural vocabulary.
    out.append(f'<path d="M 842,402 V 604 C 842,623 976,623 976,604 V 402" fill="#f6f7f6" stroke="{INK}" stroke-width="1.8"/>')
    out.append(f'<ellipse cx="909" cy="402" rx="67" ry="24" fill="white" stroke="{INK}" stroke-width="1.8"/>')
    out.append(f'<path d="M 842,477 C 842,497 976,497 976,477 M 842,548 C 842,568 976,568 976,548" fill="none" stroke="{RULE}" stroke-width="1.3"/>')
    out.append(f'<path d="M 925,505 v 73 l 37,5 v -72 z" fill="white" stroke="{INK}" stroke-width="1.4"/>')
    # Paired, vertical flanges show a connector that can actually join levels;
    # the offset and service lines distinguish the interface from a floor plate.
    out.append(f'<path d="M 1060,454 L 1124,422 L 1124,572 L 1060,604 Z" fill="white" stroke="{INK}" stroke-width="1.7"/>')
    out.append(f'<path d="M 1105,472 L 1169,440 L 1169,590 L 1105,622 Z" fill="white" fill-opacity=".72" stroke="{ACCENT}" stroke-width="2"/>')
    out.append(f'<path d="M 1074,463 L 1110,445 L 1110,559 L 1074,577 Z M 1119,481 L 1155,463 L 1155,577 L 1119,595 Z" fill="none" stroke="{SOFT}" stroke-width="1.2"/>')
    for x1,y1,x2,y2 in [(1060,454,1105,472),(1124,422,1169,440),(1124,572,1169,590),(1060,604,1105,622)]:
        out.append(line(x1,y1,x2,y2,SOFT,1.2))
    out.append(f'<path d="M 1082,496 l 45,18 M 1082,521 l 45,18 M 1082,546 l 45,18" fill="none" stroke="{ACCENT}" stroke-width="1.2"/>')
    for z in (0, 16, 32):
        out.append(f'<path d="{path(wedge(-18, 27, 23, 73, z, 1500, 558, 2.4), True)}" fill="#fafbfa" stroke="{INK}" stroke-width="1.4"/>')
        for degrees in (-4, 12):
            angle = math.radians(degrees)
            a = iso(23*math.cos(angle), 23*math.sin(angle), z, 1500, 558, 2.4)
            b = iso(73*math.cos(angle), 73*math.sin(angle), z, 1500, 558, 2.4)
            out.append(line(*a, *b, RULE, 1))
    for degrees in (-18, -4, 12, 27):
        angle = math.radians(degrees)
        for radius in (23, 73):
            a = iso(radius*math.cos(angle), radius*math.sin(angle), 0, 1500, 558, 2.4)
            b = iso(radius*math.cos(angle), radius*math.sin(angle), 32, 1500, 558, 2.4)
            out.append(line(*a, *b, SOFT, 1.1))
    out.append(f'<path d="M 984,610 H 1042 M 1192,610 H 1325" fill="none" stroke="{SOFT}" stroke-width="1.4" stroke-dasharray="6 8" marker-end="url(#arrow)"/>')
    for x, title, sub in [(820,"核心节点","交通与基础设施"),(1065,"连接接口","结构 · 密封 · 机电"),(1390,"功能模块","分期接入与隔离检修")]:
        out.append(line(x, 760, x+260, 760, RULE, 1))
        out.append(text(x, 808, title, 26, INK, 600))
        out.append(text(x, 846, sub, 20, TEXT))
    return "".join(out)


def board_sources():
    out = [header("研究与参考", "从历史空间组织到月面基础设施  /  References")]
    sources = [
        ("Jeremy Bentham · Panopticon", "圆形布局与中央观察的历史方案", "ucl.ac.uk/laws/research/research-projects/bentham-project/about-jeremy-bentham/panopticon"),
        ("Eastern State Penitentiary", "七翼围绕中心节点的放射式布局", "easternstate.org/about/history-of-eastern-state-penitentiary"),
        ("NASA · Moon Base Systems", "分期栖居、气闸与模块聚合节点", "nasa.gov/moonbase-systems/"),
        ("NASA · Pressurized Rover", "月面车辆与长期活动", "nasa.gov/moonbase/pressurized-rover/"),
    ]
    for i, (title, desc, url) in enumerate(sources):
        y = 275 + i*175
        out.append(line(105, y-36, 1810, y-36, RULE, 1))
        out.append(text(105, y, title, 28, INK, 600))
        out.append(text(105, y+42, desc, 21, TEXT))
        out.append(text(105, y+78, url, 17, TEXT, 400, MONO))
    return "".join(out)


BOARDS = [
    ("01-organization", "空间站功能与中枢", board_organization),
    ("02-floors", "空间站四层平面", board_floors),
    ("03-elevations", "空间站外立面", board_elevations),
    ("04-sections", "按功能区标识的剖面", board_sections),
    ("05-axon", "四区与中央中枢轴测", board_axon),
    ("06-phasing", "空间站分期建设", board_phasing),
    ("07-circulation", "入口至指挥塔的空间流线", board_circulation),
    ("08-research", "集中观察建筑与月面站", board_research),
    ("09-moon-operations", "月面空间与运营策略", board_moon),
    ("10-interfaces", "分期建设的模块连接节点", board_interfaces),
    ("11-sources", "研究资料与参考", board_sources),
]


def write_board(slug, title, build):
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080" role="img" aria-labelledby="{slug}-title {slug}-desc">'
           f'<title id="{slug}-title">{title}</title><desc id="{slug}-desc">{title}，由月球站模型与研究资料整理。</desc>'
           f'<defs><marker id="arrow" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto"><path d="M0,0 L10,5 L0,10 Z" fill="{SOFT}"/></marker>'
           f'<marker id="arrow-accent" markerUnits="userSpaceOnUse" viewBox="0 0 10 10" markerWidth="16" markerHeight="16" refX="8" refY="5" orient="auto"><path d="M0,0 L10,5 L0,10 Z" fill="{ACCENT}"/></marker></defs>'
           f'<rect width="1920" height="1080" fill="{PAPER}"/>{build()}</svg>')
    document = ('<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
                f'<title>{title}</title><style>html,body{{margin:0;background:{PAPER}}}svg{{display:block;width:100%;height:auto}}</style></head><body>{svg}</body></html>')
    (OUT / f"{slug}.html").write_text(document, encoding="utf-8")
    print(slug)


if __name__ == "__main__":
    for item in BOARDS:
        write_board(*item)

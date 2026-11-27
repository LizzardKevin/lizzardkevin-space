#!/usr/bin/env python3
"""Build the editable, full-bleed Lunar Station diagram sources.

The plan and section paths come from the exported Unreal static-mesh slices in
docs/assets/lunar-station/geometry-slices.npz. The axonometrics are explanatory
diagrams of the same four-sector/core arrangement, with expanded floor spacing.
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

PAPER = "#f5f5f0"
INK = "#182c30"
MUTED = "#596b6a"
RULE = "#c5cfca"
SECTORS = {
    "RSD": ("居住", "Residence", "#4f87b2", "#d2e3ed", 0, 90),
    "MFT": ("制造", "Manufacture", "#c67648", "#efd7c5", 90, 180),
    "SCN": ("科研", "Science", "#a98f27", "#ece3bb", 180, 270),
    "ECO": ("生态", "Ecology", "#5d936b", "#d5e5d4", 270, 360),
}
SERIF = "Georgia, 'Microsoft YaHei', serif"
SANS = "'Segoe UI', 'Microsoft YaHei', sans-serif"


def text(x, y, content, size=28, fill=INK, weight=400, family=SANS, anchor="start"):
    return (f'<text x="{x:.1f}" y="{y:.1f}" fill="{fill}" font-family="{family}" '
            f'font-size="{size}" font-weight="{weight}" text-anchor="{anchor}">{html.escape(str(content))}</text>')


def paragraph(x, y, lines, size=25, fill=MUTED, leading=38):
    return "".join(text(x, y + i * leading, line, size, fill) for i, line in enumerate(lines))


def path(points, close=False):
    if not points:
        return ""
    return "M " + " L ".join(f"{x:.1f},{y:.1f}" for x, y in points) + (" Z" if close else "")


def header(title, subtitle=""):
    return text(100, 115, title, 56, INK, 600, SERIF) + (text(102, 164, subtitle, 25, MUTED) if subtitle else "")


def line_paths(arr, transform):
    if not len(arr):
        return ""
    return " ".join(path([transform(*seg[0]), transform(*seg[1])]) for seg in arr)


def sector_disk(cx, cy, radius, a0, a1, color, opacity=.14):
    pts = [(cx, cy)]
    for a in np.linspace(a0, a1, 48):
        t = math.radians(a)
        pts.append((cx + radius * math.cos(t), cy - radius * math.sin(t)))
    return f'<path d="{path(pts, True)}" fill="{color}" fill-opacity="{opacity}"/>'


def plan(key, cx, cy, radius, labels=False, sections=False):
    out = []
    for _, (_, _, color, _, a, b) in SECTORS.items():
        out.append(sector_disk(cx, cy, radius * .91, a, b, color, .10))
    scale = radius / 112
    def project(x, y):
        return cx + (x + 30) * scale, cy - (y + 30) * scale
    seg = MESH[key].reshape(-1, 2, 2)
    cats = MESH[key + "_cat"]
    for cat, color, width in [(0, INK, 1.35), (1, "#549897", 1.0), (2, "#5e706e", 1.0)]:
        out.append(f'<path d="{line_paths(seg[cats == cat], project)}" fill="none" stroke="{color}" stroke-width="{width}"/>')
    if sections:
        for sign in (1, -1):
            a = project(-105, -30 + sign * -75)
            b = project(45, -30 + sign * 75)
            out.append(f'<path d="{path([a,b])}" fill="none" stroke="{MUTED}" stroke-width="1.2" stroke-dasharray="8 8"/>')
    if labels:
        for code, (zh, en, color, _, a0, a1) in SECTORS.items():
            angle = math.radians((a0 + a1) / 2)
            x = cx + radius * .62 * math.cos(angle)
            y = cy - radius * .62 * math.sin(angle)
            out.append(f'<rect x="{x-72:.1f}" y="{y-42:.1f}" width="144" height="66" rx="4" fill="{PAPER}" fill-opacity=".92"/>')
            out.append(text(x, y - 12, zh, 26, color, 700, SANS, "middle"))
            out.append(text(x, y + 13, en.upper(), 15, color, 600, SANS, "middle"))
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


def section(key, base_y, left_code, right_code):
    scale = 6.8
    def project(x, z):
        return 960 + x * scale, base_y - z * scale
    out = []
    segments = MESH[key].reshape(-1, 2, 2)
    cats = MESH[key + "_cat"]
    for cat, color, width in [(0, INK, 1.7), (1, "#6f9e9b", 1.0), (2, "#586a68", 1.25)]:
        out.append(f'<path d="{line_paths(segments[cats == cat], project)}" fill="none" stroke="{color}" stroke-width="{width}"/>')
    for level in (1.5, 6.5, 11.5, 16.5):
        x0, y = project(-92, level)
        x1, _ = project(92, level)
        out.append(f'<line x1="{x0:.1f}" y1="{y:.1f}" x2="{x1:.1f}" y2="{y:.1f}" stroke="{RULE}" stroke-width="1" stroke-dasharray="6 9"/>')
        for lo, hi in floor_intervals(key, level):
            xlo, yy = project(lo, level)
            xhi, _ = project(hi, level)
            color = SECTORS[left_code if (lo + hi) < 0 else right_code][2]
            out.append(f'<rect x="{xlo:.1f}" y="{yy-5:.1f}" width="{max(1,xhi-xlo):.1f}" height="10" fill="{color}"/>')
        out.append(text(1610, y + 7, f"+{level:g} m", 20, MUTED))
    return "".join(out)


def iso(x, y, z, ox, oy, scale):
    return ox + (x - y) * scale, oy + (x + y) * scale * .5 - z * scale


def circle3(r, z, ox, oy, scale, dx=0, dy=0, steps=72):
    return [iso(dx + r * math.cos(a), dy + r * math.sin(a), z, ox, oy, scale)
            for a in np.linspace(0, math.tau, steps, endpoint=False)]


def wedge3(a0, a1, inner, outer, z, ox, oy, scale, dx=0, dy=0):
    angles = np.linspace(math.radians(a0), math.radians(a1), 30)
    outer_pts = [iso(dx + outer * math.cos(a), dy + outer * math.sin(a), z, ox, oy, scale) for a in angles]
    inner_pts = [iso(dx + inner * math.cos(a), dy + inner * math.sin(a), z, ox, oy, scale) for a in angles[::-1]]
    return outer_pts + inner_pts


def cylinder(r, bottom, top, ox, oy, scale, fill="#e6ece7", opacity=1):
    outer = circle3(r, bottom, ox, oy, scale)
    upper = circle3(r, top, ox, oy, scale)
    # The lower half of a projected ellipse is the visible cylindrical face.
    face = upper[:37] + outer[:37][::-1]
    return (f'<path d="{path(face, True)}" fill="{fill}" fill-opacity="{opacity}" stroke="{INK}" stroke-width="1.4"/>'
            f'<path d="{path(upper, True)}" fill="{fill}" fill-opacity="{opacity}" stroke="{INK}" stroke-width="1.4"/>')


def station(ox, oy, scale, active, exploded=True, detail=True):
    out = []
    # The conduit is a grounded element; its paired strokes convey a tube.
    tube = [iso(x, 0, -6, ox, oy, scale) for x in (0, 35, 70, 108, 145)]
    out.append(f'<path d="{path(tube)}" fill="none" stroke="{INK}" stroke-width="{scale*5.2:.1f}" stroke-linecap="round"/>')
    out.append(f'<path d="{path(tube)}" fill="none" stroke="#c9d5d0" stroke-width="{scale*3.4:.1f}" stroke-linecap="round"/>')
    # Core and four stackable sector floors use the same 2:1 projection.
    out.append(cylinder(27, -8, 4, ox, oy, scale, "#dbe1dc"))
    order = ["SCN", "MFT", "ECO", "RSD"]
    floor_heights = (7, 20, 33, 46) if exploded else (5, 12, 19, 26)
    for code in order:
        if code not in active:
            continue
        zh, en, color, pale, a0, a1 = SECTORS[code]
        mid = math.radians((a0 + a1) / 2)
        shift = 6 if exploded else 1.5
        dx, dy = shift * math.cos(mid), shift * math.sin(mid)
        for idx, height in enumerate(floor_heights):
            top = wedge3(a0 + 2, a1 - 2, 44, 84, height, ox, oy, scale, dx, dy)
            low = wedge3(a0 + 2, a1 - 2, 44, 84, height - 2.4, ox, oy, scale, dx, dy)
            outer = top[:30] + low[:30][::-1]
            out.append(f'<path d="{path(outer, True)}" fill="{color}" fill-opacity=".42" stroke="{INK}" stroke-width="1.0"/>')
            out.append(f'<path d="{path(top, True)}" fill="{pale}" stroke="{color}" stroke-width="1.3"/>')
            if detail:
                seg = MESH[f"plan{idx}"].reshape(-1, 2, 2)
                midpoints = seg.mean(axis=1) + 30
                angles = np.degrees(np.arctan2(midpoints[:, 1], midpoints[:, 0])) % 360
                radii = np.linalg.norm(midpoints, axis=1)
                chosen = seg[(angles >= a0 + 2) & (angles <= a1 - 2) & (radii >= 44) & (radii <= 90)]
                # Skip sub-pixel fragments while retaining the extracted room edges.
                chosen = chosen[np.linalg.norm(chosen[:, 1] - chosen[:, 0], axis=1) > .35]
                def pr(x, y):
                    return iso(x + 30 + dx, y + 30 + dy, height + .15, ox, oy, scale)
                out.append(f'<path d="{line_paths(chosen, pr)}" fill="none" stroke="{INK}" stroke-opacity=".48" stroke-width=".65"/>')
    out.append(cylinder(20, 4, 65 if exploded else 45, ox, oy, scale, "#edf0e9", .93))
    top = 69 if exploded else 49
    out.append(cylinder(30, top, top + 7, ox, oy, scale, "#dce9e4", .95))
    cap = circle3(25, top + 8, ox, oy, scale)
    out.append(f'<path d="{path(cap, True)}" fill="white" stroke="{INK}" stroke-width="1.5"/>')
    # The paired vertical lift shafts are represented as visible lines.
    for x in (-8, 8):
        a = iso(x, 0, 0, ox, oy, scale); b = iso(x, 0, top, ox, oy, scale)
        out.append(f'<path d="{path([a,b])}" fill="none" stroke="#4d807d" stroke-width="{max(2,scale*.75):.1f}"/>')
    return "".join(out)


def board_organization():
    out = [header("四个区域，共享一个中枢", "一套围绕到达、生活、生产和观察组织的月面空间")]
    out.append(plan("plan0", 1250, 605, 445, labels=True, sections=True))
    out.append(text(100, 310, "中心与环", 38, INK, 650, SERIF))
    out.append(paragraph(100, 365, ["中央筒体连接入口与指挥塔；", "四个功能区沿环形主体展开，", "通过径向节点接入共同中枢。"], 26, MUTED, 44))
    y = 600
    for code in ("RSD", "ECO", "SCN", "MFT"):
        zh, en, color, _, _, _ = SECTORS[code]
        out.append(f'<rect x="100" y="{y-24}" width="13" height="32" fill="{color}"/>')
        out.append(text(133, y, f"{zh}  {en}", 26, INK, 600))
        y += 63
    out.append(text(100, 942, "+X  →      +Y  ↑", 21, MUTED))
    return "".join(out)


def board_floors():
    out = [header("四层平面", "同一尺度观察环廊、居住单元与各层连接")]
    for i, cx in enumerate((250, 720, 1190, 1660)):
        out.append(plan(f"plan{i}", cx, 582, 218))
        out.append(text(cx, 850, f"楼面  +{1.5 + i*5:.1f} m", 27, INK, 600, SANS, "middle"))
        out.append(text(cx, 891, f"剖切  +{3 + i*5:.1f} m", 21, MUTED, 400, SANS, "middle"))
    return "".join(out)


def board_elevations():
    out = [header("外立面", "沿两个正交方向观察建筑轮廓、结构与中央塔")]
    for name, y, label in [("elevation-y.png", 208, "沿 +Y 观察"), ("elevation-x.png", 618, "沿 +X 观察")]:
        encoded = base64.b64encode((DATA / name).read_bytes()).decode("ascii")
        out.append(text(115, y + 72, label, 27, INK, 600))
        out.append(f'<image href="data:image/png;base64,{encoded}" x="350" y="{y-20}" width="1400" height="480" preserveAspectRatio="xMidYMid meet"/>')
    return "".join(out)


def board_sections():
    out = [header("剖面中的楼层与功能", "颜色对应剖面两侧的功能区；实色楼板强调各层的真实切片")]
    out.append(text(160, 225, "科研  Science", 30, SECTORS["SCN"][2], 650))
    out.append(text(1515, 225, "居住  Residence", 30, SECTORS["RSD"][2], 650, SANS, "end"))
    out.append(section("diagonal_a", 503, "SCN", "RSD"))
    out.append(text(160, 655, "制造  Manufacture", 30, SECTORS["MFT"][2], 650))
    out.append(text(1515, 655, "生态  Ecology", 30, SECTORS["ECO"][2], 650, SANS, "end"))
    out.append(section("diagonal_b", 933, "MFT", "ECO"))
    return "".join(out)


def board_axon():
    out = [header("由中枢生长的空间站", "中央筒体提供到达、垂直交通和指挥；四个功能模块接入同一结构")]
    out.append(station(955, 740, 2.75, set(SECTORS), True, True))
    out.append(text(115, 316, "指挥塔", 32, INK, 650))
    out.append(paragraph(115, 360, ["最上层提供环向视野，", "集中观察月面与站内运行。"], 23, MUTED, 34))
    out.append(text(115, 625, "中央筒体", 32, INK, 650))
    out.append(paragraph(115, 669, ["入口、共享设施和垂直电梯", "构成可先行建设的核心。"], 23, MUTED, 34))
    out.append(text(1420, 320, "四个功能模块", 32, INK, 650))
    y = 378
    for code in ("RSD", "ECO", "SCN", "MFT"):
        zh, en, color, _, _, _ = SECTORS[code]
        out.append(f'<circle cx="1428" cy="{y-8}" r="8" fill="{color}"/>')
        out.append(text(1450, y, f"{zh}  {en}", 25, INK, 550))
        y += 49
    out.append(text(1420, 695, "到达与连接", 32, INK, 650))
    out.append(paragraph(1420, 739, ["底层停靠月球车；管道连接", "运载火箭发射基地。"], 23, MUTED, 34))
    return "".join(out)


def board_phasing():
    out = [header("分期建设，持续生长", "以共用接口为基础，先建立可运行的核心，再按需求接入模块")]
    configs = [
        (340, set(), "中枢先行", ["建设入口、管道与垂直交通，", "预留共用设施和模块接口。"]),
        (960, {"RSD", "ECO"}, "形成生活单元", ["居住与生态模块接入核心，", "配合生命保障形成生活单元。"]),
        (1580, set(SECTORS), "扩展工作能力", ["科研与制造模块继续接入，", "共享交通、能源和维护系统。"]),
    ]
    for cx, active, title, lines in configs:
        out.append(station(cx, 570, 1.65, active, False, False))
        out.append(text(cx, 805, title, 32, INK, 650, SANS, "middle"))
        for i, line in enumerate(lines):
            out.append(text(cx, 854 + i * 37, line, 23, MUTED, 400, SANS, "middle"))
    out.append(f'<line x1="585" y1="620" x2="705" y2="620" stroke="{RULE}" stroke-width="2" marker-end="url(#arrow)"/>')
    out.append(f'<line x1="1205" y1="620" x2="1325" y2="620" stroke="{RULE}" stroke-width="2" marker-end="url(#arrow)"/>')
    return "".join(out)


def board_circulation():
    out = [header("从月面到指挥塔", "把到达、分区转换与垂直移动组织在同一个清晰的剖面中")]
    out.append(section("diagonal_b", 790, "MFT", "ECO"))
    out.append(text(245, 380, "制造区", 28, SECTORS["MFT"][2], 650))
    out.append(text(1570, 380, "生态区", 28, SECTORS["ECO"][2], 650, SANS, "end"))
    # Diagrammatic route: launch connector -> entrance -> lift -> observation.
    out.append(f'<path d="M 285,900 H 690 V 865 H 960 V 325" fill="none" stroke="#3f7771" stroke-width="8" stroke-linejoin="round" marker-end="url(#arrow-teal)"/>')
    for x,y,title,sub in [(285,940,"发射基地管道","车辆与物资抵达"),(690,910,"入口层","月球车停靠与转换"),(1000,585,"垂直电梯","连接各层与模块"),(1000,300,"指挥塔","环向观察与调度")]:
        out.append(f'<circle cx="{x}" cy="{y}" r="8" fill="#3f7771"/>')
        out.append(text(x+20,y-10,title,25,INK,650))
        out.append(text(x+20,y+21,sub,19,MUTED))
    # Small vehicle silhouette makes the entrance use legible at a glance.
    out.append(f'<path d="M 493,855 h 65 l 16,17 h 19 v 12 h -107 v -12 z" fill="#e3ece7" stroke="{INK}" stroke-width="2"/>')
    out.append(f'<path d="M 520,858 h 28 l 11,12 h -39 z" fill="#a9c8c4" stroke="{INK}" stroke-width="1.5"/>')
    out.append(f'<circle cx="508" cy="885" r="8" fill="{INK}"/><circle cx="575" cy="885" r="8" fill="{INK}"/>')
    return "".join(out)


def board_research():
    out = [header("从集中观察到共享中枢", "历史研究关注视线与动线的组织；月面站将中心节点转向协作与调度")]
    centers = (360, 960, 1560); cy = 505
    # Bentham's circular inspection house.
    x = centers[0]
    out.append(f'<circle cx="{x}" cy="{cy}" r="200" fill="#e9ebe5" stroke="{INK}" stroke-width="3"/><circle cx="{x}" cy="{cy}" r="142" fill="{PAPER}" stroke="{INK}" stroke-width="2"/>')
    for a in np.linspace(0, math.tau, 24, endpoint=False):
        out.append(f'<line x1="{x+142*math.cos(a):.1f}" y1="{cy+142*math.sin(a):.1f}" x2="{x+200*math.cos(a):.1f}" y2="{cy+200*math.sin(a):.1f}" stroke="{INK}" stroke-width="1.5"/>')
    out.append(f'<circle cx="{x}" cy="{cy}" r="43" fill="#d5ded8" stroke="{INK}" stroke-width="2"/>')
    # Eastern State's seven radiating wings.
    x = centers[1]
    for a in np.linspace(0, math.tau, 7, endpoint=False):
        dx, dy = math.cos(a), math.sin(a); px, py = -dy, dx
        points=[(x+dx*r+px*w,cy+dy*r+py*w) for r,w in [(48,-22),(200,-22),(200,22),(48,22)]]
        out.append(f'<path d="{path(points,True)}" fill="#dce4df" stroke="{INK}" stroke-width="2"/>')
    out.append(f'<circle cx="{x}" cy="{cy}" r="50" fill="#f7f7f2" stroke="{INK}" stroke-width="2"/>')
    # This station's four colored sectors around the core.
    x = centers[2]
    for _, (_, _, color, _, a, b) in SECTORS.items():
        out.append(sector_disk(x, cy, 198, a, b, color, .48))
    out.append(f'<circle cx="{x}" cy="{cy}" r="118" fill="{PAPER}" stroke="{INK}" stroke-width="2"/><circle cx="{x}" cy="{cy}" r="50" fill="#d4dfd8" stroke="{INK}" stroke-width="2"/>')
    labels=[("Bentham 的 Panopticon", "1791 · 圆环与中心观察", "UCL Bentham Project"), ("Eastern State", "1829 · 七翼与中心节点", "Eastern State Penitentiary"), ("Lunar Station", "环形联系 · 四区协作", "中心到达与垂直交通")]
    for x,(title,sub,source) in zip(centers,labels):
        out.append(text(x, 785, title, 30, INK, 650, SANS, "middle"))
        out.append(text(x, 832, sub, 22, MUTED, 400, SANS, "middle"))
        out.append(text(x, 880, source, 19, MUTED, 400, SANS, "middle"))
    return "".join(out)


def board_moon():
    out = [header("月面环境中的空间策略", "以中枢和模块化接口组织到达、运行与后续扩展")]
    out.append(station(650, 775, 2.75, set(SECTORS), False, False))
    items = [
        ("受控到达", ["月球车与外部管道通向入口层；", "气闸和除尘缓冲组织舱内外转换。"]),
        ("共享交通", ["电梯连接入口、环廊与指挥塔；", "径向节点让各模块接入共同路径。"]),
        ("环境与维护", ["真空、月尘、辐射和温差要求", "气密、遮蔽与生命保障系统协同。"]),
    ]
    for i, (title, lines) in enumerate(items):
        y = 340 + i * 190
        out.append(f'<line x1="1180" y1="{y-45}" x2="1770" y2="{y-45}" stroke="{RULE}" stroke-width="2"/>')
        out.append(text(1180, y, title, 32, INK, 650))
        out.append(paragraph(1180, y+45, lines, 23, MUTED, 36))
    out.append(text(1180, 925, "Research: NASA Moon Base Systems · NASA NTRS", 19, MUTED))
    return "".join(out)


def board_interfaces():
    out = [header("一个接口，多次扩展", "共用的连接节点让四个区域能够分期建设、独立维护并持续使用")]
    out.append(text(180, 310, "中央中枢", 30, INK, 650))
    out.append(text(790, 310, "标准连接节点", 30, INK, 650))
    out.append(text(1450, 310, "功能模块", 30, INK, 650))
    # An exploded connection: core, sealed service node, and one sector slab.
    out.append(cylinder(55, 0, 55, 340, 700, 3.2, "#dce7e0"))
    out.append(f'<path d="M 570,650 L 730,570 L 910,660 L 750,740 Z" fill="#e3eae2" stroke="{INK}" stroke-width="2"/>')
    out.append(f'<path d="M 600,645 L 750,570 L 875,632 L 725,708 Z" fill="none" stroke="#51817a" stroke-width="6" stroke-dasharray="13 8"/>')
    out.append(f'<path d="M 1030,625 L 1320,480 L 1640,640 L 1350,785 Z" fill="{SECTORS["RSD"][3]}" stroke="{SECTORS["RSD"][2]}" stroke-width="3"/>')
    out.append(f'<path d="M 1030,625 L 1030,655 L 1350,815 L 1350,785 Z" fill="{SECTORS["RSD"][2]}" fill-opacity=".5" stroke="{INK}" stroke-width="1.5"/>')
    out.append(f'<path d="M 1350,785 L 1350,815 L 1640,670 L 1640,640 Z" fill="{SECTORS["RSD"][2]}" fill-opacity=".35" stroke="{INK}" stroke-width="1.5"/>')
    out.append(f'<path d="M 490,650 H 575 M 905,650 H 1015" fill="none" stroke="{RULE}" stroke-width="3" stroke-dasharray="9 10" marker-end="url(#arrow)"/>')
    out.append(text(180, 915, "到达 · 垂直交通", 25, MUTED, 500))
    out.append(text(790, 915, "结构 · 密封 · 机电", 25, MUTED, 500))
    out.append(text(1450, 915, "居住 · 生态 · 科研 · 制造", 25, MUTED, 500))
    out.append(paragraph(180, 985, ["预留气密转换、能源与数据连接，并允许单个区域隔离检修。"], 24, MUTED))
    return "".join(out)


def board_sources():
    out = [header("研究与参考", "从历史空间组织到月面基础设施")]
    sources = [
        ("Jeremy Bentham · Panopticon", "圆形布局与中央观察的历史方案", "ucl.ac.uk/laws/research/research-projects/bentham-project/about-jeremy-bentham/panopticon"),
        ("Eastern State Penitentiary", "七翼围绕中心节点的放射式布局", "easternstate.org/about/history-of-eastern-state-penitentiary"),
        ("NASA · Moon Base Systems", "分期栖居、气闸与模块聚合节点", "nasa.gov/moonbase-systems/"),
        ("NASA · Pressurized Rover", "月面车辆与长期活动", "nasa.gov/moonbase/pressurized-rover/"),
    ]
    for i, (title, description, url) in enumerate(sources):
        y = 275 + i * 175
        out.append(f'<line x1="105" y1="{y-36}" x2="1810" y2="{y-36}" stroke="{RULE}" stroke-width="2"/>')
        out.append(text(105, y, title, 29, INK, 650))
        out.append(text(105, y+42, description, 23, MUTED))
        out.append(text(105, y+78, url, 20, MUTED))
    return "".join(out)


BOARDS = [
    ("01-organization", "空间站功能与中枢", board_organization),
    ("02-floors", "空间站四层平面", board_floors),
    ("03-elevations", "空间站外立面", board_elevations),
    ("04-sections", "按功能区标识的剖面", board_sections),
    ("05-axon", "四区与中央中枢轴测", board_axon),
    ("06-phasing", "空间站分期建设", board_phasing),
    ("07-circulation", "入口至指挥塔的剖面流线", board_circulation),
    ("08-research", "集中观察建筑与月面站", board_research),
    ("09-moon-operations", "月面空间与运营策略", board_moon),
    ("10-interfaces", "分期建设的模块连接节点", board_interfaces),
    ("11-sources", "研究资料与参考", board_sources),
]


def write_board(slug, title, build):
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080" role="img" aria-labelledby="{slug}-title {slug}-desc">'
           f'<title id="{slug}-title">{title}</title><desc id="{slug}-desc">{title}，由月球站空间结构与研究资料整理。</desc>'
           f'<defs><marker id="arrow" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto"><path d="M0,0 L10,5 L0,10 Z" fill="{RULE}"/></marker>'
           '<marker id="arrow-teal" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto"><path d="M0,0 L10,5 L0,10 Z" fill="#3f7771"/></marker></defs>'
           f'<rect width="1920" height="1080" fill="{PAPER}"/>{build()}</svg>')
    document = ('<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
                f'<title>{title}</title><style>html,body{{margin:0;background:{PAPER}}}svg{{display:block;width:100%;height:auto}}</style></head><body>{svg}</body></html>')
    (OUT / f"{slug}.html").write_text(document, encoding="utf-8")
    print(slug)


if __name__ == "__main__":
    for item in BOARDS:
        write_board(*item)

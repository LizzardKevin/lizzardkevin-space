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
import os
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
DATA = Path(os.environ.get("LUNAR_DATA_DIR", ROOT / "docs/assets/lunar-station"))
OUT = Path(os.environ.get("LUNAR_OUTPUT_DIR", ROOT / "work/lunar-station"))
OUT.mkdir(parents=True, exist_ok=True)
MESH = np.load(DATA / "geometry-slices.npz")
GLAZING = np.load(DATA / "glazing-context.npz")

PAPER = "#ffffff"
INK = "#202423"
TEXT = "#4b5451"
SOFT = "#8b9691"
RULE = "#d7dedb"
LIGHT = "#edf0ee"
ACCENT = "#667d72"
SANS = "'Helvetica Neue', 'Helvetica', 'Arial', sans-serif"
MONO = SANS
SECTORS = {
    "RSD": ("Residence", "RESIDENCE", "#5c7f94", 270, 360),
    "MFT": ("Manufacture", "MANUFACTURE", "#a06b5e", 180, 270),
    "SCN": ("Science", "SCIENCE", "#a18854", 90, 180),
    "ECO": ("Ecology", "ECOLOGY", "#718d70", 0, 90),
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


def cropped_image(name, x, y, width, height, viewbox, source_width, source_height):
    encoded = base64.b64encode((DATA / name).read_bytes()).decode("ascii")
    return (f'<svg x="{x}" y="{y}" width="{width}" height="{height}" viewBox="{viewbox}" '
            f'preserveAspectRatio="xMidYMid meet" overflow="hidden">'
            f'<image href="data:image/png;base64,{encoded}" width="{source_width}" height="{source_height}"/></svg>')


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
        return cx + x * scale, cy - y * scale
    seg = MESH[key].reshape(-1, 2, 2)
    cats = MESH[key + "_cat"]
    out = []
    if cut_lines:
        for sign in (1, -1):
            start = project(-81, sign * -81)
            end = project(81, sign * 81)
            out.append(f'<path d="{path([start, end])}" fill="none" stroke="{SOFT}" stroke-width="1.15" stroke-dasharray="9 9"/>')
    for cat, color, width, opacity in [(0, INK, 1.3, .78), (1, "#668894", 1.35, .88), (2, "#626d69", .9, .68)]:
        if cat == 1:
            out.append(f'<path d="{line_paths(seg[cats == cat], project)}" fill="none" stroke="#b8d1d8" stroke-width="3" stroke-opacity=".55"/>')
        out.append(f'<path d="{line_paths(seg[cats == cat], project)}" fill="none" stroke="{color}" stroke-width="{width}" stroke-opacity="{opacity}"/>')
    if sector_marks:
        for _, (_, _, color, a0, a1) in SECTORS.items():
            out.append(arc(cx, cy, radius * .83, a0 + 3, a1 - 3, color, 9, .9))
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
        return center + x * scale, base_y - (z + 10) * scale
    out = []
    for level in (1.5, 6.5, 11.5, 16.5):
        x0, y = project(-100, level)
        x1, _ = project(100, level)
        out.append(line(x0, y, x1, y, LIGHT, 1, 'stroke-dasharray="6 8"'))
    # Draw nearby glass behind the cut as a pale projected surface; the actual
    # cut edges are drawn separately below. All triangles come from the mesh.
    glass_context = " ".join(path([project(*point) for point in triangle], True)
                             for triangle in GLAZING[key])
    clip_id = f"glazing-{key}-{base_y}"
    out.append(f'<clipPath id="{clip_id}"><rect x="{center-100*scale}" y="{base_y-53*scale}" width="{200*scale}" height="{53*scale}"/></clipPath>')
    out.append(f'<path d="{glass_context}" fill="#9ebfc9" fill-opacity=".33" clip-path="url(#{clip_id})"/>')
    glass_edges = line_paths(GLAZING[key + "_edges"], project)
    out.append(f'<path d="{glass_edges}" fill="none" stroke="#7895a0" stroke-width=".85" stroke-opacity=".85" clip-path="url(#{clip_id})"/>')
    segments = MESH[key].reshape(-1, 2, 2)
    cats = MESH[key + "_cat"]
    for cat, color, width, opacity in [(0, INK, 1.8, .9), (1, "#628593", 1.6, .95), (2, "#555f5b", 1.3, .8)]:
        geometry = line_paths(segments[cats == cat], project)
        if cat == 1:
            # A translucent under-stroke marks actual glazing intersections,
            # followed by a fine edge so glass remains legible at small sizes.
            out.append(f'<path d="{geometry}" fill="none" stroke="#b4ced6" stroke-width="7" stroke-opacity=".58"/>')
        out.append(f'<path d="{geometry}" fill="none" stroke="{color}" stroke-width="{width}" stroke-opacity="{opacity}"/>')
    for level in (1.5, 6.5, 11.5, 16.5):
        for lo, hi in floor_intervals(key, level):
            xlo, yy = project(lo, level)
            xhi, _ = project(hi, level)
            out.append(f'<rect x="{xlo:.1f}" y="{yy-4.5:.1f}" width="{max(1,xhi-xlo):.1f}" height="9" fill="{INK}"/>')
            # Split a slab at the core if it spans both sides of the section.
            for start, end, code in ((lo, min(hi, 0), left_code), (max(lo, 0), hi, right_code)):
                if code and end > start:
                    xa, _ = project(start, level)
                    xb, _ = project(end, level)
                    out.append(f'<rect x="{xa:.1f}" y="{yy-3.5:.1f}" width="{xb-xa:.1f}" height="7" fill="{SECTORS[code][2]}"/>')
        if dimensions:
            _, y = project(0, level)
            out.append(text(center + 105*scale, y + 6, f"+{level:g} m", 18, TEXT, 400, MONO))
    return "".join(out)


def sector_label(x, y, code, detail=""):
    name, _, color, _, _ = SECTORS[code]
    return (f'<rect x="{x}" y="{y-22}" width="9" height="27" fill="{color}"/>'
            + text(x+21, y, name, 26, INK, 600)
            + (text(x+21, y+33, detail, 20, TEXT) if detail else ""))


def sector_tag(cx, cy, code):
    name, _, color, _, _ = SECTORS[code]
    width = {"RSD": 156, "ECO": 130, "SCN": 125, "MFT": 176}[code]
    x = cx - width/2
    return (f'<rect x="{x:.1f}" y="{cy-19}" width="{width}" height="38" rx="2" fill="white" fill-opacity=".96" stroke="{color}" stroke-width="1.5"/>'
            f'<rect x="{x+8:.1f}" y="{cy-7}" width="13" height="14" fill="{color}"/>'
            + text(x+29, cy+7, name, 20, INK, 600))


def callout(x, y, title, detail, points, anchor="start"):
    out = [f'<path d="{path(points)}" fill="none" stroke="{SOFT}" stroke-width="1.3"/>']
    px, py = points[-1]
    out.append(f'<circle cx="{px}" cy="{py}" r="3.5" fill="{INK}"/>')
    out.append(text(x, y, title, 26, INK, 600, SANS, anchor))
    for i, row in enumerate(detail):
        out.append(text(x, y + 32 + i*29, row, 19, TEXT, 400, SANS, anchor))
    return "".join(out)


def board_organization():
    out = [header("One station, four sectors", "A shared core connects the four parts of the station.")]
    out.append(text(102, 278, "The central core", 28, INK, 600))
    out.append(paragraph(102, 324, ["Arrivals and lifts meet at the centre.", "The four sectors sit around the ring."], 21, TEXT, 35))
    for y, code, detail in [(493, "RSD", "Daily life and rest"), (600, "ECO", "Plants and ecological systems"),
                            (707, "SCN", "Research and observation"), (814, "MFT", "Production and maintenance")]:
        out.append(sector_label(106, y, code, detail))
    out.append(plan("plan1", 1265, 610, 455, sector_marks=True, cut_lines=True))
    out.append(f'<rect x="1660" y="169" width="24" height="12" fill="#b8d1d8"/>')
    out.append(text(1695, 181, "Glazing", 19, TEXT))
    out.append(text(112, 970, "+X  →     +Y  ↑", 16, TEXT, 400, MONO))
    return "".join(out)


def board_floors():
    out = [header("Four floor plans", "Each plan is shown at the same scale.")]
    for i, cx in enumerate((260, 725, 1190, 1655)):
        out.append(plan(f"plan{i}", cx, 540, 212, sector_marks=True))
        out.append(line(cx-175, 813, cx+175, 813, RULE, 1))
        out.append(text(cx-170, 860, f"Floor  +{1.5+i*5:.1f} m", 24, INK, 600))
        out.append(text(cx-170, 896, f"Cut  +{3+i*5:.1f} m", 18, TEXT))
    return "".join(out)


def board_elevations():
    out = [header("Elevations", "Views along the station's two main axes.")]
    for name, y, label in [("elevation-y-mono.png", 185, "View along +Y"), ("elevation-x-mono.png", 595, "View along +X")]:
        out.append(text(115, y+69, label, 25, INK, 600))
        out.append(image(name, 340, y-8, 1450, 410))
        # Align the ground line with the feet of the model in both views.
        out.append(line(385, y+370, 1760, y+370, INK, 4))
    out.append(line(100, 575, 1820, 575, LIGHT, 1))
    return "".join(out)


def board_sections():
    out = [header("Sections through the sectors", "Two diagonal cuts show the floor plates and their uses.")]
    out.append('<rect x="1559" y="130" width="18" height="15" fill="#9ebfc9" fill-opacity=".4"/>')
    out.append(line(1590, 138, 1640, 138, "#b4ced6", 7))
    out.append(line(1590, 138, 1640, 138, "#628593", 1.6))
    out.append(text(1655, 145, "Glazing", 20, TEXT))
    # The soft washes sit behind the cut outlines; the matching floor edges
    # and labels keep each side identifiable at gallery scale.
    for code, points in [
        ("MFT", [(384,382),(546,354),(672,354),(672,512),(560,512),(384,450)]),
        ("ECO", [(1248,354),(1374,354),(1536,384),(1536,450),(1408,512),(1248,512)]),
        ("SCN", [(384,809),(546,781),(672,781),(672,939),(560,939),(384,875)]),
        ("RSD", [(1248,781),(1312,781),(1312,828),(1374,828),(1374,940),(1248,940)]),
    ]:
        out.append(f'<path d="{path(points, True)}" fill="{SECTORS[code][2]}" fill-opacity=".15"/>')
    out.append(sector_label(170, 238, "MFT"))
    out.append(sector_label(1395, 238, "ECO"))
    out.append(section("diagonal_a", 514, left_code="MFT", right_code="ECO"))
    out.append(line(105, 566, 1815, 566, LIGHT, 1))
    out.append(sector_label(170, 665, "SCN"))
    out.append(sector_label(1395, 665, "RSD"))
    out.append(section("diagonal_b", 941, left_code="SCN", right_code="RSD"))
    return "".join(out)


def board_axon():
    out = [header("Station axonometric", "Four sectors connect to the central core; the roof is removed to reveal the glazing.")]
    out.append(image("axon-full-cut.png", 340, 220, 1130, 737))
    out.append(callout(100, 310, "Central void", ["A shared space connects", "the four sectors."], [(285, 320), (420, 320), (865, 535)]))
    out.append(callout(100, 683, "Arrival and lifts", ["Rovers park at the entrance;", "lifts connect the floors."], [(285, 694), (440, 694), (908, 642)]))
    out.append(callout(1515, 310, "Command tower", ["A 360-degree view for", "observation and coordination."], [(1495, 320), (1405, 320), (940, 449)]))
    out.append(callout(1515, 690, "Launch-base link", ["A tube connects the station", "to the launch base."], [(1495, 699), (1430, 699), (1210, 804)]))
    # Coordinates are projected from the centres of the named Rhino layers
    # through the same orthographic camera used for axon-full.png.
    for code, x, y in [("SCN", 890, 350), ("ECO", 1250, 550), ("MFT", 570, 550), ("RSD", 911, 730)]:
        out.append(sector_tag(x, y, code))
    return "".join(out)


def board_phasing():
    out = [header("Building in phases", "The station can expand from the core.")]
    configs = [
        (55, "core", "Set the core", "Build the basic frame and arrival level.", "Leave connections ready for expansion."),
        (690, "life", "Add living spaces", "Connect residence and ecology to the core.", "Provide the systems needed for daily use."),
        (1325, "full", "Add workspaces", "Connect science and manufacture.", "Share access, power and maintenance."),
    ]
    for i, (x, mode, title, line1, line2) in enumerate(configs):
        # This page deliberately retains the previous approved model views.
        out.append(image(f"previous-axon-{mode}.png", x, 270, 540, 352))
        out.append(line(x+15, 685, x+525, 685, RULE, 1))
        out.append(text(x+15, 741, title, 29, INK, 600))
        out.append(text(x+15, 784, line1, 21, TEXT))
        out.append(text(x+15, 818, line2, 21, TEXT))
        if i < 2:
            out.append(f'<path d="M {x+558},478 h 35" fill="none" stroke="{SOFT}" stroke-width="1.4" marker-end="url(#arrow)"/>')
    return "".join(out)


def board_circulation():
    out = [header("Moving through the station", "The route from the lunar surface to the command tower.")]
    out.append(f'<g opacity=".63">{image("axon-ghost.png", 65, 245, 1040, 678)}</g>')
    out.append(f'<path d="M 986,850 L 790,750 L 630,700 L 630,392" fill="none" stroke="{ACCENT}" stroke-width="3.5" stroke-linejoin="round" marker-end="url(#arrow-accent)"/>')
    for x, y in [(986,850), (790,750), (630,700), (630,392)]:
        out.append(f'<circle cx="{x}" cy="{y}" r="6" fill="{ACCENT}" stroke="white" stroke-width="2"/>')
    out.append(line(1280, 310, 1280, 875, RULE, 2))
    items = [
        (330, "Command tower", "Observation and station coordination"),
        (493, "Lifts", "Access to each floor and the ring"),
        (656, "Arrival level", "Rover parking and entry to the station"),
        (819, "External tube", "Connection to the rocket launch base"),
    ]
    for y, title, desc in items:
        out.append(f'<circle cx="1280" cy="{y-9}" r="7" fill="{ACCENT}"/>')
        out.append(text(1310, y, title, 27, INK, 600))
        out.append(text(1310, y+36, desc, 20, TEXT))
    return "".join(out)


def board_research():
    out = [header("Circular plans and central access", "Historic prison plans explored the relationship between a centre and its perimeter.")]
    centers = (295, 738, 1182, 1625)
    for name, x in zip(("historical-panopticon-redrawn.png", "historical-eastern-state-redrawn.png",
                        "historical-arnhem-redrawn.png"), centers):
        out.append(image(name, x-190, 300, 380, 380))
    out.append(plan("plan1", centers[3], 490, 195, sector_marks=True))
    labels = [
        ("Bentham's Panopticon", "England · c. 1791", "A circular cell ring faces", "a central observation point.", "Redrawn after Willey Reveley"),
        ("Eastern State", "Philadelphia · 1836", "Seven radial cell wings meet", "at a central hall.", "Redrawn after John Haviland"),
        ("Arnhem Dome Prison", "Netherlands · 1886", "A circular cell ring encloses", "a central hall.", "Redrawn after J. F. Metzelaar"),
        ("Lunar Station", "Proposed", "Four sectors connect around", "the central void.", "Plan from the station model"),
    ]
    for x, (title, date, desc1, desc2, credit) in zip(centers, labels):
        out.append(line(x-190, 720, x+190, 720, RULE, 1))
        out.append(text(x-190, 765, title, 25, INK, 600))
        out.append(text(x-190, 800, date, 18, SOFT))
        out.append(text(x-190, 844, desc1, 20, TEXT))
        out.append(text(x-190, 874, desc2, 20, TEXT))
        out.append(text(x-190, 923, credit, 15, TEXT))
    return "".join(out)


def board_moon():
    out = [header("Living and working on the Moon", "Arrival, shared access and everyday operation.")]
    out.append(image("axon-full.png", 70, 250, 1050, 685))
    items = [
        ("Arrival", ["Rovers and the external tube meet at the entrance.", "Allow space for airlocks and dust control."]),
        ("Shared access", ["Lifts connect the entrance, ring and command tower.", "Each sector uses the same circulation network."]),
        ("Life support and maintenance", ["Pressure, shielding, temperature control and life support", "are planned for continued use on the Moon."]),
    ]
    for i, (title, lines) in enumerate(items):
        y = 315 + i*205
        out.append(line(1180, y-34, 1800, y-34, RULE, 1))
        out.append(text(1180, y+12, title, 29, INK, 600))
        out.append(paragraph(1180, y+57, lines, 21, TEXT, 34))
    return "".join(out)


def board_interfaces():
    out = [header("Connecting the sectors", "Concept assembly: core, connection and sector module.")]
    out.append(cropped_image("interface-concept-ai.png", 70, 175, 1780, 690, "100 165 1480 630", 1672, 941))
    # These leaders and all captions are editable SVG over the concept image.
    for x, y in [(450, 812), (895, 758), (1435, 774)]:
        out.append(line(x, y, x, 865, SOFT, 1.15))
        out.append(f'<circle cx="{x}" cy="{y}" r="3" fill="{ACCENT}"/>')
    for x, width, title, desc in [
        (190, 440, "Shared core", "Arrival, lifts and common services."),
        (770, 380, "Connection", "A point for structure and services."),
        (1280, 440, "Sector module", "Floor plates can be added in stages."),
    ]:
        out.append(line(x, 881, x+width, 881, RULE, 1.3))
        out.append(text(x, 926, title, 27, INK, 600))
        out.append(text(x, 966, desc, 20, TEXT))
    return "".join(out)


def board_sources():
    out = [header("References", "Historical plans and lunar infrastructure.")]
    sources = [
        ("Bentham's Panopticon · Willey Reveley", "Plan of the House of Inspection, c. 1791.", "commons.wikimedia.org/wiki/File:Reveley_Plan_of_Houses_of_Inspection_c._1791.png"),
        ("Eastern State Penitentiary · John Haviland", "Ground plan showing seven radial wings, 1836.", "commons.wikimedia.org/wiki/File:Eastern_State_Penitentiary_Floor_Plan_1836.png"),
        ("Arnhem Dome Prison · J. F. Metzelaar", "Ground plan of the circular prison, 1886; see figure 1.", "pure.tudelft.nl/ws/files/74381243/buildings_10_00117.pdf"),
        ("NASA · Moon Base Systems", "Habitats, airlocks and connections between modules.", "nasa.gov/moonbase-systems/"),
        ("NASA · Pressurized Rover", "A vehicle for extended travel on the Moon.", "nasa.gov/moonbase/pressurized-rover/"),
    ]
    for i, (title, desc, url) in enumerate(sources):
        y = 245 + i*155
        out.append(line(105, y-36, 1810, y-36, RULE, 1))
        out.append(text(105, y, title, 28, INK, 600))
        out.append(text(105, y+42, desc, 21, TEXT))
        out.append(text(105, y+78, url, 17, TEXT, 400, MONO))
    return "".join(out)


BOARDS = [
    ("01-organization", "The station and its four sectors", board_organization),
    ("02-floors", "Four floor plans", board_floors),
    ("03-elevations", "Station elevations", board_elevations),
    ("04-sections", "Sections through the sectors", board_sections),
    ("05-axon", "Station axonometric", board_axon),
    ("06-phasing", "Building in phases", board_phasing),
    ("07-circulation", "Moving through the station", board_circulation),
    ("08-research", "Radial plans and central observation", board_research),
    ("09-moon-operations", "Living and working on the Moon", board_moon),
    ("10-interfaces", "Connecting the sectors", board_interfaces),
    ("11-sources", "References", board_sources),
]


def write_board(slug, title, build):
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080" role="img" aria-labelledby="{slug}-title {slug}-desc">'
           f'<title id="{slug}-title">{title}</title><desc id="{slug}-desc">{title}, based on the station model and cited research.</desc>'
           f'<defs><marker id="arrow" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto"><path d="M0,0 L10,5 L0,10 Z" fill="{SOFT}"/></marker>'
           f'<marker id="arrow-accent" markerUnits="userSpaceOnUse" viewBox="0 0 10 10" markerWidth="16" markerHeight="16" refX="8" refY="5" orient="auto"><path d="M0,0 L10,5 L0,10 Z" fill="{ACCENT}"/></marker></defs>'
           f'<rect width="1920" height="1080" fill="{PAPER}"/>{build()}</svg>')
    document = ('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
                f'<title>{title}</title><style>html,body{{margin:0;background:{PAPER}}}svg{{display:block;width:100%;height:auto}}</style></head><body>{svg}</body></html>')
    (OUT / f"{slug}.html").write_text(document, encoding="utf-8", newline="\n")
    print(slug)


if __name__ == "__main__":
    for item in BOARDS:
        write_board(*item)

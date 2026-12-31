# Lunar Station analysis

The eleven 1920 × 1080 HTML/SVG boards are generated locally under `work/lunar-station/` by
`scripts/lunar-station-diagrams.py`. Current model-derived plans, elevations
and axonometrics use saved render meshes in `LUNARBASE for SPACE.3dm`, except
for the two previous-edition boards noted below. The 470 objects on the Rhino glass layer are kept
separate from opaque construction in the plans, elevations and axonometrics.
Fine grayscale linework carries the architecture, pale blue identifies glass,
and four muted accents identify the named sectors. Section drawings show glass
cut by the section and a pale projection up to 25 m behind it. The section
source is retained but not included in the current PDF, as requested.

The construction-phasing and interface boards retain the previous edition at
the author's request. The phasing views depict the earlier model; the interface
board uses an Image Gen concept illustration. Both are conceptual explanations,
not measured construction details. The central roof is removed only in the
new axonometric cutaway, so the glazed core can be seen.

To rebuild from the Rhino source, first run
`python scripts/extract-lunar-rhino-mesh.py --source <file.3dm> --output-dir <mesh-dir>`,
then `python scripts/build-lunar-rhino-glb.py --mesh-dir <mesh-dir> --output-dir <out-dir>`.
These steps require `rhino3dm`, `numpy`, `trimesh` and `fast-simplification`.
For the final web models, glTF Transform 4.5.1 `simplify` uses a target ratio
of 0.5, error 0.001 and locked borders; `scripts/clean-lunar-glb.py` removes
zero-area triangles after simplification. The higher-detail intermediate is
used for the diagram renders.
`scripts/slice-lunar-rhino.py` derives the plan and section cuts directly from
the full source meshes; `scripts/extract-lunar-glazing.py` derives the nearby
glass projections. `python scripts/lunar-station-diagrams.py` assembles the
boards. The `axon-*.png` and elevation views can be regenerated with a Vite
server running from this worktree and `python scripts/render-lunar-station-models.py`
(pass `--url` for another port and `--browser` to select a Chromium binary).
Finally, `python scripts/export-lunar-station.py` exports the full-bleed
2880 × 1620 WebP pages and the 14-page PDF. Four full-page Unreal views and a
nine-image montage are followed by nine analysis boards. The requested floor
plan and section pages are omitted from this edition, and can still be regenerated as editable HTML. The PDF retains vector text and linework on analysis pages; model
views, elevations, historical plan redrawings, Image Gen illustration and
Unreal captures are raster images.
The rendering and export scripts require Playwright with Chromium and Pillow;
the PDF export also requires PyMuPDF.

The export writes fourteen full-bleed images and an accessible source list.
The PDF stays with the editable boards in `work/lunar-station/`. The site
uses the selected images and a pre-baked 50,000-point cache. The ten newer
Unreal captures are preserved in `docs/assets/lunar-station/photo-sources`;
the three additional montage images are the former PDF's pages 4, 6 and 8.
Images with Unreal's editor diagnostic are cropped slightly at the top in the
composition. The originals in the screenshot folder are unchanged.
The full building-only model is
`apps/web/public/exhibits/arch_lunar_station/lunar_station_lowpoly.glb`:
270,033 triangles, nine named layer groups, Y up, base at zero and units in
metres. The long connection and all visible source layers are retained. To
reduce incidental detail for the small exhibit, 400 separate interior objects
whose longest dimension is less than 1 m are omitted; the glass and four sector
layers are preserved independently. A separate focus model trims the distant
end of the connector to keep the detail-page particle composition centred.
The 50,000-point cache is sampled from that focus model. SPACE generates the
point ground at the model base, separately from the cache; the building-only
GLB does not include terrain. `scripts/export-lunar-point-cloud.mjs` can also
export a portable Z-up PLY with a flat point ground.

### SPACE model on selector A

`space_arch_lunar_station.glb` is built directly from the 2,236,789 triangles
saved in the Rhino document's nine visible mesh layers. It uses 97,172
triangles, ten indexed meshes with individual materials and 2,907,516 bytes.
The tenth mesh isolates the 300 sleeping berths from `interior wall+path`.
The housing and middle band of each berth define a closed radial shell with
a recessed hatch. Each hatch follows its own Rhino glass object's footprint.
The two end straps per berth and the glass pane's 10 mm thickness are omitted
at display scale. All 16 sector deck plates remain, together with the full
connector and the original thin railings and partitions. Exactly coincident
triangles within a two-sided material are removed before export.

The ECO enclosure shares the glazing material. Its 23 outer faces reveal the solid planting decks. Removing the 10 mm
offset lining prevents the two curved surfaces from intersecting at model scale.
The clear glazing uses a view-dependent reflection of the gallery. The GLB stores the sRGB
swatches as linear PBR factors and contains 36-degree creased normals.
The baked parent transform retains its uniform scale of 0.013076631,
34.111727-degree Y rotation and translation
`[-19.895440, 22.227049, -8.410006]`. The selector moves this parent on
`ARCH_SELECTOR_PLATFORM_A_001`. Its 2.618 m-square footprint matches the
transformed bounds of the complete source. The placement regression measures
mesh vertices against the moving platform and checks the base height.

From the repository root, use Python with `rhino3dm` 8.35.0 and `numpy`, and
the Node packages from the repository lockfile. Supply a private temporary
directory for the extracted buffers. The extractor verifies the original file
digest before and after reading it.

```sh
python scripts/extract-lunar-rhino-mesh.py --source "<private-path>/LUNARBASE for SPACE.3dm" --output-dir "<staging>" --space-buffers
node scripts/build-lunar-space-from-rhino.mjs "<staging>" apps/web/public/exhibits/arch_lunar_station/space_arch_lunar_station.glb docs/assets/lunar-station/space-mesh-report.json
node --test --test-name-pattern="Lunar Station fits" apps/web/tests/exhibits/scene-assets.test.mjs
node --test apps/web/tests/space/exhibit-raycast-acceleration.test.mjs
```

The [SPACE mesh report](../../assets/lunar-station/space-mesh-report.json)
records both SHA-256 digests, original and final bounds, per-layer geometry,
slot colors, detail retention and final byte count.

To reproduce the high-detail comparison images or the surface-distance
measurements, use the same staged buffers. The verified environment used
Python 3.12.10, NumPy 2.5.5, SciPy 1.18.1 for sparse vertex-normal accumulation,
and trimesh 5.2.2. The reference exporter takes every triangle from the Rhino buffers,
including all four components of every berth. It reads the published GLB's
JSON header for the ten material assignments and A-platform transform.
This separate QA command writes its roughly 81 MB output to the supplied
local destination.

```sh
python scripts/export-lunar-space-reference.py --mesh-dir "<staging>" --output "<temporary-directory>/lunar-reference.glb"
node scripts/compare-exhibit-surfaces.mjs "<temporary-directory>/lunar-reference.glb" "<accepted-scene.glb>" apps/web/public/exhibits/arch_lunar_station/space_arch_lunar_station.glb
```

Historical and lunar-environment references:

- [Willey Reveley — Plan of the House of Inspection, c. 1791](https://commons.wikimedia.org/wiki/File:Reveley_Plan_of_Houses_of_Inspection_c._1791.png)
- [John Haviland — Eastern State Penitentiary plan, 1836](https://commons.wikimedia.org/wiki/File:Eastern_State_Penitentiary_Floor_Plan_1836.png)
- [Arnhem Dome Prison, J. F. Metzelaar — plan, 1886, figure 1](https://pure.tudelft.nl/ws/files/74381243/buildings_10_00117.pdf)
- [NASA — Moon Base Systems](https://www.nasa.gov/moonbase-systems/)
- [NASA — Pressurized Rover](https://www.nasa.gov/moonbase/pressurized-rover/)

The three historical drawings are Image Gen interpretations redrawn from the
listed archival plans, not measured reproductions. See
[historical plan sources and prompts](historical-plan-sources.md).

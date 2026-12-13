# Exhibit World Model Pipeline

This document is the runtime contract for keeping real exhibit geometry out of
`space_main.glb` while avoiding runtime LOD switching.

## Source of Truth

- `space_main.glb` contains the architecture shell, `COL_*` collision,
  `spawn_player_main`, and required light/zone markers.
- Real exhibit geometry lives in independent exhibit folders under
  `apps/web/public/exhibits/<exhibitId>/`.
- Scene exhibit placement lives in `apps/web/public/exhibits/manifest.json`
  under each exhibit's optional `scene` field.
- Focus overlay content still uses `focusGlbUrl`, `content.json`, and media
  fields.

## Exhibit Folder Shape

```txt
apps/web/public/exhibits/work_001/
  content.json
  work_001.source.glb
  space_work_001.glb
  focus_work_001.glb
  work_001.report.json
```

## Model Budgets

- `space_<exhibitId>.glb`: loaded inside SPACE. Per-model limits are checked by `apps/web/tests/exhibits/scene-assets.test.mjs`.
- `focus_<exhibitId>.glb`: loaded inside Focus, target <= 150k triangles.
- `<exhibitId>.source.glb`: preserved source export used for regeneration.

## Manifest Contract

```json
{
  "scene": {
    "distanceCenter": [0, 0, 0],
    "modelUrl": "/exhibits/work_001/space_work_001.glb",
    "placement": {
      "snap": "none",
      "heightOffset": 0,
      "yawOffsetDeg": 0
    },
    "load": {
      "unloadDistance": 60
    }
  }
}
```

- `distanceCenter` is the authored world-space center used for distance-based
  mount/unmount.
- `modelUrl` points to the single SPACE runtime model.
- `placement.snap: "none"` keeps authored world coordinates.
- Runtime no longer switches between multiple LOD files.
- Loaded scene exhibit roots and children receive `userData.exhibitId`, so
  raycast, hover label, and Focus behavior continue to use the existing
  `exhibitId` contract.

## Scripts

```bash
npm run exhibits:validate
npm run exhibits:cache
npm run exhibits:models -- apps/web/public/exhibits/work_001/work_001.source.glb --force
```

- `exhibits:validate` checks scene manifest entries, SPACE model files, and
  prevents embedded `exhibit_*` nodes in `space_main.glb`.
- `exhibits:cache` writes `generated-exhibit-placement.json` with world
  placement metadata.
- `exhibits:models` uses Blender Decimate to generate the SPACE and Focus
  models from the source GLB for UABB and 3D Printing. For Tree Habitat that
  input refreshes only Focus and preserves the independently generated SPACE record.

### Rhino sources for the two SPACE models

From the repository root, pass the two original Rhino files to the respective
builds. The Tree Habitat placement reference supplies registration and authored
display selection. The triangles come from `TOWER.3dm`. Lunar Station extraction
reads the render meshes saved with the original Rhino layers. Install the workspace
Node dependencies and use Python with rhino3dm, NumPy and SciPy for these builds.
Detailed source checks, mesh budgets and browser evidence are in the
[refinement report](design/exhibit-mesh-refinement/README.md).

```powershell
python scripts/build-tree-habitat-space.py --source "<source>/TOWER.3dm" --reference "<source>/TOWER mesh - space.3dm"
python scripts/extract-lunar-rhino-mesh.py --source "<source>/LUNARBASE for SPACE.3dm" --output-dir "<staging>" --space-buffers
node scripts/build-lunar-space-from-rhino.mjs "<staging>" apps/web/public/exhibits/arch_lunar_station/space_arch_lunar_station.glb docs/assets/lunar-station/space-mesh-report.json
```

## QA Checklist

- Aim at scene exhibits and confirm hover label + Focus click still work.
- Move beyond `unloadDistance` and back inside range; the model should unload
  and remount without visible LOD popping.
- Watch the debug overlay `exhibit` row for `exhibitId / world / space /
  mounted`.
- Run `npm run verify:quick` before committing.

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { cssRule, declarationValue } from "../helpers/cssAssertions.mjs";
import { projectPath, readProjectFile, readSourceFile, readWebFile } from "../helpers/projectPaths.mjs";

/** Paused visitor guide: both layers share the same visibility and pose sources. */

const hud = readSourceFile("space/SpaceHud.tsx");
const desktop = readSourceFile("pages/SpaceDesktopExperience.tsx");
const questHud = readSourceFile("space/quests/SpaceQuestHud.tsx");
const quests = readSourceFile("space/quests/spaceQuests.ts");
const selection = readSourceFile("space/quests/spaceQuestSelection.ts");
const sensors = readSourceFile("space/quests/spaceQuestSensors.ts");
const projector = readSourceFile("scenes/projector/SpaceProjectorInstallation.tsx");
const screenTarget = readSourceFile("scenes/exhibits/ExhibitRaycast.tsx");
const minimap = readSourceFile("space/minimap/SpaceMinimap.tsx");
const minimapModel = readSourceFile("space/minimap/minimapModel.ts");
const minimapCamera = readSourceFile("space/minimap/minimapCamera.ts");
const i18n = readSourceFile("i18n/i18n.ts");
const css = readSourceFile("styles/global.css");
const packageJson = JSON.parse(readProjectFile("package.json"));

// --- SpaceHud 挂载与可见性门 ---
for (const widget of ["SpaceQuestHud", "SpaceMinimap"]) {
  assert.ok(hud.includes(widget), `SpaceHud must mount ${widget}`);
}
const visibility = hud.match(/const widgetsVisible = ([^;]+);/)?.[1] ?? "";
assert.doesNotMatch(visibility,/pointerLocked|onboardingCompleted/,"Once inside the hall, walking and pausing share the same HUD.");
assert.equal(hud.match(/visible=\{widgetsVisible && pastEntrance\}/g)?.length, 2);
assert.doesNotMatch(cssRule(css, ".space-minimap__canvas"), /(?:^|\s)filter\s*:/,
  "Keep the minimap silhouette in the 3D pass to avoid a filter stall at the doorway");
assert.match(desktop, /if \(!pastEntrance && pose\.position\[2\] >= -21\.784\) setPastEntrance\(true\)/);
for (const gate of ["entered", "routeBlocked","overlayOpen", "rendererFailed"]) {
  assert.ok(visibility.includes(gate), `SpaceHud visibility gate must include ${gate}`);
}

// --- SpaceDesktopExperience:探索提示事件复用既有链路,pose ≤10Hz 且不进 React state ---
for (const hook of [
  "spaceExplorationStore.enterGallery",
  'type: "pose-sampled"',
  'type: "work-opened"',
  'type: "work-targeted"',
  'type: "stillness-reset"',
]) {
  assert.ok(desktop.includes(hook), `SpaceDesktopExperience must dispatch ${hook}`);
}
assert.match(desktop, /SPACE_EXPLORATION_POSE_INTERVAL_MS\s*=\s*100/, "pose 事件必须节流到 10Hz");
for (const retiredJumpToken of ["leave_the_floor", "jump-unlocked", "space.jumpUnlocked"]) {
  assert.ok(!desktop.includes(retiredJumpToken), `desktop must retire ${retiredJumpToken}`);
  assert.ok(!selection.includes(retiredJumpToken), `selection must retire ${retiredJumpToken}`);
  assert.ok(!sensors.includes(retiredJumpToken), `sensors must retire ${retiredJumpToken}`);
  assert.ok(!i18n.includes(retiredJumpToken), `i18n must retire ${retiredJumpToken}`);
}
assert.ok(desktop.includes("poseRef={latestSpacePoseRef}"), "pose ref 必须透传给 SpaceHud");
assert.ok(!desktop.includes("questStore"), "旧 quest store 引用必须清干净");

// --- 探索提示 store/抽取/传感器 ---
for (const token of [
  "createSpaceExplorationStore",
  "spaceExplorationStore",
  "enterGallery",
]) {
  assert.ok(quests.includes(token), `exploration store missing ${token}`);
}
assert.doesNotMatch(quests,/maybeActivateAt|notifyOnboardingCompleted|isInDownhillCorridor/,"Entering the gallery must load the day's targets without requiring a corridor crossing");
assert.ok(selection.includes("selectExplorationTasks") && selection.includes("SPACE_EXPLORATION_POOL"));
assert.ok(
  quests.includes("SPACE_EXPLORATION_STORAGE_KEY") && quests.includes("formatSpaceResumeLocalDate"),
  "探索提示按 daily resume 同款同日持久化(刷新后续玩)",
);
assert.ok(
  !selection.includes("localStorage") && !sensors.includes("localStorage"),
  "抽取与传感器不直接读写存储",
);

// --- 事件源:投影实际切换 / 作品墙进入视线 ---
assert.ok(projector.includes('"projector-slide-changed"'), "投影必须在画面真正切换后投递事件");
assert.ok(screenTarget.includes('"gallery-screen-viewed"'), "作品墙应在准星命中时投递事件");

// --- HUD 文案:i18n runtime 增量,只显示暗示性名称 ---
assert.ok(questHud.includes('"space.exploration.label"'), "HUD 标题走 i18n");
assert.ok(questHud.includes("space.exploration.tasks."), "任务名走 i18n 动态键");
for (const copy of [
  "EXPLORE",
  "THE LONG WAY",
  "WHAT'S ABOVE",
  "LET THE ROOM SETTLE",
  "THREE ENCOUNTERS",
  "DON'T LOOK AWAY",
  "NEXT SCENE",
  "IN THE FRAME",
  "漫长路径",
  "入画",
]) {
  assert.ok(i18n.includes(copy), `i18n runtime augmentation must define ${copy}`);
}
assert.ok(!questHud.includes("Toast"), "探索提示不使用 toast");

// --- 小地图渲染边界:独立 renderer,不进主 Canvas 的 R3F 帧循环/后处理 ---
assert.ok(minimap.includes("createWebGPURenderer"), "小地图必须复用叠层 renderer 工厂");
assert.ok(!minimap.includes("useFrame"), "小地图不得使用 R3F useFrame(会抢占主渲染循环)");
assert.ok(!minimap.includes("GalleryRenderPipeline"), "小地图不得触碰主后处理管线");
assert.match(minimap,/dotTarget\.project\(camera\)/, "Use the actual camera for the live position mark");
assert.ok(
  minimap.includes("SPACE_MINIMAP_LAYER_OPACITY") && minimap.includes('THREE.Color("#ffffff")') &&
    minimap.includes("palette.finishes.blue.color"),
  "透明地图保留楼层与墙面的深浅层次",
);
assert.ok(
  minimapModel.includes("buildSpaceMinimapModel") && minimapModel.includes("buildSpaceHologramModel"),
  "运行时剥离与离线 GLB 两条实现路径必须并存保留",
);
assert.ok(
  minimap.includes("SPACE_MINIMAP_GLB_URL") && minimap.includes("SPACE_MINIMAP_SOURCE"),
  "地图模型来源必须经 SPACE_MINIMAP_SOURCE 显式切换",
);
assert.ok(
  existsSync(projectPath("apps/web/public/models/space_minimap_strip.glb")),
  "由 minimap:generate 生成的 space_minimap_strip.glb 必须随代码一并提交",
);
assert.ok(
  minimap.includes("resolveSpaceMinimapFloorAt") && minimap.includes("SPACE_MINIMAP_PIECE_HIGHLIGHT"),
  "地图必须做站立面检测并以墨绿半透明点亮",
);
assert.ok(
  minimap.includes("easeOutBack") && minimap.includes("easeInOutCubic"),
  "点亮/熄灭必须是非线性补间",
);
const floorDetect = readSourceFile("space/minimap/minimapFloorDetect.ts");
assert.ok(
  floorDetect.includes("SPACE_MINIMAP_FEET_OFFSET") && floorDetect.includes("resolveSpaceMinimapFloorAt"),
  "站立检测必须是纯空间判定的独立可测模块",
);
const exportTool = readWebFile("tools/export-space-minimap.ts");
assert.ok(
  exportTool.includes('MAP_${piece.kind === "stair" ? "STAIR" : "FLOOR"}_'),
  "生成脚本必须逐块导出楼板/楼梯节点",
);
assert.ok(
  packageJson.scripts["minimap:generate"] === "node scripts/generate-space-minimap-glb.mjs",
  "展厅更新后同步小地图的生成脚本必须注册",
);
assert.match(minimap,/space-minimap__visitor/, "Place the location mark above the building so walls cannot obscure it");
assert.match(minimapModel, /"ARCH_"/);
assert.doesNotMatch(minimapModel, /"COL_|"EXHIBITS_/, "地图模型不得包含碰撞体与展品前缀");
assert.ok(minimapCamera.includes("spaceMinimapAzimuthForYaw"), "方位角映射必须是独立可测函数");
assert.ok(
  minimapCamera.includes("resolveSpaceMinimapElevationRad") &&
    minimap.includes("resolveSpaceMinimapElevationRad"),
  "地图仰角必须经独立函数轻微跟随玩家 pitch",
);

// --- 探索提示 CSS 规格 ---
assert.equal(declarationValue(cssRule(css, ".space-quests__check"), "width"), "8px", "方格 7-8px");
assert.equal(
  declarationValue(cssRule(css, ".space-quests__check"), "background"),
  "transparent",
  "未完成方格必须空心",
);
{
  const doneCheck = cssRule(css, ".space-quests__row[data-done] .space-quests__check");
  assert.equal(declarationValue(doneCheck, "background"), "var(--space-signal)", "完成方格填入位置标记色");
  const doneLabel = cssRule(css, ".space-quests__row[data-done] .space-quests__label");
  assert.equal(declarationValue(doneLabel, "opacity"), "0.68", "完成项需要在浅色纸上清晰可读");
  assert.doesNotMatch(doneLabel, /font-weight:/, "完成项通过勾选和透明度区分，保留 SPACE Ink 的原字重");
  const check = cssRule(css, ".space-quests__check");
  assert.match(declarationValue(check, "transition"), /160ms/, "方格填充过渡约 160ms");
  const label = cssRule(css, ".space-quests__label");
  assert.match(declarationValue(label, "transition"), /180ms/, "文字淡化过渡约 180ms");
  const frame = cssRule(css, ".space-quests__frame");
  assert.doesNotMatch(frame,/background|box-shadow/,"Keep the exploration list directly on the view");
  assert.equal(declarationValue(cssRule(css, ".space-quests__row"), "color"), "var(--space-ink)");
  assert.doesNotMatch(doneLabel, /text-decoration|display:\s*none/, "完成的地点也保留原来的名称");
}

for (const rule of css.matchAll(/([^{}]+)\{([^{}]+)\}/g)) {
  if (!/\.space-(?:quests|mini(?:map)__location|exhibit-hint|onboarding-sign|toast)/.test(rule[1])) continue;
  assert.doesNotMatch(rule[2], /text-shadow|-webkit-text-stroke|paint-order/,
    "Keep gallery text clear of strokes and halos: " + rule[1].trim());
}
assert.match(cssRule(css, ".space-minimap__location"),
  /calc\(var\(--space-minimap-base, 82%\) \+ clamp\(23px, 1\.55vw, 32px\)\)/,
  "Allow extra space below the projected plan at every viewing angle.");

// --- 小地图 CSS ---
assert.match(css, /\.space-quests\s*\{[\s\S]*?z-index:\s*9;/, "quest panel stays below the topbar");
assert.match(css, /\.space-minimap\s*\{[\s\S]*?z-index:\s*9;/, "minimap stays below the topbar");
{
  const minimapRule = /\.space-minimap\s*\{([^}]*?)\}/.exec(css)?.[1] ?? "";
  for(const selector of [".space-minimap",".space-minimap__canvas",".space-minimap__location",".space-quests"]){
    assert.doesNotMatch(cssRule(css,selector), /background(?:-color)?\s*:|box-shadow:/,selector+" should never have a backing panel");
  }
  assert.ok(minimapRule);
  assert.match(minimap,/renderer\.setClearColor\(0x000000,\s*0\)/);
  assert.ok(!css.includes(".space-minimap__frame") && !css.includes(".space-minimap__label"));
}

// --- 测试注册(仓库约定:脚本显式枚举测试文件) ---
for (const file of [
  "space-quests.test.mjs",
  "space-quest-selection.test.mjs",
  "space-quest-sensors.test.mjs",
  "space-minimap.test.mjs",
  "space-minimap-floor-detect.test.mjs",
]) {
  assert.match(packageJson.scripts["test:unit"], new RegExp(file.replace(".", "\\.")), `${file} 必须注册进 test:unit`);
}
assert.match(packageJson.scripts["test:contracts"], /space-hud-widgets\.contract-test\.mjs/);

console.log("space HUD widgets contract tests passed");

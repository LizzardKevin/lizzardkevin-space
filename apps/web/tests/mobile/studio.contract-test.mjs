import assert from "node:assert/strict";
import { readSourceFile } from "../helpers/projectPaths.mjs";

const shell = readSourceFile("app/MobileApp.tsx");
const reader = readSourceFile("pages/MobileExperience.tsx");
const player = readSourceFile("mobile/StudioPlayer.tsx");
const studio = readSourceFile("mobile/Studio.tsx");
const style = readSourceFile("mobile/studio.css");
const session = readSourceFile("mobile/studioSession.ts");
assert.match(session, /webglcontextcreationerror/, "Handle devices that cannot initialise graphics before the scene attaches.");
assert.match(session, /webglcontextlost/);
assert.match(session, /fenceSync[\s\S]*clientWaitSync/, "Do not expose an unfinished frame on slow devices.");
assert.match(player, /data.ticket === ticket.current/, "Only a draw at the latest viewport size may uncover the player.");
for (const file of [shell, reader, studio, player, style, readSourceFile("styles/global.css"),
  readSourceFile("mobile/reading.css")]) {
  assert.doesNotMatch(file, /mobile-terminal|mobile-start-menu|MobileTerminal|mobileTabSwipe|space-cli|\$ cat |\$ grep |Skills\.md|Soul\.md/i,
    "Touch devices open STUDIO directly. Keep command prompts and document-wide tab gestures out of production.");
}
assert.match(shell, /<MobileExperience/);
assert.match(reader, /<Studio visible=\{visible\}/);
assert.match(reader, /usePageLanguage\(\)/, "Phone language changes must render immediately without another tap");
assert.match(reader, /i18n\.changeLanguage/);
assert.match(reader, /save\("lang", next\)/);
assert.doesNotMatch([reader, shell, player, studio].join("\n"), /\/scroll\/|\/works\/[A-Z]|\/archive\/|mobileArchive|MobileProjectItem/);
assert.match(studio, /replace: opened/);
assert.match(studio, /<MediaDrawer/);
assert.doesNotMatch(studio, /<WorkIndex|<RecordShelf/);
assert.match(studio, /<StudioIntro/);
assert.match(studio, /<ProjectionReader/);
assert.match(reader, /changeStudioTheme/);
assert.match(session, /rig\.previewWork/);
assert.match(style, /safe-area-inset-bottom/);
assert.match(style, /orientation: landscape/);
assert.match(style, /prefers-reduced-motion/);
assert.match(player, /event\.origin !== "null"/);
assert.match(player, /event\.source !== iframe\.current\?\.contentWindow/);
assert.match(player, /sandbox="allow-scripts allow-downloads"/);
assert.doesNotMatch(player, /allow-same-origin|srcDoc|dangerouslySetInnerHTML|SPACE_MACHINE_FILE/);
assert.match(player, /const source = studioUrl\(true\)/);
assert.doesNotMatch(player, /X-Space-Player|local-machine|\bHEAD\b|isLocal|location\.hostname/);
const projection=readSourceFile("mobile/ProjectionReader.tsx");
assert.match(projection, /<Photographs/);
assert.match(player, /className="studio-poster"/);
assert.doesNotMatch(player, /MobileCloudArt|onLoad=\{.*!channel/);
assert.match(player, /phase === "paper" && seenPreview && <img/, "Never expose a static machine while waiting for its rotation controls");
assert.match(style, /data-cabinet="angles".*\.studio-poster/);
assert.match(projection, /<ArchiveText/);
assert.match(session, /desk\.openWork/);
assert.match(session, /if \(!width \|\| !height\) return false;[\s\S]*display\(pendingSelection\)/);
console.log("Mobile STUDIO and sandbox checks passed");

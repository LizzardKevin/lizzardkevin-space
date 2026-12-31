#!/usr/bin/env node
/**
 * 构建 apps/web 并打包为可发给朋友本地试玩的 zip（仅静态文件 + 启动说明）。
 */
import {
  copyFileSync,
  createWriteStream,
  mkdirSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";
import yazl from "yazl";
import { repoRoot } from "../helpers/projectPaths.mjs";

const root = repoRoot;
const webDir = join(root, "apps/web");
const distDir = join(webDir, "dist");
const releaseName = "LizzardKevin-Space-test";
const releaseDir = join(root, "release", releaseName);
const zipPath = join(root, "release", `${releaseName}.zip`);

function toZipPath(path) {
  return path.split("\\").join("/");
}

function addDirectoryToZip(zipfile, sourceDir, packageRootName) {
  for (const entry of readdirSync(sourceDir)) {
    const fullPath = join(sourceDir, entry);
    const stats = statSync(fullPath);
    if (stats.isDirectory()) {
      addDirectoryToZip(zipfile, fullPath, packageRootName);
      continue;
    }
    if (!stats.isFile()) continue;
    const pathInPackage = toZipPath(join(packageRootName, relative(releaseDir, fullPath)));
    zipfile.addFile(fullPath, pathInPackage);
  }
}

function copyDirectory(sourceDir, targetDir) {
  mkdirSync(targetDir, { recursive: true });
  for (const entry of readdirSync(sourceDir)) {
    const sourcePath = join(sourceDir, entry);
    const targetPath = join(targetDir, entry);
    const stats = statSync(sourcePath);
    if (stats.isDirectory()) {
      copyDirectory(sourcePath, targetPath);
      continue;
    }
    if (stats.isFile()) {
      copyFileSync(sourcePath, targetPath);
    }
  }
}

async function writeZipArchive(sourceDir, targetZipPath) {
  const zipfile = new yazl.ZipFile();
  addDirectoryToZip(zipfile, sourceDir, releaseName);

  await new Promise((resolve, reject) => {
    const output = createWriteStream(targetZipPath);
    zipfile.outputStream.pipe(output);
    zipfile.outputStream.once("error", reject);
    output.once("error", reject);
    output.once("close", resolve);
    zipfile.end();
  });
}

const readme = `LizzardKevin SPACE  ·  王天奕的个人展厅

解压整个文件夹，双击对应系统的启动文件。电脑上需要有 Python 3 或 Node.js。
Windows 用「启动试玩-windows.bat」，macOS 用「启动试玩-mac.command」。
启动后保留运行窗口。若没有自动打开浏览器，请在 Chrome 或 Edge 里打开窗口显示的网址。

选择「进入 SPACE」进入展厅，用 W、A、S、D 行走，用鼠标或方向键转向。
对准画框、展台或屏幕，单击或按回车打开作品。看向转台、摄影书或照片投影时，按 Q 或 E 切换。
按 Esc 使用顶部导航，再点展厅画面继续行走。

选择「进入 STUDIO」操作机箱。打开右上角的作品目录，选择「双生画廊」或翻到第六张唱片的 B 面，点「实机」观看完整片段。
`;

const startMacSh = `#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if command -v python3 >/dev/null 2>&1; then
  exec python3 -B preview-space.py
fi
if command -v npx >/dev/null 2>&1; then
  exec npx --yes serve --no-clipboard -l tcp://127.0.0.1:\${PORT:-8080}
fi
echo "请安装 Python 3 或 Node.js 后再运行"
read -r -p "按回车退出…"
`;

const startMacCommand = `#!/bin/bash
cd "$(dirname "$0")"
exec /bin/bash "./启动试玩-mac.sh"
`;

const startWinBat = `@echo off
cd /d "%~dp0"
if not defined PORT set PORT=8080
where py >nul 2>&1 && py -3 -B preview-space.py && exit /b 0
where python >nul 2>&1 && python -B preview-space.py && exit /b 0
where npx >nul 2>&1 && npx --yes serve --no-clipboard -l tcp://127.0.0.1:%PORT% && exit /b 0
echo Install Python 3 or Node.js, then run again.
pause
`;

console.log("[package] building web…");
execSync("npm run build -w apps/web", { cwd: root, stdio: "inherit" });

rmSync(releaseDir, { recursive: true, force: true });
mkdirSync(releaseDir, { recursive: true });

copyDirectory(distDir, releaseDir);
copyFileSync(join(root, "scripts", "preview-space.py"), join(releaseDir, "preview-space.py"));
// The Node launcher serves the same public resources to the isolated player.
writeFileSync(join(releaseDir, "serve.json"), JSON.stringify({
  directoryListing: false,
  headers: [{
    source: "/{assets,fonts,audio,studio,exhibits,volumes,covers}/**",
    headers: [{ key: "Access-Control-Allow-Origin", value: "null" }],
  }],
}), "utf8");
writeFileSync(join(releaseDir, "测试说明.txt"), readme, "utf8");
writeFileSync(join(releaseDir, "启动试玩-mac.sh"), startMacSh, { utf8: true, mode: 0o755 });
writeFileSync(join(releaseDir, "启动试玩-mac.command"), startMacCommand, { utf8: true, mode: 0o755 });
writeFileSync(join(releaseDir, "启动试玩-windows.bat"), startWinBat.replace(/\r?\n/g, "\r\n"), "utf8");

mkdirSync(join(root, "release"), { recursive: true });
rmSync(zipPath, { force: true });
await writeZipArchive(releaseDir, zipPath);

console.log(`[package] done: ${zipPath}`);

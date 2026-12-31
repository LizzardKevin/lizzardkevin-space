import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

// GitHub Pages applies its hard cap to the complete published site, not the
// gzip transfer size. Its recommendation for source history is advisory.
export const PAGES_LIMIT = 1_000_000_000;
const MAX_BLOB = 100 * 1024 * 1024;

export function checkPageBytes(bytes) {
  if (bytes > PAGES_LIMIT) {
    throw new Error("Pages build exceeds 1 GB (" + bytes + " bytes). Remove unused media from dist before uploading.");
  }
  return PAGES_LIMIT - bytes;
}

export function sourceBytes(list) {
  let bytes = 0;
  for (const entry of list.split("\0")) {
    if (!entry) continue;
    const split = entry.indexOf("\t");
    const size = entry.slice(0, split);
    if (size === "-") continue; // gitlinks
    if (split <= 0 || !/^\d+$/.test(size)) throw new Error("Cannot read Git index file sizes.");
    if (Number(size) > MAX_BLOB) {
      throw new Error(entry.slice(split + 1) + " exceeds GitHub's 100 MiB file limit. Keep the master offline and stage a smaller export.");
    }
    bytes += Number(size);
  }
  return bytes;
}

export function checkPublicationSize(repoRoot, distRoot) {
  let bytes = 0;
  for (const item of readdirSync(distRoot, { withFileTypes: true, recursive: true })) {
    if (item.isFile()) bytes += statSync(join(item.parentPath, item.name)).size;
  }
  const available = checkPageBytes(bytes);
  console.log("Pages output: %d bytes, %d bytes remaining.", bytes, available);
  if (!existsSync(join(repoRoot, ".git"))) return;

  const git = (...args) => execFileSync("git", args, { cwd: repoRoot, encoding: "utf8" });
  const source = sourceBytes(git("ls-files", "-z", "--format=%(objectsize)%x09%(path)"));
  console.log("Git index: %d bytes (uncompressed).", source);
  if (git("rev-parse", "--is-shallow-repository").trim() === "true") {
    console.log("Shallow checkout: history not measured.");
    return;
  }
  const history = Number(git("rev-list", "--objects", "--disk-usage", "HEAD"));
  console.log("Local HEAD history: %d bytes on disk. Remote packing may differ.", history);
  if (history >= PAGES_LIMIT * 0.9) {
    console.warn("Near or above the 1 GB Pages source recommendation. Check the release diff against the public branch before pushing media.");
  }
}

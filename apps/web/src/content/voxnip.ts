import { publicAssetUrl } from "../platform/publicAssets.ts";

export const repository = "https://github.com/LizzardKevin/VoXnip";
export const version = "0.1.2";
export const release = `${repository}/releases/tag/v${version}`;
export const portable = `${repository}/releases/download/v${version}/VoXnip-${version}-windows-x64-portable.zip`;

export function voxnipWordmark(light = false) {
  return publicAssetUrl(`/exhibits/tool_voxnip/brand/VoXnip${light ? "" : "-dark"}.svg`);
}

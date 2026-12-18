import { execFileSync } from "node:child_process";
import { statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ffmpeg from "ffmpeg-static";

const video = new URL("../apps/web/public/exhibits/music_peekaboo_live/video/", import.meta.url);
const input = fileURLToPath(new URL("reel.mp4", video));
const output = fileURLToPath(new URL("cloud-loop.mp4", video));

// Original 60000/1001 fps frame numbers, end exclusive. Start inside the
// vocal shot so the loop seam is ordinary motion, even on the first play.
// Leave out the strobe cuts and crop above the two subtitle lines.
const shots = [
  // start, end, left edge
  [2421, 2661, 384], // vocals
  [2838, 2946, 64],  // bass
  [2946, 3074, 684], // keys
  [3074, 3198, 384], // guitar
  [2061, 2421, 384], // stage and lead-in to the opening frame
];
const start = Math.min(...shots.map(([from]) => from));
// Seek halfway between source frames to avoid rounding past the first one.
// Every second frame plays at 24 fps, about 80% of the live speed.
const seek = ((start - 0.5) * 1001) / 60000;
const labels = shots.map((_, i) => `[s${i}]`);
const filter = [
  `[0:v]split=${shots.length}${labels.join("")}`,
  ...shots.map(([from, to, x], i) =>
    `${labels[i]}trim=start_frame=${from - start}:end_frame=${to - start},` +
    `select='not(mod(n,2))',crop=1152:648:${x}:20,scale=480:270:flags=area,hqdn3d=4:3:6:4,` +
    `setpts=N/(24*TB)[v${i}]`,
  ),
  shots.map((_, i) => `[v${i}]`).join("") + `concat=n=${shots.length}:v=1:a=0[out]`,
].join(";");

execFileSync(ffmpeg, [
  "-hide_banner", "-loglevel", "error", "-y", "-ss", String(seek), "-i", input,
  "-filter_complex", filter, "-map", "[out]", "-an", "-map_metadata", "-1",
  "-r", "24", "-c:v", "libx264", "-preset", "slow", "-crf", "29", "-threads", "4",
  "-pix_fmt", "yuv420p", "-movflags", "+faststart", output,
], { windowsHide: true, stdio: "inherit" });

console.log(`Wrote ${output} (${statSync(output).size} bytes)`);

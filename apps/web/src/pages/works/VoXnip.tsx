import { useEffect, useRef, useState } from "react";
import { portable, release, repository, version, voxnipWordmark } from "../../content/voxnip";
import type { SupportedLanguage } from "../../i18n/resolveInitialLanguage";
import { workVideoPoster } from "./workVideoPoster";
import "./voxnip.css";

export function VoXnipTitle({ title, light }: { title: string; light?: boolean }) {
  return <img className="voxnip-title" src={voxnipWordmark(light)} alt={title} />;
}

function observeDemo(video: HTMLVideoElement | null) {
  if (!video) return;
  const pause = () => { if (document.hidden) video.pause(); };
  document.addEventListener("visibilitychange", pause);
  return () => {
    document.removeEventListener("visibilitychange", pause);
    video.pause();
    video.removeAttribute("src");
    video.load();
  };
}

type Copy = { language: SupportedLanguage };

export function VoXnipDemo({ source, language }: Copy & { source: string }) {
  const zh = language === "zh";
  const player = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);
  useEffect(() => observeDemo(player.current), []);
  const play = () => {
    const video = player.current;
    if (!video) return;
    video.src = source;
    setStarted(true);
    void video.play().catch(() => {
      // Native controls remain available if the browser blocks playback.
    });
  };
  return (
    <figure className="voxnip-demo">
      <div className="voxnip-stage">
        <video ref={player} poster={workVideoPoster("tool_voxnip")}
          controls={started} muted playsInline preload="none"
          aria-label={zh ? "截语演示，截取骑车的鹈鹕，圈注标题、给按钮编号，再放入草稿" :
            "VoXnip demo. Capture a cycling pelican, circle the headline, number the button and prepare a draft."} />
        {!started && <button type="button" onClick={play}>
          <span aria-hidden="true">▶</span> {zh ? "播放演示" : "Play demo"}
        </button>}
      </div>
      <figcaption>{zh
        ? "24 秒无声演示 · 截图、标注、回填草稿三个片段。编程助手界面为模拟画面。"
        : "24 s · Silent. Three clips show capture, annotation and a draft in a simulated coding assistant."}</figcaption>
    </figure>
  );
}

export function VoXnipLinks({ language }: Copy) {
  const zh = language === "zh";
  return (
    <div className="voxnip-links">
      <a href={portable} target="_blank" rel="noopener noreferrer">
        {zh ? "下载基础便携版" : "Download portable ZIP"} · 3.18 MB ↓
      </a>
      <a href={repository} target="_blank" rel="noopener noreferrer">{zh ? "GitHub 源码" : "Source on GitHub"} ↗</a>
      <a href={release} target="_blank" rel="noopener noreferrer">
        {zh ? "全部下载" : "All downloads"} · {version} ↗
      </a>
      <p>{zh
        ? "Windows 11 x64 · 截图和标注无需登录。语音识别需另装 SenseVoice。"
        : "Windows 11 x64 · Capture and annotate without signing in. Voice input requires a separate SenseVoice installation."}</p>
    </div>
  );
}

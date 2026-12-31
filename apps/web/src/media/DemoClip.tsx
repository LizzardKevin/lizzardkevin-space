import { useRef } from "react";
import { createPortal } from "react-dom";
import { publicAssetUrl } from "../platform/publicAssets";
import "./demoClip.css";

export function DemoClip({ zh }: { zh: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const title = zh ? "截语演示" : "VoXnip demo";
  return <>
    <button className="demo-trigger" aria-haspopup="dialog" type="button" onClick={() => {
      dialog.current!.showModal();
      const clip = video.current!;
      clip.src = publicAssetUrl("/exhibits/tool_voxnip/video/showcase.mp4");
      void clip.play().catch(() => { /* Native controls remain available. */ });
    }}>
      <svg width="13" height="14" viewBox="0 0 13 14" aria-hidden="true"><path fill="currentColor" d="M1 1v12l11-6z"/></svg>
      {zh ? "看演示" : "Demo"} · 24s
    </button>
    {createPortal(<dialog ref={dialog} className="work-demo" aria-label={title}
      onClick={event => { if (event.target === dialog.current) dialog.current.close(); }}
      onClose={() => { video.current?.pause(); }}>
      <video ref={video} aria-label={title} controls playsInline muted />
      <footer>
        <span>{zh ? "无声演示 · 编程助手界面为模拟画面" : "Silent demo · Simulated coding assistant"}</span>
        <button type="button" onClick={() => dialog.current?.close()}>{zh ? "关闭" : "Close"} ×</button>
      </footer>
    </dialog>, document.body)}
  </>;
}

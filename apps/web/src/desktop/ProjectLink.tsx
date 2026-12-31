import { useEffect, useState } from "react";
import { useHref } from "react-router-dom";
import { canonicalWorkId, workRoute } from "../app/routeConfig";

export function ProjectLink({ id, zh }: { id: string; zh: boolean }) {
  const href = useHref(workRoute(canonicalWorkId(id)));
  const [copied, setCopied] = useState("");
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(""), 1700);
    return () => window.clearTimeout(timer);
  }, [copied]);
  const label = copied === href ? (zh ? "已复制" : "Copied") : (zh ? "复制作品链接" : "Copy project link");
  return <a href={href} target="_blank" rel="noreferrer" className="work-share" title={label} aria-label={label}
    onClick={e => {
      if (!navigator.clipboard?.writeText || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      const url = e.currentTarget.href;
      void navigator.clipboard.writeText(url).then(() => setCopied(href), () => window.prompt(label, url));
    }}>
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      {copied === href ? <path d="m4 12 5 5 11-11" /> : <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7L12 5m2 6a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7L12 19m-3-4 6-6" />}
    </svg>
  </a>;
}

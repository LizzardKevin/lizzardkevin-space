export function RecordingLink({language}: {language: "zh" | "en"}) {
  return <a className="work-recording" target="_blank" rel="noopener noreferrer"
    href="https://www.bilibili.com/video/BV1X1Mt69Egx/">
    {language === "zh" ? "完整实机演示" : "Full gameplay"} ↗
  </a>;
}

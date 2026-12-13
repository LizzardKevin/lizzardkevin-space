import { useLocation } from "react-router-dom";
import { ScrollPageShell, type SpaceReturnHandler } from "../../scroll/ScrollPageShell";
import { usePageLanguage } from "../../scroll/usePageLanguage";
import { WorkLoop } from "./WorkLoop";

const visits = new Map<string, string>();

export default function WorksIndex({ onNavigateToSpace }: { onNavigateToSpace: SpaceReturnHandler }) {
  const language = usePageLanguage();
  const location = useLocation();
  const heading = language === "zh" ? "作品" : "Works";
  return (
    <ScrollPageShell accent="yellow" pageCode={heading} anchors={[]} background="none"
      onNavigateToSpace={onNavigateToSpace}>
      <WorkLoop language={language} initial={visits.get(location.key) ?? location.state?.previewWork}
        remember={id => {
          visits.set(location.key, id);
          if (visits.size > 100) visits.delete(visits.keys().next().value!);
        }} />
    </ScrollPageShell>
  );
}

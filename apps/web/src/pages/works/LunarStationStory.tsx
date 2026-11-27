import "../../styles/lunar-station-story.css";

const labels = {
  zh: [
    "月面空间站全景", "生态花园", "生态环廊", "居住与生态的连接", "制造与科研的连接",
    "面向中央指挥塔", "从指挥塔眺望月面", "俯瞰中央环形中庭", "四区与共享中枢", "四层平面",
    "两向外立面", "标识四个功能区与楼板的剖面", "四区与中央中枢轴测", "分期建设", "入口到指挥塔的流线",
    "集中观察建筑研究", "月面环境中的空间策略", "模块连接接口", "研究与参考",
  ],
  en: [
    "Lunar station overview", "Ecology garden", "Ecology promenade", "Residence and ecology connection", "Manufacture and science connection",
    "View towards the command tower", "Lunar view from the command tower", "View into the central void", "Four sectors and shared core", "Four floor plans",
    "Two exterior elevations", "Sections showing sectors and floor slabs", "Axonometric of sectors and core", "Phased construction", "Circulation from entrance to command tower",
    "Research into central observation", "Spatial strategies for the Moon", "Modular connection interface", "Research and references",
  ],
};

const references = [
  { title: "UCL Bentham Project · Panopticon", url: "https://www.ucl.ac.uk/laws/research/research-projects/bentham-project/about-jeremy-bentham/panopticon" },
  { title: "Eastern State Penitentiary · History", url: "https://easternstate.org/about/history-of-eastern-state-penitentiary" },
  { title: "NASA · Moon Base Systems", url: "https://www.nasa.gov/moonbase-systems/" },
  { title: "NASA · Pressurized Rover", url: "https://www.nasa.gov/moonbase/pressurized-rover/" },
];

export function LunarStationStory({
  images,
  language,
  onOpenImage,
}: {
  images: string[];
  language: "zh" | "en";
  onOpenImage: (src: string, alt: string) => void;
}) {
  return (
    <section className="lunar-story" id="work-media" aria-label={language === "zh" ? "空间站视角与建筑分析" : "Station views and architectural analysis"}>
      {images.map((src, index) => {
        const alt = labels[language][index] ?? (language === "zh" ? "月面空间站分析" : "Lunar station analysis");
        const isSources = src.includes("11-sources");
        return (
          <figure className="lunar-story__frame" key={src}>
            {isSources ? (
              <>
                <img src={src} alt={alt} width="1920" height="1080" loading="lazy" />
                {references.map((reference, referenceIndex) => (
                  <a
                    key={reference.url}
                    className="lunar-story__source"
                    style={{ top: `${22 + referenceIndex * 16.2}%` }}
                    href={reference.url}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={reference.title}
                  />
                ))}
              </>
            ) : (
              <button type="button" className="lunar-story__open" aria-label={`${language === "zh" ? "放大" : "Enlarge"}：${alt}`} onClick={() => onOpenImage(src, alt)}>
                <img src={src} alt={alt} width="1920" height="1080" loading="lazy" />
              </button>
            )}
          </figure>
        );
      })}
    </section>
  );
}

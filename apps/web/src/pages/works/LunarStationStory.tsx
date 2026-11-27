import "../../styles/lunar-station-story.css";

const imageNames = [
  "01-greenhouse", "02-inner-facade", "03-inner-ring", "04-ring-structure", "05-spaces-grid", "01-organization", "03-elevations",
  "05-axon", "06-phasing", "07-circulation", "08-research", "09-moon-operations", "10-interfaces", "11-sources",
];

const labels = {
  zh: [
    "生态区温室", "面向内环的玻璃立面", "内环结构", "环形结构", "空间视角九宫格", "四区与共享中枢",
    "两向外立面", "四区与中央中枢轴测", "分期建设", "入口到指挥塔的流线",
    "历史环形与放射状平面研究", "月面环境中的空间策略", "模块连接接口", "研究与参考",
  ],
  en: [
    "Ecology sector greenhouse", "Glass facade facing the inner ring", "Inner ring structure", "Ring structures", "Nine station views", "Four sectors and shared core",
    "Two exterior elevations", "Axonometric of sectors and core", "Phased construction", "Circulation from entrance to command tower",
    "Research into historic circular and radial plans", "Spatial strategies for the Moon", "Modular connection interface", "Research and references",
  ],
};

const references = [
  { title: "Bentham's Panopticon · Willey Reveley", url: "https://commons.wikimedia.org/wiki/File:Reveley_Plan_of_Houses_of_Inspection_c._1791.png" },
  { title: "Eastern State Penitentiary · John Haviland", url: "https://commons.wikimedia.org/wiki/File:Eastern_State_Penitentiary_Floor_Plan_1836.png" },
  { title: "Arnhem Dome Prison · J. F. Metzelaar", url: "https://pure.tudelft.nl/ws/files/74381243/buildings_10_00117.pdf" },
  { title: "NASA · Moon Base Systems", url: "https://www.nasa.gov/moonbase-systems/" },
  { title: "NASA · Pressurized Rover", url: "https://www.nasa.gov/moonbase/pressurized-rover/" },
];

export function LunarStationStory({
  images,
  language,
  galleryRef,
  galleryCopies,
  edges,
  looping,
  paused,
  onTogglePause,
  onOpenImage,
}: {
  images: string[];
  language: "zh" | "en";
  galleryRef: (node: HTMLDivElement | null) => void;
  galleryCopies: number;
  edges: { left: boolean; right: boolean };
  looping: boolean;
  paused: boolean;
  onTogglePause: () => void;
  onOpenImage: (src: string, alt: string) => void;
}) {
  return (
    <section className="lunar-story" id="work-media" aria-label={language === "zh" ? "空间站视角与建筑分析" : "Station views and architectural analysis"}>
      <div className="ark-wgallery__track lunar-story__track" ref={galleryRef} data-gallery-edges data-fade-left={edges.left} data-fade-right={edges.right}>
      {Array.from({ length: galleryCopies }, (_, copyIndex) => images.map((src, index) => {
        const filename = src.split(/[?#]/, 1)[0].split("/").pop()?.replace(/\.[^.]+$/, "") ?? "";
        const labelIndex = imageNames.indexOf(filename);
        const alt = labels[language][labelIndex] ?? `${language === "zh" ? "月面空间站图集" : "Lunar station image"} ${index + 1}`;
        const isSources = src.includes("11-sources");
        return (
          <figure className="lunar-story__frame" key={`${copyIndex}:${src}`} aria-hidden={copyIndex > 0 || undefined}>
            {isSources ? (
              <>
                <img src={src} alt={alt} width="1920" height="1080" loading="lazy" draggable={false} />
                {references.map((reference, referenceIndex) => (
                  <a
                    key={reference.url}
                    className="lunar-story__source"
                    style={{ top: `${19.35 + referenceIndex * 14.35}%` }}
                    href={reference.url}
                    target="_blank"
                    rel="noreferrer"
                    tabIndex={copyIndex > 0 ? -1 : 0}
                    aria-label={reference.title}
                  />
                ))}
              </>
            ) : (
              <button type="button" className="lunar-story__open" tabIndex={copyIndex > 0 ? -1 : 0} aria-label={`${language === "zh" ? "放大" : "Enlarge"}：${alt}`} onClick={() => onOpenImage(src, alt)}>
                <img src={src} alt={alt} width="1920" height="1080" loading="lazy" draggable={false} />
              </button>
            )}
          </figure>
        );
      }))}
      </div>
      {looping ? (
        <div className="lunar-story__tools">
          <button type="button" className="ark-wgallery__pause" onClick={onTogglePause}>
            {paused ? (language === "zh" ? "继续自动滚动" : "Resume auto-scroll") : (language === "zh" ? "暂停自动滚动" : "Pause auto-scroll")}
          </button>
        </div>
      ) : null}
    </section>
  );
}

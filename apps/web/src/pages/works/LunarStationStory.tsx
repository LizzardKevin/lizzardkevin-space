import "../../styles/lunar-station-story.css";

const references = [
  { title: "Bentham's Panopticon · Willey Reveley", url: "https://commons.wikimedia.org/wiki/File:Reveley_Plan_of_Houses_of_Inspection_c._1791.png" },
  { title: "Eastern State Penitentiary · John Haviland", url: "https://commons.wikimedia.org/wiki/File:Eastern_State_Penitentiary_Floor_Plan_1836.png" },
  { title: "Arnhem Dome Prison · J. F. Metzelaar", url: "https://pure.tudelft.nl/ws/files/74381243/buildings_10_00117.pdf" },
  { title: "NASA · Moon Base Systems", url: "https://www.nasa.gov/moonbase-systems/" },
  { title: "NASA · Pressurized Rover", url: "https://www.nasa.gov/moonbase/pressurized-rover/" },
];

export function LunarStationStory({
  images,
  captions,
  language,
  galleryRef,
  galleryCopies,
  edges,
  onOpenImage,
}: {
  images: string[];
  captions?: string[];
  language: "zh" | "en";
  galleryRef: (node: HTMLDivElement | null) => void;
  galleryCopies: number;
  edges: { left: boolean; right: boolean };
  onOpenImage: (button: HTMLButtonElement) => void;
}) {
  return (
    <section className="lunar-story" id="work-media" aria-label={language === "zh" ? "空间站视角与建筑分析" : "Station views and architectural analysis"}>
      <div className="ark-wgallery__track lunar-story__track" ref={galleryRef} data-gallery-edges data-fade-left={edges.left} data-fade-right={edges.right}>
      {Array.from({ length: galleryCopies }, (_, copyIndex) => images.map((src, index) => {
        const alt = captions?.[index] ?? `${language === "zh" ? "月面空间站图集" : "Lunar station image"} ${index + 1}`;
        const isSources = src.includes("11-sources");
        return (
          <figure className="lunar-story__frame" key={`${copyIndex}:${src}`} aria-hidden={copyIndex > 0 || undefined}>
            <button type="button" className="lunar-story__open" tabIndex={copyIndex > 0 ? -1 : 0} aria-label={`${language === "zh" ? "放大" : "Enlarge"} ${alt}`} onClick={event => onOpenImage(event.currentTarget)}>
              <img src={src} alt={alt} width="1920" height="1080" loading="lazy" draggable={false} />
            </button>
            {isSources && references.map((reference, referenceIndex) => (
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
          </figure>
        );
      }))}
      </div>
    </section>
  );
}

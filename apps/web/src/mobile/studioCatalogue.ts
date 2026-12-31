import collection from "../space/volume/collection.json" with { type: "json" };
import { exhibitIndexLabels, exhibitTitleOverrides, generatedExhibitLabels } from "../generated/exhibitLabels.generated.ts";

// Use the same physical order, titles and selected photographs as the gallery.
const vinyl = ["#b8d75c", "#544897", "#e86650", "#68ceb9", "#6353b6", "#ecd366",
  "#c96391", "#8ed4e6", "#eea853", "#276d61", "#e97b92", "#3854a2"];
const usb = ["#8872be", "#65afe1", "#f68041"];

// Only the selected card prints its subject on the tray. The spines stay short.
function subject(id: keyof typeof collection) {
  switch (id) {
    case "arch_uabb_exhibit": return { zh: "城市研究", en: "Urban research" };
    case "arch_3d_printing_architecture": return { zh: "建造工艺", en: "Fabrication" };
    case "arch_lunar_station": return { zh: "关卡设计", en: "Level design" };
    case "arch_mongolia_new_city": return { zh: "城市设计", en: "Urban design" };
    case "game_twin_gallery": return { zh: "关卡原型", en: "Level prototype" };
    case "music_peekaboo_live": return { zh: "现场演出", en: "Live music" };
    case "photo_nyc_storybook": return { zh: "摄影书", en: "Photo book" };
    case "tool_voxnip": return { zh: "截图工具", en: "Screenshot tool" };
    case "game_shenzhen_waters":
    case "game_detective_study": return { zh: "游戏", en: "Game" };
    default: return { zh: "建筑设计", en: "Architecture" };
  }
}

export const catalogue = (Object.keys(collection) as (keyof typeof collection)[]).map(id => {
  const selection = collection[id];
  const { medium, number } = selection;
  const index = Number.parseInt(number, 10) - 1;
  const color = medium === "vinyl" ? vinyl[index * 2 + Number(number.endsWith("B"))]
    : medium === "usb" ? usb[index] : "#657ab5";
  const code = (medium === "vinyl" ? "LP" : medium.toUpperCase()) + " " + number;
  const spine = generatedExhibitLabels[id];
  return { ...selection, id, title: exhibitTitleOverrides[id] ?? spine, spine, subject: subject(id), indexLabel: exhibitIndexLabels[id], code, color };
});

export type StudioItem = typeof catalogue[number];

export function neighbour(id: string, direction: 1 | -1) {
  const index = catalogue.findIndex(item => item.id === id);
  return catalogue[(index + direction + catalogue.length) % catalogue.length].id;
}

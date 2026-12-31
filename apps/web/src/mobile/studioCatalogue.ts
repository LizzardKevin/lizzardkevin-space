import collection from "../space/volume/collection.json" with { type: "json" };
import { exhibitIndexLabels, generatedExhibitLabels } from "../generated/exhibitLabels.generated.ts";

// Use the same physical order, titles and selected photographs as the gallery.
// The reserved 06B face has no entry.
const vinyl = ["#b8d75c", "#544897", "#e86650", "#68ceb9", "#6353b6", "#ecd366",
  "#c96391", "#8ed4e6", "#eea853", "#276d61", "#e97b92"];
const usb = ["#8872be", "#65afe1", "#f68041"];

export const catalogue = (Object.keys(collection) as (keyof typeof collection)[]).map(id => {
  const selection = collection[id];
  const { medium, number } = selection;
  const index = Number.parseInt(number, 10) - 1;
  const color = medium === "vinyl" ? vinyl[index * 2 + Number(number.endsWith("B"))]
    : medium === "usb" ? usb[index] : "#657ab5";
  const code = (medium === "vinyl" ? "LP" : medium.toUpperCase()) + " " + number;
  return { ...selection, id, title: generatedExhibitLabels[id], indexLabel: exhibitIndexLabels[id], code, color };
});

export type StudioItem = typeof catalogue[number];

export function neighbour(id: string, direction: 1 | -1) {
  const index = catalogue.findIndex(item => item.id === id);
  return catalogue[(index + direction + catalogue.length) % catalogue.length].id;
}

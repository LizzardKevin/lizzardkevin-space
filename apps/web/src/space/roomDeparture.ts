import { createContext } from "react";
import type { GalleryDeparture } from "./roomMotion";

export const RoomDeparture = createContext<GalleryDeparture | null>(null);

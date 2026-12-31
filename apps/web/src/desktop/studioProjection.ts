import { createContext } from "react";
import type collection from "../space/volume/collection.json";

export type Projection = { id: keyof typeof collection; index: number };

export const StudioProjection = createContext<Projection | null>(null);

import { createContext } from "react";
export const AsciiContext = createContext<{
  phase: "enter" | "exit" | "hidden";
  epoch: string;
  enterSeconds?: number;
  enterOpacityFloor?: number;
  maxFrameStepMs?: number;
}>({ phase: "enter", epoch: "initial" });

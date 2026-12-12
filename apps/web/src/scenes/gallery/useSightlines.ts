import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useRef } from "react";
import type { Object3D } from "three";
import { mountSightlines } from "./gallerySightlines";

export function useSightlines(root: Object3D | null) {
  const visibility = useRef<ReturnType<typeof mountSightlines> | null>(null);
  useLayoutEffect(() => {
    if (!root) return;
    const view = mountSightlines(root);
    visibility.current = view;
    return () => {
      view.restore();
      visibility.current = null;
    };
  }, [root]);
  useFrame(({ camera }) => visibility.current?.update(camera.position));
}

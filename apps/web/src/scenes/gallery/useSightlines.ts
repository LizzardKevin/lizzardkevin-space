import { useFrame, useThree } from "@react-three/fiber";
import { useLayoutEffect, useRef } from "react";
import type { Object3D } from "three";
import { queueGalleryMaterials } from "../../rendering/prepareGalleryMaterials";
import { mountSightlines } from "./gallerySightlines";
import { mountExhibitDetail } from "../exhibits/exhibitDetail";

export function useSightlines(root: Object3D | null) {
  const scene = useThree((state) => state.scene);
  const visibility = useRef<ReturnType<typeof mountSightlines> | null>(null);
  const detail = useRef<ReturnType<typeof mountExhibitDetail> | null>(null);
  useLayoutEffect(() => {
    if (!root) return;
    const dequeue = queueGalleryMaterials(scene, root);
    const view = mountSightlines(root);
    const levels = mountExhibitDetail(root);
    detail.current = levels;
    visibility.current = view;
    return () => {
      dequeue();
      levels.restore();
      detail.current = null;
      view.restore();
      visibility.current = null;
    };
  }, [scene, root]);
  useFrame(({ camera, viewport, size }) => {
    visibility.current?.update(camera.position);
    detail.current?.update(
      camera.position,
      size.height * viewport.dpr * camera.projectionMatrix.elements[5] * 0.5,
    );
  });
}

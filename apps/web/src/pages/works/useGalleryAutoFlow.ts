import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { bindGalleryMotion } from "./useDragScroll";
import "../../styles/gallery-edge-fade.css";


/** One owner for drag, momentum, native scroll reconciliation and automatic flow. */
export function useGalleryAutoFlow({ itemCount, identity, paused = false }: {
  itemCount: number; identity: string | undefined; paused?: boolean;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const motionRef = useRef<ReturnType<typeof bindGalleryMotion> | null>(null);
  const [mountVersion, setMountVersion] = useState(0);
  const galleryRef = useCallback((node: HTMLDivElement | null) => {
    trackRef.current = node;
    setMountVersion(version => version + 1);
  }, []);
  const [copies, setCopies] = useState(2);
  const [edges, setEdges] = useState({ left: false, right: false });
  const looping = itemCount >= 2 && !(import.meta.env.DEV && new URLSearchParams(location.search).get("wpGalleryFlow") === "0");

  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!track || itemCount < 2) return;
    const motion = bindGalleryMotion(track, {
      itemCount, looping,
      onCopyCount: setCopies,
      onEdgesChange: setEdges,
    });
    motionRef.current = motion;
    return () => {
      motion.dispose();
      motionRef.current = null;
    };
  }, [mountVersion, itemCount, identity, looping]);
  useLayoutEffect(() => { motionRef.current?.setPaused(paused); });
  return { galleryRef, galleryCopies: looping ? Math.max(2, copies) : 1, looping, edges };
}

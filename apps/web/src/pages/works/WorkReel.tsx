import { useEffect } from "react";
import { useFilmSound } from "./useFilmSound";
import { prefersReducedMotion } from "../../scroll/prefersReducedMotion";

/** A reel can be its own cover, with playback tied to its visibility. */
export function WorkReel({ source, poster, title, mobile = false }: { source: string; poster?: string; title: string; mobile?: boolean }) {
  const ref = useFilmSound(source);
  useEffect(() => {
    const reel = ref.current;
    if (!reel || mobile) return;
    let visible = false,
      resume = !prefersReducedMotion();
    const sync = () => {
      if (document.hidden || !visible) {
        if (!reel.paused) {
          resume = true;
          reel.pause();
        }
      } else if (resume) {
        resume = false;
        void reel.play().catch(() => {
          /* Native controls remain available. */
        });
      }
    };
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.intersectionRatio > 0.25;
        sync();
      },
      { threshold: [0, 0.25] },
    );
    observer.observe(reel);
    document.addEventListener("visibilitychange", sync);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
      reel.pause();
    };
  }, [source, ref, mobile]);
  return (
      <video
        ref={ref}
        controls
        loop={!mobile}
        muted={!mobile}
        playsInline
        preload="none"
        aria-label={title}
        src={source}
        poster={poster}
      />
  );
}

import { useEffect } from "react";
import { useFilmSound } from "./useFilmSound";
import { prefersReducedMotion } from "../../scroll/useLenisScroll";

/** A single playable source doubles as the cover for the two film exhibits. */
export function WorkReel({ source, poster, title }: { source: string; poster?: string; title: string }) {
  const ref = useFilmSound(source);
  useEffect(() => {
    const reel = ref.current;
    if (!reel) return;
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
  }, [source, ref]);
  return (
    <div className="work-reel">
      <video
        ref={ref}
        controls
        loop
        muted
        playsInline
        preload="none"
        aria-label={title}
        src={source}
        poster={poster}
      />
    </div>
  );
}

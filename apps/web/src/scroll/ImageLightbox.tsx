import { createPortal } from "react-dom";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type JSX,
} from "react";
import { bindImageGestures } from "./imageGestures";
import { thumbnailFrame, type GalleryImage } from "./galleryImageFlight";
import "../styles/scroll-lightbox.css";

export function ImageLightbox({
  src: initialSrc,
  alt: initialAlt,
  source: initialSource,
  sequence,
  language,
  showOriginal = false,
  reducedMotion = false,
  onClose,
}: GalleryImage & {
  language: "zh" | "en";
  showOriginal?: boolean;
  reducedMotion?: boolean;
  onClose: () => void;
}): JSX.Element {
  const [open, setOpen] = useState(true);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const originalRef = useRef<HTMLAnchorElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const flight = useRef<Animation | null>(null);
  const onCloseRef = useRef(onClose);
  const closingRef = useRef(false);
  const [page, setPage] = useState(-1);
  const active = page >= 0 ? sequence?.[page] : undefined;
  const src = active?.currentSrc || active?.src || initialSrc;
  const alt = active?.alt ?? initialAlt;
  const source = active ?? initialSource;
  const multiple = sequence && sequence.length > 1;
  const step = useCallback((direction: number) => {
    if (!sequence || sequence.length < 2 || closingRef.current) return;
    const start = sequence.findIndex(img => img.src === initialSource.src);
    setPage(current => ((current < 0 ? start : current) + sequence.length + direction) % sequence.length);
  }, [initialSource, sequence]);

  useEffect(() => {
    const image = imageRef.current;
    if (image) return bindImageGestures(image, step);
  }, [src, step]);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useLayoutEffect(() => {
    const image = imageRef.current;
    if (!image) return;
    const enter = () => {
      if (closingRef.current || !image.parentElement) return;
      source.setAttribute("data-lightbox-source", "");
      if (reducedMotion) return;
      if (page >= 0) {
        flight.current = image.animate([{ opacity: .45 }, { opacity: 1 }], { duration: 160 });
        return;
      }
      const from = thumbnailFrame(source, image.parentElement);
      if (from) flight.current = image.animate([
        from, { transform: "none", clipPath: "inset(0px round 0px)" },
      ], { duration: 580, easing: "cubic-bezier(.2,.78,.19,1)" });
    };
    if (image.complete && image.naturalWidth) enter();
    else image.addEventListener("load", enter, { once: true });
    return () => {
      image.removeEventListener("load", enter);
      flight.current?.cancel();
      source.removeAttribute("data-lightbox-source");
    };
  }, [source, page, reducedMotion]);

  const requestClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    setOpen(false);
    const image = imageRef.current;
    if (page >= 0) {
      const rail = source.closest<HTMLElement>(".ark-wgallery__track, .mobile-project-detail__imageRail");
      if (rail) {
        const tile = source.getBoundingClientRect(), bounds = rail.getBoundingClientRect();
        rail.scrollLeft += tile.left + tile.width / 2 - bounds.left - bounds.width / 2;
      }
    }
    const to = image?.parentElement && thumbnailFrame(source, image.parentElement);
    if (reducedMotion || !image || !to) {
      onCloseRef.current();
      return;
    }
    // Closing during entry continues from the visible frame; resizing remeasures the landing.
    const style = getComputedStyle(image);
    const from = { transform: style.transform, clipPath: style.clipPath };
    flight.current?.cancel();
    const returning = image.animate([from, to], {
      duration: 420, easing: "cubic-bezier(.45,.04,.18,1)", fill: "both",
    });
    flight.current = returning;
    returning.onfinish = () => onCloseRef.current();
  }, [source, page, reducedMotion]);

  // 焦点管理 + 原生 wheel 拦截。React 合成事件经根节点委托，其 stopPropagation
  // 晚于祖先 .ark-scroll 上 Lenis 的原生 wheel 监听，故在 overlay 上直接拦，
  // 防止灯箱打开时背后的页面响应滚轮。
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const trigger =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // Isolate siblings at every ancestor level: the dialog lives inside the
    // scroll page, while SPACE and page chrome also live outside that subtree.
    const isolated: { element: HTMLElement; inert: boolean }[] = [];
    let branch: HTMLElement = root;
    while (branch.parentElement) {
      for (const sibling of branch.parentElement.children) {
        if (sibling !== branch && sibling instanceof HTMLElement) {
          isolated.push({ element: sibling, inert: sibling.inert });
          sibling.inert = true;
        }
      }
      branch = branch.parentElement;
      if (branch === document.body) break;
    }
    closeRef.current?.focus({ preventScroll: true });
    const containFocus = (event: FocusEvent) => {
      if (event.target instanceof Node && !root.contains(event.target)) {
        closeRef.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener("focusin", containFocus);
    const stopWheel = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
    };
    root.addEventListener("wheel", stopWheel, { passive: false });
    return () => {
      root.removeEventListener("wheel", stopWheel);
      document.removeEventListener("focusin", containFocus);
      for (const { element, inert } of isolated) element.inert = inert;
      if (trigger?.isConnected && !trigger.closest("[inert]")) trigger.focus({ preventScroll: true });
    };
  }, []);

  // Escape 关闭：capture 阶段 + stopPropagation，先于壳层的冒泡监听执行。
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        event.preventDefault();
        event.stopPropagation();
        step(event.key === "ArrowRight" ? 1 : -1);
        return;
      }
      if (event.key === "Tab") {
        event.preventDefault();
        event.stopPropagation();
        if (multiple && rootRef.current) {
          const targets = Array.from(rootRef.current.querySelectorAll<HTMLElement>("button, a"));
          const index = targets.indexOf(document.activeElement as HTMLElement);
          targets[(index + (event.shiftKey ? -1 : 1) + targets.length) % targets.length]?.focus({preventScroll:true});
          return;
        }
        const next = originalRef.current && document.activeElement === closeRef.current
          ? originalRef.current : closeRef.current;
        next?.focus({ preventScroll: true });
        return;
      }
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      requestClose();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [requestClose, multiple, step]);

  // Mount beside the scroll container so the sticky page header cannot cover the controls.
  return createPortal(
    <div
      ref={rootRef}
      className="ark-lightbox"
      data-ark-lightbox="true"
      data-open={open ? "true" : "false"}
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      tabIndex={-1}
      onClick={(event) => {
        if (event.target === event.currentTarget) requestClose();
      }}
      onWheel={(event) => event.stopPropagation()}
    >
      <button ref={closeRef} type="button" className="ark-lightbox__close" onClick={requestClose}>
        {language === "zh" ? "关闭图片" : "Close image"} ×
      </button>
      {showOriginal && (
        <a ref={originalRef} className="ark-lightbox__original" href={src} target="_blank" rel="noreferrer">
          {language === "zh" ? "查看原图 ↗" : "View full resolution ↗"}
        </a>
      )}
      {multiple && <>
        <button className="ark-lightbox__step ark-lightbox__prev" type="button"
          aria-label={language === "zh" ? "上一张" : "Previous image"} onClick={() => step(-1)}>←</button>
        <button className="ark-lightbox__step ark-lightbox__next" type="button"
          aria-label={language === "zh" ? "下一张" : "Next image"} onClick={() => step(1)}>→</button>
      </>}
      <figure className="ark-lightbox__stage">
        <img key={src} ref={imageRef} className="ark-lightbox__img" src={src} alt={alt} draggable={false} />
      </figure>
    </div>,
    document.querySelector(".ark-page") ?? document.body,
  );
}

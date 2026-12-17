/**
 * useMaskReveal - uncovers an image from bottom to top, once, when its frame
 * enters view.
 *
 * Put the ref on the frame (never clipped, so the observer can see it) and
 * className="mask-reveal" on the part to uncover. It is only hidden after this
 * hook has run, so it stays visible without JS and with reduced motion.
 */
import { useLayoutEffect, useRef } from "react";
import { onceInView, prefersReducedMotion } from "../lib/motion";

export default function useMaskReveal() {
  const ref = useRef(null);

  useLayoutEffect(() => {
    const frame = ref.current;
    if (!frame || prefersReducedMotion()) return;
    frame.dataset.mask = "wait";

    let timer, img;
    const show = () => {
      clearTimeout(timer);
      frame.dataset.mask = "show";
    };
    // The image may still be loading (loading="lazy"): uncover it once it is
    // ready, or after 8 s either way. Until then there is nothing to hide.
    const stop = onceInView(frame, () => {
      img = frame.querySelector("img");
      if (!img || img.complete) return show();
      img.addEventListener("load", show, { once: true });
      img.addEventListener("error", show, { once: true });
      timer = setTimeout(show, 8000);
    });

    return () => {
      stop();
      clearTimeout(timer);
      img?.removeEventListener("load", show);
      img?.removeEventListener("error", show);
      delete frame.dataset.mask;
    };
  }, []);

  return ref;
}

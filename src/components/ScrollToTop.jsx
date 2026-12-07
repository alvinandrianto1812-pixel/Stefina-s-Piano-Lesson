// src/components/ScrollToTop.jsx
import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { getLenis } from "../lib/lenisRef";

// Reset scroll to the top on route change. Skipped when the URL has a hash,
// so anchor scrolling (e.g. LandingPage #features) keeps working.
export default function ScrollToTop() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (hash) return;
    const lenis = getLenis();
    // Always immediate: a route change should land at the top, which also
    // satisfies prefers-reduced-motion.
    if (lenis) lenis.scrollTo(0, { immediate: true, force: true });
    window.scrollTo(0, 0);
  }, [pathname, hash]);

  return null;
}

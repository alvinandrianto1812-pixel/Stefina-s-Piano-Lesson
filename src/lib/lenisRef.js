// src/lib/lenisRef.js
// Holds the active Lenis instance so non-provider code (e.g. ScrollToTop) can use it.
let lenisInstance = null;
export const getLenis = () => lenisInstance;
export const setLenis = (l) => {
  lenisInstance = l;
};

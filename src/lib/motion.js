// Helper gerak bersama untuk ScrollFloat dan useScrollReveal.

export const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * Pengaman: bila elemen sudah terlihat tetapi ScrollTrigger tidak pernah
 * memulai animasinya, mainkan sendiri supaya isi tidak tetap tersembunyi.
 * Mengembalikan fungsi pembersih.
 */
export function playIfStuck(el, anim) {
  if (typeof IntersectionObserver === "undefined") {
    anim.play();
    return () => {};
  }
  let timer;
  const io = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    io.disconnect();
    timer = setTimeout(() => {
      if (anim.progress() === 0) anim.play();
    }, 1200);
  });
  io.observe(el);
  return () => {
    io.disconnect();
    clearTimeout(timer);
  };
}

/**
 * Panggil cb sekali saat el masuk layar. Bila IntersectionObserver tidak ada
 * atau tidak pernah melapor, cb tetap dipanggil. Mengembalikan pembersih.
 */
export function onceInView(el, cb, options) {
  if (!el || typeof IntersectionObserver === "undefined") {
    cb();
    return () => {};
  }
  const guard = setTimeout(() => {
    io.disconnect();
    cb();
  }, 1500);
  const io = new IntersectionObserver((entries) => {
    clearTimeout(guard); // observer bekerja
    if (!entries.some((e) => e.isIntersecting)) return;
    io.disconnect();
    cb();
  }, options);
  io.observe(el);
  return () => {
    io.disconnect();
    clearTimeout(guard);
  };
}

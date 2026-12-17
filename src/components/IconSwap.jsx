/**
 * IconSwap - crossfades two icons in place with a slight blur.
 * `on` picks the icon. Leave it out to drive the swap from CSS (see .faq-plus).
 */
export default function IconSwap({ on, off: offIcon, children, className = "" }) {
  return (
    <span
      className={`icon-swap ${className}`}
      data-on={on === undefined ? undefined : String(on)}
      aria-hidden="true"
    >
      <span className="icon-swap__off">{offIcon}</span>
      <span className="icon-swap__on">{children}</span>
    </span>
  );
}

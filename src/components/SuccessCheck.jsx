import "./SuccessCheck.css";

/**
 * SuccessCheck - the circle closes, the tick draws itself, then one soft ring
 * expands and fades. Plays once on mount; with reduced motion it is simply
 * shown finished. Decorative: the heading next to it carries the message.
 */
export default function SuccessCheck({ size = 72 }) {
  return (
    <svg
      className="success-check"
      width={size}
      height={size}
      viewBox="0 0 72 72"
      fill="none"
      aria-hidden="true"
    >
      <circle className="success-check__pulse" cx="36" cy="36" r="30" />
      <circle
        className="success-check__circle"
        cx="36"
        cy="36"
        r="30"
        pathLength="1"
        transform="rotate(-90 36 36)"
      />
      <path
        className="success-check__tick"
        d="M23 37.5 L32.5 47 L50 27.5"
        pathLength="1"
      />
    </svg>
  );
}

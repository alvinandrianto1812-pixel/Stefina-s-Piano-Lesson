import { useLayoutEffect, useRef, useState } from "react";
import { onceInView, prefersReducedMotion } from "../lib/motion";
import "./Odometer.css";

/**
 * Odometer - rolls each digit of `value` ("6", "4+") into place, once, when it
 * enters view. The final digit always holds the width, so nothing shifts;
 * screen readers get the plain value.
 */
export default function Odometer({ value }) {
  const ref = useRef(null);
  const [phase, setPhase] = useState("done"); // done | wait | roll

  useLayoutEffect(() => {
    if (prefersReducedMotion()) return;
    setPhase("wait");
    return onceInView(ref.current, () => setPhase("roll"));
  }, []);

  return (
    <span ref={ref} className={`odo odo--${phase}`}>
      <span className="sr-only">{value}</span>
      <span aria-hidden="true">
        {[...value].map((ch, i) =>
          /\d/.test(ch) ? (
            <span key={i} className="odo__cell">
              <span className="odo__size">{ch}</span>
              <span className="odo__strip" style={{ "--digit": Number(ch) }}>
                {Array.from({ length: Number(ch) + 1 }, (_, n) => (
                  <span key={n}>{n}</span>
                ))}
              </span>
            </span>
          ) : (
            ch
          ),
        )}
      </span>
    </span>
  );
}

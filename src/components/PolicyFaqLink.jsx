// src/components/PolicyFaqLink.jsx
import { Link } from "react-router-dom";

/** Small pointer to the one FAQ, which lives on /our-policy. */
export default function PolicyFaqLink() {
  return (
    <p style={{ textAlign: "center", margin: "2.5rem 0 0", fontSize: "var(--fs-base)" }}>
      <Link
        to="/our-policy"
        className="tap"
        style={{
          display: "inline-block",
          padding: "0.5rem 0",
          color: "var(--blush-deep)",
          fontWeight: 600,
          textDecoration: "underline",
          textUnderlineOffset: "4px",
        }}
      >
        Read our Policy &amp; FAQ
      </Link>
    </p>
  );
}

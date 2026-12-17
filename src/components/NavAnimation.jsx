// src/components/NavAnimation.jsx

// Tiap not digambar utuh di kotak 20x24: kepala, tangkai, bendera/palang.
const SHAPES = {
  quarter: { heads: [[8, 19]], lines: "M11 18.2V4" },
  eighth: { heads: [[6, 19]], lines: "M9 18.2V4c.6 3 5.4 3.4 4.4 8" },
  beamed: { heads: [[4, 20], [14.5, 18]], lines: "M7 19.2V5.5L17.5 3.5V17.2M7 9l10.5-2" },
};

const NOTES = [
  { shape: "eighth", left: 4, color: "#50553C", d: "6s", delay: "0s" },
  { shape: "beamed", left: 36, color: "#B98474", d: "6.6s", delay: "-2s" },
  { shape: "quarter", left: 72, color: "#683730", d: "6.2s", delay: "-4s" },
  { shape: "beamed", left: 102, color: "#50553C", d: "7s", delay: "-5s" },
];

export default function NavAnimation({ className = "" }) {
  return (
    <div className={`relative ${className}`} style={{ height: 48, width: 130 }} aria-hidden="true">
      {NOTES.map((n) => (
        <svg
          key={n.left}
          className="note"
          style={{ left: n.left, color: n.color, "--d": n.d, "--delay": n.delay }}
          viewBox="0 0 20 24"
        >
          {SHAPES[n.shape].heads.map(([x, y]) => (
            <ellipse
              key={x}
              cx={x}
              cy={y}
              rx="3.3"
              ry="2.5"
              fill="currentColor"
              transform={`rotate(-20 ${x} ${y})`}
            />
          ))}
          <path
            d={SHAPES[n.shape].lines}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ))}
    </div>
  );
}

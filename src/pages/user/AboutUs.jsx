// src/pages/user/AboutUs.jsx
import { useState } from "react";
import { LuUndo2 } from "react-icons/lu";
import Footer from "../../components/Footer";
import Odometer from "../../components/Odometer";
import PageHero from "../../components/PageHero";
import PolicyFaqLink from "../../components/PolicyFaqLink";
import ScrollFloat from "../../components/ScrollFloat";
import useScrollReveal from "../../hooks/useScrollReveal";
import use3DTilt from "../../hooks/use3DTilt";

/* ─── Data ──────────────────────────────────────────────── */
const STATS = [
  { num: <Odometer value="6" />, label: "Expert Teachers" },
  { num: <Odometer value="4+" />, label: "Instruments" },
  { num: <Odometer value="5+" />, label: "Years of Experience" },
  { num: "All", label: "Ages Welcome" },
];

const PILLARS = [
  {
    icon: "♩",
    title: "Our Philosophy",
    text: "In today's world of quick fixes and instant results, the essence of true learning often seems to be fading away. Through Gurunada, our students will cherish the process and find joy in every small step of improvement.",
  },
  {
    icon: "♪",
    title: "Our Team",
    text: "Gurunada's team consists of dedicated teachers who share the vision of prioritizing the fundamental work - believing those essential steps are what secure the future of a student's competency.",
  },
  {
    icon: "♫",
    title: "Our Promise",
    text: "Our instructors bring this vision to the comfort of your home. Gurunada also provides regular monitoring to support each student's challenges and ensure consistent, meaningful progress.",
  },
];

/* ─── Sub-components ─────────────────────────────────────── */

/** 3D tilt + flip card for Mission & Vision */
function FlipCard({ icon, front, back, accent }) {
  const [flipped, setFlipped] = useState(false);
  const tilt = use3DTilt({ max: 8, scale: 1.02, speed: 600 });

  return (
    <div
      ref={tilt.ref}
      onMouseMove={!flipped ? tilt.onMouseMove : undefined}
      onMouseLeave={() => {
        tilt.onMouseLeave();
      }}
      onClick={() => setFlipped((f) => !f)}
      style={{
        perspective: "1200px",
        cursor: "pointer",
        userSelect: "none",
        willChange: "transform",
      }}
      role="button"
      tabIndex={0}
      aria-label={`${front} card - click to flip`}
      aria-pressed={flipped}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        setFlipped((f) => !f);
      }}
    >
      <div
        style={{
          // Both faces share one grid cell, so the card grows with its text
          display: "grid",
          minHeight: "280px",
          transformStyle: "preserve-3d",
          transition: "transform 0.65s cubic-bezier(0.4,0,0.2,1)",
          transform: flipped ? "rotateY(180deg)" : "rotateY(0deg)",
          borderRadius: "20px",
        }}
      >
        {/* Front */}
        <div
          style={{
            gridArea: "1 / 1",
            minWidth: 0,
            backfaceVisibility: "hidden",
            WebkitBackfaceVisibility: "hidden",
            borderRadius: "20px",
            overflow: "hidden",
            background: "#fff",
            border: "1px solid rgba(209,167,153,0.3)",
            boxShadow: "var(--shadow-raised)",
            display: "flex",
            flexDirection: "column",
            justifyContent: "flex-end",
            padding: "2rem",
          }}
        >
          <div
            style={{ fontSize: "2.5rem", marginBottom: "1rem", color: accent }}
          >
            {icon}
          </div>
          <h3
            style={{
              fontFamily: '"Rockdale FREE", serif',
              fontSize: "var(--fs-title)",
              color: "var(--charcoal)",
              margin: "0 0 0.5rem",
            }}
          >
            {front}
          </h3>
          <p
            style={{
              fontSize: "var(--fs-xs)",
              color: "var(--blush-deep)",
              fontWeight: 700,
              letterSpacing: "0.1em",
              textTransform: "uppercase",
            }}
          >
            Click to read →
          </p>
        </div>

        {/* Back */}
        <div
          style={{
            gridArea: "1 / 1",
            minWidth: 0,
            backfaceVisibility: "hidden",
            WebkitBackfaceVisibility: "hidden",
            transform: "rotateY(180deg)",
            borderRadius: "20px",
            overflow: "hidden",
            background: "var(--charcoal)",
            border: "1px solid rgba(209,167,153,0.2)",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            padding: "2rem",
          }}
        >
          <p
            style={{
              fontFamily: '"Creato Display", sans-serif',
              fontSize: "var(--fs-base)",
              lineHeight: 1.8,
              color: "rgba(248,246,237,0.85)",
              margin: 0,
            }}
          >
            {back}
          </p>
          <p
            style={{
              fontSize: "var(--fs-xs)",
              color: "var(--blush)",
              marginTop: "1.5rem",
              fontWeight: 700,
            }}
          >
            <LuUndo2
              size={13}
              aria-hidden="true"
              style={{ display: "inline", marginRight: 5, verticalAlign: "-2px" }}
            />
            Click to flip back
          </p>
        </div>
      </div>
    </div>
  );
}

/** 3D tilt pillar card */
function PillarCard({ icon, title, text }) {
  const tilt = use3DTilt({ max: 10, scale: 1.03 });
  return (
    <div
      ref={tilt.ref}
      onMouseMove={tilt.onMouseMove}
      onMouseLeave={tilt.onMouseLeave}
      style={{
        background: "#fff",
        border: "1px solid rgba(209,167,153,0.25)",
        borderRadius: "20px",
        padding: "2rem",
        boxShadow: "var(--shadow-card)",
        willChange: "transform",
      }}
    >
      <div
        style={{
          fontSize: "2rem",
          color: "var(--blush)",
          marginBottom: "1rem",
        }}
      >
        {icon}
      </div>
      <h3
        style={{
          fontFamily: '"Rockdale FREE", serif',
          fontSize: "var(--fs-title-sm)",
          color: "var(--olive)",
          marginBottom: "0.75rem",
        }}
      >
        {title}
      </h3>
      <p style={{ fontSize: "var(--fs-base)", color: "var(--text-soft)", lineHeight: 1.75 }}>
        {text}
      </p>
    </div>
  );
}

/* ─── Main Page ──────────────────────────────────────────── */
export default function AboutUs() {
  const pillarsRef = useScrollReveal({
    from: { opacity: 0, y: 40, scale: 0.97 },
    stagger: 0.12,
    duration: 0.7,
    ease: "power3.out",
  });
  const flipRef = useScrollReveal({
    from: { opacity: 0, y: 40 },
    stagger: 0.15,
    duration: 0.7,
    ease: "power3.out",
  });

  return (
    <div
      style={{
        fontFamily: '"Creato Display", sans-serif',
        background: "var(--cream)",
      }}
    >
      {/* ── 1. HERO ── */}
      <PageHero
        eyebrow="About Gurunada"
        title="Our Story, Our Mission"
        subtitle="Music is beyond recognizing notes or playing an instrument - it is a heartfelt journey of commitment and dedication that builds invaluable life skills and shapes one's character."
        stats={STATS}
      />

      {/* ── 2. MISSION & VISION - flip cards ── */}
      <section style={{ padding: "5rem 0 4rem", background: "var(--cream)" }}>
        <div
          style={{ maxWidth: "1280px", margin: "0 auto", padding: "0 1.5rem" }}
        >
          <ScrollFloat
            animationDuration={0.85}
            ease="back.out(1.7)"
            stagger={0.03}
            className="about-section-heading"
          >
            Mission &amp; Vision
          </ScrollFloat>

          <div
            ref={flipRef}
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(280px, 100%), 1fr))",
              gap: "1.5rem",
              marginTop: "2.5rem",
            }}
          >
            <FlipCard
              icon="♩"
              front="Our Mission"
              accent="var(--blush)"
              back="Gurunada is built on the philosophy that a lasting skill begins with the right foundation. We invite you to begin your musical journey with us, learn with a solid foundation, and discover the true joy of music."
            />
            <FlipCard
              icon="♫"
              front="Our Vision"
              accent="var(--olive)"
              back="Through years of learning and teaching, we believe music shapes one's character and builds invaluable life skills - a heartfelt journey of commitment and dedication that goes far beyond playing an instrument."
            />
          </div>
          <p
            style={{
              marginTop: "1rem",
              fontSize: "var(--fs-xs)",
              color: "var(--blush-deep)",
              textAlign: "center",
              fontWeight: 600,
            }}
          >
            Click a card to read more ↑
          </p>
        </div>
      </section>

      {/* ── 3. PILLARS ── */}
      <section
        style={{
          padding: "3rem 0 5rem",
          background:
            "linear-gradient(180deg, var(--cream) 0%, rgba(80,85,60,0.05) 100%)",
        }}
      >
        <div
          style={{ maxWidth: "1280px", margin: "0 auto", padding: "0 1.5rem" }}
        >
          <ScrollFloat
            animationDuration={0.85}
            ease="back.out(1.7)"
            stagger={0.03}
            className="about-section-heading"
          >
            What Drives Us
          </ScrollFloat>
          <div
            ref={pillarsRef}
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
              gap: "1.25rem",
              marginTop: "2.5rem",
            }}
          >
            {PILLARS.map((p) => (
              <PillarCard key={p.title} {...p} />
            ))}
          </div>
          <PolicyFaqLink />
        </div>
      </section>

      <Footer />
    </div>
  );
}

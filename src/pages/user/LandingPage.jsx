// src/pages/user/LandingPage.jsx
import { useEffect } from "react";
import { useNavigate, useLocation, Link } from "react-router-dom";
import { Helmet } from "react-helmet-async";

import { LuCheck, LuMusic, LuStar } from "react-icons/lu";

import TypingText from "../../components/TypingText";
import Footer from "../../components/Footer";
import ScrollFloat from "../../components/ScrollFloat";
import MagicRings from "../../components/LazyMagicRings";
import BounceIcons from "../../components/BounceIcons";
import FeatureExplorer from "../../components/FeatureExplorer";
import TestimonialSlider from "../../components/TestimonialSlider";
import useScrollReveal from "../../hooks/useScrollReveal";
import PolicyFaqLink from "../../components/PolicyFaqLink";
import { WA_GENERAL } from "../../lib/waLinks";
import { useAuth } from "../../contexts/AuthProvider";

export default function LandingPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { isStudent } = useAuth();
  const registerPath = isStudent ? "/student" : "/questionnaire";
  const registerLabel = isStudent ? "Go to My Portal" : "Join the Waiting List";

  /* Scroll-reveal refs */
  const heroLeftRef = useScrollReveal({
    from: { opacity: 0, y: 40 },
    duration: 0.9,
    ease: "power3.out",
    stagger: 0.12,
    start: "top 82%",
  });
  const heroCardRef = useScrollReveal({
    from: { opacity: 0, x: 40, scale: 0.96 },
    duration: 0.9,
    ease: "power3.out",
    delay: 0.2,
  });
  const ctaPanelsRef = useScrollReveal({
    from: { opacity: 0, y: 40, scale: 0.97 },
    duration: 0.8,
    ease: "power3.out",
    stagger: 0.15,
    start: "top 88%",
  });

  /* Scroll to hash anchor from URL */
  useEffect(() => {
    if (location.hash) {
      const el = document.querySelector(location.hash);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [location]);

  const handleBook = () => navigate(registerPath);

  return (
    <div
      className="text-brand-dark"
      style={{
        fontFamily:
          '"Creato Display", system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
        background: "var(--cream)",
      }}
    >
      <Helmet>
        <title>Gurunada | Private Piano Lessons in Jakarta</title>
      </Helmet>

      {/* ══════════════════════════════════════════════
          1. HERO
      ══════════════════════════════════════════════ */}
      <section
        className="relative min-h-[calc(var(--vh-full)*0.92)] flex items-center overflow-hidden"
        style={{
          marginTop: "-72px",
          paddingTop: "72px",
          background: "linear-gradient(160deg, #F8F6ED 60%, #EDE8DC 100%)",
        }}
      >
        {/* Radial blush glow — top-left */}
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            pointerEvents: "none",
            zIndex: 0,
            background:
              "radial-gradient(900px 500px at 10% 0%, rgba(209,167,153,0.18) 0%, transparent 60%)," +
              "radial-gradient(600px 400px at 95% 80%, rgba(104,55,48,0.07) 0%, transparent 60%)",
          }}
        />

        {/* MagicRings — very subtle on cream */}
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            pointerEvents: "none",
            zIndex: 0,
          }}
        >
          <MagicRings
            color="#D1A799"
            colorTwo="#50553C"
            ringCount={3}
            speed={0.25}
            opacity={0.2}
            attenuation={9}
            lineThickness={1.2}
            baseRadius={0.35}
            radiusStep={0.1}
            noiseAmount={0.008}
            followMouse={false}
            mouseInfluence={0}
            parallax={0}
            hoverScale={1}
            clickBurst={false}
          />
        </div>

        {/* Content grid */}
        <div
          className="relative max-w-7xl mx-auto px-4 w-full"
          style={{
            paddingTop: "clamp(0.5rem, 2vw, 2rem)",
            paddingBottom: "5rem",
            zIndex: 1,
          }}
        >
          <div className="grid md:grid-cols-2 gap-12 items-center">
            {/* ── Left: headline + CTAs ── */}
            <div ref={heroLeftRef}>
              {/* Eyebrow label */}
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.5rem",
                  marginBottom: "1.25rem",
                  padding: "0.35rem 0.85rem",
                  borderRadius: "99px",
                  background: "rgba(209,167,153,0.15)",
                  border: "1px solid rgba(209,167,153,0.35)",
                  fontSize: "var(--fs-xs)",
                  fontWeight: 800,
                  letterSpacing: "0.15em",
                  textTransform: "uppercase",
                  color: "var(--brick)",
                }}
              >
                <span style={{ fontSize: "1em" }}>♪</span>
                Private Piano Lessons · Jakarta
              </div>

              <h1
                className="headline"
                style={{
                  fontFamily: '"Rockdale FREE", serif',
                  fontSize: "clamp(2.4rem, 5vw, 3.75rem)",
                  lineHeight: 1.1,
                  color: "var(--olive)",
                  marginBottom: "1rem",
                }}
              >
                Lessons Crafted
                <br />
                for{" "}
                <span style={{ color: "var(--brick)", fontStyle: "italic" }}>
                  <TypingText
                    words={["You", "Growth", "Excellence"]}
                    speed={80}
                    deleteSpeed={40}
                    pause={1600}
                  />
                </span>
              </h1>

              <p
                style={{
                  fontSize: "var(--fs-lg)",
                  lineHeight: 1.8,
                  color: "var(--text-soft)",
                  maxWidth: "42ch",
                  marginBottom: "2rem",
                }}
              >
                From beginner scales to advanced repertoire: personalized
                curriculum, flexible scheduling, and mentors with 10+ years of
                teaching experience.
              </p>

              {/* CTAs */}
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "0.75rem",
                  marginBottom: "2.5rem",
                }}
              >
                <Link
                  to={registerPath}
                  className="btn-pill"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "0.5rem",
                    padding: "0.85rem 1.75rem",
                    borderRadius: "99px",
                    background: "var(--blush)",
                    color: "var(--charcoal)",
                    fontWeight: 700,
                    fontSize: "var(--fs-base)",
                    boxShadow: "0 4px 16px rgba(209,167,153,0.4)",
                    textDecoration: "none",
                    transition: "transform 0.2s ease, box-shadow 0.2s ease",
                  }}
                  onMouseOver={(e) => {
                    e.currentTarget.style.transform = "translateY(-2px)";
                    e.currentTarget.style.boxShadow =
                      "0 8px 24px rgba(209,167,153,0.5)";
                  }}
                  onMouseOut={(e) => {
                    e.currentTarget.style.transform = "";
                    e.currentTarget.style.boxShadow =
                      "0 4px 16px rgba(209,167,153,0.4)";
                  }}
                >
                  ♪ &nbsp; {registerLabel}
                </Link>
                <a
                  href="#features"
                  className="btn-pill"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    padding: "0.85rem 1.75rem",
                    borderRadius: "99px",
                    border: "1.5px solid rgba(80,85,60,0.3)",
                    color: "var(--olive)",
                    fontWeight: 600,
                    fontSize: "var(--fs-base)",
                    textDecoration: "none",
                    transition: "border-color 0.2s, background 0.2s",
                  }}
                  onMouseOver={(e) => {
                    e.currentTarget.style.borderColor = "var(--olive)";
                    e.currentTarget.style.background = "rgba(80,85,60,0.05)";
                  }}
                  onMouseOut={(e) => {
                    e.currentTarget.style.borderColor = "rgba(80,85,60,0.3)";
                    e.currentTarget.style.background = "";
                  }}
                >
                  See How It Works
                </a>
              </div>

              {/* Trust badges */}
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "1.5rem",
                  fontSize: "var(--fs-sm)",
                  color: "var(--muted)",
                }}
              >
                {[
                  { icon: LuStar, text: "Mentors 10+ yrs exp." },
                  { icon: LuMusic, text: "Fun & engaging method" },
                  { icon: LuCheck, text: "Flexible schedule" },
                ].map((b) => (
                  <div
                    key={b.text}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "0.45rem",
                    }}
                  >
                    <b.icon
                      size={15}
                      aria-hidden="true"
                      fill={b.icon === LuStar ? "currentColor" : "none"}
                      style={{ color: "var(--blush-deep)", flexShrink: 0 }}
                    />
                    {b.text}
                  </div>
                ))}
              </div>
            </div>

            {/* ── Right: booking card ── */}
            <div
              style={{
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
              }}
            >
              <div
                ref={heroCardRef}
                style={{
                  background: "rgba(255,255,255,0.85)",
                  backdropFilter: "blur(12px)",
                  WebkitBackdropFilter: "blur(12px)",
                  border: "1px solid rgba(209,167,153,0.3)",
                  borderRadius: "24px",
                  padding: "2.25rem",
                  width: "100%",
                  maxWidth: "380px",
                  boxShadow: "0 2px 6px rgba(39,41,37,0.04), 0 18px 52px rgba(39,41,37,0.13)",
                }}
              >
                {/* Card header */}
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    marginBottom: "1.25rem",
                  }}
                >
                  <div>
                    <div
                      style={{
                        fontSize: "var(--fs-2xs)",
                        fontWeight: 800,
                        letterSpacing: "0.15em",
                        textTransform: "uppercase",
                        color: "var(--blush-deep)",
                        marginBottom: "0.4rem",
                      }}
                    >
                      New Enrollment
                    </div>
                    <h3
                      style={{
                        fontFamily: '"Rockdale FREE", serif',
                        fontSize: "1.3rem",
                        color: "var(--olive)",
                        margin: 0,
                      }}
                    >
                      Private Piano Class
                    </h3>
                  </div>
                  <span
                    style={{
                      padding: "0.25rem 0.7rem",
                      borderRadius: "99px",
                      background: "rgba(104,55,48,0.1)",
                      color: "var(--brick)",
                      fontSize: "var(--fs-2xs)",
                      fontWeight: 700,
                    }}
                  >
                    Open
                  </span>
                </div>

                <p
                  style={{
                    fontSize: "var(--fs-sm)",
                    color: "var(--text-soft)",
                    lineHeight: 1.7,
                    marginBottom: "1.25rem",
                  }}
                >
                  Basic technique, sight-reading, music theory, and your
                  favourite repertoire, all in one session.
                </p>

                {/* Tag pills */}
                <div
                  style={{
                    display: "flex",
                    gap: "0.5rem",
                    flexWrap: "wrap",
                    marginBottom: "1.5rem",
                  }}
                >
                  {["Technique", "Theory", "Repertoire"].map((t) => (
                    <span
                      key={t}
                      style={{
                        padding: "0.35rem 0.9rem",
                        borderRadius: "99px",
                        background: "rgba(80,85,60,0.07)",
                        border: "1px solid rgba(80,85,60,0.15)",
                        fontSize: "var(--fs-xs)",
                        fontWeight: 600,
                        color: "var(--olive)",
                      }}
                    >
                      {t}
                    </span>
                  ))}
                </div>

                {/* Mini info row */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: "0.75rem",
                    marginBottom: "1.5rem",
                    padding: "0.85rem",
                    borderRadius: "12px",
                    background: "rgba(248,246,237,0.8)",
                    border: "1px solid rgba(209,167,153,0.2)",
                  }}
                >
                  {[
                    { label: "Duration", val: "Set by the studio" },
                    { label: "Format", val: "Private 1-on-1" },
                    { label: "Level", val: "All levels" },
                    { label: "Start", val: "Any week" },
                  ].map((r) => (
                    <div key={r.label}>
                      <div
                        style={{
                          fontSize: "var(--fs-2xs)",
                          color: "var(--blush-deep)",
                          fontWeight: 700,
                          textTransform: "uppercase",
                          letterSpacing: "0.1em",
                        }}
                      >
                        {r.label}
                      </div>
                      <div
                        style={{
                          fontSize: "var(--fs-sm)",
                          fontWeight: 600,
                          color: "var(--charcoal)",
                          marginTop: "0.15rem",
                        }}
                      >
                        {r.val}
                      </div>
                    </div>
                  ))}
                </div>

                <button
                  onClick={handleBook}
                  style={{
                    width: "100%",
                    padding: "0.9rem",
                    borderRadius: "12px",
                    background: "var(--blush)",
                    color: "var(--charcoal)",
                    border: "none",
                    fontWeight: 700,
                    fontSize: "var(--fs-base)",
                    cursor: "pointer",
                    boxShadow: "0 4px 16px rgba(209,167,153,0.35)",
                    transition: "opacity 0.2s ease, transform 0.2s ease",
                  }}
                  onMouseOver={(e) => {
                    e.currentTarget.style.opacity = "0.9";
                    e.currentTarget.style.transform = "translateY(-1px)";
                  }}
                  onMouseOut={(e) => {
                    e.currentTarget.style.opacity = "1";
                    e.currentTarget.style.transform = "";
                  }}
                >
                  {registerLabel} →
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════
          2. BOUNCE ICONS — musical symbol divider
      ══════════════════════════════════════════════ */}
      <BounceIcons />

      {/* ══════════════════════════════════════════════
          3. FEATURE EXPLORER — sticky scroll
          (heading rendered ABOVE the sticky area via
           a small intro section)
      ══════════════════════════════════════════════ */}
      <div
        style={{
          background: "var(--cream)",
          paddingTop: "5rem",
          paddingBottom: "0",
          textAlign: "center",
        }}
      >
        <ScrollFloat
          animationDuration={1}
          ease="back.inOut(2)"
          scrollStart="center bottom+=50%"
          scrollEnd="bottom bottom-=30%"
          stagger={0.04}
          className="fe-section-heading"
        >
          Why Choose Gurunada?
        </ScrollFloat>
        <p
          style={{
            marginTop: "0.75rem",
            marginBottom: "2.5rem",
            color: "var(--muted)",
            fontSize: "var(--fs-base)",
            maxWidth: "48ch",
            margin: "0.75rem auto 0",
          }}
        >
          Scroll to explore everything that makes our approach different.
        </p>
      </div>
      <FeatureExplorer />

      {/* ══════════════════════════════════════════════
          4. TESTIMONIALS — dark slider
      ══════════════════════════════════════════════ */}
      <TestimonialSlider />

      {/* ══════════════════════════════════════════════
          5. CTA — two-panel
      ══════════════════════════════════════════════ */}
      <section
        style={{
          background: "var(--cream)",
          padding: "clamp(2.5rem, 6vw, 6rem) 0",
          borderTop: "1px solid rgba(209,167,153,0.2)",
        }}
      >
        <div
          style={{ maxWidth: "1280px", margin: "0 auto", padding: "0 1.5rem" }}
        >
          <ScrollFloat
            animationDuration={1}
            ease="back.inOut(2)"
            scrollStart="center bottom+=50%"
            scrollEnd="bottom bottom-=30%"
            stagger={0.03}
            className="cta-heading"
          >
            Ready to Begin?
          </ScrollFloat>
          <p
            style={{
              textAlign: "center",
              color: "var(--muted)",
              marginBottom: "3rem",
              fontSize: "var(--fs-base)",
            }}
          >
            Choose the path that fits you best.
          </p>

          <div
            ref={ctaPanelsRef}
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(300px, 100%), 1fr))",
              gap: "1.5rem",
            }}
          >
            {/* Panel A — Waiting list */}
            <div
              className="on-dark"
              style={{
                borderRadius: "24px",
                overflow: "hidden",
                position: "relative",
                minHeight: "360px",
                boxShadow: "var(--shadow-raised)",
                display: "flex",
                flexDirection: "column",
                justifyContent: "flex-end",
              }}
            >
              {/* Layer 1: base dark */}
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  zIndex: 0,
                  background:
                    "linear-gradient(135deg, #1e1f1a 0%, #2a1f1c 100%)",
                }}
              />
              {/* Layer 2: radial accent */}
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  zIndex: 1,
                  background:
                    "radial-gradient(ellipse at 30% 30%, rgba(209,167,153,0.35) 0%, transparent 60%), radial-gradient(ellipse at 80% 80%, rgba(104,55,48,0.3) 0%, transparent 50%)",
                }}
              />
              {/* Layer 3: gradient overlay text legibility */}
              <div
                className="scrim"
                style={{
                  "--scrim": "20,20,18",
                  "--scrim-a": 0.97,
                  position: "absolute",
                  bottom: 0,
                  left: 0,
                  right: 0,
                  height: "70%",
                  zIndex: 2,
                }}
              />

              {/* Content */}
              <div style={{ position: "relative", zIndex: 3, padding: "2rem" }}>
                <div
                  style={{
                    fontSize: "var(--fs-2xs)",
                    fontWeight: 800,
                    letterSpacing: "0.15em",
                    textTransform: "uppercase",
                    color: "var(--blush)",
                    marginBottom: "0.5rem",
                  }}
                >
                  Waiting list
                </div>
                <h3
                  style={{
                    fontFamily: '"Rockdale FREE", serif',
                    fontSize: "var(--fs-title)",
                    color: "var(--cream)",
                    marginBottom: "0.5rem",
                  }}
                >
                  Join the Waiting List
                </h3>
                <p
                  style={{
                    fontSize: "var(--fs-sm)",
                    color: "rgba(248,246,237,0.75)",
                    marginBottom: "1.25rem",
                    lineHeight: 1.6,
                  }}
                >
                  Fill out a short questionnaire to join our waiting list. The
                  studio will contact you to confirm your schedule.
                </p>
                <Link
                  to={registerPath}
                  className="btn-pill"
                  style={{
                    display: "inline-block",
                    padding: "0.75rem clamp(1rem, 5vw, 1.5rem)",
                    borderRadius: "99px",
                    background: "var(--blush)",
                    color: "var(--charcoal)",
                    fontWeight: 700,
                    fontSize: "var(--fs-base)",
                    textDecoration: "none",
                    transition: "opacity 0.2s",
                  }}
                >
                  {registerLabel} →
                </Link>
              </div>
            </div>

            {/* Panel B — Regular */}
            <div
              className="on-dark"
              style={{
                borderRadius: "24px",
                overflow: "hidden",
                position: "relative",
                minHeight: "360px",
                boxShadow: "var(--shadow-raised)",
                display: "flex",
                flexDirection: "column",
                justifyContent: "flex-end",
              }}
            >
              {/* Layer 1: base dark olive */}
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  zIndex: 0,
                  background:
                    "linear-gradient(135deg, #2a2d1e 0%, #1e2015 100%)",
                }}
              />
              {/* Layer 2: radial accent */}
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  zIndex: 1,
                  background:
                    "radial-gradient(ellipse at 70% 30%, rgba(248,246,237,0.15) 0%, transparent 55%), radial-gradient(ellipse at 20% 80%, rgba(209,167,153,0.25) 0%, transparent 50%)",
                }}
              />
              {/* Layer 3: gradient overlay text legibility */}
              <div
                className="scrim"
                style={{
                  "--scrim": "40,44,28",
                  "--scrim-a": 0.97,
                  position: "absolute",
                  bottom: 0,
                  left: 0,
                  right: 0,
                  height: "70%",
                  zIndex: 2,
                }}
              />
              {/* Content */}
              <div style={{ position: "relative", zIndex: 3, padding: "2rem" }}>
                <div
                  style={{
                    fontSize: "var(--fs-2xs)",
                    fontWeight: 800,
                    letterSpacing: "0.15em",
                    textTransform: "uppercase",
                    color: "rgba(248,246,237,0.72)",
                    marginBottom: "0.5rem",
                  }}
                >
                  Questions?
                </div>
                <h3
                  style={{
                    fontFamily: '"Rockdale FREE", serif',
                    fontSize: "var(--fs-title)",
                    color: "var(--cream)",
                    marginBottom: "0.5rem",
                  }}
                >
                  Chat on WhatsApp
                </h3>
                <p
                  style={{
                    fontSize: "var(--fs-sm)",
                    color: "rgba(248,246,237,0.75)",
                    marginBottom: "1.25rem",
                    lineHeight: 1.6,
                  }}
                >
                  Have a question before you register? Send us a message and
                  we will be happy to help.
                </p>
                <a
                  href={WA_GENERAL}
                  className="btn-pill"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: "inline-block",
                    padding: "0.75rem clamp(1rem, 5vw, 1.5rem)",
                    borderRadius: "99px",
                    background: "var(--cream)",
                    color: "var(--olive)",
                    fontWeight: 700,
                    fontSize: "var(--fs-base)",
                    textDecoration: "none",
                    transition: "opacity 0.2s",
                  }}
                  onMouseOver={(e) => (e.currentTarget.style.opacity = "0.9")}
                  onMouseOut={(e) => (e.currentTarget.style.opacity = "1")}
                >
                  Ask via WhatsApp →
                </a>
              </div>
            </div>
          </div>
          <PolicyFaqLink />
        </div>
      </section>

      {/* ══════════════════════════════════════════════
          6. FOOTER
      ══════════════════════════════════════════════ */}
      <Footer />
    </div>
  );
}

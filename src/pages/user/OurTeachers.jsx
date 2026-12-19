// src/pages/user/OurTeachers.jsx
import { useEffect, useState } from "react";
import {
  LuGraduationCap,
  LuLayers,
  LuMicVocal,
  LuMusic,
  LuTarget,
  LuTrendingUp,
  LuUndo2,
  LuUsers,
} from "react-icons/lu";
import Footer from "../../components/Footer";
import LoadError from "../../components/LoadError";
import PageHero from "../../components/PageHero";
import ScrollFloat from "../../components/ScrollFloat";
import useMaskReveal from "../../hooks/useMaskReveal";
import useScrollReveal from "../../hooks/useScrollReveal";
import { Link } from "react-router-dom";
import use3DTilt from "../../hooks/use3DTilt";
import { useAuth } from "../../contexts/AuthProvider";
import { supabase } from "../../lib/supabaseClient";

/* ─── Philosophy Values ─────────────────────────────────── */
const VALUES = [
  {
    icon: LuTarget,
    title: "Personalized Learning",
    desc: "Each student receives a curriculum tailored to their goals, pace, and musical taste.",
  },
  {
    icon: LuMicVocal,
    title: "Performance Mindset",
    desc: "We train students not just to play, but to perform - with presence and confidence.",
  },
  {
    icon: LuLayers,
    title: "Strong Fundamentals",
    desc: "Solid technique and theory from day one, building a foundation that lasts a lifetime.",
  },
  {
    icon: LuTrendingUp,
    title: "Progress Tracking",
    desc: "Measurable milestones and lesson notes after every session keep growth visible.",
  },
  {
    icon: LuMusic,
    title: "Creative Exploration",
    desc: "Beyond the syllabus - improvisation, composition, and musical curiosity are always welcome.",
  },
  {
    icon: LuUsers,
    title: "Supportive Community",
    desc: "An inclusive environment where every student feels seen, heard, and inspired.",
  },
];

/* ─── 3D Flip Teacher Card ──────────────────────────────── */
function TeacherCard({ t }) {
  const [flipped, setFlipped] = useState(false);
  const photoRef = useMaskReveal();
  const tilt = use3DTilt({ max: 7, scale: 1.02, speed: 600 });

  const handleMouseMove = (e) => {
    if (!flipped) tilt.onMouseMove(e);
  };
  const handleMouseLeave = (e) => {
    tilt.onMouseLeave(e);
  };

  return (
    <div
      ref={tilt.ref}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onClick={() => setFlipped((f) => !f)}
      role="button"
      tabIndex={0}
      aria-pressed={flipped}
      aria-label={`${t.name}, ${flipped ? "show photo" : "read quote"}`}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        setFlipped((f) => !f);
      }}
      style={{
        perspective: "1200px",
        WebkitPerspective: "1200px",
        isolation: "isolate",
        cursor: "pointer",
        userSelect: "none",
        willChange: "transform",
      }}
    >
      {/* Flip inner */}
      <div
        style={{
          position: "relative",
          height: "480px",
          transformStyle: "preserve-3d",
          WebkitTransformStyle: "preserve-3d",
          transition: "transform 0.65s cubic-bezier(0.4,0,0.2,1)",
          WebkitTransition: "-webkit-transform 0.65s cubic-bezier(0.4,0,0.2,1)",
          transform: flipped ? "rotateY(180deg)" : "rotateY(0deg)",
          WebkitTransform: flipped ? "rotateY(180deg)" : "rotateY(0deg)",
          borderRadius: "20px",
        }}
      >
        {/* ── FRONT ── */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            backfaceVisibility: "hidden",
            WebkitBackfaceVisibility: "hidden",
            borderRadius: "20px",
            overflow: "hidden",
            background: "#fff",
            border: "1px solid rgba(209,167,153,0.3)",
            boxShadow: "var(--shadow-raised)",
            display: "flex",
            flexDirection: "column",
          }}
        >
          {/* Photo */}
          <div
            ref={photoRef}
            style={{
              position: "relative",
              flex: "0 0 66%",
              background: "#E8E4D8",
              overflow: "hidden",
            }}
          >
            {t.photo_url ? (
              <img
                src={t.photo_url}
                alt={t.name}
                loading="lazy"
                decoding="async"
                className="mask-reveal"
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  objectPosition: "center top",
                  display: "block",
                  transition: "transform 0.5s ease",
                }}
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                  e.currentTarget.nextSibling.style.display = "flex";
                }}
              />
            ) : null}
            {/* Fallback initial */}
            <div
              style={{
                display: t.photo_url ? "none" : "flex",
                position: "absolute",
                inset: 0,
                alignItems: "center",
                justifyContent: "center",
                fontSize: "64px",
                fontWeight: 700,
                background:
                  "linear-gradient(135deg, var(--olive), var(--charcoal))",
                color: "var(--cream)",
              }}
            >
              {t.name?.charAt(0)}
            </div>
            {/* Gradient overlay */}
            <div
              className="scrim"
              style={{
                "--scrim": "39,41,37",
                "--scrim-a": 0.5,
                position: "absolute",
                bottom: 0,
                left: 0,
                right: 0,
                height: "50%",
              }}
            />
            {/* Instrument badge */}
            <div
              style={{
                position: "absolute",
                top: 12,
                right: 12,
                padding: "4px 12px",
                borderRadius: "999px",
                fontSize: "var(--fs-2xs)",
                fontWeight: 700,
                background: "rgba(39,41,37,0.82)",
                color: "var(--cream)",
                backdropFilter: "blur(8px)",
                letterSpacing: "0.04em",
              }}
            >
              {t.instrument}
            </div>
          </div>
          {/* Info */}
          <div
            style={{
              padding: "1.25rem 1.5rem",
              flex: 1,
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
            }}
          >
            <div>
              <h3
                style={{
                  fontSize: "var(--fs-lg)",
                  fontWeight: 400,
                  color: "var(--charcoal)",
                  margin: "0 0 2px",
                }}
              >
                {t.name}
              </h3>
              <p
                style={{
                  fontSize: "var(--fs-2xs)",
                  fontWeight: 700,
                  color: "var(--olive)",
                  textTransform: "uppercase",
                  letterSpacing: "0.08em",
                  margin: 0,
                }}
              >
                {t.title}
              </p>
            </div>
            <p
              style={{
                fontSize: "var(--fs-xs)",
                color: "var(--blush-deep)",
                fontWeight: 600,
                margin: 0,
              }}
            >
              Tap to read quote →
            </p>
          </div>
        </div>

        {/* ── BACK ── */}
        <div
          data-lenis-prevent
          style={{
            position: "absolute",
            inset: 0,
            backfaceVisibility: "hidden",
            WebkitBackfaceVisibility: "hidden",
            transform: "rotateY(180deg)",
            borderRadius: "20px",
            // Long quotes scroll inside the card instead of being cut off
            overflowX: "hidden",
            overflowY: "auto",
            scrollbarWidth: "thin",
            scrollbarColor: "rgba(209,167,153,0.5) transparent",
            background: "var(--charcoal)",
            border: "1px solid rgba(209,167,153,0.18)",
            boxShadow: "0 8px 32px rgba(39,41,37,0.18)",
            display: "flex",
            flexDirection: "column",
            padding: "2rem",
          }}
        >
          <div style={{ marginBottom: "1.25rem" }}>
            <p
              style={{
                fontSize: "var(--fs-2xs)",
                fontWeight: 800,
                letterSpacing: "0.2em",
                textTransform: "uppercase",
                color: "var(--blush)",
                margin: "0 0 0.4rem",
              }}
            >
              {t.title}
            </p>
            <h3
              style={{
                fontFamily: '"Rockdale FREE", serif',
                fontSize: "1.35rem",
                color: "var(--cream)",
                margin: 0,
              }}
            >
              {t.name}
            </h3>
          </div>

          <blockquote
            style={{
              flex: "1 0 auto",
              fontSize: "var(--fs-base)",
              lineHeight: 1.75,
              fontStyle: "italic",
              color: "rgba(248,246,237,0.82)",
              borderLeft: "2px solid var(--blush)",
              paddingLeft: "1rem",
              textIndent: "-0.42em", // opening quote mark hangs outside the text
              margin: "0 0 1.25rem",
            }}
          >
            &ldquo;{t.quote}&rdquo;
          </blockquote>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "4px",
              marginBottom: "1rem",
            }}
          >
            {(t.credentials || []).map((c, i) => (
              <p
                key={i}
                style={{
                  fontSize: "var(--fs-xs)",
                  color: "rgba(248,246,237,0.72)",
                  margin: 0,
                }}
              >
                {c}
              </p>
            ))}
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
            {(t.tags || []).map((tag) => (
              <span
                key={tag}
                style={{
                  padding: "3px 10px",
                  borderRadius: "8px",
                  fontSize: "var(--fs-2xs)",
                  fontWeight: 600,
                  background: "rgba(209,167,153,0.12)",
                  color: "var(--blush)",
                  border: "1px solid rgba(209,167,153,0.2)",
                }}
              >
                {tag}
              </span>
            ))}
          </div>

          {(t.notes || []).length > 0 && (
            <div style={{ marginTop: "0.75rem" }}>
              {t.notes.map((n, i) => (
                <p
                  key={i}
                  style={{
                    fontSize: "var(--fs-2xs)",
                    color: "rgba(248,246,237,0.72)",
                    margin: "2px 0",
                  }}
                >
                  * {n}
                </p>
              ))}
            </div>
          )}
          <p
            style={{
              fontSize: "var(--fs-2xs)",
              color: "var(--blush)",
              marginTop: "1rem",
            }}
          >
            <LuUndo2
              size={13}
              aria-hidden="true"
              style={{ display: "inline", marginRight: 5, verticalAlign: "-2px" }}
            />
            Tap to flip back
          </p>
        </div>
      </div>
    </div>
  );
}

/* ─── Values Tilt Card ──────────────────────────────────── */
function ValueCard({ icon, title, desc }) {
  const Icon = icon;
  const tilt = use3DTilt({ max: 10, scale: 1.03 });
  return (
    <div
      ref={tilt.ref}
      onMouseMove={tilt.onMouseMove}
      onMouseLeave={tilt.onMouseLeave}
      style={{
        borderRadius: "16px",
        padding: "1.75rem",
        background: "#fff",
        border: "1px solid rgba(209,167,153,0.25)",
        boxShadow: "var(--shadow-card)",
        willChange: "transform",
      }}
    >
      <div
        style={{
          color: "var(--blush)",
          marginBottom: "0.85rem",
        }}
      >
        <Icon size={26} strokeWidth={1.75} aria-hidden="true" />
      </div>
      <h3
        style={{
          fontSize: "var(--fs-base)",
          fontWeight: 400,
          color: "var(--charcoal)",
          marginBottom: "0.5rem",
        }}
      >
        {title}
      </h3>
      <p
        style={{
          fontSize: "var(--fs-sm)",
          lineHeight: 1.7,
          color: "var(--text-soft)",
          margin: 0,
        }}
      >
        {desc}
      </p>
    </div>
  );
}

/* ─── Main Page ──────────────────────────────────────────── */
export default function OurTeachers() {
  const { isStudent } = useAuth();
  const [teachers, setTeachers] = useState([]);
  const [teachersLoading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0); // bumped by Retry

  useEffect(() => {
    (async () => {
      const { data, error } = await supabase
        .from("teachers")
        .select("*")
        .eq("is_published", true)
        .order("sort_order", { ascending: true });
      if (error) console.error("Failed to fetch teachers:", error);
      setLoadError(!!error);
      setTeachers(data || []);
      setLoading(false);
    })();
  }, [attempt]);

  const retry = () => {
    setLoading(true);
    setAttempt((n) => n + 1);
  };

  const gridRef = useScrollReveal({
    from: { opacity: 0, y: 40, scale: 0.97 },
    stagger: 0.1,
    duration: 0.7,
    ease: "power3.out",
  });
  const valuesRef = useScrollReveal({
    from: { opacity: 0, y: 30 },
    stagger: 0.08,
    duration: 0.65,
    ease: "power3.out",
  });

  return (
    <div
      style={{
        fontFamily: '"Creato Display", sans-serif',
        background: "var(--cream)",
        color: "var(--charcoal)",
      }}
    >
      {/* ── 1. HERO ── */}
      <PageHero
        eyebrow="Our Educators"
        title="Meet the Teachers"
        subtitle="A curated team of professional musicians - each bringing their own expertise, warmth, and dedication to every lesson."
        stats={[
          { num: "6", label: "Expert Teachers" },
          { num: "4+", label: "Instruments" },
          { num: "All", label: "Ages Welcome" },
        ]}
      />

      {/* ── 2. TEACHER GRID ── */}
      <section style={{ padding: "5rem 0 5rem" }}>
        <div
          style={{ maxWidth: "1280px", margin: "0 auto", padding: "0 1.5rem" }}
        >
          <ScrollFloat
            animationDuration={0.85}
            ease="back.out(1.7)"
            stagger={0.03}
            className="about-section-heading"
          >
            Our Team
          </ScrollFloat>
          <p
            style={{
              color: "var(--muted)",
              marginBottom: "3rem",
              marginTop: "0.5rem",
              fontSize: "var(--fs-sm)",
            }}
          >
            Click any card to read their personal teaching philosophy.
          </p>

          {teachersLoading ? (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(280px,1fr))",
                gap: "1.75rem",
              }}
            >
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  style={{
                    height: "480px",
                    borderRadius: "20px",
                    background: "rgba(209,167,153,0.08)",
                    border: "1px solid rgba(209,167,153,0.15)",
                  }}
                />
              ))}
            </div>
          ) : loadError ? (
            <LoadError
              message="Could not load the teachers. Please try again."
              onRetry={retry}
            />
          ) : teachers.length === 0 ? (
            <div
              style={{
                textAlign: "center",
                padding: "4rem 0",
                color: "var(--muted)",
              }}
            >
              <LuGraduationCap
                size={44}
                strokeWidth={1.5}
                aria-hidden="true"
                style={{ margin: "0 auto 1rem", color: "var(--blush)" }}
              />
              <p>Belum ada teacher yang dipublikasikan.</p>
            </div>
          ) : (
            <div
              ref={gridRef}
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(280px,1fr))",
                gap: "1.75rem",
                alignItems: "stretch",
              }}
            >
              {teachers.map((t, i) => (
                <TeacherCard key={t.id || i} t={t} />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ── 3. VALUES ── */}
      <section
        style={{
          padding: "4rem 0 5rem",
          background:
            "linear-gradient(180deg, var(--cream) 0%, rgba(80,85,60,0.05) 100%)",
        }}
      >
        <div
          style={{ maxWidth: "1280px", margin: "0 auto", padding: "0 1.5rem" }}
        >
          <div style={{ textAlign: "center", marginBottom: "3rem" }}>
            <p
              style={{
                fontSize: "var(--fs-2xs)",
                fontWeight: 800,
                letterSpacing: "0.22em",
                textTransform: "uppercase",
                color: "var(--olive)",
                marginBottom: "0.75rem",
              }}
            >
              Our Philosophy
            </p>
            <ScrollFloat
              animationDuration={0.85}
              ease="back.out(1.7)"
              stagger={0.03}
              className="about-section-heading"
            >
              What We Stand For
            </ScrollFloat>
          </div>
          <div
            ref={valuesRef}
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(250px,1fr))",
              gap: "1.25rem",
            }}
          >
            {VALUES.map((v) => (
              <ValueCard key={v.title} {...v} />
            ))}
          </div>
        </div>
      </section>

      {/* ── 4. CTA ── */}
      <section
        className="on-dark wave-top"
        style={{
          "--wave-color": "#F0EEE4", // end colour of the gradient above
          padding: "7.5rem 0 5rem",
          textAlign: "center",
          background: "var(--charcoal)",
        }}
      >
        <div
          style={{ maxWidth: "640px", margin: "0 auto", padding: "0 1.5rem" }}
        >
          <div
            style={{
              width: 40,
              height: 2,
              background: "var(--blush)",
              opacity: 0.5,
              margin: "0 auto 1.5rem",
              borderRadius: 2,
            }}
          />
          <h3
            style={{
              fontFamily: '"Rockdale FREE", serif',
              fontSize: "clamp(1.5rem, 3vw, 2rem)",
              color: "var(--cream)",
              marginBottom: "0.75rem",
            }}
          >
            Ready to learn from the best?
          </h3>
          <p
            style={{
              color: "rgba(248,246,237,0.72)",
              fontSize: "var(--fs-base)",
              marginBottom: "2rem",
            }}
          >
            Join our waiting list and the studio will match you with the right teacher.
          </p>
          <Link
            to={isStudent ? "/student" : "/questionnaire"}
            className="btn-pill"
            style={{
              display: "inline-block",
              padding: "0.85rem 2.25rem",
              borderRadius: "999px",
              fontWeight: 700,
              fontSize: "var(--fs-base)",
              background: "var(--cream)",
              color: "var(--charcoal)",
              textDecoration: "none",
              boxShadow: "var(--shadow-on-dark)",
              transition: "transform 0.2s ease, box-shadow 0.2s ease",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.transform = "translateY(-2px)";
              e.currentTarget.style.boxShadow = "var(--shadow-on-dark-hover)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.transform = "";
              e.currentTarget.style.boxShadow = "var(--shadow-on-dark)";
            }}
          >
            {isStudent ? "Go to My Portal" : "Join the Waiting List"}
          </Link>
        </div>
      </section>

      <Footer />
    </div>
  );
}

import Footer from "../../components/Footer";
import PageHero from "../../components/PageHero";
import ScrollFloat from "../../components/ScrollFloat";
import useScrollReveal from "../../hooks/useScrollReveal";
import use3DTilt from "../../hooks/use3DTilt";
import { GiGrandPiano, GiViolin, GiTrumpet, GiGuitar } from "react-icons/gi";

/* ─── PLACEHOLDER DATA - update before publishing, not final ──
   TODO: update pricing & instruments with real data    */
const INSTRUMENTS = [
  { Icon: GiGrandPiano, name: "Piano" },
  { Icon: GiViolin, name: "Violin" },
  { Icon: GiViolin, name: "Cello" },
  { Icon: GiTrumpet, name: "Trumpet" },
  { Icon: GiGuitar, name: "Guitar" },
];

const PACKAGES = [
  {
    freq: "1x",
    label: "1x / Week",
    price: 400000,
    desc: "Great for beginners easing into a music-learning routine.",
    highlight: false,
  },
  {
    freq: "2x",
    label: "2x / Week",
    price: 750000,
    desc: "More consistent progress - our most popular choice.",
    highlight: true,
  },
  {
    freq: "4x",
    label: "4x / Week",
    price: 1400000,
    desc: "Intensive - for students serious about hitting goals or exam prep.",
    highlight: false,
  },
];

const fmtRp = (n) => "Rp " + n.toLocaleString("id-ID");

function PackageCard({ pkg }) {
  const tilt = use3DTilt({ max: 8, scale: 1.02 });
  return (
    <div
      ref={tilt.ref}
      onMouseMove={tilt.onMouseMove}
      onMouseLeave={tilt.onMouseLeave}
      style={{
        borderRadius: "20px",
        padding: "2rem 1.75rem",
        background: pkg.highlight ? "var(--charcoal)" : "#fff",
        border: pkg.highlight
          ? "1px solid rgba(209,167,153,0.25)"
          : "1px solid rgba(209,167,153,0.25)",
        boxShadow: pkg.highlight
          ? "0 12px 40px rgba(39,41,37,0.22)"
          : "0 4px 16px rgba(39,41,37,0.06)",
        display: "flex",
        flexDirection: "column",
        position: "relative",
        willChange: "transform",
        transform: pkg.highlight ? "scale(1.04)" : "none",
      }}
    >
      {pkg.highlight && (
        <span
          style={{
            position: "absolute",
            top: "-12px",
            left: "50%",
            transform: "translateX(-50%)",
            padding: "4px 16px",
            borderRadius: "999px",
            fontSize: "10px",
            fontWeight: 800,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            background: "var(--blush)",
            color: "var(--charcoal)",
          }}
        >
          Most Popular
        </span>
      )}

      <p
        style={{
          fontSize: "0.68rem",
          fontWeight: 800,
          letterSpacing: "0.18em",
          textTransform: "uppercase",
          color: pkg.highlight ? "var(--blush)" : "var(--olive)",
          margin: "0 0 0.5rem",
        }}
      >
        {pkg.label}
      </p>

      <h3
        style={{
          fontFamily: '"Rockdale FREE", serif',
          fontSize: "1.9rem",
          margin: "0 0 0.25rem",
          color: pkg.highlight ? "var(--cream)" : "var(--charcoal)",
        }}
      >
        {fmtRp(pkg.price)}
      </h3>
      <p
        style={{
          fontSize: "0.78rem",
          color: pkg.highlight ? "rgba(248,246,237,0.55)" : "#94A3B8",
          margin: "0 0 1.25rem",
        }}
      >
        per month
      </p>

      <p
        style={{
          fontSize: "0.85rem",
          lineHeight: 1.7,
          color: pkg.highlight ? "rgba(248,246,237,0.75)" : "#5a5a4a",
          margin: "0 0 1.75rem",
          flex: 1,
        }}
      >
        {pkg.desc}
      </p>

      <a
        href="/questionnaire"
        style={{
          display: "block",
          textAlign: "center",
          padding: "0.75rem 1.5rem",
          borderRadius: "999px",
          fontWeight: 700,
          fontSize: "0.88rem",
          textDecoration: "none",
          background: pkg.highlight ? "var(--cream)" : "var(--charcoal)",
          color: pkg.highlight ? "var(--charcoal)" : "var(--cream)",
          transition: "transform 0.2s ease, box-shadow 0.2s ease",
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.transform = "translateY(-2px)";
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.transform = "";
        }}
      >
        Choose This Package
      </a>
    </div>
  );
}

function InstrumentPill(props) {
  const { name } = props;
  const tilt = use3DTilt({ max: 10, scale: 1.05 });
  return (
    <div
      ref={tilt.ref}
      onMouseMove={tilt.onMouseMove}
      onMouseLeave={tilt.onMouseLeave}
      style={{
        borderRadius: "16px",
        padding: "1.75rem 1rem",
        background: "#fff",
        border: "1px solid rgba(209,167,153,0.25)",
        boxShadow: "0 4px 16px rgba(39,41,37,0.06)",
        textAlign: "center",
        willChange: "transform",
      }}
    >
      <div
        style={{
          fontSize: "2.25rem",
          marginBottom: "0.6rem",
          display: "flex",
          justifyContent: "center",
          color: "var(--olive)",
        }}
      >
        <props.Icon />
      </div>
      <p
        style={{
          fontSize: "0.9rem",
          fontWeight: 700,
          color: "var(--charcoal)",
          margin: 0,
        }}
      >
        {name}
      </p>
    </div>
  );
}

export default function MusicCourse() {
  const instrumentsRef = useScrollReveal({
    from: { opacity: 0, y: 30, scale: 0.95 },
    stagger: 0.08,
    duration: 0.65,
    ease: "power3.out",
  });
  const packagesRef = useScrollReveal({
    from: { opacity: 0, y: 40 },
    stagger: 0.12,
    duration: 0.7,
    ease: "power3.out",
  });

  return (
    <div
      className="-mt-[6.5rem] md:-mt-28 lg:-mt-[7.5rem]"
      style={{
        fontFamily: '"Creato Display", sans-serif',
        background: "var(--cream)",
        color: "var(--charcoal)",
      }}
    >
      {/* ── 1. HERO ── */}
      <PageHero
        eyebrow="Music Course"
        title="Find Your Perfect Package"
        subtitle="Choose the instrument and lesson frequency that fits your musical goals - every package is guided by a professional teacher."
        stats={[
          { num: "5", label: "Instruments" },
          { num: "3", label: "Frequency Options" },
          { num: "1:1", label: "Private Lesson" },
        ]}
      />

      {/* ── 2. INSTRUMENTS ── */}
      <section style={{ padding: "5rem 0 4rem" }}>
        <div
          style={{ maxWidth: "1280px", margin: "0 auto", padding: "0 1.5rem" }}
        >
          <ScrollFloat
            animationDuration={0.85}
            ease="back.out(1.7)"
            stagger={0.03}
            className="about-section-heading"
          >
            Instruments We Teach
          </ScrollFloat>
          <p
            style={{
              color: "#7a7a60",
              marginBottom: "2.5rem",
              marginTop: "0.5rem",
              fontSize: "0.88rem",
            }}
          >
            Five instruments, one shared approach - personal and structured.
          </p>

          <div
            ref={instrumentsRef}
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(160px,1fr))",
              gap: "1.25rem",
            }}
          >
            {INSTRUMENTS.map((ins) => (
              <InstrumentPill key={ins.name} {...ins} />
            ))}
          </div>
        </div>
      </section>

      {/* ── 3. PACKAGES ── */}
      <section
        style={{
          padding: "4rem 0 5rem",
          background:
            "linear-gradient(180deg, var(--cream) 0%, rgba(80,85,60,0.05) 100%)",
        }}
      >
        <div
          style={{ maxWidth: "1100px", margin: "0 auto", padding: "0 1.5rem" }}
        >
          <div style={{ textAlign: "center", marginBottom: "3rem" }}>
            <p
              style={{
                fontSize: "0.68rem",
                fontWeight: 800,
                letterSpacing: "0.22em",
                textTransform: "uppercase",
                color: "var(--olive)",
                marginBottom: "0.75rem",
              }}
            >
              Choose Your Frequency
            </p>
            <ScrollFloat
              animationDuration={0.85}
              ease="back.out(1.7)"
              stagger={0.03}
              className="about-section-heading"
            >
              Learning Packages
            </ScrollFloat>
            <p
              style={{
                color: "#7a7a60",
                marginTop: "0.75rem",
                fontSize: "0.85rem",
              }}
            >
              The same pricing applies to every instrument above.
            </p>
          </div>

          <div
            ref={packagesRef}
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(260px,1fr))",
              gap: "1.75rem",
              alignItems: "stretch",
            }}
          >
            {PACKAGES.map((pkg) => (
              <PackageCard key={pkg.freq} pkg={pkg} />
            ))}
          </div>
        </div>
      </section>

      {/* ── 4. CTA ── */}
      <section
        style={{
          padding: "5rem 0",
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
            Not sure which package fits?
          </h3>
          <p
            style={{
              color: "rgba(248,246,237,0.55)",
              fontSize: "0.95rem",
              marginBottom: "2rem",
            }}
          >
            Fill out the registration form and our team will help recommend the
            right package for your goals.
          </p>
          <a
            href="/questionnaire"
            style={{
              display: "inline-block",
              padding: "0.85rem 2.25rem",
              borderRadius: "999px",
              fontWeight: 700,
              fontSize: "0.95rem",
              background: "var(--cream)",
              color: "var(--charcoal)",
              textDecoration: "none",
              boxShadow: "0 4px 20px rgba(0,0,0,0.2)",
              transition: "transform 0.2s ease, box-shadow 0.2s ease",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.transform = "translateY(-2px)";
              e.currentTarget.style.boxShadow = "0 8px 28px rgba(0,0,0,0.25)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.transform = "";
              e.currentTarget.style.boxShadow = "0 4px 20px rgba(0,0,0,0.2)";
            }}
          >
            Register Now
          </a>
        </div>
      </section>

      <Footer />
    </div>
  );
}

// src/pages/user/MusicCourse.jsx
import { Link } from "react-router-dom";
import {
  GiGrandPiano,
  GiGuitar,
  GiTrumpet,
  GiViolin,
} from "react-icons/gi"; // lu has no violin, cello or trumpet
import Footer from "../../components/Footer";
import PageHero from "../../components/PageHero";
import ScrollFloat from "../../components/ScrollFloat";
import useScrollReveal from "../../hooks/useScrollReveal";
import use3DTilt from "../../hooks/use3DTilt";

/* ─── HARDCODE DATA — ganti sebelum publish, belum final ──
   TODO(Keane): update harga & instrument sesuai data asli    */
const INSTRUMENTS = [
  { icon: GiGrandPiano, name: "Piano" },
  { icon: GiViolin, name: "Violin" },
  { icon: GiViolin, name: "Cello" },
  { icon: GiTrumpet, name: "Trumpet" },
  { icon: GiGuitar, name: "Gitar" },
];

const PACKAGES = [
  {
    freq: "1x",
    label: "1x / Minggu",
    price: 400000,
    desc: "Cocok buat pemula yang mau coba dulu ritme belajar musik.",
    highlight: false,
  },
  {
    freq: "2x",
    label: "2x / Minggu",
    price: 750000,
    desc: "Progress lebih stabil, paling banyak dipilih murid aktif.",
    highlight: true,
  },
  {
    freq: "4x",
    label: "4x / Minggu",
    price: 1400000,
    desc: "Intensif, buat yang serius kejar target atau persiapan ujian.",
    highlight: false,
  },
];

/* Harga belum final: set true setelah pemilik menetapkan harga. */
/* Sebelum SHOW_PRICES = true, ubah label "per bulan" (model tagihan per sesi). */
const SHOW_PRICES = false;

const fmtRp = (n) => "Rp " + n.toLocaleString("id-ID");

/* ─── Package Card ──────────────────────────────────────── */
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
          : "var(--shadow-card)",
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
          Paling Populer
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
        {SHOW_PRICES ? fmtRp(pkg.price) : "Harga menyusul"}
      </h3>
      <p
        style={{
          fontSize: "0.78rem",
          color: pkg.highlight ? "rgba(248,246,237,0.55)" : "var(--muted)",
          margin: "0 0 1.25rem",
        }}
      >
        {SHOW_PRICES ? "per bulan" : null}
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

      <Link
        to="/questionnaire"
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
        Daftar Paket Ini
      </Link>
    </div>
  );
}

/* ─── Instrument Pill ───────────────────────────────────── */
function InstrumentPill({ icon, name }) {
  const Icon = icon;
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
        boxShadow: "var(--shadow-card)",
        textAlign: "center",
        willChange: "transform",
      }}
    >
      <Icon
        size={40}
        aria-hidden="true"
        style={{ margin: "0 auto 0.75rem", color: "var(--blush-deep)" }}
      />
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

/* ─── Main Page ──────────────────────────────────────────── */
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
        subtitle="Pilih instrument dan frekuensi belajar yang sesuai dengan tujuan musikmu. Semua paket dibimbing langsung oleh guru profesional."
        stats={[
          { num: "5", label: "Instruments" },
          { num: "3", label: "Paket Frekuensi" },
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
              color: "var(--muted)",
              marginBottom: "2.5rem",
              marginTop: "0.5rem",
              fontSize: "0.88rem",
            }}
          >
            Lima instrument, satu pendekatan yang sama: personal & terarah.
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
              Paket Belajar
            </ScrollFloat>
            <p
              style={{
                color: "var(--muted)",
                marginTop: "0.75rem",
                fontSize: "0.85rem",
              }}
            >
              Harga berlaku sama untuk semua instrument di atas.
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
            Belum yakin paket mana yang cocok?
          </h3>
          <p
            style={{
              color: "rgba(248,246,237,0.72)",
              fontSize: "0.95rem",
              marginBottom: "2rem",
            }}
          >
            Isi form pendaftaran, tim kami bantu rekomendasiin paket sesuai
            tujuan belajarmu.
          </p>
          <Link
            to="/questionnaire"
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
            Daftar Sekarang
          </Link>
        </div>
      </section>

      <Footer />
    </div>
  );
}

// src/pages/user/MusicCourse.jsx
import Footer from "../../components/Footer";
import PageHero from "../../components/PageHero";
import ScrollFloat from "../../components/ScrollFloat";
import useScrollReveal from "../../hooks/useScrollReveal";
import use3DTilt from "../../hooks/use3DTilt";
import {
  GiGrandPiano,
  GiViolin,
  GiGuitarBassHead,
  GiTrumpet,
  GiGuitar,
} from "react-icons/gi";
import { HiCheck } from "react-icons/hi2";

/* ─── DATA — placeholder, pending final pricing/instrument list
   TODO(Keane): confirm real prices & instrument roster before publish ── */
const INSTRUMENTS = [
  { Icon: GiGrandPiano, name: "Piano" },
  { Icon: GiViolin, name: "Violin" },
  { Icon: GiGuitarBassHead, name: "Cello" },
  { Icon: GiTrumpet, name: "Trumpet" },
  { Icon: GiGuitar, name: "Guitar" },
];

const PACKAGES = [
  {
    freq: "1x",
    label: "1x / Week",
    price: 400000,
    desc: "A gentle start for beginners easing into a regular practice rhythm.",
    perks: [
      "1 private session / week",
      "45-minute lesson",
      "Flexible rescheduling",
    ],
    highlight: false,
  },
  {
    freq: "2x",
    label: "2x / Week",
    price: 750000,
    desc: "Steady, consistent progress — our most popular pace among active students.",
    perks: [
      "2 private sessions / week",
      "45-minute lesson",
      "Progress check-ins",
    ],
    highlight: true,
  },
  {
    freq: "4x",
    label: "4x / Week",
    price: 1400000,
    desc: "An intensive track for students preparing for exams or fast-tracking mastery.",
    perks: [
      "4 private sessions / week",
      "45-minute lesson",
      "Priority scheduling",
    ],
    highlight: false,
  },
];

const fmtRp = (n) => "Rp " + n.toLocaleString("id-ID");

/* ─── Package Card ──────────────────────────────────────── */
function PackageCard({ pkg }) {
  const tilt = use3DTilt({ max: 6, scale: 1.015 });
  return (
    <div
      ref={tilt.ref}
      onMouseMove={tilt.onMouseMove}
      onMouseLeave={tilt.onMouseLeave}
      className="relative flex flex-col rounded-[20px] border p-8 transition-shadow duration-300 will-change-transform"
      style={{
        background: pkg.highlight ? "var(--charcoal)" : "#fff",
        borderColor: "rgba(209,167,153,0.25)",
        boxShadow: pkg.highlight
          ? "0 12px 40px rgba(39,41,37,0.22)"
          : "0 4px 16px rgba(39,41,37,0.06)",
        transform: pkg.highlight ? "scale(1.04)" : "none",
      }}
    >
      {pkg.highlight && (
        <span
          className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full px-4 py-1 text-[10px] font-extrabold uppercase tracking-[0.14em]"
          style={{ background: "var(--blush)", color: "var(--charcoal)" }}
        >
          Most Popular
        </span>
      )}

      <p
        className="mb-2 text-[11px] font-extrabold uppercase tracking-[0.18em]"
        style={{ color: pkg.highlight ? "var(--blush)" : "var(--olive)" }}
      >
        {pkg.label}
      </p>

      <h3
        className="headline text-3xl"
        style={{ color: pkg.highlight ? "var(--cream)" : "var(--charcoal)" }}
      >
        {fmtRp(pkg.price)}
      </h3>
      <p
        className="mb-5 text-xs"
        style={{ color: pkg.highlight ? "rgba(248,246,237,0.55)" : "#94A3B8" }}
      >
        per month
      </p>

      <p
        className="mb-6 text-sm leading-relaxed"
        style={{ color: pkg.highlight ? "rgba(248,246,237,0.75)" : "#5a5a4a" }}
      >
        {pkg.desc}
      </p>

      <ul className="mb-7 flex-1 space-y-2.5">
        {pkg.perks.map((perk) => (
          <li
            key={perk}
            className="flex items-start gap-2 text-[13px]"
            style={{
              color: pkg.highlight
                ? "rgba(248,246,237,0.8)"
                : "rgba(39,41,37,0.75)",
            }}
          >
            <HiCheck
              className="mt-0.5 h-4 w-4 shrink-0"
              style={{ color: pkg.highlight ? "var(--blush)" : "var(--olive)" }}
            />
            {perk}
          </li>
        ))}
      </ul>

      <a
        href="/questionnaire"
        className="block rounded-full py-3 text-center text-sm font-bold no-underline transition-transform duration-200 hover:-translate-y-0.5"
        style={{
          background: pkg.highlight ? "var(--cream)" : "var(--charcoal)",
          color: pkg.highlight ? "var(--charcoal)" : "var(--cream)",
        }}
      >
        Choose This Package
      </a>
    </div>
  );
}

/* ─── Instrument Card ───────────────────────────────────── */
function InstrumentCard({ Icon, name }) {
  const tilt = use3DTilt({ max: 8, scale: 1.04 });
  return (
    <div
      ref={tilt.ref}
      onMouseMove={tilt.onMouseMove}
      onMouseLeave={tilt.onMouseLeave}
      className="flex flex-col items-center gap-3 rounded-2xl border p-7 text-center transition-shadow duration-300 will-change-transform"
      style={{
        background: "#fff",
        borderColor: "rgba(209,167,153,0.25)",
        boxShadow: "0 4px 16px rgba(39,41,37,0.06)",
      }}
    >
      <Icon
        className="h-9 w-9"
        style={{ color: "var(--olive)" }}
        aria-hidden="true"
      />
      <p className="text-sm font-bold" style={{ color: "var(--charcoal)" }}>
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
      className="-mt-[6.5rem] md:-mt-28 lg:-mt-[7.5rem]"
      style={{
        fontFamily: '"Creato Display", sans-serif',
        color: "var(--charcoal)",
      }}
    >
      <PageHero
        eyebrow="Music Course"
        title="Find Your Perfect Package"
        subtitle="Choose the instrument and practice frequency that fit your musical goals — every package is guided one-on-one by a professional teacher."
        stats={[
          { num: "5", label: "Instruments" },
          { num: "3", label: "Frequency Plans" },
          { num: "1:1", label: "Private Lesson" },
        ]}
      />

      {/* ── INSTRUMENTS ── */}
      <section
        className="px-6 py-20 pb-16"
        style={{ background: "var(--cream)" }}
      >
        <div className="mx-auto max-w-[1280px]">
          <ScrollFloat
            animationDuration={0.85}
            ease="back.out(1.7)"
            stagger={0.03}
            className="about-section-heading"
          >
            Instruments We Teach
          </ScrollFloat>
          <p className="mb-10 mt-2 text-sm" style={{ color: "#7a7a60" }}>
            Five instruments, one approach — personal, structured, and paced to
            you.
          </p>

          <div
            ref={instrumentsRef}
            className="grid grid-cols-2 gap-5 sm:grid-cols-3 md:grid-cols-5"
          >
            {INSTRUMENTS.map((ins) => (
              <InstrumentCard key={ins.name} {...ins} />
            ))}
          </div>
        </div>
      </section>

      {/* ── PACKAGES ── */}
      <section
        className="px-6 py-20"
        style={{
          background:
            "linear-gradient(180deg, var(--cream) 0%, rgba(80,85,60,0.05) 100%)",
        }}
      >
        <div className="mx-auto max-w-[1100px]">
          <div className="mb-12 text-center">
            <p
              className="mb-3 text-[11px] font-extrabold uppercase tracking-[0.22em]"
              style={{ color: "var(--olive)" }}
            >
              Choose Your Frequency
            </p>
            <ScrollFloat
              animationDuration={0.85}
              ease="back.out(1.7)"
              stagger={0.03}
              className="about-section-heading"
            >
              Lesson Packages
            </ScrollFloat>
            <p className="mt-3 text-sm" style={{ color: "#7a7a60" }}>
              Pricing applies equally across all instruments listed above.
            </p>
          </div>

          <div
            ref={packagesRef}
            className="grid items-stretch gap-7 sm:grid-cols-2 lg:grid-cols-3"
          >
            {PACKAGES.map((pkg) => (
              <PackageCard key={pkg.freq} pkg={pkg} />
            ))}
          </div>
        </div>
      </section>

      {/* ── CTA ── */}
      <section
        className="px-6 py-20 text-center"
        style={{ background: "var(--charcoal)" }}
      >
        <div className="mx-auto max-w-[640px]">
          <div
            className="mx-auto mb-6 h-0.5 w-10 rounded-full"
            style={{ background: "var(--blush)", opacity: 0.5 }}
          />
          <h3
            className="headline mb-3 text-[clamp(1.5rem,3vw,2rem)]"
            style={{ color: "var(--cream)" }}
          >
            Not sure which package fits you?
          </h3>
          <p
            className="mb-8 text-sm"
            style={{ color: "rgba(248,246,237,0.55)" }}
          >
            Fill out the registration form and our team will help recommend the
            right package for your learning goals.
          </p>
          <a
            href="/questionnaire"
            className="inline-block rounded-full px-9 py-3.5 text-sm font-bold no-underline transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_8px_28px_rgba(0,0,0,0.25)]"
            style={{
              background: "var(--cream)",
              color: "var(--charcoal)",
              boxShadow: "0 4px 20px rgba(0,0,0,0.2)",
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

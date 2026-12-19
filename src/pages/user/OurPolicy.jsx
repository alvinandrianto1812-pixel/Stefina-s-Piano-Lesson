import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  LuCheck,
  LuClipboardList,
  LuClock,
  LuCreditCard,
  LuGraduationCap,
  LuMessageCircle,
  LuMinus,
  LuPlus,
  LuRefreshCw,
  LuUserPlus,
} from "react-icons/lu";
import Footer from "../../components/Footer";
import IconSwap from "../../components/IconSwap";
import PageHero from "../../components/PageHero";
import RegistrationGate from "../../components/RegistrationGate";
import ScrollFloat from "../../components/ScrollFloat";
import useScrollReveal from "../../hooks/useScrollReveal";
import use3DTilt from "../../hooks/use3DTilt";
import { getLenis } from "../../lib/lenisRef";

const POLICY_KEY = "gurunada_policy_accepted";

const POLICIES = [
  {
    section: "01",
    title: "Registration",
    icon: LuUserPlus,
    items: [
      "Registration is done by filling out the student questionnaire, which places the student on our waiting list. No payment is required at registration.",
      "Enrollment is confirmed only after the studio contacts you to confirm the schedule and number of sessions.",
      "Each student is registered individually; siblings require separate registration forms.",
    ],
  },
  {
    section: "02",
    title: "Scheduling & Attendance",
    icon: LuClock,
    items: [
      "Lessons are scheduled on a weekly, fixed-day basis (Monday–Friday 13:00–18:00; Saturday 09:00–14:00).",
      "Students are expected to attend every scheduled lesson consistently.",
      "Please arrive on time. Late arrivals will not receive extended lesson time.",
      "If a student is absent without prior notice, the lesson will be considered completed.",
    ],
  },
  {
    section: "03",
    title: "Rescheduling & Makeup Classes",
    icon: LuRefreshCw,
    items: [
      "Cancellations and reschedule requests must be reported to the admin at least 3 hours before the session, via portal chat, email, or WhatsApp. Sessions are not forfeited and no penalty applies.",
      "Makeup classes are available subject to teacher and slot availability.",
      "A maximum of 2 makeup classes per month is allowed.",
      "Last-minute cancellations (under 2 hours notice) are not eligible for makeup.",
    ],
  },
  {
    section: "04",
    title: "Payment",
    icon: LuCreditCard,
    items: [
      "Lessons are billed per session through an invoice.",
      "Invoices are due at the end of each month (the 30th, or the last day of the month for shorter months).",
      "Payment is made via bank transfer; proof of payment must be uploaded through the portal.",
      "No refund will be issued for missed lessons without prior notice.",
    ],
  },
  {
    section: "05",
    title: "Student Conduct",
    icon: LuGraduationCap,
    items: [
      "Students are expected to practice regularly between lessons as guided by their teacher.",
      "Respectful conduct toward teachers and studio staff is required at all times.",
      "Students should bring their own books and materials unless otherwise arranged.",
      "Gurunada reserves the right to discontinue lessons if conduct is repeatedly disruptive.",
    ],
  },
  {
    section: "06",
    title: "Communication",
    icon: LuMessageCircle,
    items: [
      "All official communication is conducted via WhatsApp with the admin number.",
      "Feedback, concerns, or special requests should be communicated promptly.",
      "Changes to class schedules will be announced at least 3 days in advance when possible.",
      "Parents of student minors are encouraged to stay informed of lesson progress.",
    ],
  },
];

/* The only FAQ on the site (merged from Home, About and Contact). */
const FAQS = [
  {
    q: "How do I get started?",
    a: "Fill out the questionnaire to join our waiting list. No payment is needed when you register. Our studio will contact you to confirm the schedule and number of sessions.",
  },
  {
    q: "Do I need to pay when I register?",
    a: "No. The registration form is a waiting list only, with no payment or proof of transfer required. After the studio confirms your schedule and number of sessions, you will be billed per session through an invoice.",
  },
  {
    q: "Can I reschedule a session?",
    a: "Yes. Let the admin know at least 3 hours before your session, via portal chat, email, or WhatsApp. Your session is not forfeited and there is no penalty.",
  },
  {
    q: "What makes Gurunada different?",
    a: "A progressive, measurable curriculum combined with a handpicked team of professional educators and regular performance opportunities.",
  },
  {
    q: "Is this for beginners or advanced students?",
    a: "Both! We welcome students of all levels, from absolute beginners to those preparing for ABRSM or Trinity exams.",
  },
  {
    q: "What age groups do you teach?",
    a: "We welcome students of all ages - from young children (5+) to adults returning to music after a long break.",
  },
  {
    q: "Do you offer online and offline classes?",
    a: "Yes. Both formats are available depending on the instrument and your preferred schedule. Home visits are also available for select teachers.",
  },
  {
    q: "Is there a home visit option?",
    a: "Home visits are available for select teachers and locations. Ask us on WhatsApp to check availability.",
  },
  {
    q: "Can I ask about scheduling via WhatsApp?",
    a: "Absolutely! WhatsApp is our preferred channel for quick questions about schedules, availability, and anything else.",
  },
  {
    q: "How fast do you reply?",
    a: "We typically reply via WhatsApp within a few hours on business days (Mon-Fri 13:00-18:00, Sat 09:00-14:00).",
  },
];

/* ─── Policy Card with 3D tilt ──────────────────────────── */
function PolicyCard({ pol, index }) {
  const tilt = use3DTilt({ max: 5, scale: 1.01, speed: 600 });
  return (
    <div
      ref={tilt.ref}
      onMouseMove={tilt.onMouseMove}
      onMouseLeave={tilt.onMouseLeave}
      style={{
        borderRadius: "16px",
        overflow: "hidden",
        border: "1px solid rgba(209,167,153,0.2)",
        background: "#fff",
        boxShadow: "var(--shadow-card)",
        willChange: "transform",
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: "1rem 1.5rem",
          display: "flex",
          alignItems: "center",
          gap: "1rem",
          background:
            "linear-gradient(90deg, var(--charcoal) 0%, var(--olive) 100%)",
        }}
      >
        <span
          style={{
            fontSize: "var(--fs-2xs)",
            fontWeight: 700,
            color: "var(--cream)",
            opacity: 0.75,
            letterSpacing: "0.1em",
          }}
        >
          {pol.section}
        </span>
        <pol.icon
          size={18}
          strokeWidth={1.75}
          aria-hidden="true"
          style={{ color: "var(--blush)", flexShrink: 0 }}
        />
        <h2
          style={{
            fontSize: "var(--fs-base)",
            fontWeight: 400,
            color: "var(--cream)",
            margin: 0,
          }}
        >
          {pol.title}
        </h2>
      </div>
      {/* Items */}
      <div>
        {pol.items.map((item, j) => (
          <div
            key={j}
            style={{
              padding: "0.85rem 1.5rem",
              display: "flex",
              alignItems: "flex-start",
              gap: "0.85rem",
              borderTop: j > 0 ? "1px solid rgba(209,167,153,0.12)" : "none",
            }}
          >
            <span
              style={{
                width: 5,
                height: 5,
                borderRadius: "50%",
                background: "var(--olive)",
                flexShrink: 0,
                marginTop: 8,
              }}
            />
            <p
              style={{
                fontSize: "var(--fs-sm)",
                lineHeight: 1.7,
                color: "var(--text-soft)",
                margin: 0,
              }}
            >
              {item}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ─── FAQ ────────────────────────────────────────────────── */
function FaqSection() {
  const faqRef = useScrollReveal({
    from: { opacity: 0, y: 32 },
    duration: 0.75,
    ease: "power3.out",
    start: "top 88%",
  });
  return (
    <section style={{ padding: "3rem 0 5rem" }}>
      <div style={{ maxWidth: "860px", margin: "0 auto", padding: "0 1.5rem" }}>
        <ScrollFloat
          animationDuration={0.85}
          ease="back.out(1.7)"
          stagger={0.03}
          className="faq-heading"
        >
          Frequently Asked Questions
        </ScrollFloat>
        <div
          ref={faqRef}
          style={{
            borderRadius: "20px",
            border: "1px solid rgba(209,167,153,0.25)",
            background: "#fff",
            boxShadow: "var(--shadow-card)",
            overflow: "hidden",
          }}
        >
          {FAQS.map((item, i) => (
            <details
              key={item.q}
              style={{
                borderTop: i > 0 ? "1px solid rgba(209,167,153,0.2)" : "none",
              }}
            >
              <summary
                style={{
                  cursor: "pointer",
                  padding: "1.25rem 1.5rem",
                  fontWeight: 600,
                  fontSize: "var(--fs-base)",
                  color: "var(--charcoal)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  listStyle: "none",
                  userSelect: "none",
                }}
              >
                {item.q}
                <span
                  className="faq-plus"
                  aria-hidden="true"
                  style={{
                    color: "var(--blush-deep)",
                    marginLeft: "1rem",
                  }}
                >
                  <IconSwap off={<LuPlus size={18} />}>
                    <LuMinus size={18} />
                  </IconSwap>
                </span>
              </summary>
              <p
                style={{
                  margin: 0,
                  padding: "0 1.5rem 1.25rem",
                  fontSize: "var(--fs-base)",
                  color: "var(--text-soft)",
                  lineHeight: 1.75,
                }}
              >
                {item.a}
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ─── Main Page ──────────────────────────────────────────── */
/* /our-policy            reading only
   /our-policy?register=1 registration gate: scroll, checkbox, accept */
export default function OurPolicy() {
  const [params] = useSearchParams();
  const registering = params.get("register") === "1";
  // The key gives each mode fresh state when switching without leaving the page.
  const page = (
    <PolicyPage
      key={registering ? "register" : "read"}
      registering={registering}
    />
  );
  return registering ? <RegistrationGate>{page}</RegistrationGate> : page;
}

function PolicyPage({ registering }) {
  const navigate = useNavigate();
  const gateEndRef = useRef(null);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [scrolledToBottom, setScrolledToBottom] = useState(false);
  const [accepted, setAccepted] = useState(false);

  const cardsRef = useScrollReveal({
    from: { opacity: 0, y: 35 },
    stagger: 0.09,
    duration: 0.65,
    ease: "power3.out",
  });

  /* Scroll progress + bottom detection */
  useEffect(() => {
    // Same pathname in both modes, so ScrollToTop does not run on a switch.
    getLenis()?.scrollTo(0, { immediate: true, force: true });
    window.scrollTo(0, 0);
    if (!registering) return;

    const handleScroll = () => {
      // RegistrationGate can replace this page while a scroll is in flight.
      if (!gateEndRef.current) return;
      const scrollTop = window.scrollY;
      // Measured to the end of the accept section, so the FAQ below it never
      // adds to what must be scrolled.
      const gateEnd =
        gateEndRef.current.getBoundingClientRect().top + scrollTop;
      const distance = gateEnd - window.innerHeight;
      const progress = distance > 0 ? Math.min(scrollTop / distance, 1) : 1;
      setScrollProgress(progress);
      if (scrollTop >= distance - 1) setScrolledToBottom(true);
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener("scroll", handleScroll);
  }, [registering]);

  const handleAccept = () => {
    sessionStorage.setItem(POLICY_KEY, "true");
    navigate("/questionnaire");
  };

  const canProceed = accepted && scrolledToBottom;

  return (
    <div
      style={{
        fontFamily: '"Creato Display", sans-serif',
        background: "var(--cream)",
        color: "var(--charcoal)",
      }}
    >
      {/* ── Scroll Progress Bar (fixed at very top) ── */}
      {registering && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            height: 3,
            zIndex: 9999,
            background: "rgba(209,167,153,0.15)",
          }}
        >
          <div
            style={{
              height: "100%",
              background: "linear-gradient(90deg, var(--blush), var(--brick))",
              width: `${scrollProgress * 100}%`,
              transition: "width 0.1s linear",
              boxShadow: "0 0 8px rgba(209,167,153,0.5)",
            }}
          />
        </div>
      )}

      {/* ── 1. HERO ── */}
      <PageHero
        eyebrow={registering ? "Before You Enroll" : "Studio Guidelines"}
        title="Policy & FAQ"
        subtitle={
          registering
            ? "Please read all policies carefully. You must acknowledge these guidelines before proceeding to registration."
            : "How lessons, scheduling and payment work at Gurunada, with answers to common questions."
        }
      >
        {/* Step indicator */}
        {registering && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.75rem",
              marginTop: "1.75rem",
              fontSize: "var(--fs-sm)",
              color: "rgba(248,246,237,0.72)",
            }}
          >
            <div
              style={{
                width: 26,
                height: 26,
                borderRadius: "50%",
                background: "var(--cream)",
                color: "var(--charcoal)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "var(--fs-2xs)",
                fontWeight: 800,
                flexShrink: 0,
              }}
            >
              1
            </div>
            <span style={{ color: "var(--cream)", fontWeight: 600 }}>
              Read Our Policy
            </span>
            <span style={{ margin: "0 0.25rem" }}>→</span>
            <div
              style={{
                width: 26,
                height: 26,
                borderRadius: "50%",
                border: "1px solid rgba(255,255,255,0.25)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "var(--fs-2xs)",
                flexShrink: 0,
              }}
            >
              2
            </div>
            <span>Fill Registration</span>
          </div>
        )}
      </PageHero>

      {/* ── 2. POLICY CONTENT ── */}
      <section style={{ padding: "4rem 0 2rem" }}>
        <div
          style={{
            maxWidth: "860px",
            margin: "0 auto",
            padding: "0 1.5rem",
            display: "flex",
            flexDirection: "column",
            gap: "1.25rem",
          }}
        >
          {registering && (
            <>
              {/* Intro note */}
              <div
                style={{
                  borderRadius: "16px",
                  padding: "1.25rem 1.5rem",
                  background: "#fff",
                  border: "1px solid rgba(209,167,153,0.2)",
                  borderLeft: "4px solid var(--charcoal)",
                  display: "flex",
                  gap: "1rem",
                  alignItems: "flex-start",
                  boxShadow: "var(--shadow-card)",
                }}
              >
                <LuClipboardList
                  size={22}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  style={{ marginTop: 2, flexShrink: 0, color: "var(--blush-deep)" }}
                />
                <div>
                  <p
                    style={{
                      fontWeight: 700,
                      color: "var(--charcoal)",
                      margin: "0 0 4px",
                    }}
                  >
                    Please read this document in full.
                  </p>
                  <p style={{ fontSize: "var(--fs-sm)", color: "var(--text-soft)", margin: 0 }}>
                    By clicking "I Have Read &amp; Agree" at the bottom, you confirm
                    that you understand and agree to all of Gurunada's studio
                    policies listed below.
                  </p>
                </div>
              </div>

              {/* Scroll progress hint */}
              <p
                style={{
                  fontSize: "var(--fs-xs)",
                  color: "var(--blush-deep)",
                  textAlign: "right",
                  margin: 0,
                }}
              >
                {scrolledToBottom ? (
                <>
                    <LuCheck
                      size={14}
                      aria-hidden="true"
                      style={{ display: "inline", verticalAlign: "-2px", marginRight: 4 }}
                    />
                    You have read all policies
                </>
              ) : (
                `${Math.round(scrollProgress * 100)}% read - scroll to the bottom to proceed`
              )}
            </p>

            </>
          )}

          {/* Policy cards */}
          <div
            ref={cardsRef}
            style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}
          >
            {POLICIES.map((pol, i) => (
              <PolicyCard key={i} pol={pol} index={i} />
            ))}
          </div>

        </div>
      </section>

      {/* ── 3. ACCEPT SECTION ── */}
      {registering && (
        <>
          <section style={{ padding: "2rem 0 5rem" }}>
            <div
              style={{ maxWidth: "720px", margin: "0 auto", padding: "0 1.5rem" }}
            >
              <div
                className="on-dark"
                style={{
                  borderRadius: "24px",
                  overflow: "hidden",
                  position: "relative",
                  background: "var(--charcoal)",
                  boxShadow: "0 16px 48px rgba(39,41,37,0.2)",
                }}
              >
                {/* CSS-only decoration — diagonal staff lines, consistent with PageHero */}
                <div
                  aria-hidden="true"
                  style={{
                    position: "absolute",
                    inset: 0,
                    zIndex: 0,
                    backgroundImage:
                      "repeating-linear-gradient(-14deg, transparent 0px, transparent 28px, rgba(209,167,153,0.04) 28px, rgba(209,167,153,0.04) 29px)",
                  }}
                />
                <div
                  aria-hidden="true"
                  style={{
                    position: "absolute",
                    inset: 0,
                    zIndex: 0,
                    background:
                      "radial-gradient(ellipse 70% 60% at 80% 20%, rgba(209,167,153,0.1) 0%, transparent 60%)",
                    animation: "hero-breathe 6s ease-in-out infinite",
                  }}
                />

                <div
                  style={{
                    position: "relative",
                    zIndex: 1,
                    padding: "3rem clamp(1.25rem, 6vw, 2.5rem)",
                    textAlign: "center",
                  }}
                >
                  <div
                    style={{
                      width: 36,
                      height: 2,
                      background: "var(--blush)",
                      opacity: 0.5,
                      margin: "0 auto 1.5rem",
                      borderRadius: 2,
                    }}
                  />

                  <ScrollFloat
                    as="h3"
                    animationDuration={0.85}
                    ease="back.out(1.7)"
                    stagger={0.03}
                    className="policy-cta-heading"
                  >
                    Almost There
                  </ScrollFloat>

                  <p
                    style={{
                      fontSize: "var(--fs-base)",
                      color: "rgba(248,246,237,0.75)",
                      maxWidth: "440px",
                      margin: "0 auto 2rem",
                      lineHeight: 1.7,
                    }}
                  >
                    By clicking the button below, you confirm that you have read and
                    understood all of Gurunada's studio policies and agree to abide
                    by them.
                  </p>

                  {/* Checkbox */}
                  <label
                    className="tap"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "0.75rem",
                      cursor: "pointer",
                      marginBottom: "2rem",
                      color: "rgba(248,246,237,0.82)",
                      fontSize: "var(--fs-base)",
                      userSelect: "none",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={accepted}
                      onChange={(e) => setAccepted(e.target.checked)}
                      style={{
                        width: 18,
                        height: 18,
                        flexShrink: 0,
                        cursor: "pointer",
                        accentColor: "var(--blush)",
                      }}
                    />
                    I have read and agree to all studio policies above.
                  </label>

                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: "1rem",
                    }}
                  >
                    <button
                      className="btn-pill"
                      onClick={handleAccept}
                      disabled={!canProceed}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "0.5rem",
                        padding: "0.9rem clamp(1.5rem, 7vw, 2.5rem)",
                        borderRadius: "999px",
                        fontWeight: 700,
                        fontSize: "var(--fs-base)",
                        border: "none",
                        cursor: canProceed ? "pointer" : "not-allowed",
                        background: canProceed
                          ? "var(--cream)"
                          : "rgba(248,246,237,0.1)",
                        color: canProceed
                          ? "var(--charcoal)"
                          : "rgba(248,246,237,0.5)",
                        boxShadow: canProceed
                          ? "var(--shadow-on-dark)"
                          : "none",
                        transition: "all 0.35s ease",
                      }}
                      onMouseEnter={(e) => {
                        if (canProceed) {
                          e.currentTarget.style.transform = "translateY(-2px)";
                          e.currentTarget.style.boxShadow =
                            "var(--shadow-on-dark-hover)";
                        }
                      }}
                      onMouseLeave={(e) => {
                        if (canProceed) {
                          e.currentTarget.style.transform = "";
                          e.currentTarget.style.boxShadow =
                            "var(--shadow-on-dark)";
                        }
                      }}
                    >
                      I Have Read &amp; Agree
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        style={{ width: 16, height: 16 }}
                      >
                        <polyline points="9,18 15,12 9,6" />
                      </svg>
                    </button>

                    <button
                      className="tap"
                      onClick={() => navigate(-1)}
                      style={{
                        background: "none",
                        border: "none",
                        cursor: "pointer",
                        fontSize: "var(--fs-sm)",
                        color: "rgba(248,246,237,0.72)",
                        padding: "0.5rem 1rem",
                      }}
                    >
                      ← Go Back
                    </button>

                    {!scrolledToBottom && (
                      <p
                        style={{
                          fontSize: "var(--fs-xs)",
                          color: "rgba(248,246,237,0.72)",
                          marginTop: "0.25rem",
                        }}
                      >
                        ↓ Scroll to the bottom to enable the button
                      </p>
                    )}
                    {scrolledToBottom && !accepted && (
                      <p
                        style={{
                          fontSize: "var(--fs-xs)",
                          color: "rgba(248,246,237,0.72)",
                          marginTop: "0.25rem",
                        }}
                      >
                        Please check the box above to continue
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </section>

          <div ref={gateEndRef} />
        </>
      )}

      {/* ── 4. FAQ ── */}
      <FaqSection />

      <Footer />
    </div>
  );
}

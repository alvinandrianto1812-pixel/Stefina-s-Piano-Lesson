// src/components/TestimonialSlider.jsx
import { useState, useRef } from "react";
import { LuArrowLeft, LuArrowRight, LuStar } from "react-icons/lu";
import "./TestimonialSlider.css";

const TESTIMONIALS = [
  {
    quote:
      "My daughter was shy performing in public - after 3 months with Gurunada, she played confidently at the school recital. The mentors are patient and genuinely care about progress.",
    name: "Mrs. Rina Santoso",
    role: "Parent of a 10-year-old student",
    initial: "R",
  },
  {
    quote:
      "The flexible schedule is a lifesaver. We rescheduled twice last month without any hassle - and my son never missed a beat in his learning. Highly recommended for busy families.",
    name: "Mr. Andi Wijaya",
    role: "Parent of a 13-year-old student",
    initial: "A",
  },
  {
    quote:
      "Professional teachers, warm approach. My child actually looks forward to lessons every week - and that says everything. The progress notes keep us informed after every session.",
    name: "Michelle Hartono",
    role: "Parent of a 9-year-old student",
    initial: "M",
  },
];

export default function TestimonialSlider() {
  const [active, setActive] = useState(0);
  const touchStartX = useRef(null);

  const prev = () => setActive((a) => Math.max(0, a - 1));
  const next = () =>
    setActive((a) => Math.min(TESTIMONIALS.length - 1, a + 1));

  const onTouchStart = (e) => {
    touchStartX.current = e.touches[0].clientX;
  };
  const onTouchEnd = (e) => {
    if (touchStartX.current === null) return;
    const delta = touchStartX.current - e.changedTouches[0].clientX;
    touchStartX.current = null;
    if (Math.abs(delta) < 40) return; // ignore accidental tap
    if (delta > 0) next();
    else prev();
  };

  return (
    <section className="ts-section wave-top" id="testimonials">
      <div className="ts-inner">
        <h2 className="ts-heading">What Parents Say</h2>
        <p className="ts-sub">Real stories from families who trust Gurunada</p>

        {/* Track (swipeable) */}
        <div
          className="ts-track-wrap"
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
          aria-roledescription="carousel"
        >
          <div
            className="ts-track"
            style={{ transform: `translateX(-${active * 100}%)` }}
          >
            {TESTIMONIALS.map((t, i) => (
              <figure
                key={t.name}
                className="ts-slide"
                aria-hidden={i !== active}
                aria-roledescription="slide"
                aria-label={`${i + 1} of ${TESTIMONIALS.length}`}
              >
                <div className="ts-stars" role="img" aria-label="Rated 5 out of 5 stars">
                  {Array.from({ length: 5 }, (_, s) => (
                    <LuStar key={s} size={14} fill="currentColor" aria-hidden="true" />
                  ))}
                </div>
                <span className="ts-quote-mark" aria-hidden="true">
                  &ldquo;
                </span>
                <blockquote className="ts-quote">{t.quote}</blockquote>

                <figcaption className="ts-author">
                  <div className="ts-author__avatar" aria-hidden="true">
                    {t.initial}
                  </div>
                  <div>
                    <div className="ts-author__name">{t.name}</div>
                    <div className="ts-author__role">{t.role}</div>
                  </div>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>

        {/* Controls */}
        <div className="ts-controls">
          <button
            type="button"
            className="ts-btn"
            onClick={prev}
            disabled={active === 0}
            aria-label="Previous testimonial"
          >
            <LuArrowLeft size={18} aria-hidden="true" />
          </button>
          <div className="ts-pips">
            {TESTIMONIALS.map((t, i) => (
              <button
                type="button"
                key={t.name}
                className={`ts-pip ${i === active ? "active" : ""}`}
                onClick={() => setActive(i)}
                aria-label={`Show testimonial ${i + 1}`}
                aria-current={i === active ? "true" : undefined}
              />
            ))}
          </div>
          <button
            type="button"
            className="ts-btn"
            onClick={next}
            disabled={active === TESTIMONIALS.length - 1}
            aria-label="Next testimonial"
          >
            <LuArrowRight size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}

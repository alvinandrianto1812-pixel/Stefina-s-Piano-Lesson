import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../../lib/supabaseClient";
import { mapRpcError } from "../../lib/proofs";
import { Link, useNavigate } from "react-router-dom";
import PageHero from "../../components/PageHero";
import SuccessCheck from "../../components/SuccessCheck";
import { getLenis } from "../../lib/lenisRef";
import toast from "react-hot-toast";
import { WA_NUMBER } from "../../lib/waLinks";
import { useAuth } from "../../contexts/AuthProvider";

const POLICY_KEY = "gurunada_policy_accepted";

const DAYS = [
  { value: "monday", label: "Monday" },
  { value: "tuesday", label: "Tuesday" },
  { value: "wednesday", label: "Wednesday" },
  { value: "thursday", label: "Thursday" },
  { value: "friday", label: "Friday" },
  { value: "saturday", label: "Saturday" },
];

const fieldInputStyle = {
  width: "100%",
  borderRadius: 12,
  background: "#fff",
  border: "1.5px solid rgba(39,41,37,0.15)",
  padding: "0.7rem 1rem",
  fontSize: "var(--fs-base)",
  color: "var(--charcoal)",
  outline: "none",
  transition: "border-color 0.2s, box-shadow 0.2s",
  fontFamily: '"Creato Display", sans-serif',
  boxSizing: "border-box",
};
const fieldSelectStyle = {
  ...fieldInputStyle,
  height: 44,
  cursor: "pointer",
  appearance: "auto",
};
const panelStyle = {
  borderRadius: 20,
  background: "#fff",
  border: "1px solid rgba(209,167,153,0.22)",
  boxShadow: "var(--shadow-card)",
  padding: "1.75rem 2rem",
};
const labelStyle = {
  display: "block",
  fontSize: "var(--fs-xs)",
  fontWeight: 700,
  color: "var(--olive)",
  marginBottom: "0.4rem",
  letterSpacing: "0.04em",
  textTransform: "uppercase",
};

const RPC_MESSAGES = {
  MISSING_FIELD: "Please fill in all required fields.",
  INVALID_FIELD: "Some fields contain invalid values. Please check your entries.",
  INVALID_DOB: "Please enter a valid date of birth.",
  INVALID_PHONE: "Please enter a valid phone number.",
  INVALID_EMAIL: "Please enter a valid email address.",
  INVALID_NAME: "Please enter a valid name.",
  GENERIC: "Submit failed. Please try again.",
};

function timeOptions(day) {
  const slots = [];
  let startHour, endHour;
  if (day === "saturday") {
    startHour = 9;
    endHour = 14;
  } else {
    startHour = 13;
    endHour = 18;
  }
  for (let h = startHour; h <= endHour; h++) {
    const hh = String(h).padStart(2, "0");
    slots.push({ value: `${hh}:00`, label: `${hh}:00` });
  }
  return slots;
}

const EXAM_TYPES = ["ABRSM", "LCM", "Trinity", "Other"];
const EXAM_GRADES = ["Preparatory", "1", "2", "3", "4", "5", "6", "7", "8", "Diploma"];

export default function Questionnaire() {
  const navigate = useNavigate();
  const { user, isStudent } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [sentWaUrl, setSentWaUrl] = useState(null); // set once the registration is saved
  const sentHeadingRef = useRef(null);

  useEffect(() => {
    if (!sentWaUrl) return;
    getLenis()?.scrollTo(0, { immediate: true, force: true });
    window.scrollTo(0, 0);
    sentHeadingRef.current?.focus({ preventScroll: true });
  }, [sentWaUrl]);

  const [form, setForm] = useState({
    student_full_name: "",
    student_gender: "male",
    student_dob: "",
    student_age: "",
    student_address: "",
    student_phone: "",
    student_email: "",
    student_instagram: "",

    father_name: "",
    father_phone: "",
    mother_name: "",
    mother_phone: "",
    parents_email: "",
    parents_instagram: "",

    instrument: "Piano",
    preferred_day: "monday",
    preferred_time: "",
    learned_before: "no",
    learned_duration: "",
    took_exam_before: "no",
    exam_type: "",
    exam_grade: "",
  });

  useEffect(() => {
    if (sessionStorage.getItem(POLICY_KEY) !== "true") {
      navigate("/our-policy?register=1", { replace: true });
    }
  }, [navigate]);

  const timeOpts = useMemo(
    () => timeOptions(form.preferred_day),
    [form.preferred_day],
  );
  useEffect(() => {
    if (
      !form.preferred_time ||
      !timeOpts.some((t) => t.value === form.preferred_time)
    ) {
      setForm((s) => ({ ...s, preferred_time: timeOpts[0]?.value || "" }));
    }
  }, [form.preferred_day, timeOpts]);

  useEffect(() => {
    if (!form.student_dob) return;
    const dob = new Date(form.student_dob);
    if (isNaN(dob)) return;
    const today = new Date();
    let age = today.getFullYear() - dob.getFullYear();
    const m = today.getMonth() - dob.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) age--;
    setForm((s) => ({ ...s, student_age: String(Math.max(age, 0)) }));
  }, [form.student_dob]);

  useEffect(() => {
    if (form.learned_before === "yes" && !form.learned_duration) {
      setForm((s) => ({ ...s, learned_duration: "< 6 months" }));
    }
    if (form.learned_before === "no") {
      setForm((s) => ({
        ...s,
        learned_duration: "",
        took_exam_before: "no",
        exam_type: "",
        exam_grade: "",
      }));
    }
  }, [form.learned_before]);

  useEffect(() => {
    if (form.took_exam_before === "yes") {
      setForm((s) => ({
        ...s,
        exam_type: s.exam_type || "ABRSM",
        exam_grade: s.exam_grade || "Preparatory",
      }));
    } else {
      setForm((s) => ({ ...s, exam_type: "", exam_grade: "" }));
    }
  }, [form.took_exam_before]);

  const isValid = useMemo(() => {
    return (
      !!form.student_full_name &&
      !!form.student_gender &&
      !!form.student_dob &&
      !!form.student_phone &&
      !!form.preferred_day &&
      !!form.preferred_time
    );
  }, [form]);

  const onChange = (e) => {
    const { name, value } = e.target;
    setForm((s) => ({ ...s, [name]: value }));
  };

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;
    if (user && isStudent) return toast.error("You are already registered.");
    if (!isValid)
      return toast.error("Please complete all required fields.");
    const waWindow = window.open("", "_blank");

    setSubmitting(true);
    let keepLocked = false;
    try {
      const learnedYes = form.learned_before === "yes";
      const examYes = form.took_exam_before === "yes";

      const payload = {
        student_full_name: form.student_full_name,
        student_gender: form.student_gender,
        student_dob: form.student_dob,
        student_address: form.student_address || null,
        student_phone: form.student_phone,
        student_email: form.student_email || null,
        student_instagram: form.student_instagram || null,

        father_name: form.father_name || null,
        father_phone: form.father_phone || null,
        mother_name: form.mother_name || null,
        mother_phone: form.mother_phone || null,
        parents_email: form.parents_email || null,
        parents_instagram: form.parents_instagram || null,

        instrument: "Piano",
        preferred_day: form.preferred_day,
        preferred_time: form.preferred_time,

        learned_before: learnedYes,
        took_exam_before: examYes,

        learned_duration: learnedYes ? form.learned_duration : "-",
        exam_type: examYes ? form.exam_type : "-",
        exam_grade: examYes ? form.exam_grade : "-",
      };

      const { error: rpcErr } = await supabase.rpc("submit_registration", {
        p_payload: payload,
      });
      if (rpcErr) throw rpcErr;

      // Redirect WA
      const hasExperience = form.learned_before === "yes";
      const experienceDetail =
        hasExperience && form.exam_grade
          ? `Yes\n*) Most recent exam: ${form.exam_type} ${form.exam_grade === "Diploma" ? "Diploma" : `Grade ${form.exam_grade}`}`
          : hasExperience
            ? `Yes\n*) Duration: ${form.learned_duration}`
            : "No";
      const dayLabel =
        form.preferred_day.charAt(0).toUpperCase() +
        form.preferred_day.slice(1);

      const msg =
        `Hello Gurunada, I have just submitted a waiting list registration through your website. Here are the details:\n\n` +
        `*Student's Full Name:* ${form.student_full_name}\n` +
        `*Student's Age:* ${form.student_age || "-"}\n` +
        `*Instrument of Interest:* ${form.instrument}\n` +
        `*Any Previous Musical Experience:* ${experienceDetail}\n` +
        `*Preferred Day and Time:* ${dayLabel}, ${form.preferred_time}\n\n` +
        `I understand this is a waiting list registration. I will wait for the studio to contact me to confirm the schedule and number of sessions.\n\n` +
        `Thank you.`;

      const waUrl = `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(msg)}`;
      // The registration is saved: never unlock this form again.
      keepLocked = true;
      // window.open can return null (popup blocked / in-app browser); the
      // success screen carries a button with the same message.
      if (waWindow && !waWindow.closed) waWindow.location.href = waUrl;
      setSentWaUrl(waUrl);
    } catch (err) {
      waWindow?.close();
      toast.error(mapRpcError(err, RPC_MESSAGES));
    } finally {
      if (!keepLocked) setSubmitting(false);
    }
  }

  if (sentWaUrl) {
    return (
      <div
        style={{
          minHeight: "var(--vh-full)",
          background: "var(--cream)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "2rem 1.25rem",
          fontFamily: '"Creato Display", sans-serif',
        }}
      >
        <div
          style={{
            ...panelStyle,
            maxWidth: 480,
            width: "100%",
            borderRadius: 24,
            padding: "3rem clamp(1.25rem, 6vw, 2rem) 2.25rem",
            textAlign: "center",
          }}
        >
          <SuccessCheck />
          <h1
            ref={sentHeadingRef}
            tabIndex={-1}
            style={{
              fontFamily: '"Rockdale FREE", serif',
              fontSize: "var(--fs-h3)",
              color: "var(--charcoal)",
              margin: "0.75rem 0",
              outline: "none",
            }}
          >
            Registration sent
          </h1>
          <p
            style={{
              color: "var(--text-soft)",
              fontSize: "var(--fs-base)",
              lineHeight: 1.7,
              margin: "0 0 2rem",
            }}
          >
            <strong>{form.student_full_name}</strong> is on our waiting list. The
            studio will contact you to confirm the schedule.
          </p>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: "0.75rem",
            }}
          >
            <a
              href={sentWaUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn--primary"
            >
              Open WhatsApp
            </a>
            <Link to="/" replace className="btn" style={{ color: "var(--olive)" }}>
              Back to Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        background: "var(--cream)",
        minHeight: "var(--vh-full)",
        fontFamily: '"Creato Display", sans-serif',
      }}
    >
      <PageHero
        eyebrow="Step 2 of 2"
        title="Student Registration"
        subtitle="Fill in the information below to join our waiting list. The studio will contact you to confirm the schedule and number of sessions."
      />

      <div
        style={{
          maxWidth: 760,
          margin: "0 auto",
          padding: "2.5rem 1.5rem 5rem",
        }}
      >
        <form
          className="focus-fields"
          onSubmit={handleSubmit}
          style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}
        >
          {/* Student Info */}
          <section style={panelStyle}>
            <h2
              style={{
                fontFamily: '"Rockdale FREE", serif',
                fontSize: "var(--fs-title-sm)",
                color: "var(--olive)",
                margin: "0 0 1.25rem",
                borderBottom: "1px solid rgba(209,167,153,0.2)",
                paddingBottom: "0.75rem",
              }}
            >
              Student Information
            </h2>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(220px,1fr))",
                gap: "1rem",
              }}
            >
              <div>
                <label style={labelStyle}>Student's Full Name *</label>
                <input
                  name="student_full_name"
                  style={fieldInputStyle}
                  value={form.student_full_name}
                  onChange={onChange}
                  required
                  placeholder="e.g. Anya Putri"
                  onFocus={(e) => (e.target.style.borderColor = "var(--blush)")}
                  onBlur={(e) =>
                    (e.target.style.borderColor = "rgba(39,41,37,0.15)")
                  }
                />
              </div>
              <div>
                <label style={labelStyle}>Gender *</label>
                <select
                  name="student_gender"
                  style={fieldSelectStyle}
                  value={form.student_gender}
                  onChange={onChange}
                  required
                  onFocus={(e) => (e.target.style.borderColor = "var(--blush)")}
                  onBlur={(e) =>
                    (e.target.style.borderColor = "rgba(39,41,37,0.15)")
                  }
                >
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                </select>
              </div>
              <div>
                <label style={labelStyle}>Date of Birth *</label>
                <input
                  type="date"
                  max={new Date().toLocaleDateString("en-CA")}
                  name="student_dob"
                  style={fieldInputStyle}
                  value={form.student_dob}
                  onChange={onChange}
                  required
                  onFocus={(e) => (e.target.style.borderColor = "var(--blush)")}
                  onBlur={(e) =>
                    (e.target.style.borderColor = "rgba(39,41,37,0.15)")
                  }
                />
              </div>
              <div>
                <label style={labelStyle}>Age (auto-calculated)</label>
                <input
                  readOnly
                  style={{
                    ...fieldInputStyle,
                    background: "var(--cream)",
                    cursor: "default",
                  }}
                  value={form.student_age}
                />
              </div>
              <div style={{ gridColumn: "1 / -1" }}>
                <label style={labelStyle}>Address</label>
                <input
                  name="student_address"
                  style={fieldInputStyle}
                  value={form.student_address}
                  onChange={onChange}
                  placeholder="e.g. Jakarta Selatan"
                  onFocus={(e) => (e.target.style.borderColor = "var(--blush)")}
                  onBlur={(e) =>
                    (e.target.style.borderColor = "rgba(39,41,37,0.15)")
                  }
                />
              </div>
              <div>
                <label style={labelStyle}>Phone Number *</label>
                <input
                  name="student_phone"
                  inputMode="tel"
                  style={fieldInputStyle}
                  value={form.student_phone}
                  onChange={onChange}
                  required
                  placeholder="e.g. 08123456789"
                  onFocus={(e) => (e.target.style.borderColor = "var(--blush)")}
                  onBlur={(e) =>
                    (e.target.style.borderColor = "rgba(39,41,37,0.15)")
                  }
                />
              </div>
              <div>
                <label style={labelStyle}>Email</label>
                <input
                  type="email"
                  name="student_email"
                  style={fieldInputStyle}
                  value={form.student_email}
                  onChange={onChange}
                  placeholder="optional"
                  onFocus={(e) => (e.target.style.borderColor = "var(--blush)")}
                  onBlur={(e) =>
                    (e.target.style.borderColor = "rgba(39,41,37,0.15)")
                  }
                />
              </div>
              <div style={{ gridColumn: "1 / -1" }}>
                <label style={labelStyle}>Instagram</label>
                <input
                  name="student_instagram"
                  style={fieldInputStyle}
                  value={form.student_instagram}
                  onChange={onChange}
                  placeholder="@username (optional)"
                  onFocus={(e) => (e.target.style.borderColor = "var(--blush)")}
                  onBlur={(e) =>
                    (e.target.style.borderColor = "rgba(39,41,37,0.15)")
                  }
                />
              </div>
            </div>
          </section>

          {/* Parents */}
          <section style={panelStyle}>
            <h2
              style={{
                fontFamily: '"Rockdale FREE", serif',
                fontSize: "var(--fs-title-sm)",
                color: "var(--olive)",
                margin: "0 0 1.25rem",
                borderBottom: "1px solid rgba(209,167,153,0.2)",
                paddingBottom: "0.75rem",
              }}
            >
              Parents Information
            </h2>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(220px,1fr))",
                gap: "1rem",
              }}
            >
              <div>
                <label style={labelStyle}>Father's Name</label>
                <input
                  name="father_name"
                  style={fieldInputStyle}
                  value={form.father_name}
                  onChange={onChange}
                  onFocus={(e) => (e.target.style.borderColor = "var(--blush)")}
                  onBlur={(e) =>
                    (e.target.style.borderColor = "rgba(39,41,37,0.15)")
                  }
                />
              </div>
              <div>
                <label style={labelStyle}>Father's Phone</label>
                <input
                  name="father_phone"
                  style={fieldInputStyle}
                  value={form.father_phone}
                  onChange={onChange}
                  onFocus={(e) => (e.target.style.borderColor = "var(--blush)")}
                  onBlur={(e) =>
                    (e.target.style.borderColor = "rgba(39,41,37,0.15)")
                  }
                />
              </div>
              <div>
                <label style={labelStyle}>Mother's Name</label>
                <input
                  name="mother_name"
                  style={fieldInputStyle}
                  value={form.mother_name}
                  onChange={onChange}
                  onFocus={(e) => (e.target.style.borderColor = "var(--blush)")}
                  onBlur={(e) =>
                    (e.target.style.borderColor = "rgba(39,41,37,0.15)")
                  }
                />
              </div>
              <div>
                <label style={labelStyle}>Mother's Phone</label>
                <input
                  name="mother_phone"
                  style={fieldInputStyle}
                  value={form.mother_phone}
                  onChange={onChange}
                  onFocus={(e) => (e.target.style.borderColor = "var(--blush)")}
                  onBlur={(e) =>
                    (e.target.style.borderColor = "rgba(39,41,37,0.15)")
                  }
                />
              </div>
              <div>
                <label style={labelStyle}>Parent's Email</label>
                <input
                  type="email"
                  name="parents_email"
                  style={fieldInputStyle}
                  value={form.parents_email}
                  onChange={onChange}
                  onFocus={(e) => (e.target.style.borderColor = "var(--blush)")}
                  onBlur={(e) =>
                    (e.target.style.borderColor = "rgba(39,41,37,0.15)")
                  }
                />
              </div>
              <div>
                <label style={labelStyle}>Parent's Instagram</label>
                <input
                  name="parents_instagram"
                  style={fieldInputStyle}
                  value={form.parents_instagram}
                  onChange={onChange}
                  onFocus={(e) => (e.target.style.borderColor = "var(--blush)")}
                  onBlur={(e) =>
                    (e.target.style.borderColor = "rgba(39,41,37,0.15)")
                  }
                />
              </div>
            </div>
          </section>

          {/* Instrument & Schedule */}
          <section style={panelStyle}>
            <h2
              style={{
                fontFamily: '"Rockdale FREE", serif',
                fontSize: "var(--fs-title-sm)",
                color: "var(--olive)",
                margin: "0 0 1.25rem",
                borderBottom: "1px solid rgba(209,167,153,0.2)",
                paddingBottom: "0.75rem",
              }}
            >
              Instrument & Schedule
            </h2>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(220px,1fr))",
                gap: "1.25rem",
                alignItems: "start",
              }}
            >
              <div>
                <label style={labelStyle}>Instrument *</label>
                <select
                  name="instrument"
                  style={fieldSelectStyle}
                  value="Piano"
                  onChange={() => {}}
                >
                  <option value="Piano">Piano</option>
                </select>
              </div>
              <div>
                <label style={labelStyle}>Preferred Day *</label>
                <select
                  name="preferred_day"
                  style={fieldSelectStyle}
                  value={form.preferred_day}
                  onChange={onChange}
                  required
                  onFocus={(e) => (e.target.style.borderColor = "var(--blush)")}
                  onBlur={(e) =>
                    (e.target.style.borderColor = "rgba(39,41,37,0.15)")
                  }
                >
                  {DAYS.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label style={labelStyle}>Preferred Time *</label>
                <select
                  name="preferred_time"
                  style={fieldSelectStyle}
                  value={form.preferred_time}
                  onChange={onChange}
                  required
                  onFocus={(e) => (e.target.style.borderColor = "var(--blush)")}
                  onBlur={(e) =>
                    (e.target.style.borderColor = "rgba(39,41,37,0.15)")
                  }
                >
                  {timeOpts.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
                <p
                  style={{
                    fontSize: "var(--fs-xs)",
                    color: "var(--muted)",
                    marginTop: "0.3rem",
                  }}
                >
                  Mon–Fri: 13:00–18:00 · Sat: 09:00–14:00
                </p>
              </div>
              <div>
                <label style={labelStyle}>Learned Before?</label>
                <select
                  name="learned_before"
                  style={fieldSelectStyle}
                  value={form.learned_before}
                  onChange={onChange}
                  onFocus={(e) => (e.target.style.borderColor = "var(--blush)")}
                  onBlur={(e) =>
                    (e.target.style.borderColor = "rgba(39,41,37,0.15)")
                  }
                >
                  <option value="no">No</option>
                  <option value="yes">Yes</option>
                </select>
              </div>
              {form.learned_before === "yes" && (
                <div>
                  <label style={labelStyle}>If yes, how long?</label>
                  <select
                    name="learned_duration"
                    style={fieldSelectStyle}
                    value={form.learned_duration}
                    onChange={onChange}
                    onFocus={(e) =>
                      (e.target.style.borderColor = "var(--blush)")
                    }
                    onBlur={(e) =>
                      (e.target.style.borderColor = "rgba(39,41,37,0.15)")
                    }
                  >
                    <option value="< 6 months">&lt; 6 months</option>
                    <option value="1–3 years">1–3 years</option>
                    <option value="> 3 years">&gt; 3 years</option>
                  </select>
                </div>
              )}
              {form.learned_before === "yes" && (
                <>
                  <div>
                    <label style={labelStyle}>Taken an exam before?</label>
                    <select
                      name="took_exam_before"
                      style={fieldSelectStyle}
                      value={form.took_exam_before}
                      onChange={onChange}
                      onFocus={(e) =>
                        (e.target.style.borderColor = "var(--blush)")
                      }
                      onBlur={(e) =>
                        (e.target.style.borderColor = "rgba(39,41,37,0.15)")
                      }
                    >
                      <option value="no">No</option>
                      <option value="yes">Yes</option>
                    </select>
                  </div>
                  {form.took_exam_before === "yes" && (
                    <>
                      <div>
                        <label style={labelStyle}>Which Exam?</label>
                        <select
                          name="exam_type"
                          style={fieldSelectStyle}
                          value={form.exam_type}
                          onChange={onChange}
                          onFocus={(e) =>
                            (e.target.style.borderColor = "var(--blush)")
                          }
                          onBlur={(e) =>
                            (e.target.style.borderColor = "rgba(39,41,37,0.15)")
                          }
                        >
                          {EXAM_TYPES.map((b) => (
                            <option key={b} value={b}>
                              {b}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label style={labelStyle}>Exam Grade</label>
                        <select
                          name="exam_grade"
                          style={fieldSelectStyle}
                          value={form.exam_grade}
                          onChange={onChange}
                          onFocus={(e) =>
                            (e.target.style.borderColor = "var(--blush)")
                          }
                          onBlur={(e) =>
                            (e.target.style.borderColor = "rgba(39,41,37,0.15)")
                          }
                        >
                          {EXAM_GRADES.map((g) => (
                            <option key={g} value={g}>
                              {g}
                            </option>
                          ))}
                        </select>
                      </div>
                    </>
                  )}
                </>
              )}
            </div>
          </section>

          {/* Submit */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: "0.75rem",
              paddingTop: "0.5rem",
            }}
          >
            <button
              type="submit"
              disabled={submitting}
              title={
                !isValid ? "Please complete all required fields." : ""
              }
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.5rem",
                padding: "0.9rem 3rem",
                borderRadius: "999px",
                background: submitting
                  ? "rgba(39,41,37,0.45)"
                  : "var(--charcoal)",
                color: "var(--cream)",
                border: "none",
                fontFamily: '"Creato Display", sans-serif',
                fontWeight: 700,
                fontSize: "var(--fs-base)",
                cursor: submitting ? "not-allowed" : "pointer",
                boxShadow: submitting
                  ? "none"
                  : "0 8px 24px rgba(39,41,37,0.25)",
                transition: "all 0.2s ease",
                opacity: !isValid ? 0.55 : 1,
              }}
              onMouseEnter={(e) => {
                if (!submitting && isValid) {
                  e.currentTarget.style.transform = "translateY(-2px)";
                  e.currentTarget.style.boxShadow =
                    "0 12px 32px rgba(39,41,37,0.35)";
                }
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = "";
                e.currentTarget.style.boxShadow = submitting
                  ? "none"
                  : "0 8px 24px rgba(39,41,37,0.25)";
              }}
            >
              {submitting ? "Submitting…" : "Submit Registration"}
              {!submitting && (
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
              )}
            </button>
            <p
              style={{
                fontSize: "var(--fs-xs)",
                color: "var(--muted)",
                textAlign: "center",
              }}
            >
              After submitting, you'll be redirected to WhatsApp to send your
              waiting list registration to the studio.
            </p>
          </div>
        </form>
      </div>
    </div>
  );
}

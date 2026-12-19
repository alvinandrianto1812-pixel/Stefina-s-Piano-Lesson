// src/pages/user/EventRSVP.jsx
import { useEffect, useRef, useState } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { supabase } from "../../lib/supabaseClient";
import {
  LuCalendarDays,
  LuCircleCheck,
  LuClock,
  LuCreditCard,
  LuMapPin,
  LuMusic,
  LuPaperclip,
  LuTriangleAlert,
} from "react-icons/lu";
import Footer from "../../components/Footer";
import LoadError from "../../components/LoadError";
import SuccessCheck from "../../components/SuccessCheck";
import {
  ALLOWED_TYPES,
  MAX_SIZE,
  uploadPublicProof,
  ProofError,
  mapRpcError,
} from "../../lib/proofs";

function fmtDate(dateStr) {
  if (!dateStr) return "—";
  const d = new Date(dateStr + "T00:00:00");
  return d.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

const RPC_MESSAGES = {
  MISSING_FIELD: "Mohon lengkapi semua data yang wajib diisi.",
  INVALID_FIELD: "Ada data yang tidak valid. Periksa kembali isian kamu.",
  INVALID_NAME: "Nama tidak valid.",
  INVALID_PHONE: "Nomor WhatsApp tidak valid.",
  INVALID_EMAIL: "Alamat email tidak valid.",
  INVALID_PROOF: "Bukti pembayaran tidak valid.",
  PROOF_REQUIRED: "Event ini berbayar. Harap upload bukti pembayaran.",
  EVENT_NOT_FOUND: "Event tidak ditemukan.",
  EVENT_CLOSED: "Pendaftaran event ini sudah ditutup.",
  EVENT_FULL: "Maaf, kapasitas event ini sudah penuh.",
  DUPLICATE_PHONE: "Nomor WhatsApp ini sudah terdaftar untuk event ini.",
  GENERIC: "Gagal mengirim pendaftaran. Silakan coba lagi.",
};

const EMPTY_FORM = {
  full_name: "",
  phone: "",
  email: "",
  social_media: "",
};

export default function EventRSVP() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [event, setEvent] = useState(null);
  const [evLoading, setEvLoading] = useState(true);
  const [form, setForm] = useState(EMPTY_FORM);
  const [proofFile, setProofFile] = useState(null);
  // { file, eventId, path } of the last finished upload; reused on retry only
  // for the same file and event (avoids orphan files).
  const uploadedRef = useRef(null);
  const fileGenRef = useRef(0); // bumped on every file change; stale uploads are ignored
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0); // bumped by Retry

  // Fetch event detail
  useEffect(() => {
    if (!id) return;
    supabase
      .from("events")
      .select("*")
      .eq("id", id)
      .eq("is_published", true)
      .maybeSingle()
      .then(({ data, error }) => {
        // 22P02 = the id in the link is not a valid UUID: no such event.
        if (error && error.code !== "22P02") {
          console.error("event fetch error:", error);
          setLoadError(true);
        } else if (!data) {
          setError("Event tidak ditemukan.");
        } else {
          setEvent(data);
        }
        setEvLoading(false);
      });
  }, [id, attempt]);

  const retryLoad = () => {
    setLoadError(false);
    setEvLoading(true);
    setAttempt((n) => n + 1);
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    fileGenRef.current++;
    uploadedRef.current = null;
    if (!ALLOWED_TYPES.includes(file.type)) {
      setError("Format tidak didukung. Gunakan JPG, PNG, WEBP, atau PDF.");
      e.target.value = "";
      setProofFile(null);
      return;
    }
    if (file.size > MAX_SIZE) {
      setError("Ukuran file maksimal 5MB.");
      e.target.value = "";
      setProofFile(null);
      return;
    }
    setProofFile(file);
    setError(null);
  };

  const uploadProof = async (file, eventId) => {
    const done = uploadedRef.current;
    if (done && done.file === file && done.eventId === eventId) {
      return done.path;
    }
    const gen = fileGenRef.current;
    const path = await uploadPublicProof(file, `event/${eventId}`);
    if (gen !== fileGenRef.current) {
      // File was changed while this upload was running: drop the result.
      throw new ProofError("File bukti berubah. Silakan kirim ulang.");
    }
    uploadedRef.current = { file, eventId, path };
    return path;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      // Validasi: event berbayar wajib upload bukti
      if (event.is_paid && !proofFile) {
        setError("Event ini berbayar. Harap upload bukti pembayaran.");
        setSubmitting(false);
        return;
      }

      // Pakai id kanonik dari DB, sama untuk prefix path dan RPC.
      const eventId = event.id;

      // Upload bukti jika ada (mengembalikan PATH storage)
      let proofPath = null;
      if (proofFile) proofPath = await uploadProof(proofFile, eventId);

      const { error: rpcErr } = await supabase.rpc("register_event", {
        p_event_id: eventId,
        p_full_name: form.full_name.trim(),
        p_phone: form.phone.trim(),
        p_email: form.email.trim() || null,
        p_social_media: form.social_media.trim() || null,
        p_proof_path: proofPath,
      });
      if (rpcErr) {
        // Server rejected this object (expired/used/not found): upload anew next time.
        if (rpcErr.message === "INVALID_PROOF") uploadedRef.current = null;
        setError(mapRpcError(rpcErr, RPC_MESSAGES));
        return;
      }
      setSubmitted(true);
    } catch (err) {
      // Hanya ProofError yang pesannya aman ditampilkan.
      if (!(err instanceof ProofError)) {
        console.error("register_event failed:", err?.code, err?.message);
      }
      setError(
        err instanceof ProofError ? err.message : RPC_MESSAGES.GENERIC,
      );
    } finally {
      setSubmitting(false);
    }
  };

  // ── Loading state ──
  if (evLoading) {
    return (
      <div
        style={{
          minHeight: "var(--vh-full)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#F8F6ED",
        }}
      >
        <p style={{ color: "var(--muted)", fontSize: "var(--fs-sm)" }}>Memuat event…</p>
      </div>
    );
  }

  // ── Gagal memuat (jaringan/server), bukan "tidak ditemukan" ──
  if (loadError) {
    return (
      <div
        style={{
          minHeight: "var(--vh-full)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#F8F6ED",
        }}
      >
        <LoadError
          message="Could not load this event. Please try again."
          onRetry={retryLoad}
        />
      </div>
    );
  }

  // ── Event tidak ditemukan ──
  if (error && !event) {
    return (
      <div
        style={{
          minHeight: "var(--vh-full)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: "#F8F6ED",
          gap: "1rem",
        }}
      >
        <LuMusic
          size={44}
          strokeWidth={1.5}
          aria-hidden="true"
          style={{ color: "var(--blush)" }}
        />
        <p style={{ color: "var(--text-soft)" }}>{error}</p>
        <Link
          to="/events"
          style={{
            color: "#50553C",
            fontWeight: 600,
            textDecoration: "underline",
          }}
        >
          ← Kembali ke Events
        </Link>
      </div>
    );
  }

  // ── Success state ──
  if (submitted) {
    return (
      <div
        style={{
          minHeight: "var(--vh-full)",
          background: "#F8F6ED",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "2rem",
        }}
      >
        <div
          style={{
            maxWidth: "480px",
            width: "100%",
            background: "#fff",
            borderRadius: "24px",
            padding: "3rem 2rem",
            textAlign: "center",
            boxShadow: "var(--shadow-raised)",
          }}
        >
          <SuccessCheck />
          <h2
            style={{
              fontFamily: '"Rockdale FREE", serif',
              fontSize: "1.8rem",
              color: "#272925",
              marginBottom: "0.75rem",
            }}
          >
            Pendaftaran Terkirim!
          </h2>
          <p
            style={{
              color: "var(--text-soft)",
              fontSize: "var(--fs-base)",
              lineHeight: 1.7,
              marginBottom: "0.5rem",
            }}
          >
            Terima kasih, <strong>{form.full_name}</strong>! Pendaftaran kamu
            untuk
          </p>
          <p
            style={{ color: "#272925", fontWeight: 700, marginBottom: "1rem" }}
          >
            &ldquo;{event.title}&rdquo;
          </p>
          <p
            style={{
              color: "var(--text-soft)",
              fontSize: "var(--fs-sm)",
              lineHeight: 1.7,
              marginBottom: "2rem",
            }}
          >
            {event.is_paid
              ? "sudah kami terima. Admin akan memverifikasi bukti pembayaran kamu dan mengirimkan konfirmasi segera."
              : "sudah kami terima. Admin akan segera mengkonfirmasi pendaftaran kamu."}
          </p>
          <Link
            to="/events"
            style={{
              display: "inline-block",
              padding: "0.75rem 2rem",
              borderRadius: "999px",
              background: "#272925",
              color: "#F8F6ED",
              textDecoration: "none",
              fontWeight: 600,
              fontSize: "var(--fs-base)",
            }}
          >
            Lihat Events Lainnya
          </Link>
        </div>
      </div>
    );
  }

  // ── Main Form ──
  const todayWIB = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
  }).format(new Date());
  const isClosed = !!event.event_date && event.event_date < todayWIB;

  return (
    <div
      style={{
        minHeight: "var(--vh-full)",
        background: "#F8F6ED",
        fontFamily: '"Creato Display", sans-serif',
      }}
    >
      <div
        style={{
          maxWidth: "580px",
          margin: "0 auto",
          padding: "6rem 1.5rem 4rem",
        }}
      >
        {/* Back link */}
        <Link
          to="/events"
          className="tap"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            color: "var(--text-soft)",
            fontSize: "var(--fs-sm)",
            textDecoration: "none",
            marginBottom: "2rem",
          }}
        >
          ← Kembali ke Events
        </Link>

        {/* Event info card */}
        <div
          style={{
            background: "#272925",
            borderRadius: "20px",
            padding: "1.75rem 2rem",
            marginBottom: "2rem",
            color: "#F8F6ED",
          }}
        >
          <p
            style={{
              fontSize: "var(--fs-2xs)",
              fontWeight: 800,
              letterSpacing: "0.2em",
              textTransform: "uppercase",
              color: "rgba(248,246,237,0.72)",
              marginBottom: "0.5rem",
            }}
          >
            Daftar Event
          </p>
          <h1
            style={{
              fontFamily: '"Rockdale FREE", serif',
              fontSize: "clamp(1.3rem, 3vw, 1.8rem)",
              color: "var(--cream)",
              margin: "0 0 0.5rem",
              lineHeight: 1.3,
            }}
          >
            {event.title}
          </h1>
          {event.subtitle && (
            <p
              style={{
                fontSize: "var(--fs-sm)",
                color: "rgba(248,246,237,0.72)",
                marginBottom: "0.75rem",
                fontStyle: "italic",
              }}
            >
              {event.subtitle}
            </p>
          )}
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "1rem",
              fontSize: "var(--fs-sm)",
              color: "rgba(248,246,237,0.7)",
              marginTop: "0.75rem",
            }}
          >
            {event.event_date && (
              <span>
                <LuCalendarDays
                  size={15}
                  aria-hidden="true"
                  style={{
                    display: "inline",
                    verticalAlign: "-2px",
                    marginRight: 5,
                    color: "var(--blush)",
                  }}
                />
                {fmtDate(event.event_date)}
              </span>
            )}
            {event.time_start && (
              <span>
                <LuClock
                  size={15}
                  aria-hidden="true"
                  style={{
                    display: "inline",
                    verticalAlign: "-2px",
                    marginRight: 5,
                    color: "var(--blush)",
                  }}
                />
                {event.time_start}
                {event.time_end && ` – ${event.time_end}`}
              </span>
            )}
            {event.location && (
              <span>
                <LuMapPin
                  size={15}
                  aria-hidden="true"
                  style={{
                    display: "inline",
                    verticalAlign: "-2px",
                    marginRight: 5,
                    color: "var(--blush)",
                  }}
                />
                {event.location}
                {event.city && `, ${event.city}`}
              </span>
            )}
          </div>
          {event.is_paid && (
            <div
              style={{
                marginTop: "1rem",
                paddingTop: "1rem",
                borderTop: "1px solid rgba(248,246,237,0.15)",
              }}
            >
              <span
                style={{
                  fontSize: "var(--fs-sm)",
                  fontWeight: 700,
                  color: "#F8F6ED",
                }}
              >
                <LuCreditCard
                  size={15}
                  aria-hidden="true"
                  style={{
                    display: "inline",
                    verticalAlign: "-2px",
                    marginRight: 5,
                    color: "var(--blush)",
                  }}
                />
                Biaya Pendaftaran: Rp{" "}
                {Number(event.price).toLocaleString("id-ID")}
              </span>
            </div>
          )}
        </div>

        {isClosed && (
          <div
            style={{
              background: "#fff",
              borderRadius: "20px",
              padding: "2rem",
              textAlign: "center",
              fontWeight: 700,
              color: "#272925",
              boxShadow: "var(--shadow-card)",
            }}
          >
            Pendaftaran ditutup
          </div>
        )}

        {/* Form */}
        {!isClosed && (
        <div
          style={{
            background: "#fff",
            borderRadius: "20px",
            padding: "2rem",
            boxShadow: "var(--shadow-card)",
          }}
        >
          <h2
            style={{
              fontSize: "var(--fs-base)",
              fontWeight: 400,
              color: "#272925",
              marginBottom: "1.5rem",
            }}
          >
            Formulir Pendaftaran
          </h2>

          {error && (
            <div
              style={{
                padding: "0.85rem 1rem",
                borderRadius: "12px",
                background: "rgba(104,55,48,0.06)",
                border: "1px solid rgba(104,55,48,0.25)",
                color: "var(--brick)",
                fontSize: "var(--fs-sm)",
                marginBottom: "1.25rem",
              }}
            >
              <LuTriangleAlert
                size={16}
                aria-hidden="true"
                style={{ display: "inline", verticalAlign: "-3px", marginRight: 6 }}
              />
              {error}
            </div>
          )}

          <form
            className="focus-fields"
            onSubmit={handleSubmit}
            style={{ display: "flex", flexDirection: "column", gap: "1rem" }}
          >
            {/* Nama */}
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: "var(--fs-sm)",
                  fontWeight: 600,
                  color: "var(--charcoal)",
                  marginBottom: "0.4rem",
                }}
              >
                Nama Lengkap <span style={{ color: "var(--brick)" }}>*</span>
              </label>
              <input
                required
                value={form.full_name}
                onChange={(e) =>
                  setForm((s) => ({ ...s, full_name: e.target.value }))
                }
                placeholder="Masukkan nama lengkap"
                style={{
                  width: "100%",
                  padding: "0.65rem 0.9rem",
                  borderRadius: "12px",
                  border: "2px solid rgba(39,41,37,0.15)",
                  fontSize: "var(--fs-base)",
                  outline: "none",
                  boxSizing: "border-box",
                  transition: "border 0.2s",
                }}
                onFocus={(e) => (e.target.style.borderColor = "#272925")}
                onBlur={(e) => (e.target.style.borderColor = "rgba(39,41,37,0.15)")}
              />
            </div>

            {/* No HP */}
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: "var(--fs-sm)",
                  fontWeight: 600,
                  color: "var(--charcoal)",
                  marginBottom: "0.4rem",
                }}
              >
                Nomor WhatsApp <span style={{ color: "var(--brick)" }}>*</span>
              </label>
              <input
                required
                type="tel"
                value={form.phone}
                onChange={(e) =>
                  setForm((s) => ({ ...s, phone: e.target.value }))
                }
                placeholder="08xxxxxxxxxx"
                style={{
                  width: "100%",
                  padding: "0.65rem 0.9rem",
                  borderRadius: "12px",
                  border: "2px solid rgba(39,41,37,0.15)",
                  fontSize: "var(--fs-base)",
                  outline: "none",
                  boxSizing: "border-box",
                  transition: "border 0.2s",
                }}
                onFocus={(e) => (e.target.style.borderColor = "#272925")}
                onBlur={(e) => (e.target.style.borderColor = "rgba(39,41,37,0.15)")}
              />
            </div>

            {/* Email */}
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: "var(--fs-sm)",
                  fontWeight: 600,
                  color: "var(--charcoal)",
                  marginBottom: "0.4rem",
                }}
              >
                Email{" "}
                <span style={{ color: "var(--muted)", fontWeight: 400 }}>
                  (opsional)
                </span>
              </label>
              <input
                type="email"
                value={form.email}
                onChange={(e) =>
                  setForm((s) => ({ ...s, email: e.target.value }))
                }
                placeholder="nama@email.com"
                style={{
                  width: "100%",
                  padding: "0.65rem 0.9rem",
                  borderRadius: "12px",
                  border: "2px solid rgba(39,41,37,0.15)",
                  fontSize: "var(--fs-base)",
                  outline: "none",
                  boxSizing: "border-box",
                  transition: "border 0.2s",
                }}
                onFocus={(e) => (e.target.style.borderColor = "#272925")}
                onBlur={(e) => (e.target.style.borderColor = "rgba(39,41,37,0.15)")}
              />
            </div>

            {/* Sosmed */}
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: "var(--fs-sm)",
                  fontWeight: 600,
                  color: "var(--charcoal)",
                  marginBottom: "0.4rem",
                }}
              >
                Instagram / Sosial Media{" "}
                <span style={{ color: "var(--muted)", fontWeight: 400 }}>
                  (opsional)
                </span>
              </label>
              <input
                value={form.social_media}
                onChange={(e) =>
                  setForm((s) => ({ ...s, social_media: e.target.value }))
                }
                placeholder="@username"
                style={{
                  width: "100%",
                  padding: "0.65rem 0.9rem",
                  borderRadius: "12px",
                  border: "2px solid rgba(39,41,37,0.15)",
                  fontSize: "var(--fs-base)",
                  outline: "none",
                  boxSizing: "border-box",
                  transition: "border 0.2s",
                }}
                onFocus={(e) => (e.target.style.borderColor = "#272925")}
                onBlur={(e) => (e.target.style.borderColor = "rgba(39,41,37,0.15)")}
              />
            </div>

            {/* Upload bukti — hanya muncul kalau event berbayar */}
            {event.is_paid && (
              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: "var(--fs-sm)",
                    fontWeight: 600,
                    color: "var(--charcoal)",
                    marginBottom: "0.4rem",
                  }}
                >
                  Bukti Pembayaran <span style={{ color: "var(--brick)" }}>*</span>
                </label>
                <p
                  style={{
                    fontSize: "var(--fs-xs)",
                    color: "var(--muted)",
                    marginBottom: "0.6rem",
                  }}
                >
                  Transfer ke rekening BCA 604 479 1310 a.n. Stefina Priscilla Wibisono · Nominal: Rp{" "}
                  {Number(event.price).toLocaleString("id-ID")}
                </p>
                <div
                  style={{
                    border: "2px dashed rgba(209,167,153,0.8)",
                    borderRadius: "12px",
                    padding: "1.5rem",
                    textAlign: "center",
                    background: proofFile ? "rgba(80,85,60,0.07)" : "var(--cream)",
                    transition: "all 0.2s",
                    cursor: submitting ? "not-allowed" : "pointer",
                  }}
                  onClick={() => {
                    if (!submitting) {
                      document.getElementById("proof-upload").click();
                    }
                  }}
                >
                  <input
                    id="proof-upload"
                    type="file"
                    accept={ALLOWED_TYPES.join(",")}
                    onChange={handleFileChange}
                    disabled={submitting}
                    style={{ display: "none" }}
                  />
                  {proofFile ? (
                    <div>
                      <LuCircleCheck
                        size={24}
                        aria-hidden="true"
                        style={{ margin: "0 auto 0.4rem", color: "var(--olive)" }}
                      />
                      <p
                        style={{
                          fontSize: "var(--fs-sm)",
                          fontWeight: 600,
                          color: "var(--olive)",
                        }}
                      >
                        {proofFile.name}
                      </p>
                      <p
                        style={{
                          fontSize: "var(--fs-xs)",
                          color: "var(--muted)",
                          marginTop: "0.25rem",
                        }}
                      >
                        Klik untuk ganti file
                      </p>
                    </div>
                  ) : (
                    <div>
                      <LuPaperclip
                        size={24}
                        aria-hidden="true"
                        style={{ margin: "0 auto 0.4rem", color: "var(--blush-deep)" }}
                      />
                      <p
                        style={{
                          fontSize: "var(--fs-sm)",
                          fontWeight: 600,
                          color: "var(--charcoal)",
                        }}
                      >
                        Klik untuk upload bukti
                      </p>
                      <p
                        style={{
                          fontSize: "var(--fs-xs)",
                          color: "var(--muted)",
                          marginTop: "0.25rem",
                        }}
                      >
                        JPG, PNG, WEBP, atau PDF · Maks 5MB
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Submit */}
            <button
              type="submit"
              disabled={submitting}
              style={{
                marginTop: "0.5rem",
                padding: "0.85rem",
                borderRadius: "999px",
                background: submitting ? "var(--muted)" : "#272925",
                color: "#F8F6ED",
                fontWeight: 700,
                fontSize: "var(--fs-base)",
                border: "none",
                cursor: submitting ? "not-allowed" : "pointer",
                transition: "background 0.2s",
              }}
            >
              {submitting ? "Mengirim…" : "Kirim Pendaftaran →"}
            </button>
          </form>
        </div>
        )}
      </div>
      <Footer />
    </div>
  );
}

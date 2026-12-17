// src/pages/student/sections/StudentDashboard.jsx
import { useAuth } from "../../../contexts/AuthProvider";
import { LuCalendarDays, LuChartBar, LuPiano, LuReceipt, LuUser } from "react-icons/lu";

const LEVEL_LABEL = {
  beginner: { label: "Beginner", color: "var(--success)", bg: "var(--success-bg)" },
  intermediate: {
    label: "Intermediate",
    color: "var(--info)",
    bg: "var(--info-bg)",
  },
  advanced: {
    label: "Advanced",
    color: "var(--plum)",
    bg: "var(--plum-bg)",
  },
};

function InfoCard({ icon, label, value, accent = "#272925" }) {
  return (
    <div
      style={{
        background: "#fff",
        borderRadius: 16,
        padding: "1.25rem 1.5rem",
        border: "1px solid rgba(39,41,37,0.07)",
        boxShadow: "0 2px 8px rgba(39,41,37,0.05)",
        display: "flex",
        alignItems: "center",
        gap: "1rem",
      }}
    >
      <div
        style={{
          width: 44,
          height: 44,
          borderRadius: 12,
          flexShrink: 0,
          background: `color-mix(in srgb, ${accent} 9%, transparent)`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: accent,
        }}
      >
        {icon}
      </div>
      <div>
        <p
          style={{
            margin: 0,
            fontSize: "var(--fs-2xs)",
            fontWeight: 700,
            color: "var(--muted)",
            textTransform: "uppercase",
            letterSpacing: "0.08em",
          }}
        >
          {label}
        </p>
        <p
          style={{
            margin: "0.15rem 0 0",
            fontSize: "var(--fs-base)",
            fontWeight: 700,
            color: accent,
            lineHeight: 1.3,
          }}
        >
          {value || "-"}
        </p>
      </div>
    </div>
  );
}

export default function StudentDashboard({ student }) {
  const { signOut } = useAuth();
  const level = LEVEL_LABEL[student.level] || LEVEL_LABEL.beginner;

  const billingText = student.billing_date
    ? `Setiap tanggal ${student.billing_date}`
    : "Belum diset";

  const feeText = student.monthly_fee
    ? `Rp ${Number(student.monthly_fee).toLocaleString("id-ID")}/bulan`
    : "Belum diset";

  return (
    <div className="space-y-6">
      {/* Welcome card */}
      <div
        style={{
          background: "linear-gradient(135deg, #272925 0%, #50553C 100%)",
          borderRadius: 20,
          padding: "2rem",
          boxShadow: "0 8px 32px rgba(39,41,37,0.2)",
          position: "relative",
          overflow: "hidden",
        }}
      >
        {/* Background pattern */}
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            backgroundImage:
              "repeating-linear-gradient(-14deg, transparent 0px, transparent 28px, rgba(209,167,153,0.04) 28px, rgba(209,167,153,0.04) 29px)",
          }}
        />
        <div style={{ position: "relative", zIndex: 1 }}>
          <p
            style={{
              margin: "0 0 0.25rem",
              fontSize: "var(--fs-2xs)",
              fontWeight: 800,
              letterSpacing: "0.2em",
              textTransform: "uppercase",
              color: "rgba(209,167,153,0.6)",
            }}
          >
            Selamat Datang
          </p>
          <h1
            style={{
              margin: "0 0 0.5rem",
              fontSize: "clamp(1.4rem, 3vw, 2rem)",
              fontFamily: '"Rockdale FREE", serif',
              color: "#F8F6ED",
              lineHeight: 1.2,
            }}
          >
            {student.full_name}
          </h1>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
              flexWrap: "wrap",
            }}
          >
            <span
              style={{
                padding: "3px 12px",
                borderRadius: "999px",
                fontSize: "var(--fs-xs)",
                fontWeight: 700,
                background: "rgba(248,246,237,0.14)", // on the dark card
                color: "#F8F6ED",
                border: "1px solid rgba(255,255,255,0.15)",
                backdropFilter: "blur(4px)",
              }}
            >
              {level.label}
            </span>
            {student.instrument && (
              <span
                style={{ fontSize: "var(--fs-sm)", color: "rgba(248,246,237,0.6)" }}
              >
                {student.instrument}
              </span>
            )}
            {student.is_active ? (
              <span
                style={{
                  fontSize: "var(--fs-xs)",
                  fontWeight: 700,
                  color: "#B5D3B8",
                }}
              >
                Active
              </span>
            ) : (
              <span
                style={{
                  fontSize: "var(--fs-xs)",
                  fontWeight: 700,
                  color: "#E9B3A9",
                }}
              >
                Inactive
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Info grid */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
          gap: "0.9rem",
        }}
      >
        <InfoCard
          icon={<LuPiano size={18} aria-hidden="true" />}
          label="Instrumen"
          value={student.instrument}
          accent="#272925"
        />
        <InfoCard
          icon={<LuChartBar size={18} aria-hidden="true" />}
          label="Level"
          value={level.label}
          accent={level.color}
        />
        <InfoCard
          icon={<LuReceipt size={18} aria-hidden="true" />}
          label="Tagihan Bulanan"
          value={feeText}
          accent="var(--info)"
        />
        <InfoCard
          icon={<LuCalendarDays size={18} aria-hidden="true" />}
          label="Tanggal Billing"
          value={billingText}
          accent="var(--plum)"
        />
      </div>

      {/* Teacher card */}
      <div
        style={{
          background: "#fff",
          borderRadius: 20,
          padding: "1.5rem",
          border: "1px solid rgba(39,41,37,0.07)",
          boxShadow: "0 2px 8px rgba(39,41,37,0.05)",
        }}
      >
        <p
          style={{
            margin: "0 0 1rem",
            fontSize: "var(--fs-2xs)",
            fontWeight: 800,
            letterSpacing: "0.15em",
            textTransform: "uppercase",
            color: "var(--muted)",
          }}
        >
          Teacher Assigned
        </p>
        {student.teachers && student.teachers.length > 0 ? (
          <div
            style={{ display: "flex", flexDirection: "column", gap: "1rem" }}
          >
            {student.teachers.map((t) => (
              <div
                key={t.id}
                style={{ display: "flex", alignItems: "center", gap: "1rem" }}
              >
                {t.photo_url ? (
                  <img
                    src={t.photo_url}
                    alt={t.name}
                    style={{
                      width: 56,
                      height: 56,
                      borderRadius: "50%",
                      objectFit: "cover",
                      flexShrink: 0,
                      border: "2px solid var(--line)",
                    }}
                  />
                ) : (
                  <div
                    style={{
                      width: 56,
                      height: 56,
                      borderRadius: "50%",
                      background: "linear-gradient(135deg, #272925, #50553C)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "#F8F6ED",
                      flexShrink: 0,
                    }}
                  >
                    <LuUser size={24} aria-hidden="true" />
                  </div>
                )}
                <div>
                  <p
                    style={{
                      margin: 0,
                      fontWeight: 700,
                      fontSize: "var(--fs-base)",
                      color: "#272925",
                    }}
                  >
                    {t.name}
                  </p>
                  {t.instrument && (
                    <p
                      style={{
                        margin: "0.2rem 0 0",
                        fontSize: "var(--fs-sm)",
                        color: "var(--muted)",
                      }}
                    >
                      {t.instrument}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div
            style={{
              padding: "1rem",
              borderRadius: 12,
              background: "var(--surface-soft)",
              border: "1px dashed var(--line)",
              textAlign: "center",
            }}
          >
            <p style={{ margin: 0, color: "var(--muted)", fontSize: "var(--fs-sm)" }}>
              Belum ada teacher yang di-assign. Hubungi admin untuk informasi
              lebih lanjut.
            </p>
          </div>
        )}
      </div>

      {/* Notes dari admin */}
      {student.notes && (
        <div
          style={{
            background: "var(--warning-bg)",
            borderRadius: 16,
            padding: "1.25rem 1.5rem",
            border: "1px solid var(--warning-line)",
          }}
        >
          <p
            style={{
              margin: "0 0 0.5rem",
              fontSize: "var(--fs-xs)",
              fontWeight: 700,
              color: "var(--warning)",
            }}
          >
            Catatan dari Admin
          </p>
          <p
            style={{
              margin: 0,
              fontSize: "var(--fs-base)",
              color: "#272925",
              lineHeight: 1.7,
            }}
          >
            {student.notes}
          </p>
        </div>
      )}
    </div>
  );
}

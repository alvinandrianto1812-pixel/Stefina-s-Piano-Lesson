import { useState, useEffect, useCallback } from "react";
import { supabase } from "../../../lib/supabaseClient";
import { LuLock } from "react-icons/lu";

// ─── Konstanta ────────────────────────────────────────────────
const PALETTE = {
  bg: "#F8F6ED",
  dark: "#272925",
  olive: "#50553C",
  blush: "#D1A799",
  white: "#FFFFFF",
  surface: "#EEEADE",
  border: "#D5D0C0",
  success: "var(--success)",
  warning: "var(--warning)",
  danger: "var(--danger)",
  muted: "var(--muted)",
};

const STATUS_OPTIONS = ["hadir", "izin", "sakit", "alpha"];

const STATUS_CONFIG = {
  hadir: { label: "Hadir", color: PALETTE.success, bg: "var(--success-bg)" },
  izin: { label: "Izin", color: PALETTE.warning, bg: "var(--warning-bg)" },
  sakit: { label: "Sakit", color: "var(--info)", bg: "var(--info-bg)" },
  alpha: { label: "Alpha", color: PALETTE.danger, bg: "var(--danger-bg)" },
};

// ─── Helper ────────────────────────────────────────────────────
function toLocalDateString(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function isLockWindowPassed(lessonDateStr) {
  const [y, m, d] = lessonDateStr.split("-").map(Number);
  const lockTime = new Date(y, m - 1, d + 1, 23, 59, 59, 999);
  return new Date() > lockTime;
}

// ─── Component ─────────────────────────────────────────────────
// Terima teacher & students dari TeacherPortal.jsx — TIDAK fetch ulang sendiri
export default function TeacherAttendance({ teacher, students }) {
  const [attendance, setAttendance] = useState({}); // { student_id: row }
  const [selectedDate, setSelectedDate] = useState(toLocalDateString());
  const [saving, setSaving] = useState({}); // { student_id: bool }
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // ── Fetch attendance untuk tanggal yang dipilih ───────────────
  const fetchAttendance = useCallback(async () => {
    if (!teacher?.id || !selectedDate) return;
    setLoading(true);
    setError(null);

    const { data, error: aErr } = await supabase
      .from("student_attendance")
      .select("*")
      .eq("teacher_id", teacher.id)
      .eq("lesson_date", selectedDate);

    if (aErr) {
      setError("Gagal load data absensi.");
      setLoading(false);
      return;
    }

    // Index by student_id untuk O(1) lookup
    const indexed = {};
    (data || []).forEach((row) => {
      indexed[row.student_id] = row;
    });
    setAttendance(indexed);
    setLoading(false);
  }, [teacher?.id, selectedDate]);

  useEffect(() => {
    fetchAttendance();
  }, [fetchAttendance]);

  // ── Upsert attendance (INSERT atau UPDATE) ────────────────────
  async function handleStatusChange(studentId, newStatus) {
    if (!teacher?.id) return;

    // Guard: cek lock window di client (UX only — DB juga guard)
    if (isLockWindowPassed(selectedDate)) return;

    setSaving((prev) => ({ ...prev, [studentId]: true }));

    const payload = {
      student_id: studentId,
      teacher_id: teacher.id,
      lesson_date: selectedDate,
      status: newStatus,
      checked_in_by: "teacher",
      is_locked: false,
      locked_at: null,
    };

    // Atomic upsert — conflict pada (student_id, lesson_date)
    const { error: upsertErr } = await supabase
      .from("student_attendance")
      .upsert(payload, {
        onConflict: "student_id,teacher_id,lesson_date",
      });

    if (upsertErr) {
      const msg = upsertErr.message.includes("row-level security")
        ? "Absensi sudah terkunci atau bukan murid Anda."
        : `Gagal simpan: ${upsertErr.message}`;
      setError(msg);
    } else {
      setAttendance((prev) => ({
        ...prev,
        [studentId]: { ...prev[studentId], ...payload },
      }));
    }

    setSaving((prev) => ({ ...prev, [studentId]: false }));
  }

  // ─── Derived state ─────────────────────────────────────────────
  const lockPassed = isLockWindowPassed(selectedDate);
  const tomorrow = (() => {
    const [y, m, d] = selectedDate.split("-").map(Number);
    return toLocalDateString(new Date(y, m - 1, d + 1));
  })();

  const summary = STATUS_OPTIONS.reduce((acc, s) => {
    acc[s] = Object.values(attendance).filter((r) => r.status === s).length;
    return acc;
  }, {});
  const totalFilled = Object.keys(attendance).length;

  // ─── Render ────────────────────────────────────────────────────
  return (
    <div
      style={{
        fontFamily: "'Creato Display', sans-serif",
        color: PALETTE.dark,
      }}
    >
      {/* Header + Date Picker */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 12,
          marginBottom: 20,
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>
            Input Absensi
          </h2>
          <p style={{ margin: "4px 0 0", fontSize: "var(--fs-sm)", color: PALETTE.muted }}>
            Override check-in murid · Lock H+1 jam 23:59
          </p>
        </div>
        <input
          type="date"
          value={selectedDate}
          max={toLocalDateString()}
          onChange={(e) => setSelectedDate(e.target.value)}
          style={{
            padding: "8px 12px",
            borderRadius: 8,
            border: `1px solid ${PALETTE.border}`,
            background: PALETTE.white,
            fontSize: "var(--fs-sm)",
            color: PALETTE.dark,
            fontFamily: "inherit",
            cursor: "pointer",
          }}
        />
      </div>

      {/* Lock Warning Banner */}
      {lockPassed && (
        <div
          style={{
            background: "var(--warning-bg)",
            border: `1px solid ${PALETTE.warning}`,
            borderRadius: 10,
            padding: "10px 16px",
            marginBottom: 16,
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontSize: "var(--fs-sm)",
          }}
        >
          <LuLock size={16} aria-hidden="true" style={{ color: "var(--warning)", flexShrink: 0 }} />
          <span style={{ color: "var(--warning)", fontWeight: 600 }}>
            Absensi tanggal ini sudah terkunci (melewati {tomorrow} jam 23:59).
            Read-only.
          </span>
        </div>
      )}

      {/* Error Banner */}
      {error && (
        <div
          style={{
            background: "var(--danger-bg)",
            border: `1px solid ${PALETTE.danger}`,
            borderRadius: 10,
            padding: "10px 16px",
            marginBottom: 16,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            fontSize: "var(--fs-sm)",
          }}
        >
          <span style={{ color: PALETTE.danger }}>{error}</span>
          <button
        aria-label="Tutup pesan"
            onClick={() => setError(null)}
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              color: PALETTE.danger,
              fontSize: "var(--fs-base)",
              lineHeight: 1,
            }}
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>
      )}

      {/* Summary Cards */}
      {students.length > 0 && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(100px, 1fr))",
            gap: 10,
            marginBottom: 20,
          }}
        >
          {STATUS_OPTIONS.map((s) => (
            <div
              key={s}
              style={{
                background: STATUS_CONFIG[s].bg,
                borderRadius: 10,
                padding: "10px 14px",
                textAlign: "center",
                border: `1px solid color-mix(in srgb, ${STATUS_CONFIG[s].color} 22%, transparent)`,
              }}
            >
              <div
                style={{
                  fontSize: 22,
                  fontWeight: 700,
                  color: STATUS_CONFIG[s].color,
                }}
              >
                {summary[s]}
              </div>
              <div style={{ fontSize: "var(--fs-xs)", color: PALETTE.muted, marginTop: 2 }}>
                {STATUS_CONFIG[s].label}
              </div>
            </div>
          ))}
          <div
            style={{
              background: PALETTE.surface,
              borderRadius: 10,
              padding: "10px 14px",
              textAlign: "center",
              border: `1px solid ${PALETTE.border}`,
            }}
          >
            <div
              style={{ fontSize: 22, fontWeight: 700, color: PALETTE.olive }}
            >
              {students.length - totalFilled}
            </div>
            <div style={{ fontSize: "var(--fs-xs)", color: PALETTE.muted, marginTop: 2 }}>
              Belum
            </div>
          </div>
        </div>
      )}

      {/* Student List */}
      {loading ? (
        <div style={{ textAlign: "center", padding: 40, color: PALETTE.muted }}>
          Memuat data...
        </div>
      ) : students.length === 0 ? (
        <div
          style={{
            background: PALETTE.surface,
            borderRadius: 12,
            padding: 32,
            textAlign: "center",
            color: PALETTE.muted,
          }}
        >
          Belum ada murid aktif terdaftar.
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {students.map((student) => {
            const row = attendance[student.id];
            const currentStatus = row?.status || null;
            const byStudent = row?.checked_in_by === "student";
            const isRowLocked = row?.is_locked || lockPassed;
            const isSaving = saving[student.id];

            return (
              <div
                key={student.id}
                style={{
                  background: PALETTE.white,
                  borderRadius: 12,
                  padding: "14px 16px",
                  border: `1px solid ${PALETTE.border}`,
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  flexWrap: "wrap",
                  opacity: isRowLocked ? 0.75 : 1,
                }}
              >
                {/* Avatar */}
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: "50%",
                    background: PALETTE.blush,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: "var(--fs-base)",
                    fontWeight: 700,
                    color: PALETTE.white,
                    flexShrink: 0,
                  }}
                >
                  {student.full_name?.charAt(0).toUpperCase()}
                </div>

                {/* Info */}
                <div style={{ flex: 1, minWidth: 120 }}>
                  <div style={{ fontWeight: 600, fontSize: "var(--fs-sm)" }}>
                    {student.full_name}
                  </div>
                  <div style={{ fontSize: "var(--fs-xs)", color: PALETTE.muted }}>
                    {student.instrument} · {student.level}
                    {byStudent && (
                      <span
                        style={{
                          marginLeft: 6,
                          fontSize: "var(--fs-2xs)",
                          color: "var(--info)",
                          background: "var(--info-bg)",
                          padding: "1px 6px",
                          borderRadius: 4,
                        }}
                      >
                        self check-in
                      </span>
                    )}
                  </div>
                </div>

                {/* Status Buttons */}
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {STATUS_OPTIONS.map((status) => {
                    const isActive = currentStatus === status;
                    const cfg = STATUS_CONFIG[status];
                    return (
                      <button
                        key={status}
                        disabled={isRowLocked || isSaving}
                        onClick={() =>
                          !isRowLocked && handleStatusChange(student.id, status)
                        }
                        style={{
                          padding: "5px 12px",
                          borderRadius: 20,
                          fontSize: "var(--fs-xs)",
                          fontFamily: "inherit",
                          fontWeight: isActive ? 700 : 500,
                          cursor: isRowLocked ? "not-allowed" : "pointer",
                          border: `1.5px solid ${isActive ? cfg.color : PALETTE.border}`,
                          background: isActive ? cfg.bg : PALETTE.white,
                          color: isActive ? cfg.color : PALETTE.muted,
                          transition: "all 0.15s ease",
                        }}
                      >
                        {isSaving && isActive ? "..." : cfg.label}
                      </button>
                    );
                  })}
                </div>

                {/* Lock indicator */}
                {isRowLocked && (
                  <span
                    style={{ flexShrink: 0 }}
                    title="Terkunci"
                    role="img"
                    aria-label="Terkunci"
                  >
                    <LuLock size={16} aria-hidden="true" />
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

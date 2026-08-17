import { useState, useEffect, useCallback } from "react";
import { supabase } from "../../../lib/supabaseClient";
import { FiLock, FiAlertCircle, FiX } from "react-icons/fi";

const PALETTE = {
  bg: "#F8F6ED",
  dark: "#272925",
  olive: "#50553C",
  blush: "#D1A799",
  white: "#FFFFFF",
  surface: "#EEEADE",
  border: "#D5D0C0",
  success: "#15803d",
  warning: "#92400e",
  danger: "#DC2626",
  muted: "#888880",
};

const STATUS_OPTIONS = ["hadir", "izin", "sakit", "alpha"];

const STATUS_CONFIG = {
  hadir: { label: "Present", color: PALETTE.success, bg: "#E8F5E9" },
  izin: { label: "Excused", color: PALETTE.warning, bg: "#FFF3E0" },
  sakit: { label: "Sick", color: "#1e40af", bg: "#E3F2FD" },
  alpha: { label: "Absent", color: PALETTE.danger, bg: "#FFEBEE" },
};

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

const WEEKDAYS = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];

function dayLabel(d) {
  return d ? d.charAt(0).toUpperCase() + d.slice(1) : null;
}

function isScheduledOn(student, dateStr) {
  if (!student.schedule_day) return null;
  const [y, m, d] = dateStr.split("-").map(Number);
  const dayName = WEEKDAYS[new Date(y, m - 1, d).getDay()];
  return student.schedule_day === dayName;
}

export default function TeacherAttendance({ teacher, students }) {
  const [attendance, setAttendance] = useState({});
  const [selectedDate, setSelectedDate] = useState(toLocalDateString());
  const [saving, setSaving] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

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
      setError("Failed to load attendance data.");
      setLoading(false);
      return;
    }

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

  async function handleStatusChange(studentId, newStatus) {
    if (!teacher?.id) return;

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

    const { error: upsertErr } = await supabase
      .from("student_attendance")
      .upsert(payload, {
        onConflict: "student_id,teacher_id,lesson_date",
      });

    if (upsertErr) {
      const msg = upsertErr.message.includes("row-level security")
        ? "This attendance record is locked or not one of your students."
        : `Failed to save: ${upsertErr.message}`;
      setError(msg);
    } else {
      setAttendance((prev) => ({
        ...prev,
        [studentId]: { ...prev[studentId], ...payload },
      }));
    }

    setSaving((prev) => ({ ...prev, [studentId]: false }));
  }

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
            Attendance Input
          </h2>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: PALETTE.muted }}>
            Override student check-ins · Locks the day after at 23:59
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
            fontSize: 14,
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
            background: "#FFF3E0",
            border: `1px solid ${PALETTE.warning}`,
            borderRadius: 10,
            padding: "10px 16px",
            marginBottom: 16,
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontSize: 13,
          }}
        >
          <FiLock style={{ flexShrink: 0 }} />
          <span style={{ color: "#E65100", fontWeight: 600 }}>
            Attendance for this date is locked (past {tomorrow} 23:59).
            Read-only.
          </span>
        </div>
      )}

      {/* Error Banner */}
      {error && (
        <div
          style={{
            background: "#FFEBEE",
            border: `1px solid ${PALETTE.danger}`,
            borderRadius: 10,
            padding: "10px 16px",
            marginBottom: 16,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            fontSize: 13,
          }}
        >
          <span
            style={{
              color: PALETTE.danger,
              display: "flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <FiAlertCircle style={{ flexShrink: 0 }} />
            {error}
          </span>
          <button
            onClick={() => setError(null)}
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              color: PALETTE.danger,
              fontSize: 16,
              lineHeight: 1,
            }}
          >
            <FiX />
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
                border: `1px solid ${STATUS_CONFIG[s].color}22`,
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
              <div style={{ fontSize: 12, color: PALETTE.muted, marginTop: 2 }}>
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
            <div style={{ fontSize: 12, color: PALETTE.muted, marginTop: 2 }}>
              Pending
            </div>
          </div>
        </div>
      )}

      {/* Student List */}
      {loading ? (
        <div style={{ textAlign: "center", padding: 40, color: PALETTE.muted }}>
          Loading data…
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
          No active students registered yet.
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {students.map((student) => {
            const row = attendance[student.id];
            const currentStatus = row?.status || null;
            const byStudent = row?.checked_in_by === "student";
            const isRowLocked = row?.is_locked || lockPassed;
            const isSaving = saving[student.id];
            const scheduled = isScheduledOn(student, selectedDate);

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
                    fontSize: 16,
                    fontWeight: 700,
                    color: PALETTE.white,
                    flexShrink: 0,
                  }}
                >
                  {student.full_name?.charAt(0).toUpperCase()}
                </div>

                {/* Info */}
                <div style={{ flex: 1, minWidth: 120 }}>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>
                    {student.full_name}
                  </div>
                  <div style={{ fontSize: 12, color: PALETTE.muted }}>
                    {student.instrument} · {student.level}
                    {byStudent && (
                      <span
                        style={{
                          marginLeft: 6,
                          fontSize: 11,
                          color: "#2196F3",
                          background: "#E3F2FD",
                          padding: "1px 6px",
                          borderRadius: 4,
                        }}
                      >
                        self check-in
                      </span>
                    )}
                    {scheduled === true && (
                      <span
                        style={{
                          marginLeft: 6,
                          fontSize: 11,
                          color: PALETTE.success,
                          background: "#E8F5E9",
                          padding: "1px 6px",
                          borderRadius: 4,
                        }}
                      >
                        today's schedule
                      </span>
                    )}
                    {scheduled === false && (
                      <span
                        style={{
                          marginLeft: 6,
                          fontSize: 11,
                          color: PALETTE.muted,
                          background: PALETTE.surface,
                          padding: "1px 6px",
                          borderRadius: 4,
                        }}
                        title={`This student's regular schedule: ${dayLabel(student.schedule_day)}`}
                      >
                        off-schedule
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
                          fontSize: 12,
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
                  <FiLock
                    style={{
                      fontSize: 16,
                      flexShrink: 0,
                      color: PALETTE.muted,
                    }}
                    title="Locked"
                  />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

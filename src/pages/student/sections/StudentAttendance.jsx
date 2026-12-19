// src/pages/student/sections/StudentAttendance.jsx
import { useEffect, useState } from "react";
import { supabase } from "../../../lib/supabaseClient";
import { LuCircleCheck, LuCircleX, LuClipboardList, LuThermometer } from "react-icons/lu";
import toast from "react-hot-toast";

const STATUS_CONFIG = {
  hadir: {
    label: "Hadir",
    color: "var(--success)",
    bg: "var(--success-bg)",
    icon: <LuCircleCheck size={16} aria-hidden="true" />,
  },
  izin: {
    label: "Izin",
    color: "var(--info)",
    bg: "var(--info-bg)",
    icon: <LuClipboardList size={16} aria-hidden="true" />,
  },
  sakit: {
    label: "Sakit",
    color: "var(--warning)",
    bg: "var(--warning-bg)",
    icon: <LuThermometer size={16} aria-hidden="true" />,
  },
  alpha: {
    label: "Alpha",
    color: "var(--danger)",
    bg: "var(--danger-bg)",
    icon: <LuCircleX size={16} aria-hidden="true" />,
  },
};

function isLocked(lessonDate) {
  const lesson = new Date(lessonDate + "T00:00:00");
  const lockTime = new Date(lesson);
  lockTime.setDate(lockTime.getDate() + 1);
  lockTime.setHours(23, 59, 59, 999);
  return new Date() > lockTime;
}

export default function StudentAttendance({ student }) {
  const [teachers, setTeachers] = useState([]); // list semua teacher aktif
  const [selectedTeacherId, setSelectedTeacherId] = useState(null);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [checkingIn, setCheckingIn] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  });

  // Fetch semua teacher aktif dari student_teachers → teachers
  useEffect(() => {
    const fetchTeachers = async () => {
      const { data: stData, error: stError } = await supabase
        .from("student_teachers")
        .select("teacher_id")
        .eq("student_id", student.id)
        .eq("is_active", true);

      if (stError) {
        console.error("fetch student_teachers error:", stError);
        return;
      }

      const teacherIds = stData.map((r) => r.teacher_id);
      if (teacherIds.length === 0) return;

      const { data: tData, error: tError } = await supabase
        .from("teachers")
        .select("id, name")
        .in("id", teacherIds);

      if (tError) {
        console.error("fetch teachers error:", tError);
        return;
      }

      setTeachers(tData || []);
      setSelectedTeacherId(tData?.[0]?.id ?? null); // default tab pertama
    };

    fetchTeachers();
  }, [student.id]);

  // Fetch absensi kalau selectedTeacherId atau selectedMonth berubah
  useEffect(() => {
    if (!selectedTeacherId) return;
    fetchAttendance();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTeacherId, selectedMonth]);

  const fetchAttendance = async () => {
    setLoading(true);
    const [year, month] = selectedMonth.split("-");
    const from = `${year}-${month}-01`;
    const lastDay = new Date(year, month, 0).getDate();
    const to = `${year}-${month}-${lastDay}`;

    const { data, error } = await supabase
      .from("student_attendance")
      .select("*")
      .eq("student_id", student.id)
      .eq("teacher_id", selectedTeacherId)
      .gte("lesson_date", from)
      .lte("lesson_date", to)
      .order("lesson_date", { ascending: false });

    if (error) console.error("fetch attendance error:", error);
    setRecords(data || []);
    setLoading(false);
  };

  const handleCheckIn = async () => {
    const today = new Date().toISOString().split("T")[0];
    const alreadyIn = records.find((r) => r.lesson_date === today);

    if (alreadyIn) {
      toast.error("Kamu sudah check-in untuk guru ini hari ini!");
      return;
    }

    if (!selectedTeacherId) {
      toast.error("Pilih guru dulu sebelum check-in.");
      return;
    }

    setCheckingIn(true);
    const { error } = await supabase.from("student_attendance").insert([
      {
        student_id: student.id,
        teacher_id: selectedTeacherId,
        lesson_date: today,
        status: "hadir",
        checked_in_by: "student",
        is_locked: false,
      },
    ]);

    if (error) {
      toast.error("Gagal check-in: " + error.message);
    } else {
      toast.success("Check-in berhasil! Selamat belajar!");
      fetchAttendance();
    }
    setCheckingIn(false);
  };

  const stats = {
    hadir: records.filter((r) => r.status === "hadir").length,
    izin: records.filter((r) => r.status === "izin").length,
    sakit: records.filter((r) => r.status === "sakit").length,
    alpha: records.filter((r) => r.status === "alpha").length,
  };

  const today = new Date().toISOString().split("T")[0];
  const todayRecord = records.find((r) => r.lesson_date === today);

  const monthOptions = Array.from({ length: 6 }, (_, i) => {
    const d = new Date();
    d.setMonth(d.getMonth() - i);
    const val = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = d.toLocaleDateString("id-ID", {
      month: "long",
      year: "numeric",
    });
    return { val, label };
  });

  const selectedTeacher = teachers.find((t) => t.id === selectedTeacherId);

  return (
    <div className="space-y-6">
      {/* Tab per guru */}
      {teachers.length > 1 && (
        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
          {teachers.map((t) => (
            <button
              key={t.id}
              onClick={() => setSelectedTeacherId(t.id)}
              style={{
                padding: "0.5rem 1.25rem",
                borderRadius: "999px",
                border: "2px solid",
                borderColor: selectedTeacherId === t.id ? "#50553C" : "var(--line)",
                background: selectedTeacherId === t.id ? "#50553C" : "#fff",
                color: selectedTeacherId === t.id ? "#F8F6ED" : "var(--muted)",
                fontWeight: 700,
                fontSize: "var(--fs-sm)",
                cursor: "pointer",
                transition: "all 0.15s",
              }}
            >
              {t.name}
            </button>
          ))}
        </div>
      )}

      {/* Check-in card */}
      <div
        style={{
          background: todayRecord
            ? "linear-gradient(135deg, #26402A, #3F6B45)"
            : "linear-gradient(135deg, #272925, #50553C)",
          borderRadius: 20,
          padding: "2rem",
          textAlign: "center",
          boxShadow: "0 8px 32px rgba(39,41,37,0.2)",
          position: "relative",
          overflow: "hidden",
        }}
      >
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            backgroundImage:
              "repeating-linear-gradient(-14deg, transparent 0px, transparent 28px, rgba(255,255,255,0.02) 28px, rgba(255,255,255,0.02) 29px)",
          }}
        />
        <div style={{ position: "relative", zIndex: 1 }}>
          <p
            style={{
              margin: "0 0 0.5rem",
              fontSize: "var(--fs-2xs)",
              fontWeight: 800,
              letterSpacing: "0.2em",
              textTransform: "uppercase",
              color: "rgba(248,246,237,0.5)",
            }}
          >
            {new Date().toLocaleDateString("id-ID", {
              weekday: "long",
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
            {selectedTeacher && ` · ${selectedTeacher.name}`}
          </p>

          {todayRecord ? (
            <>
              <LuCircleCheck size={32} aria-hidden="true" style={{ color: "#F8F6ED", margin: "0 auto 0.5rem" }} />
              <h2
                style={{
                  margin: "0 0 0.5rem",
                  color: "#F8F6ED",
                  fontFamily: '"Rockdale FREE", serif',
                  fontSize: "var(--fs-title)",
                }}
              >
                Sudah Check-in!
              </h2>
              <p
                style={{
                  margin: 0,
                  color: "rgba(248,246,237,0.6)",
                  fontSize: "var(--fs-sm)",
                }}
              >
                Check-in oleh:{" "}
                {todayRecord.checked_in_by === "student"
                  ? "Kamu sendiri"
                  : "Teacher"}
              </p>
            </>
          ) : (
            <>
              <h2
                style={{
                  margin: "0 0 0.5rem",
                  color: "#F8F6ED",
                  fontFamily: '"Rockdale FREE", serif',
                  fontSize: "var(--fs-title)",
                }}
              >
                Belum Check-in
              </h2>
              <p
                style={{
                  margin: "0 0 1.5rem",
                  color: "rgba(248,246,237,0.6)",
                  fontSize: "var(--fs-sm)",
                }}
              >
                Klik tombol di bawah saat kamu tiba di studio
              </p>
              <button
                onClick={handleCheckIn}
                disabled={checkingIn || !selectedTeacherId}
                style={{
                  padding: "0.85rem 2.5rem",
                  borderRadius: "999px",
                  background:
                    checkingIn || !selectedTeacherId
                      ? "rgba(248,246,237,0.3)"
                      : "#F8F6ED",
                  color: "#272925",
                  fontWeight: 800,
                  fontSize: "var(--fs-base)",
                  border: "none",
                  cursor:
                    checkingIn || !selectedTeacherId
                      ? "not-allowed"
                      : "pointer",
                  transition: "all 0.2s",
                  boxShadow: "var(--shadow-on-dark)",
                }}
                onMouseEnter={(e) => {
                  if (!checkingIn && selectedTeacherId)
                    e.currentTarget.style.transform = "translateY(-2px)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.transform = "";
                }}
              >
                {checkingIn ? "Memproses…" : "Check-in Sekarang"}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Statistik bulan ini */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, 1fr)",
          gap: "0.75rem",
        }}
      >
        {Object.entries(stats).map(([key, val]) => (
          <div
            key={key}
            style={{
              background: "#fff",
              borderRadius: 14,
              padding: "1rem",
              textAlign: "center",
              border: `1px solid ${STATUS_CONFIG[key].bg}`,
              boxShadow: "0 2px 8px rgba(39,41,37,0.05)",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "center",
                margin: "0 0 0.25rem",
                fontSize: "var(--fs-title)",
                color: STATUS_CONFIG[key].color,
              }}
            >
              {STATUS_CONFIG[key].icon}
            </div>
            <p
              style={{
                margin: 0,
                fontSize: "1.4rem",
                fontWeight: 800,
                color: STATUS_CONFIG[key].color,
              }}
            >
              {val}
            </p>
            <p
              style={{
                margin: "0.1rem 0 0",
                fontSize: "var(--fs-2xs)",
                fontWeight: 700,
                color: "var(--muted)",
                textTransform: "uppercase",
                letterSpacing: "0.08em",
              }}
            >
              {STATUS_CONFIG[key].label}
            </p>
          </div>
        ))}
      </div>

      {/* Filter bulan */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "0.75rem",
        }}
      >
        <p
          style={{
            margin: 0,
            fontSize: "var(--fs-2xs)",
            fontWeight: 800,
            letterSpacing: "0.15em",
            textTransform: "uppercase",
            color: "var(--muted)",
          }}
        >
          Histori Absensi {selectedTeacher ? `· ${selectedTeacher.name}` : ""}
        </p>
        <select
          value={selectedMonth}
          onChange={(e) => setSelectedMonth(e.target.value)}
          style={{
            padding: "0.5rem 0.75rem",
            borderRadius: 10,
            border: "2px solid var(--line)",
            fontSize: "var(--fs-sm)",
            background: "#fff",
            outline: "none",
            cursor: "pointer",
          }}
        >
          {monthOptions.map((m) => (
            <option key={m.val} value={m.val}>
              {m.label}
            </option>
          ))}
        </select>
      </div>

      {/* Histori list */}
      {loading ? (
        <div style={{ padding: "3rem", textAlign: "center", color: "var(--muted)" }}>
          Memuat absensi…
        </div>
      ) : records.length === 0 ? (
        <div
          style={{
            padding: "3rem",
            textAlign: "center",
            background: "#fff",
            borderRadius: 16,
            border: "1px solid rgba(39,41,37,0.07)",
          }}
        >
          <p style={{ color: "var(--muted)", margin: 0 }}>
            Belum ada data absensi bulan ini.
          </p>
        </div>
      ) : (
        <div
          style={{
            background: "#fff",
            borderRadius: 16,
            overflow: "hidden",
            border: "1px solid rgba(39,41,37,0.07)",
            boxShadow: "0 2px 8px rgba(39,41,37,0.05)",
          }}
        >
          {records.map((rec, i) => {
            const locked = isLocked(rec.lesson_date);
            const cfg = STATUS_CONFIG[rec.status] || STATUS_CONFIG.hadir;
            return (
              <div
                key={rec.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "0.9rem 1.25rem",
                  borderBottom:
                    i < records.length - 1 ? "1px solid var(--surface-soft)" : "none",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "0.75rem",
                  }}
                >
                  <span style={{ color: cfg.color }}>{cfg.icon}</span>
                  <div>
                    <p
                      style={{
                        margin: 0,
                        fontWeight: 600,
                        fontSize: "var(--fs-base)",
                        color: "#272925",
                      }}
                    >
                      {new Date(
                        rec.lesson_date + "T00:00:00",
                      ).toLocaleDateString("id-ID", {
                        weekday: "long",
                        day: "numeric",
                        month: "long",
                      })}
                    </p>
                    <p
                      style={{
                        margin: "0.1rem 0 0",
                        fontSize: "var(--fs-xs)",
                        color: "var(--muted)",
                      }}
                    >
                      {rec.checked_in_by === "teacher"
                        ? "Diinput teacher"
                        : "Self check-in"}
                      {locked ? " · Terkunci" : " · Bisa diubah teacher"}
                    </p>
                  </div>
                </div>
                <span
                  style={{
                    padding: "4px 12px",
                    borderRadius: "999px",
                    fontSize: "var(--fs-xs)",
                    fontWeight: 700,
                    background: cfg.bg,
                    color: cfg.color,
                  }}
                >
                  {cfg.label}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

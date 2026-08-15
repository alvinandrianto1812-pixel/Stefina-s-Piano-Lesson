import { useEffect, useState } from "react";
import { supabase } from "../../../lib/supabaseClient";
import toast from "react-hot-toast";

const STATUS_CONFIG = {
  hadir: {
    label: "Hadir",
    color: "#15803d",
    bg: "rgba(22,163,74,0.08)",
    icon: "✅",
  },
  izin: {
    label: "Izin",
    color: "#1e40af",
    bg: "rgba(59,130,246,0.08)",
    icon: "📋",
  },
  sakit: {
    label: "Sakit",
    color: "#92400e",
    bg: "rgba(234,179,8,0.08)",
    icon: "🤒",
  },
  alpha: {
    label: "Alpha",
    color: "#DC2626",
    bg: "rgba(220,38,38,0.08)",
    icon: "❌",
  },
};

function isLocked(lessonDate) {
  const lesson = new Date(lessonDate + "T00:00:00");
  const lockTime = new Date(lesson);
  lockTime.setDate(lockTime.getDate() + 1);
  lockTime.setHours(23, 59, 59, 999);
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
  return d ? d.charAt(0).toUpperCase() + d.slice(1) : "belum diatur";
}

function getExpectedDatesInMonth(year, month, scheduleDay) {
  const dayIndex = WEEKDAYS.indexOf(scheduleDay);
  if (dayIndex === -1) return [];
  const lastDay = new Date(year, month, 0).getDate();
  const dates = [];
  for (let d = 1; d <= lastDay; d++) {
    const dt = new Date(year, month - 1, d);
    if (dt.getDay() === dayIndex) {
      dates.push(
        `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
      );
    }
  }
  return dates;
}

export default function StudentAttendance({ student }) {
  const [teachers, setTeachers] = useState([]); 
  const [selectedTeacherId, setSelectedTeacherId] = useState(null);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [checkingIn, setCheckingIn] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  });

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
      setSelectedTeacherId(tData?.[0]?.id ?? null); 
    };

    fetchTeachers();
  }, [student.id]);

  useEffect(() => {
    if (!selectedTeacherId) return;
    fetchAttendance();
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
    const todayDayName = WEEKDAYS[new Date().getDay()];

    if (student.schedule_day !== todayDayName) {
      toast.error(
        `Hari ini bukan jadwal les kamu. Jadwal kamu: ${dayLabel(student.schedule_day)}.`,
      );
      return;
    }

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
      toast.success("✅ Check-in berhasil! Selamat belajar!");
      fetchAttendance();
    }
    setCheckingIn(false);
  };

  const now = new Date();
  const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const isViewingCurrentMonth = selectedMonth === currentMonthKey;

  const todayDayName = WEEKDAYS[now.getDay()];
  const isScheduledToday = student.schedule_day === todayDayName;

  const today = new Date().toISOString().split("T")[0];
  const todayRecord = records.find((r) => r.lesson_date === today);

  const [selYear, selMonth] = selectedMonth.split("-").map(Number);
  const expectedDates = student.schedule_day
    ? getExpectedDatesInMonth(selYear, selMonth, student.schedule_day)
    : [];
  const recordDates = new Set(records.map((r) => r.lesson_date));
  const virtualAlphaRecords = expectedDates
    .filter((d) => d < today && !recordDates.has(d))
    .map((d) => ({
      id: `virtual-${d}`,
      lesson_date: d,
      status: "alpha",
      checked_in_by: null,
      isVirtual: true,
    }));

  const displayRecords = [...records, ...virtualAlphaRecords].sort((a, b) =>
    b.lesson_date.localeCompare(a.lesson_date),
  );

  const stats = {
    hadir: displayRecords.filter((r) => r.status === "hadir").length,
    izin: displayRecords.filter((r) => r.status === "izin").length,
    sakit: displayRecords.filter((r) => r.status === "sakit").length,
    alpha: displayRecords.filter((r) => r.status === "alpha").length,
  };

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
                borderColor: selectedTeacherId === t.id ? "#50553C" : "#E2E8F0",
                background: selectedTeacherId === t.id ? "#50553C" : "#fff",
                color: selectedTeacherId === t.id ? "#F8F6ED" : "#64748B",
                fontWeight: 700,
                fontSize: "0.8rem",
                cursor: "pointer",
                transition: "all 0.15s",
              }}
            >
              {t.name}
            </button>
          ))}
        </div>
      )}

      {/* Check-in card — cuma tampil saat lihat bulan berjalan, bukan histori bulan lalu */}
      {isViewingCurrentMonth ? (
        <div
          style={{
            background: todayRecord
              ? "linear-gradient(135deg, #14532d, #15803d)"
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
                fontSize: "0.65rem",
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
                <div style={{ fontSize: "3rem", marginBottom: "0.5rem" }}>
                  ✅
                </div>
                <h2
                  style={{
                    margin: "0 0 0.5rem",
                    color: "#F8F6ED",
                    fontFamily: '"Rockdale FREE", serif',
                    fontSize: "1.5rem",
                  }}
                >
                  Sudah Check-in!
                </h2>
                <p
                  style={{
                    margin: 0,
                    color: "rgba(248,246,237,0.6)",
                    fontSize: "0.85rem",
                  }}
                >
                  Check-in oleh:{" "}
                  {todayRecord.checked_in_by === "student"
                    ? "Kamu sendiri"
                    : "Teacher"}
                </p>
              </>
            ) : !isScheduledToday ? (
              <>
                <div style={{ fontSize: "3rem", marginBottom: "0.5rem" }}>
                  📆
                </div>
                <h2
                  style={{
                    margin: "0 0 0.5rem",
                    color: "#F8F6ED",
                    fontFamily: '"Rockdale FREE", serif',
                    fontSize: "1.5rem",
                  }}
                >
                  Bukan Jadwal Les Kamu
                </h2>
                <p
                  style={{
                    margin: 0,
                    color: "rgba(248,246,237,0.6)",
                    fontSize: "0.85rem",
                  }}
                >
                  Jadwal les kamu: {dayLabel(student.schedule_day)}. Check-in
                  cuma aktif di hari itu.
                </p>
              </>
            ) : (
              <>
                <div style={{ fontSize: "3rem", marginBottom: "0.5rem" }}>
                  🎵
                </div>
                <h2
                  style={{
                    margin: "0 0 0.5rem",
                    color: "#F8F6ED",
                    fontFamily: '"Rockdale FREE", serif',
                    fontSize: "1.5rem",
                  }}
                >
                  Belum Check-in
                </h2>
                <p
                  style={{
                    margin: "0 0 1.5rem",
                    color: "rgba(248,246,237,0.6)",
                    fontSize: "0.85rem",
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
                    fontSize: "1rem",
                    border: "none",
                    cursor:
                      checkingIn || !selectedTeacherId
                        ? "not-allowed"
                        : "pointer",
                    transition: "all 0.2s",
                    boxShadow: "0 4px 20px rgba(0,0,0,0.2)",
                  }}
                  onMouseEnter={(e) => {
                    if (!checkingIn && selectedTeacherId)
                      e.currentTarget.style.transform = "translateY(-2px)";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.transform = "";
                  }}
                >
                  {checkingIn ? "Memproses…" : "✋ Check-in Sekarang"}
                </button>
              </>
            )}
          </div>
        </div>
      ) : (
        <div
          style={{
            background: "#fff",
            border: "1px dashed rgba(39,41,37,0.15)",
            borderRadius: 16,
            padding: "1.25rem 1.5rem",
            fontSize: "0.82rem",
            color: "#7a7a60",
          }}
        >
          📅 Kamu sedang melihat histori bulan lalu. Check-in cuma berlaku untuk
          hari ini — pilih bulan berjalan untuk check-in.
        </div>
      )}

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
            <p style={{ margin: "0 0 0.25rem", fontSize: "1.5rem" }}>
              {STATUS_CONFIG[key].icon}
            </p>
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
                fontSize: "0.65rem",
                fontWeight: 700,
                color: "#94A3B8",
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
            fontSize: "0.65rem",
            fontWeight: 800,
            letterSpacing: "0.15em",
            textTransform: "uppercase",
            color: "#94A3B8",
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
            border: "2px solid #E2E8F0",
            fontSize: "0.8rem",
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
        <div style={{ padding: "3rem", textAlign: "center", color: "#94A3B8" }}>
          Memuat absensi…
        </div>
      ) : displayRecords.length === 0 ? (
        <div
          style={{
            padding: "3rem",
            textAlign: "center",
            background: "#fff",
            borderRadius: 16,
            border: "1px solid rgba(39,41,37,0.07)",
          }}
        >
          <p style={{ fontSize: "2rem", marginBottom: "0.5rem" }}>📅</p>
          <p style={{ color: "#94A3B8", margin: 0 }}>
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
          {displayRecords.map((rec, i) => {
            const locked = !rec.isVirtual && isLocked(rec.lesson_date);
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
                    i < displayRecords.length - 1
                      ? "1px solid #F1F5F9"
                      : "none",
                  opacity: rec.isVirtual ? 0.75 : 1,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "0.75rem",
                  }}
                >
                  <span style={{ fontSize: "1.2rem" }}>{cfg.icon}</span>
                  <div>
                    <p
                      style={{
                        margin: 0,
                        fontWeight: 600,
                        fontSize: "0.9rem",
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
                        fontSize: "0.72rem",
                        color: "#94A3B8",
                      }}
                    >
                      {rec.isVirtual
                        ? "Tidak ada check-in tercatat"
                        : rec.checked_in_by === "teacher"
                          ? "Diinput teacher"
                          : "Self check-in"}
                      {!rec.isVirtual &&
                        (locked ? " · 🔒 Terkunci" : " · Bisa diubah teacher")}
                    </p>
                  </div>
                </div>
                <span
                  style={{
                    padding: "4px 12px",
                    borderRadius: "999px",
                    fontSize: "0.72rem",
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

import { useEffect, useState } from "react";
import { supabase } from "../../../lib/supabaseClient";
import toast from "react-hot-toast";
import {
  FiCheckCircle,
  FiFileText,
  FiThermometer,
  FiXCircle,
  FiCalendar,
  FiClock,
  FiLock,
  FiMusic,
} from "react-icons/fi";

const STATUS_CONFIG = {
  hadir: {
    label: "Present",
    color: "#15803d",
    bg: "rgba(22,163,74,0.08)",
    Icon: FiCheckCircle,
  },
  izin: {
    label: "Excused",
    color: "#1e40af",
    bg: "rgba(59,130,246,0.08)",
    Icon: FiFileText,
  },
  sakit: {
    label: "Sick",
    color: "#92400e",
    bg: "rgba(234,179,8,0.08)",
    Icon: FiThermometer,
  },
  alpha: {
    label: "Absent",
    color: "#DC2626",
    bg: "rgba(220,38,38,0.08)",
    Icon: FiXCircle,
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
  return d ? d.charAt(0).toUpperCase() + d.slice(1) : "not set";
}

function scheduleTimeToDateToday(scheduleTime) {
  if (!scheduleTime) return null;
  const [h, m] = scheduleTime.split(":").map(Number);
  const d = new Date();
  d.setHours(h, m || 0, 0, 0);
  return d;
}

function getCheckInWindowOpen(scheduleTime) {
  const scheduled = scheduleTimeToDateToday(scheduleTime);
  if (!scheduled) return null;
  return new Date(scheduled.getTime() - 60 * 60 * 1000);
}

function getLatenessMinutes(checkInDate, scheduleTime) {
  if (!scheduleTime || !checkInDate) return 0;
  const [h, m] = scheduleTime.split(":").map(Number);
  const scheduled = new Date(checkInDate);
  scheduled.setHours(h, m || 0, 0, 0);
  const diffMs = checkInDate - scheduled;
  return diffMs > 0 ? Math.round(diffMs / 60000) : 0;
}

function fmtTime(d) {
  return d
    ? d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
    : "-";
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
        `Today isn't your lesson day. Your schedule: ${dayLabel(student.schedule_day)}.`,
      );
      return;
    }

    const windowOpen = getCheckInWindowOpen(student.schedule_time);
    if (windowOpen && new Date() < windowOpen) {
      toast.error(`Check-in isn't open yet. Opens at ${fmtTime(windowOpen)}.`);
      return;
    }

    const alreadyIn = records.find((r) => r.lesson_date === today);

    if (alreadyIn) {
      toast.error("You've already checked in with this teacher today!");
      return;
    }

    if (!selectedTeacherId) {
      toast.error("Please select a teacher before checking in.");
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
      toast.error("Check-in failed: " + error.message);
    } else {
      toast.success("Check-in successful! Enjoy your lesson.");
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

  const checkInWindowOpen = getCheckInWindowOpen(student.schedule_time);
  const isBeforeWindow = checkInWindowOpen ? now < checkInWindowOpen : false;

  const todayLateMinutes =
    todayRecord && todayRecord.checked_in_by === "student"
      ? getLatenessMinutes(
          new Date(todayRecord.created_at),
          student.schedule_time,
        )
      : 0;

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
    const label = d.toLocaleDateString("en-GB", {
      month: "long",
      year: "numeric",
    });
    return { val, label };
  });

  const selectedTeacher = teachers.find((t) => t.id === selectedTeacherId);

  return (
    <div className="space-y-6">
      {/* Teacher tabs */}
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

      {/* Check-in card - only shown when viewing the current month, not past history */}
      {isViewingCurrentMonth ? (
        <div
          style={{
            background: todayRecord
              ? todayLateMinutes > 0
                ? "linear-gradient(135deg, #92400e, #b45309)"
                : "linear-gradient(135deg, #14532d, #15803d)"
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
              {new Date().toLocaleDateString("en-GB", {
                weekday: "long",
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
              {selectedTeacher && ` · ${selectedTeacher.name}`}
            </p>

            {todayRecord ? (
              <>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "center",
                    marginBottom: "0.5rem",
                  }}
                >
                  {todayLateMinutes > 0 ? (
                    <FiClock style={{ fontSize: "2.5rem", color: "#FDE68A" }} />
                  ) : (
                    <FiCheckCircle
                      style={{ fontSize: "2.5rem", color: "#F8F6ED" }}
                    />
                  )}
                </div>
                <h2
                  style={{
                    margin: "0 0 0.5rem",
                    color: "#F8F6ED",
                    fontFamily: '"Rockdale FREE", serif',
                    fontSize: "1.5rem",
                  }}
                >
                  Checked in
                </h2>
                <p
                  style={{
                    margin: 0,
                    color: "rgba(248,246,237,0.6)",
                    fontSize: "0.85rem",
                  }}
                >
                  Checked in by:{" "}
                  {todayRecord.checked_in_by === "student" ? "You" : "Teacher"}
                  {" · "}
                  {fmtTime(new Date(todayRecord.created_at))}
                </p>
                {todayLateMinutes > 0 && (
                  <span
                    style={{
                      display: "inline-block",
                      marginTop: "0.75rem",
                      padding: "0.3rem 0.85rem",
                      borderRadius: 999,
                      fontSize: "0.75rem",
                      fontWeight: 700,
                      background: "rgba(255,255,255,0.15)",
                      color: "#FDE68A",
                    }}
                  >
                    {todayLateMinutes} minutes late
                  </span>
                )}
              </>
            ) : !isScheduledToday ? (
              <>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "center",
                    marginBottom: "0.5rem",
                  }}
                >
                  <FiCalendar
                    style={{ fontSize: "2.5rem", color: "#F8F6ED" }}
                  />
                </div>
                <h2
                  style={{
                    margin: "0 0 0.5rem",
                    color: "#F8F6ED",
                    fontFamily: '"Rockdale FREE", serif',
                    fontSize: "1.5rem",
                  }}
                >
                  Not your lesson day
                </h2>
                <p
                  style={{
                    margin: 0,
                    color: "rgba(248,246,237,0.6)",
                    fontSize: "0.85rem",
                  }}
                >
                  Your schedule: {dayLabel(student.schedule_day)}. Check-in is
                  only available on that day.
                </p>
              </>
            ) : isBeforeWindow ? (
              <>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "center",
                    marginBottom: "0.5rem",
                  }}
                >
                  <FiClock style={{ fontSize: "2.5rem", color: "#F8F6ED" }} />
                </div>
                <h2
                  style={{
                    margin: "0 0 0.5rem",
                    color: "#F8F6ED",
                    fontFamily: '"Rockdale FREE", serif',
                    fontSize: "1.5rem",
                  }}
                >
                  Check-in not open yet
                </h2>
                <p
                  style={{
                    margin: 0,
                    color: "rgba(248,246,237,0.6)",
                    fontSize: "0.85rem",
                  }}
                >
                  Opens at {fmtTime(checkInWindowOpen)} (1 hour before your
                  lesson at {student.schedule_time}).
                </p>
              </>
            ) : (
              <>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "center",
                    marginBottom: "0.5rem",
                  }}
                >
                  <FiMusic style={{ fontSize: "2.5rem", color: "#F8F6ED" }} />
                </div>
                <h2
                  style={{
                    margin: "0 0 0.5rem",
                    color: "#F8F6ED",
                    fontFamily: '"Rockdale FREE", serif',
                    fontSize: "1.5rem",
                  }}
                >
                  Not checked in yet
                </h2>
                <p
                  style={{
                    margin: "0 0 1.5rem",
                    color: "rgba(248,246,237,0.6)",
                    fontSize: "0.85rem",
                  }}
                >
                  Tap the button below when you arrive at the studio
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
                  {checkingIn ? "Checking in…" : "Check in now"}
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
            display: "flex",
            alignItems: "center",
            gap: "0.6rem",
          }}
        >
          <FiCalendar style={{ fontSize: "1rem", flexShrink: 0 }} />
          You're viewing past history. Check-in is only available for today -
          switch back to the current month to check in.
        </div>
      )}

      {/* This month's stats */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, 1fr)",
          gap: "0.75rem",
        }}
      >
        {Object.entries(stats).map(([key, val]) => {
          const StatIcon = STATUS_CONFIG[key].Icon;
          return (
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
                  marginBottom: "0.25rem",
                }}
              >
                <StatIcon
                  style={{
                    fontSize: "1.4rem",
                    color: STATUS_CONFIG[key].color,
                  }}
                />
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
          );
        })}
      </div>

      {/* Month filter */}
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
          Attendance history{" "}
          {selectedTeacher ? `· ${selectedTeacher.name}` : ""}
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

      {/* History list */}
      {loading ? (
        <div style={{ padding: "3rem", textAlign: "center", color: "#94A3B8" }}>
          Loading attendance…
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
          <div
            style={{
              display: "flex",
              justifyContent: "center",
              marginBottom: "0.5rem",
            }}
          >
            <FiCalendar style={{ fontSize: "1.8rem", color: "#CBD5E1" }} />
          </div>
          <p style={{ color: "#94A3B8", margin: 0 }}>
            No attendance records for this month yet.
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
            const RowIcon = cfg.Icon;
            const recLateMinutes =
              !rec.isVirtual &&
              rec.checked_in_by === "student" &&
              rec.status === "hadir"
                ? getLatenessMinutes(
                    new Date(rec.created_at),
                    student.schedule_time,
                  )
                : 0;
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
                  <RowIcon style={{ fontSize: "1.15rem", color: cfg.color }} />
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
                      ).toLocaleDateString("en-GB", {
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
                        display: "flex",
                        alignItems: "center",
                        gap: "0.3rem",
                      }}
                    >
                      {rec.isVirtual
                        ? "No check-in recorded"
                        : rec.checked_in_by === "teacher"
                          ? "Entered by teacher"
                          : "Self check-in"}
                      {!rec.isVirtual && locked && (
                        <>
                          <FiLock style={{ fontSize: "0.7rem" }} />
                          Locked
                        </>
                      )}
                      {!rec.isVirtual && !locked && " · Editable by teacher"}
                    </p>
                  </div>
                </div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "0.4rem",
                  }}
                >
                  {recLateMinutes > 0 && (
                    <span
                      style={{
                        padding: "4px 10px",
                        borderRadius: "999px",
                        fontSize: "0.68rem",
                        fontWeight: 700,
                        background: "rgba(217,119,6,0.1)",
                        color: "#b45309",
                      }}
                    >
                      {recLateMinutes}m late
                    </span>
                  )}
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
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

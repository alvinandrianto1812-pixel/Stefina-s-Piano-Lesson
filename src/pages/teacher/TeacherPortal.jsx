import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabaseClient";
import { useAuth } from "../../contexts/AuthProvider";
import Footer from "../../components/Footer";
import { FiHome, FiCalendar, FiBook, FiEdit3, FiMusic } from "react-icons/fi";

import TeacherDashboard from "./sections/TeacherDashboard";
import TeacherAttendance from "./sections/TeacherAttendance";
import TeacherMaterials from "./sections/TeacherMaterials";
import TeacherNotes from "./sections/TeacherNotes";
import TeacherLessonNotes from "./sections/TeacherLessonNotes";

const TABS = [
  { key: "dashboard", label: "Dashboard", Icon: FiHome },
  { key: "attendance", label: "Attendance", Icon: FiCalendar },
  { key: "materials", label: "Materials", Icon: FiBook },
  { key: "notes", label: "Teacher Notes", Icon: FiEdit3 },
  { key: "lesson-notes", label: "Lesson Notes", Icon: FiMusic },
];

export default function TeacherPortal() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState("dashboard");
  const [teacher, setTeacher] = useState(null);
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [navH, setNavH] = useState(64);

  useEffect(() => {
    const nav = document.querySelector("nav");
    if (!nav) return;
    setNavH(nav.getBoundingClientRect().height);
    const ro = new ResizeObserver((entries) => {
      for (const e of entries) setNavH(e.contentRect.height);
    });
    ro.observe(nav);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!user) return;

    async function fetchTeacherData() {
      try {
        const { data: teacherData, error: teacherErr } = await supabase
          .from("teachers")
          .select("*")
          .eq("user_id", user.id)
          .maybeSingle();

        if (teacherErr) throw teacherErr;
        if (!teacherData) {
          setLoading(false);
          return;
        }

        setTeacher(teacherData);

        const { data: stData, error: stDataErr } = await supabase
          .from("student_teachers")
          .select("student_id")
          .eq("teacher_id", teacherData.id)
          .eq("is_active", true);

        if (stDataErr) throw stDataErr;

        const studentIds = stData?.map((r) => r.student_id) ?? [];

        if (studentIds.length === 0) {
          setStudents([]);
          return;
        }

        const { data: studentData, error: studentErr } = await supabase
          .from("students")
          .select(
            "id, full_name, email, instrument, level, is_active, billing_date, monthly_fee, schedule_day, schedule_time",
          )
          .in("id", studentIds)
          .eq("is_active", true);

        if (studentErr) throw studentErr;

        setStudents(studentData ?? []);
      } catch (err) {
        console.error("fetchTeacherData error:", err);
      } finally {
        setLoading(false);
      }
    }

    fetchTeacherData();
  }, [user]);

  if (loading) {
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#F8F6ED",
        }}
      >
        <div style={{ textAlign: "center" }}>
          <FiMusic
            style={{ fontSize: "2rem", color: "#50553C", marginBottom: "1rem" }}
          />
          <p style={{ color: "#50553C", fontWeight: 600 }}>Loading portal…</p>
        </div>
      </div>
    );
  }

  if (!teacher) {
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: "#F8F6ED",
          gap: "1rem",
        }}
      >
        <FiMusic style={{ fontSize: "2.5rem", color: "#D1A799" }} />
        <h2 style={{ color: "#272925", margin: 0 }}>
          Teacher account not found
        </h2>
        <p style={{ color: "#64748B", textAlign: "center", maxWidth: "380px" }}>
          Your teacher profile hasn't been set up yet. Please contact the Guru
          Nada admin for help.
        </p>
      </div>
    );
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        background: "linear-gradient(180deg, #ECEAE0 0%, #F0EDE4 100%)",
        fontFamily: '"Creato Display", system-ui, sans-serif',
      }}
    >
      <style>{`
        .teacher-tabs::-webkit-scrollbar { display: none; }
        .teacher-tabs { -ms-overflow-style: none; scrollbar-width: none; }
        @keyframes teacherFadeUp {
          from { opacity:0; transform:translateY(10px); }
          to   { opacity:1; transform:translateY(0); }
        }
        .teacher-fade-up { animation: teacherFadeUp 0.35s ease forwards; }
        .ttab-btn { transition: all 0.2s ease; }
        .ttab-btn:hover:not(.ttab-active) {
          background: rgba(80,85,60,0.07) !important;
          color: #50553C !important;
        }
      `}</style>

      {/* Sub-header */}
      <div
        style={{
          position: "sticky",
          top: navH,
          zIndex: 40,
          background:
            "linear-gradient(105deg, #1a1c18 0%, #2d3126 45%, #414737 100%)",
          padding: "0 1.75rem",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          height: "46px",
          boxShadow: "0 4px 24px rgba(39,41,37,0.28)",
          borderBottom: "1px solid rgba(209,167,153,0.1)",
        }}
      >
        {/* left accent bar */}
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            bottom: 0,
            width: 3,
            background: "linear-gradient(180deg, #D1A799, rgba(209,167,153,0))",
            borderRadius: "0 2px 2px 0",
          }}
        />

        <div style={{ display: "flex", alignItems: "center", gap: "0.65rem" }}>
          <div
            style={{
              width: 28,
              height: 28,
              borderRadius: 8,
              background: "linear-gradient(135deg, #D1A799 0%, #b8897e 100%)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "0.9rem",
              flexShrink: 0,
            }}
          >
            <FiMusic style={{ color: "#272925", fontSize: "0.85rem" }} />
          </div>
          <div
            style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}
          >
            <span
              style={{
                fontSize: "0.55rem",
                fontWeight: 800,
                letterSpacing: "0.22em",
                textTransform: "uppercase",
                color: "rgba(209,167,153,0.6)",
              }}
            >
              Guru Nada
            </span>
            <span
              style={{ color: "rgba(248,246,237,0.15)", fontSize: "0.85rem" }}
            >
              |
            </span>
            <span
              style={{ fontSize: "0.84rem", fontWeight: 700, color: "#F8F6ED" }}
            >
              Teacher Portal
            </span>
          </div>
        </div>

        <span
          style={{
            fontSize: "0.67rem",
            color: "rgba(248,246,237,0.38)",
            letterSpacing: "0.04em",
          }}
        >
          Hi, {teacher.name}
        </span>
      </div>

      {/* Main content */}
      <div
        style={{
          maxWidth: 1360,
          margin: "0 auto",
          padding: "1.75rem 1.5rem 5rem",
          flex: 1,
          width: "100%",
          boxSizing: "border-box",
        }}
        className="teacher-fade-up"
      >
        {/* Tab switcher */}
        <div style={{ marginBottom: "1.5rem" }}>
          <div
            className="teacher-tabs"
            style={{
              display: "flex",
              width: "100%",
              background: "#fff",
              borderRadius: 14,
              padding: "0.28rem",
              gap: "0.15rem",
              boxShadow: "0 2px 10px rgba(39,41,37,0.07)",
              border: "1px solid rgba(39,41,37,0.07)",
              overflowX: "auto",
            }}
          >
            {TABS.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`ttab-btn${activeTab === tab.key ? " ttab-active" : ""}`}
                style={{
                  padding: "0.48rem 1rem",
                  fontSize: "0.78rem",
                  fontWeight: 700,
                  border: "none",
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  borderRadius: 10,
                  display: "flex",
                  alignItems: "center",
                  gap: "0.3rem",
                  fontFamily: "inherit",
                  background:
                    activeTab === tab.key
                      ? "linear-gradient(135deg, #272925, #50553C)"
                      : "transparent",
                  color: activeTab === tab.key ? "#F8F6ED" : "#94A3B8",
                  boxShadow:
                    activeTab === tab.key
                      ? "0 3px 10px rgba(39,41,37,0.22)"
                      : "none",
                }}
              >
                <tab.Icon style={{ fontSize: "0.9rem" }} />
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Tab content - every section receives teacher + students as props */}
        {activeTab === "dashboard" && (
          <TeacherDashboard teacher={teacher} students={students} />
        )}
        {activeTab === "attendance" && (
          <TeacherAttendance teacher={teacher} students={students} />
        )}
        {activeTab === "materials" && (
          <TeacherMaterials teacher={teacher} students={students} />
        )}
        {activeTab === "notes" && (
          <TeacherNotes teacher={teacher} students={students} />
        )}
        {activeTab === "lesson-notes" && (
          <TeacherLessonNotes teacher={teacher} students={students} />
        )}
      </div>

      <Footer />
    </div>
  );
}

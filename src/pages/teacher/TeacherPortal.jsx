// src/pages/teacher/TeacherPortal.jsx
import LoadError from "../../components/LoadError";
import { useEffect, useRef, useState } from "react";
import { supabase } from "../../lib/supabaseClient";
import { LuBookOpen, LuCalendarDays, LuGraduationCap, LuHouse, LuNotebookPen, LuStickyNote } from "react-icons/lu";
import { useAuth } from "../../contexts/AuthProvider";
import Footer from "../../components/Footer";

import TeacherDashboard from "./sections/TeacherDashboard";
import TeacherAttendance from "./sections/TeacherAttendance";
import TeacherMaterials from "./sections/TeacherMaterials";
import TeacherNotes from "./sections/TeacherNotes";
import TeacherLessonNotes from "./sections/TeacherLessonNotes";

const TABS = [
  { key: "dashboard", label: "Dashboard", icon: <LuHouse size={16} aria-hidden="true" /> },
  { key: "attendance", label: "Absensi", icon: <LuCalendarDays size={16} aria-hidden="true" /> },
  { key: "materials", label: "Materi", icon: <LuBookOpen size={16} aria-hidden="true" /> },
  { key: "notes", label: "Teacher Notes", icon: <LuStickyNote size={16} aria-hidden="true" /> },
  { key: "lesson-notes", label: "Lesson Notes", icon: <LuNotebookPen size={16} aria-hidden="true" /> },
];

export default function TeacherPortal() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState("dashboard");
  const [teacher, setTeacher] = useState(null);
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0); // bumped by Retry
  const [navH, setNavH] = useState(64);
  // User id whose data is on screen. A failed background refetch (a new `user`
  // object arrives whenever the tab regains focus) must not unmount the sections.
  const loadedRef = useRef(null);

  // Sync navbar height (sama persis dengan StudentPortal)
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

  // Fetch teacher profile + students dalam 1 useEffect
  useEffect(() => {
    if (!user) return;

    async function fetchTeacherData() {
      try {
        // 1. Ambil profil teacher berdasarkan auth.uid()
        const { data: teacherData, error: teacherErr } = await supabase
          .from("teachers")
          .select("*")
          .eq("user_id", user.id)
          .maybeSingle();

        if (teacherErr) throw teacherErr;
        if (!teacherData) {
          setLoadError(false);
          setLoading(false);
          return;
        }

        setTeacher(teacherData);

        // 2. Ambil student_id list dari junction table
        const { data: stData, error: stDataErr } = await supabase
          .from("student_teachers")
          .select("student_id")
          .eq("teacher_id", teacherData.id)
          .eq("is_active", true);

        if (stDataErr) throw stDataErr;

        const studentIds = stData?.map((r) => r.student_id) ?? [];

        if (studentIds.length === 0) {
          loadedRef.current = user.id;
          setLoadError(false);
          setStudents([]);
          return;
        }

        // 3. Fetch students by id list
        const { data: studentData, error: studentErr } = await supabase
          .from("students")
          .select(
            "id, full_name, email, instrument, level, is_active, billing_date, monthly_fee",
          )
          .in("id", studentIds)
          .eq("is_active", true);

        if (studentErr) throw studentErr;

        loadedRef.current = user.id;
        setLoadError(false);
        setStudents(studentData ?? []);
      } catch (err) {
        console.error("fetchTeacherData error:", err);
        if (loadedRef.current !== user.id) setLoadError(true);
      } finally {
        setLoading(false);
      }
    }

    fetchTeacherData();
  }, [user, attempt]);

  const retry = () => {
    setLoading(true);
    setAttempt((n) => n + 1);
  };

  if (loading) {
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
        <div style={{ textAlign: "center" }}>
          <p style={{ color: "#50553C", fontWeight: 600 }}>Memuat portal…</p>
        </div>
      </div>
    );
  }

  // A failed request is not the same as "not registered"
  if (loadError && !teacher) {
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
          message="Could not load your portal. Please try again."
          onRetry={retry}
        />
      </div>
    );
  }

  if (!teacher) {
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
        <h2 style={{ color: "#272925", margin: 0 }}>
          Akun Guru Tidak Ditemukan
        </h2>
        <p style={{ color: "var(--muted)", textAlign: "center", maxWidth: "380px" }}>
          Profil teacher kamu belum terdaftar di sistem. Hubungi admin Gurunada.
        </p>
      </div>
    );
  }

  return (
    <div
      className="portal-ui"
      style={{
        minHeight: "var(--vh-full)",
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
        {/* accent bar kiri */}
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
              color: "#272925",
              flexShrink: 0,
            }}
          >
            <LuGraduationCap size={16} aria-hidden="true" />
          </div>
          <div
            style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}
          >
            <span
              style={{
                fontSize: "var(--fs-2xs)",
                fontWeight: 800,
                letterSpacing: "0.22em",
                textTransform: "uppercase",
                color: "rgba(209,167,153,0.6)",
              }}
            >
              Gurunada
            </span>
            <span
              style={{ color: "rgba(248,246,237,0.15)", fontSize: "var(--fs-sm)" }}
            >
              |
            </span>
            <span
              style={{ fontSize: "var(--fs-sm)", fontWeight: 700, color: "#F8F6ED" }}
            >
              Teacher Portal
            </span>
          </div>
        </div>

        <span
          style={{
            fontSize: "var(--fs-2xs)",
            color: "rgba(248,246,237,0.38)",
            letterSpacing: "0.04em",
          }}
        >
          Halo, {teacher.name}
        </span>
      </div>

      {/* Main content */}
      <div
        style={{
          maxWidth: 1360,
          margin: "0 auto",
          padding: "1.75rem 1.5rem 5rem",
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
                  fontSize: "var(--fs-xs)",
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
                  color: activeTab === tab.key ? "#F8F6ED" : "var(--muted)",
                  boxShadow:
                    activeTab === tab.key
                      ? "0 3px 10px rgba(39,41,37,0.22)"
                      : "none",
                }}
              >
                <span>{tab.icon}</span> {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Tab content — semua section dapat teacher + students sebagai prop */}
        {loadError && (
          <LoadError
            message="Could not load your students. Please try again."
            onRetry={retry}
          />
        )}
        {!loadError && activeTab === "dashboard" && (
          <TeacherDashboard teacher={teacher} students={students} />
        )}
        {!loadError && activeTab === "attendance" && (
          <TeacherAttendance teacher={teacher} students={students} />
        )}
        {!loadError && activeTab === "materials" && (
          <TeacherMaterials teacher={teacher} students={students} />
        )}
        {!loadError && activeTab === "notes" && (
          <TeacherNotes teacher={teacher} students={students} />
        )}
        {!loadError && activeTab === "lesson-notes" && (
          <TeacherLessonNotes teacher={teacher} students={students} />
        )}
      </div>

      <Footer />
    </div>
  );
}

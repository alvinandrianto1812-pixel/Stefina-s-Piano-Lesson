// src/pages/student/StudentPortal.jsx
import LoadError from "../../components/LoadError";
import { useEffect, useRef, useState } from "react";
import { supabase } from "../../lib/supabaseClient";
import { LuBookOpen, LuCalendarDays, LuHouse, LuNotebookPen, LuReceipt, LuUser } from "react-icons/lu";
import { useAuth } from "../../contexts/AuthProvider";
import Footer from "../../components/Footer";

// ── Sub-sections ──
import StudentDashboard from "./sections/StudentDashboard";
import StudentAttendance from "./sections/StudentAttendance";
import StudentNotes from "./sections/StudentNotes";
import StudentMaterials from "./sections/StudentMaterials";
import StudentInvoices from "./sections/StudentInvoices";

const TABS = [
  { key: "dashboard", label: "Dashboard", icon: <LuHouse size={16} aria-hidden="true" /> },
  { key: "attendance", label: "Absensi", icon: <LuCalendarDays size={16} aria-hidden="true" /> },
  { key: "notes", label: "Notes", icon: <LuNotebookPen size={16} aria-hidden="true" /> },
  { key: "materials", label: "Materi", icon: <LuBookOpen size={16} aria-hidden="true" /> },
  { key: "invoices", label: "Invoice", icon: <LuReceipt size={16} aria-hidden="true" /> },
];

export default function StudentPortal() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState("dashboard");
  const [student, setStudent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0); // bumped by Retry
  const [navH, setNavH] = useState(64);
  // User id whose data is on screen: a failed background refetch keeps it.
  const loadedRef = useRef(null);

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

    const fetchStudent = async () => {
      const { data: studentData, error: studentError } = await supabase
        .from("students")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();

      if (studentError) console.error("fetch student error:", studentError);
      if (studentError && loadedRef.current === user.id) return;

      if (!studentData) {
        setLoadError(!!studentError);
        setStudent(null);
        setLoading(false);
        return;
      }

      const { data: stData, error: stErr } = await supabase
        .from("student_teachers")
        .select("teacher_id")
        .eq("student_id", studentData.id)
        .eq("is_active", true);

      if (stErr) console.error("fetch student_teachers error:", stErr);
      let teachersFailed = !!stErr;

      const teacherIds = stData?.map((r) => r.teacher_id) ?? [];

      let teachers = [];
      if (teacherIds.length > 0) {
        const { data: teacherData, error: tErr } = await supabase
          .from("teachers")
          .select("id, name, instrument, photo_url")
          .in("id", teacherIds);
        if (tErr) console.error("fetch teachers error:", tErr);
        if (tErr) teachersFailed = true;
        teachers = teacherData ?? [];
      }

      if (teachersFailed && loadedRef.current === user.id) return;
      setLoadError(teachersFailed);
      loadedRef.current = user.id;
      setStudent({
        ...studentData,
        teachers,
      });
      setLoading(false);
    };

    fetchStudent();
  }, [user, attempt]);

  const retry = () => {
    if (!student) setLoading(true); // the banner Retry keeps the open tab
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
  if (loadError && !student) {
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

  if (!student) {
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
        <h2 style={{ color: "#272925", margin: 0 }}>Akun Belum Terdaftar</h2>
        <p style={{ color: "var(--muted)", textAlign: "center", maxWidth: "380px" }}>
          Data student kamu belum terdaftar di sistem. Hubungi admin Gurunada
          untuk bantuan.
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
        .student-tabs::-webkit-scrollbar { display: none; }
        .student-tabs { -ms-overflow-style: none; scrollbar-width: none; }
        @keyframes studentFadeUp { from { opacity:0; transform:translateY(10px); } to { opacity:1; transform:translateY(0); } }
        .student-fade-up { animation: studentFadeUp 0.35s ease foward; }
        .stab-btn { transition: all 0.2s ease; }
        .stab-btn:hover:not(.stab-active) { background: rgba(80,85,60,0.07) !important; color: #50553C !important; }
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
            <LuUser size={16} aria-hidden="true" />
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
              Student Portal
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
          Halo, {student.full_name}
        </span>
      </div>

      {/* Main content */}
      <div
        style={{
          maxWidth: 1360,
          margin: "0 auto",
          padding: "1.75rem 1.5rem 5rem",
        }}
        className="student-fade-up"
      >
        {/* Tab switcher */}
        <div style={{ marginBottom: "1.5rem" }}>
          <div
            className="student-tabs"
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
                className={`stab-btn${activeTab === tab.key ? " stab-active" : ""}`}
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

        {/* Tab content */}
        {loadError && (
          <LoadError
            compact
            message="Could not load your teachers. Please try again."
            onRetry={retry}
          />
        )}
        {activeTab === "dashboard" && <StudentDashboard student={student} />}
        {activeTab === "attendance" && <StudentAttendance student={student} />}
        {activeTab === "notes" && <StudentNotes student={student} />}
        {activeTab === "materials" && <StudentMaterials student={student} />}
        {activeTab === "invoices" && <StudentInvoices student={student} />}
      </div>

      <Footer />
    </div>
  );
}

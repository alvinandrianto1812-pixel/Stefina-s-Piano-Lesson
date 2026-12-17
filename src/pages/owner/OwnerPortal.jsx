import { useEffect, useState } from "react";
import { LuClipboardList, LuKeyRound, LuNotebookPen, LuWallet } from "react-icons/lu";
import OwnerFinance from "./sections/OwnerFinance";
import OwnerLessonNotes from "./sections/OwnerLessonNotes";
// Same component as the admin "Registrations" tab; access is enforced by RLS
// (event_registrations + proof buckets allow admin and owner).
import AdminEventRegistrations from "../admin/sections/AdminEventRegistrations";

const TABS = [
  { key: "finance", label: "Finance", icon: <LuWallet size={16} aria-hidden="true" /> },
  { key: "lessonnotes", label: "Lesson Notes", icon: <LuNotebookPen size={16} aria-hidden="true" /> },
  { key: "registrations", label: "Registrations", icon: <LuClipboardList size={16} aria-hidden="true" /> },
];

export default function OwnerPortal() {
  const [activeTab, setActiveTab] = useState("finance");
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
        .owner-tabs::-webkit-scrollbar { display: none; }
        .owner-tabs { -ms-overflow-style: none; scrollbar-width: none; }
        @keyframes ownerFadeUp { from { opacity:0; transform:translateY(10px); } to { opacity:1; transform:translateY(0); } }
        .owner-fade-up { animation: ownerFadeUp 0.35s ease both; }
        .otab-btn { transition: all 0.2s ease; }
        .otab-btn:hover:not(.otab-active) { background: rgba(80,85,60,0.07) !important; color: #50553C !important; }
      `}</style>

      {/* Sub-header */}
      <div
        style={{
          position: "sticky",
          top: navH,
          zIndex: 40,
          background: "linear-gradient(105deg, #1a1c18 0%, #2d3126 45%, #414737 100%)",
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
            left: 0, top: 0, bottom: 0, width: 3,
            background: "linear-gradient(180deg, #D1A799, rgba(209,167,153,0))",
            borderRadius: "0 2px 2px 0",
          }}
        />
        <div style={{ display: "flex", alignItems: "center", gap: "0.65rem" }}>
          <div
            style={{
              width: 28, height: 28, borderRadius: 8,
              background: "linear-gradient(135deg, #D1A799 0%, #b8897e 100%)",
              display: "flex", alignItems: "center", justifyContent: "center",
              color: "#272925", flexShrink: 0,
            }}
          >
            <LuKeyRound size={16} aria-hidden="true" />
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
            <span
              style={{
                fontSize: "var(--fs-2xs)", fontWeight: 800, letterSpacing: "0.22em",
                textTransform: "uppercase", color: "rgba(209,167,153,0.6)",
              }}
            >
              Gurunada
            </span>
            <span style={{ color: "rgba(248,246,237,0.15)", fontSize: "var(--fs-sm)" }}>|</span>
            <span style={{ fontSize: "var(--fs-sm)", fontWeight: 700, color: "#F8F6ED" }}>
              Owner Dashboard
            </span>
          </div>
        </div>
        <span style={{ fontSize: "var(--fs-2xs)", color: "rgba(248,246,237,0.38)", letterSpacing: "0.04em" }}>
          {new Date().toLocaleDateString("id-ID", {
            weekday: "long", day: "numeric", month: "long", year: "numeric",
          })}
        </span>
      </div>

      {/* Main content */}
      <div
        style={{ maxWidth: 1360, margin: "0 auto", padding: "1.75rem 1.5rem 5rem" }}
        className="owner-fade-up"
      >
        {/* Page title */}
        <div style={{ marginBottom: "1.5rem" }}>
          <h1 style={{ margin: 0, fontSize: "1.4rem", fontWeight: 800, color: "#272925" }}>
            Owner Dashboard
          </h1>
          <p style={{ margin: "0.25rem 0 0", fontSize: "var(--fs-sm)", color: "var(--muted)" }}>
            Laporan keuangan & aktivitas pengajaran
          </p>
        </div>

        {/* Tab switcher */}
        <div style={{ marginBottom: "1.5rem" }}>
          <div
            className="owner-tabs"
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
                className={`otab-btn${activeTab === tab.key ? " otab-active" : ""}`}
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
        {activeTab === "finance" && <OwnerFinance />}
        {activeTab === "lessonnotes" && <OwnerLessonNotes />}
        {activeTab === "registrations" && <AdminEventRegistrations />}
      </div>
    </div>
  );
}

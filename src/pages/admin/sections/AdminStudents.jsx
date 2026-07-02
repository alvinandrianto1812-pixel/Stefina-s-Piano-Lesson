// src/pages/admin/sections/AdminStudents.jsx
// Fase 7 — Admin: (1) Approval calon murid, (2) List murid aktif + assign teacher
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../../../lib/supabaseClient";
import toast from "react-hot-toast";

// ─────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────
const fmtTgl = (d) =>
  d ? new Date(d).toLocaleDateString("id-ID", { dateStyle: "medium" }) : "-";

const STATUS_Q = {
  pending: { bg: "rgba(234,179,8,0.1)", color: "#92400e", label: "⏳ Pending" },
  approved: {
    bg: "rgba(22,163,74,0.08)",
    color: "#15803d",
    label: "✅ Approved",
  },
  rejected: {
    bg: "rgba(220,38,38,0.08)",
    color: "#b91c1c",
    label: "❌ Rejected",
  },
};

// Mapping questionnaire → students (field yang bisa dipetakan langsung)
function mapQuestionnaireToStudent(q) {
  // parent: prioritas father, fallback mother
  const parentName =
    [q.father_name, q.mother_name].filter(Boolean).join(" & ") || null;
  const parentPhone = q.father_phone || q.mother_phone || null;

  return {
    user_id: q.user_id,
    full_name: q.student_full_name || null,
    email: q.student_email || null,
    phone: q.student_phone || null,
    instrument: q.instrument || null,
    parent_name: parentName,
    parent_phone: parentPhone,
    monthly_fee: q.amount || null,
    // level & billing_date → null (diisi manual nanti)
    level: null,
    billing_date: null,
  };
}

// ─────────────────────────────────────────────────────────────
// Component
// ─────────────────────────────────────────────────────────────
export default function AdminStudents() {
  const [activeTab, setActiveTab] = useState("calon"); // "calon" | "aktif"

  // --- Calon murid (questionnaire) ---
  const [questionnaires, setQuestionnaires] = useState([]);
  const [qLoading, setQLoading] = useState(false);
  const [filterQStatus, setFilterQStatus] = useState("pending");
  const [detailModal, setDetailModal] = useState(null); // questionnaire row
  const [approveBusy, setApproveBusy] = useState(false);

  // --- Murid aktif (students) ---
  const [students, setStudents] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [sLoading, setSLoading] = useState(false);
  const [assignModal, setAssignModal] = useState(null); // student row
  const [assignTeacherId, setAssignTeacherId] = useState("");
  const [assignBusy, setAssignBusy] = useState(false);
  const [studentTeachers, setStudentTeachers] = useState([]); // semua koneksi aktif

  // ── fetch on mount ────────────────────────────────────────
  useEffect(() => {
    fetchTeachers();
  }, []);
  useEffect(() => {
    if (activeTab === "calon") fetchQuestionnaires();
  }, [activeTab, filterQStatus]);
  useEffect(() => {
    if (activeTab === "aktif") fetchStudents();
  }, [activeTab]);

  // ── Fetch questionnaires ──────────────────────────────────
  async function fetchQuestionnaires() {
    setQLoading(true);
    const { data, error } = await supabase
      .from("questionnaire")
      .select("*")
      .eq("status", filterQStatus)
      .order("created_at", { ascending: false });
    if (error) {
      toast.error("Gagal fetch questionnaire: " + error.message);
    }
    setQuestionnaires(data || []);
    setQLoading(false);
  }

  // ── Fetch students + koneksi teacher aktif ────────────────
  async function fetchStudents() {
    setSLoading(true);
    const [{ data: sData, error: sErr }, { data: stData, error: stErr }] =
      await Promise.all([
        supabase.from("students").select("*").order("full_name"),
        supabase
          .from("student_teachers")
          .select("student_id, teacher_id, teachers(id, name)")
          .eq("is_active", true),
      ]);
    if (sErr) toast.error("Gagal fetch students: " + sErr.message);
    if (stErr) toast.error("Gagal fetch student_teachers: " + stErr.message);
    setStudents(sData || []);
    setStudentTeachers(stData || []);
    setSLoading(false);
  }

  async function fetchTeachers() {
    const { data } = await supabase
      .from("teachers")
      .select("id, name")
      .order("sort_order");
    setTeachers(data || []);
  }

  // ── Grouped teachers per student (untuk display di tabel) ─
  const teachersByStudent = useMemo(() => {
    const map = new Map();
    studentTeachers.forEach((st) => {
      const arr = map.get(st.student_id) || [];
      arr.push(st.teachers);
      map.set(st.student_id, arr);
    });
    return map;
  }, [studentTeachers]);

  // ── Approve questionnaire → jadikan murid ────────────────
  async function handleApprove(q) {
    if (
      !window.confirm(`Jadikan "${q.student_full_name}" sebagai murid resmi?`)
    )
      return;
    setApproveBusy(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      // Cek apakah user_id sudah ada di students
      const { data: existing } = await supabase
        .from("students")
        .select("id")
        .eq("user_id", q.user_id)
        .maybeSingle();

      if (!existing) {
        // Belum ada — insert baru
        const { error: insertErr } = await supabase
          .from("students")
          .insert([mapQuestionnaireToStudent(q)]);
        if (insertErr)
          throw new Error("Insert students gagal: " + insertErr.message);
      }
      // Kalau sudah ada → skip insert, lanjut update role & questionnaire

      // Update role jadi student
      const { error: roleErr } = await supabase
        .from("users")
        .update({ role: "student" })
        .eq("id", q.user_id);
      if (roleErr) throw new Error("Update role gagal: " + roleErr.message);

      // Update questionnaire status
      const { error: qErr } = await supabase
        .from("questionnaire")
        .update({
          status: "approved",
          reviewed_at: new Date().toISOString(),
          reviewed_by: user.id,
        })
        .eq("id", q.id);
      if (qErr) throw new Error("Update questionnaire gagal: " + qErr.message);

      toast.success(
        existing
          ? `${q.student_full_name} sudah terdaftar sebelumnya — status questionnaire diperbarui. ✅`
          : `${q.student_full_name} berhasil dijadikan murid! 🎉`,
      );
      setDetailModal(null);
      await fetchQuestionnaires();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setApproveBusy(false);
    }
  }

  // ── Reject questionnaire ──────────────────────────────────
  async function handleReject(q) {
    if (!window.confirm(`Tolak pendaftaran "${q.student_full_name}"?`)) return;
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const { error } = await supabase
        .from("questionnaire")
        .update({
          status: "rejected",
          reviewed_at: new Date().toISOString(),
          reviewed_by: user.id,
        })
        .eq("id", q.id);
      if (error) throw error;
      toast.success("Pendaftaran ditolak.");
      setDetailModal(null);
      await fetchQuestionnaires();
    } catch (err) {
      toast.error("Gagal reject: " + err.message);
    }
  }

  // ── Assign teacher ke student ─────────────────────────────
  async function handleAssign() {
    if (!assignTeacherId) {
      toast.error("Pilih teacher dulu.");
      return;
    }
    if (!assignModal) return;

    // Cek apakah koneksi ini udah ada (avoid duplicate)
    const alreadyLinked = studentTeachers.some(
      (st) =>
        st.student_id === assignModal.id && st.teacher_id === assignTeacherId,
    );
    if (alreadyLinked) {
      toast.error("Teacher ini sudah di-assign ke murid ini.");
      return;
    }

    setAssignBusy(true);
    try {
      const { error } = await supabase.from("student_teachers").insert([
        {
          student_id: assignModal.id,
          teacher_id: assignTeacherId,
          is_active: true,
        },
      ]);
      if (error) throw error;
      toast.success("Teacher berhasil di-assign! ✅");
      setAssignModal(null);
      setAssignTeacherId("");
      await fetchStudents();
    } catch (err) {
      toast.error("Gagal assign: " + err.message);
    } finally {
      setAssignBusy(false);
    }
  }

  // ── Unassign teacher dari student ────────────────────────
  async function handleUnassign(studentId, teacherId, teacherName) {
    if (!window.confirm(`Lepas ${teacherName} dari murid ini?`)) return;
    try {
      const { error } = await supabase
        .from("student_teachers")
        .update({ is_active: false })
        .eq("student_id", studentId)
        .eq("teacher_id", teacherId);
      if (error) throw error;
      toast.success(`${teacherName} berhasil di-unassign.`);
      await fetchStudents();
    } catch (err) {
      toast.error("Gagal unassign: " + err.message);
    }
  }

  // ── Shared styles ─────────────────────────────────────────
  const pillBtn = (active) => ({
    padding: "0.48rem 1.1rem",
    fontSize: "0.78rem",
    fontWeight: 700,
    border: "none",
    cursor: "pointer",
    borderRadius: 10,
    fontFamily: "inherit",
    background: active
      ? "linear-gradient(135deg, #272925, #50553C)"
      : "transparent",
    color: active ? "#F8F6ED" : "#94A3B8",
    boxShadow: active ? "0 3px 10px rgba(39,41,37,0.22)" : "none",
    transition: "all 0.2s ease",
  });

  // ─────────────────────────────────────────────────────────
  return (
    <section
      style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}
    >
      {/* Tab switcher: Calon Murid vs Murid Aktif */}
      <div
        style={{
          display: "flex",
          background: "#fff",
          borderRadius: 14,
          padding: "0.28rem",
          gap: "0.15rem",
          boxShadow: "0 2px 10px rgba(39,41,37,0.07)",
          border: "1px solid rgba(39,41,37,0.07)",
          width: "fit-content",
        }}
      >
        {[
          { key: "calon", label: "🧑‍🎓 Calon Murid" },
          { key: "aktif", label: "✅ Murid Aktif" },
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => setActiveTab(t.key)}
            style={pillBtn(activeTab === t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ════════════════════════════════════════════════════ */}
      {/* TAB: CALON MURID                                    */}
      {/* ════════════════════════════════════════════════════ */}
      {activeTab === "calon" && (
        <>
          {/* Filter status */}
          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
            {["pending", "approved", "rejected"].map((s) => (
              <button
                key={s}
                onClick={() => setFilterQStatus(s)}
                style={{
                  padding: "0.35rem 0.9rem",
                  borderRadius: 999,
                  fontSize: "0.75rem",
                  fontWeight: 700,
                  border: "none",
                  cursor: "pointer",
                  fontFamily: "inherit",
                  background: filterQStatus === s ? "#272925" : "#F1F5F9",
                  color: filterQStatus === s ? "#F8F6ED" : "#64748B",
                }}
              >
                {STATUS_Q[s].label}
              </button>
            ))}
            <button
              onClick={fetchQuestionnaires}
              style={{
                marginLeft: "auto",
                padding: "0.35rem 0.9rem",
                borderRadius: 999,
                fontSize: "0.75rem",
                fontWeight: 600,
                border: "1px solid rgba(39,41,37,0.15)",
                background: "rgba(39,41,37,0.04)",
                cursor: "pointer",
                fontFamily: "inherit",
                color: "#475569",
              }}
            >
              Refresh
            </button>
          </div>

          {/* Tabel questionnaire */}
          <div
            style={{
              overflowX: "auto",
              borderRadius: 14,
              border: "1px solid rgba(39,41,37,0.1)",
              background: "#fff",
              boxShadow: "0 1px 4px rgba(39,41,37,0.06)",
            }}
          >
            {qLoading ? (
              <p
                style={{
                  padding: "3rem",
                  textAlign: "center",
                  color: "#94A3B8",
                }}
              >
                Memuat…
              </p>
            ) : questionnaires.length === 0 ? (
              <div
                style={{
                  padding: "3rem",
                  textAlign: "center",
                  color: "#94A3B8",
                }}
              >
                <div style={{ fontSize: "2.5rem", marginBottom: "0.75rem" }}>
                  🧑‍🎓
                </div>
                <p style={{ margin: 0, fontSize: "0.85rem" }}>
                  Tidak ada calon murid dengan status "{filterQStatus}".
                </p>
              </div>
            ) : (
              <table
                style={{
                  width: "100%",
                  fontSize: "0.82rem",
                  borderCollapse: "collapse",
                  minWidth: 620,
                }}
              >
                <thead>
                  <tr
                    style={{
                      background: "rgba(80,85,60,0.05)",
                      borderBottom: "1px solid rgba(39,41,37,0.1)",
                    }}
                  >
                    {[
                      "Tanggal Daftar",
                      "Nama Murid",
                      "Instrumen",
                      "Orang Tua",
                      "Status",
                      "Aksi",
                    ].map((h) => (
                      <th
                        key={h}
                        style={{
                          padding: "0.75rem 0.9rem",
                          fontWeight: 700,
                          color: "#50553C",
                          textAlign: h === "Aksi" ? "center" : "left",
                          fontSize: "0.72rem",
                          letterSpacing: "0.04em",
                          textTransform: "uppercase",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {questionnaires.map((q) => {
                    const sq = STATUS_Q[q.status] || STATUS_Q.pending;
                    const parentName =
                      [q.father_name, q.mother_name]
                        .filter(Boolean)
                        .join(" & ") || "-";
                    return (
                      <tr
                        key={q.id}
                        style={{
                          borderBottom: "1px solid rgba(39,41,37,0.07)",
                        }}
                      >
                        <td
                          style={{
                            padding: "0.7rem 0.9rem",
                            color: "#64748B",
                            fontSize: "0.78rem",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {fmtTgl(q.created_at)}
                        </td>
                        <td
                          style={{
                            padding: "0.7rem 0.9rem",
                            fontWeight: 600,
                            color: "#272925",
                          }}
                        >
                          {q.student_full_name || "-"}
                          {q.student_email && (
                            <div
                              style={{
                                fontSize: "0.72rem",
                                color: "#94A3B8",
                                marginTop: 2,
                              }}
                            >
                              {q.student_email}
                            </div>
                          )}
                        </td>
                        <td
                          style={{
                            padding: "0.7rem 0.9rem",
                            color: "#50553C",
                            fontWeight: 600,
                          }}
                        >
                          {q.instrument || "-"}
                        </td>
                        <td
                          style={{ padding: "0.7rem 0.9rem", color: "#475569" }}
                        >
                          {parentName}
                        </td>
                        <td style={{ padding: "0.7rem 0.9rem" }}>
                          <span
                            style={{
                              display: "inline-block",
                              padding: "0.2rem 0.65rem",
                              borderRadius: 999,
                              fontSize: "0.72rem",
                              fontWeight: 700,
                              background: sq.bg,
                              color: sq.color,
                            }}
                          >
                            {sq.label}
                          </span>
                        </td>
                        <td
                          style={{
                            padding: "0.7rem 0.9rem",
                            textAlign: "center",
                          }}
                        >
                          <button
                            onClick={() => setDetailModal(q)}
                            style={{
                              padding: "0.3rem 0.75rem",
                              borderRadius: 7,
                              fontSize: "0.75rem",
                              fontWeight: 700,
                              border: "none",
                              cursor: "pointer",
                              background: "rgba(59,130,246,0.08)",
                              color: "#1d4ed8",
                              fontFamily: "inherit",
                            }}
                          >
                            Detail
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}

      {/* ════════════════════════════════════════════════════ */}
      {/* TAB: MURID AKTIF                                    */}
      {/* ════════════════════════════════════════════════════ */}
      {activeTab === "aktif" && (
        <>
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button
              onClick={fetchStudents}
              style={{
                padding: "0.35rem 0.9rem",
                borderRadius: 999,
                fontSize: "0.75rem",
                fontWeight: 600,
                border: "1px solid rgba(39,41,37,0.15)",
                background: "rgba(39,41,37,0.04)",
                cursor: "pointer",
                fontFamily: "inherit",
                color: "#475569",
              }}
            >
              Refresh
            </button>
          </div>

          <div
            style={{
              overflowX: "auto",
              borderRadius: 14,
              border: "1px solid rgba(39,41,37,0.1)",
              background: "#fff",
              boxShadow: "0 1px 4px rgba(39,41,37,0.06)",
            }}
          >
            {sLoading ? (
              <p
                style={{
                  padding: "3rem",
                  textAlign: "center",
                  color: "#94A3B8",
                }}
              >
                Memuat…
              </p>
            ) : students.length === 0 ? (
              <div
                style={{
                  padding: "3rem",
                  textAlign: "center",
                  color: "#94A3B8",
                }}
              >
                <div style={{ fontSize: "2.5rem", marginBottom: "0.75rem" }}>
                  🎹
                </div>
                <p style={{ margin: 0, fontSize: "0.85rem" }}>
                  Belum ada murid aktif.
                </p>
              </div>
            ) : (
              <table
                style={{
                  width: "100%",
                  fontSize: "0.82rem",
                  borderCollapse: "collapse",
                  minWidth: 680,
                }}
              >
                <thead>
                  <tr
                    style={{
                      background: "rgba(80,85,60,0.05)",
                      borderBottom: "1px solid rgba(39,41,37,0.1)",
                    }}
                  >
                    {[
                      "Nama",
                      "Instrumen",
                      "Level",
                      "Teacher(s)",
                      "Biaya/Bulan",
                      "Aksi",
                    ].map((h) => (
                      <th
                        key={h}
                        style={{
                          padding: "0.75rem 0.9rem",
                          fontWeight: 700,
                          color: "#50553C",
                          textAlign: h === "Aksi" ? "center" : "left",
                          fontSize: "0.72rem",
                          letterSpacing: "0.04em",
                          textTransform: "uppercase",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {students.map((s) => {
                    const linkedTeachers = teachersByStudent.get(s.id) || [];
                    return (
                      <tr
                        key={s.id}
                        style={{
                          borderBottom: "1px solid rgba(39,41,37,0.07)",
                        }}
                      >
                        <td
                          style={{
                            padding: "0.7rem 0.9rem",
                            fontWeight: 600,
                            color: "#272925",
                          }}
                        >
                          {s.full_name || "-"}
                          {s.email && (
                            <div
                              style={{
                                fontSize: "0.72rem",
                                color: "#94A3B8",
                                marginTop: 2,
                              }}
                            >
                              {s.email}
                            </div>
                          )}
                        </td>
                        <td
                          style={{
                            padding: "0.7rem 0.9rem",
                            color: "#50553C",
                            fontWeight: 600,
                          }}
                        >
                          {s.instrument || "-"}
                        </td>
                        <td
                          style={{ padding: "0.7rem 0.9rem", color: "#475569" }}
                        >
                          {s.level || (
                            <span style={{ color: "#CBD5E1" }}>—</span>
                          )}
                        </td>
                        <td style={{ padding: "0.7rem 0.9rem" }}>
                          {linkedTeachers.length === 0 ? (
                            <span
                              style={{
                                color: "#f59e0b",
                                fontSize: "0.75rem",
                                fontWeight: 600,
                              }}
                            >
                              ⚠ Belum ada teacher
                            </span>
                          ) : (
                            <div
                              style={{
                                display: "flex",
                                flexWrap: "wrap",
                                gap: "0.3rem",
                              }}
                            >
                              {linkedTeachers.map((t) => (
                                <span
                                  key={t.id}
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "0.25rem",
                                    padding: "0.2rem 0.55rem",
                                    borderRadius: 999,
                                    fontSize: "0.72rem",
                                    fontWeight: 600,
                                    background: "rgba(80,85,60,0.08)",
                                    color: "#50553C",
                                  }}
                                >
                                  {t.name}
                                  <button
                                    onClick={() =>
                                      handleUnassign(s.id, t.id, t.name)
                                    }
                                    title={`Lepas ${t.name}`}
                                    style={{
                                      background: "none",
                                      border: "none",
                                      cursor: "pointer",
                                      padding: 0,
                                      color: "#94A3B8",
                                      fontSize: "0.7rem",
                                      lineHeight: 1,
                                    }}
                                  >
                                    ✕
                                  </button>
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td
                          style={{
                            padding: "0.7rem 0.9rem",
                            color: "#272925",
                            fontWeight: 600,
                            whiteSpace: "nowrap",
                          }}
                        >
                          {s.monthly_fee ? (
                            "Rp " +
                            Number(s.monthly_fee).toLocaleString("id-ID")
                          ) : (
                            <span style={{ color: "#CBD5E1" }}>—</span>
                          )}
                        </td>
                        <td
                          style={{
                            padding: "0.7rem 0.9rem",
                            textAlign: "center",
                          }}
                        >
                          <button
                            onClick={() => {
                              setAssignModal(s);
                              setAssignTeacherId("");
                            }}
                            style={{
                              padding: "0.3rem 0.75rem",
                              borderRadius: 7,
                              fontSize: "0.75rem",
                              fontWeight: 700,
                              border: "none",
                              cursor: "pointer",
                              background: "rgba(80,85,60,0.08)",
                              color: "#272925",
                              fontFamily: "inherit",
                            }}
                          >
                            + Assign Teacher
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}

      {/* ════════════════════════════════════════════════════ */}
      {/* MODAL: Detail Questionnaire + Approve/Reject        */}
      {/* ════════════════════════════════════════════════════ */}
      {detailModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 50,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "rgba(0,0,0,0.5)",
            padding: "1rem",
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setDetailModal(null);
          }}
        >
          <div
            style={{
              background: "#fff",
              borderRadius: 20,
              boxShadow: "0 20px 60px rgba(0,0,0,0.2)",
              width: "100%",
              maxWidth: 560,
              maxHeight: "90vh",
              overflowY: "auto",
            }}
          >
            {/* Header */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "1.25rem 1.5rem",
                borderBottom: "1px solid rgba(39,41,37,0.1)",
              }}
            >
              <h3
                style={{
                  margin: 0,
                  fontSize: "1rem",
                  fontWeight: 700,
                  color: "#272925",
                }}
              >
                Detail Pendaftaran
              </h3>
              <button
                onClick={() => setDetailModal(null)}
                style={{
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  fontSize: "1.2rem",
                  color: "#94A3B8",
                }}
              >
                ✕
              </button>
            </div>

            {/* Body */}
            <div
              style={{
                padding: "1.5rem",
                display: "flex",
                flexDirection: "column",
                gap: "1rem",
              }}
            >
              {/* Status badge */}
              <div>
                {(() => {
                  const sq = STATUS_Q[detailModal.status] || STATUS_Q.pending;
                  return (
                    <span
                      style={{
                        padding: "0.3rem 0.85rem",
                        borderRadius: 999,
                        fontSize: "0.75rem",
                        fontWeight: 700,
                        background: sq.bg,
                        color: sq.color,
                      }}
                    >
                      {sq.label}
                    </span>
                  );
                })()}
              </div>

              {/* Data sections */}
              {[
                {
                  label: "Data Murid",
                  rows: [
                    ["Nama Lengkap", detailModal.student_full_name],
                    ["Email", detailModal.student_email],
                    ["No. HP", detailModal.student_phone],
                    ["Tanggal Lahir", fmtTgl(detailModal.student_dob)],
                    ["Instrumen", detailModal.instrument],
                    [
                      "Biaya/Bulan",
                      detailModal.amount
                        ? "Rp " +
                          Number(detailModal.amount).toLocaleString("id-ID")
                        : null,
                    ],
                  ],
                },
                {
                  label: "Preferensi Belajar",
                  rows: [
                    ["Hari", detailModal.preferred_day],
                    ["Waktu", detailModal.preferred_time],
                    ["Ujian", detailModal.exam_interest ? "Ya" : "Tidak"],
                    ["Pengalaman", detailModal.experience_level],
                  ],
                },
                {
                  label: "Data Orang Tua",
                  rows: [
                    ["Nama Ayah", detailModal.father_name],
                    ["HP Ayah", detailModal.father_phone],
                    ["Nama Ibu", detailModal.mother_name],
                    ["HP Ibu", detailModal.mother_phone],
                  ],
                },
              ].map((section) => (
                <div key={section.label}>
                  <p
                    style={{
                      margin: "0 0 0.5rem",
                      fontSize: "0.72rem",
                      fontWeight: 800,
                      color: "#94A3B8",
                      textTransform: "uppercase",
                      letterSpacing: "0.08em",
                    }}
                  >
                    {section.label}
                  </p>
                  <div
                    style={{
                      background: "#F8F9FA",
                      borderRadius: 12,
                      overflow: "hidden",
                    }}
                  >
                    {section.rows
                      .filter(([, v]) => v != null && v !== "")
                      .map(([label, val], i) => (
                        <div
                          key={label}
                          style={{
                            display: "flex",
                            gap: "1rem",
                            padding: "0.55rem 0.9rem",
                            borderTop:
                              i === 0
                                ? "none"
                                : "1px solid rgba(39,41,37,0.06)",
                          }}
                        >
                          <span
                            style={{
                              fontSize: "0.78rem",
                              color: "#94A3B8",
                              minWidth: 130,
                            }}
                          >
                            {label}
                          </span>
                          <span
                            style={{
                              fontSize: "0.78rem",
                              color: "#272925",
                              fontWeight: 500,
                            }}
                          >
                            {val || "—"}
                          </span>
                        </div>
                      ))}
                  </div>
                </div>
              ))}

              {detailModal.reviewed_at && (
                <p style={{ margin: 0, fontSize: "0.72rem", color: "#94A3B8" }}>
                  Reviewed {fmtTgl(detailModal.reviewed_at)}
                </p>
              )}
            </div>

            {/* Footer actions — hanya tampil kalau masih pending */}
            {detailModal.status === "pending" && (
              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  gap: "0.75rem",
                  padding: "1rem 1.5rem",
                  borderTop: "1px solid rgba(39,41,37,0.1)",
                }}
              >
                <button
                  onClick={() => handleReject(detailModal)}
                  disabled={approveBusy}
                  style={{
                    padding: "0.55rem 1.25rem",
                    borderRadius: 999,
                    fontSize: "0.82rem",
                    fontWeight: 700,
                    border: "1px solid rgba(220,38,38,0.25)",
                    background: "rgba(220,38,38,0.06)",
                    color: "#b91c1c",
                    cursor: approveBusy ? "not-allowed" : "pointer",
                    fontFamily: "inherit",
                    opacity: approveBusy ? 0.6 : 1,
                  }}
                >
                  ✕ Tolak
                </button>
                <button
                  onClick={() => handleApprove(detailModal)}
                  disabled={approveBusy}
                  style={{
                    padding: "0.55rem 1.25rem",
                    borderRadius: 999,
                    fontSize: "0.82rem",
                    fontWeight: 700,
                    border: "none",
                    background: approveBusy
                      ? "#94A3B8"
                      : "linear-gradient(135deg, #272925, #50553C)",
                    color: "#F8F6ED",
                    cursor: approveBusy ? "not-allowed" : "pointer",
                    fontFamily: "inherit",
                  }}
                >
                  {approveBusy ? "Memproses…" : "✅ Jadikan Murid"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ════════════════════════════════════════════════════ */}
      {/* MODAL: Assign Teacher                               */}
      {/* ════════════════════════════════════════════════════ */}
      {assignModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 50,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "rgba(0,0,0,0.5)",
            padding: "1rem",
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setAssignModal(null);
              setAssignTeacherId("");
            }
          }}
        >
          <div
            style={{
              background: "#fff",
              borderRadius: 20,
              boxShadow: "0 20px 60px rgba(0,0,0,0.2)",
              width: "100%",
              maxWidth: 420,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "1.25rem 1.5rem",
                borderBottom: "1px solid rgba(39,41,37,0.1)",
              }}
            >
              <div>
                <h3
                  style={{
                    margin: 0,
                    fontSize: "1rem",
                    fontWeight: 700,
                    color: "#272925",
                  }}
                >
                  Assign Teacher
                </h3>
                <p
                  style={{
                    margin: "0.2rem 0 0",
                    fontSize: "0.78rem",
                    color: "#94A3B8",
                  }}
                >
                  {assignModal.full_name}
                </p>
              </div>
              <button
                onClick={() => {
                  setAssignModal(null);
                  setAssignTeacherId("");
                }}
                style={{
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  fontSize: "1.2rem",
                  color: "#94A3B8",
                }}
              >
                ✕
              </button>
            </div>

            <div
              style={{
                padding: "1.5rem",
                display: "flex",
                flexDirection: "column",
                gap: "1rem",
              }}
            >
              {/* Teacher(s) aktif saat ini */}
              {(() => {
                const linked = teachersByStudent.get(assignModal.id) || [];
                return linked.length > 0 ? (
                  <div>
                    <p
                      style={{
                        margin: "0 0 0.5rem",
                        fontSize: "0.72rem",
                        fontWeight: 700,
                        color: "#94A3B8",
                        textTransform: "uppercase",
                        letterSpacing: "0.06em",
                      }}
                    >
                      Teacher Aktif Saat Ini
                    </p>
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        gap: "0.35rem",
                      }}
                    >
                      {linked.map((t) => (
                        <span
                          key={t.id}
                          style={{
                            padding: "0.25rem 0.7rem",
                            borderRadius: 999,
                            fontSize: "0.75rem",
                            fontWeight: 600,
                            background: "rgba(80,85,60,0.08)",
                            color: "#50553C",
                          }}
                        >
                          {t.name}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p
                    style={{
                      margin: 0,
                      fontSize: "0.82rem",
                      color: "#f59e0b",
                      fontWeight: 600,
                    }}
                  >
                    ⚠ Belum ada teacher yang di-assign.
                  </p>
                );
              })()}

              {/* Dropdown pilih teacher baru */}
              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: "0.82rem",
                    fontWeight: 600,
                    color: "#475569",
                    marginBottom: "0.4rem",
                  }}
                >
                  Tambah Teacher
                </label>
                <select
                  value={assignTeacherId}
                  onChange={(e) => setAssignTeacherId(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "0.6rem 0.9rem",
                    borderRadius: 10,
                    border: "2px solid rgba(39,41,37,0.15)",
                    fontSize: "0.82rem",
                    fontFamily: "inherit",
                    background: "#fff",
                    color: "#272925",
                    outline: "none",
                  }}
                >
                  <option value="">— Pilih Teacher —</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                gap: "0.75rem",
                padding: "1rem 1.5rem",
                borderTop: "1px solid rgba(39,41,37,0.1)",
              }}
            >
              <button
                onClick={() => {
                  setAssignModal(null);
                  setAssignTeacherId("");
                }}
                style={{
                  padding: "0.55rem 1.25rem",
                  borderRadius: 999,
                  fontSize: "0.82rem",
                  fontWeight: 700,
                  border: "1px solid rgba(39,41,37,0.15)",
                  background: "transparent",
                  color: "#475569",
                  cursor: "pointer",
                  fontFamily: "inherit",
                }}
              >
                Batal
              </button>
              <button
                onClick={handleAssign}
                disabled={assignBusy || !assignTeacherId}
                style={{
                  padding: "0.55rem 1.25rem",
                  borderRadius: 999,
                  fontSize: "0.82rem",
                  fontWeight: 700,
                  border: "none",
                  background:
                    assignBusy || !assignTeacherId
                      ? "#94A3B8"
                      : "linear-gradient(135deg, #272925, #50553C)",
                  color: "#F8F6ED",
                  cursor:
                    assignBusy || !assignTeacherId ? "not-allowed" : "pointer",
                  fontFamily: "inherit",
                }}
              >
                {assignBusy ? "Menyimpan…" : "Assign"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

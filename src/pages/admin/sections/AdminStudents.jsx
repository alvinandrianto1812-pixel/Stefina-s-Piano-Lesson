// src/pages/admin/sections/AdminStudents.jsx
// Fase 7 — Admin: (1) Approval calon murid, (2) List murid aktif + assign teacher
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../../../lib/supabaseClient";
import Modal from "../../../components/Modal";
import toast from "react-hot-toast";
import { LuX } from "react-icons/lu";

// ─────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────
const fmtTgl = (d) =>
  d ? new Date(d).toLocaleDateString("id-ID", { dateStyle: "medium" }) : "-";

const STATUS_Q = {
  pending: { bg: "var(--warning-bg)", color: "var(--warning)", label: "Pending" },
  approved: {
    bg: "var(--success-bg)",
    color: "var(--success)",
    label: "Approved",
  },
  rejected: {
    bg: "var(--danger-bg)",
    color: "var(--danger)",
    label: "Rejected",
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
    parents_email: q.parents_email || null,
    parent_name: parentName,
    parent_phone: parentPhone,
    // monthly_fee, level & billing_date → null (diisi manual nanti)
    monthly_fee: null,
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
  const [assignModal, setAssignModal] = useState(null);
  const [assignTeacherId, setAssignTeacherId] = useState("");
  const [assignBusy, setAssignBusy] = useState(false);
  const [studentTeachers, setStudentTeachers] = useState([]);

  // Edit student
  const [editModal, setEditModal] = useState(null); // student row
  const [editForm, setEditForm] = useState({});
  const [editBusy, setEditBusy] = useState(false);

  // Link akun
  const [linkModal, setLinkModal] = useState(null); // student row
  const [linkEmail, setLinkEmail] = useState("");
  const [linkBusy, setLinkBusy] = useState(false);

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

      // 1. Cek existing student (hanya kalau user_id tidak null)
      let skipInsert = false;
      if (q.user_id) {
        const { data: existing } = await supabase
          .from("students")
          .select("id")
          .eq("user_id", q.user_id)
          .maybeSingle();
        if (existing) skipInsert = true;
      }

      if (!skipInsert) {
        const { error: insertErr } = await supabase
          .from("students")
          .insert([mapQuestionnaireToStudent(q)]);
        if (insertErr)
          throw new Error("Insert students gagal: " + insertErr.message);
      }

      // 2. Update role (skip kalau user_id null)
      if (q.user_id) {
        const { error: roleErr } = await supabase
          .from("users")
          .update({ role: "student" })
          .eq("id", q.user_id);
        if (roleErr) throw new Error("Update role gagal: " + roleErr.message);
      }

      // 3. Update questionnaire status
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
        skipInsert
          ? `${q.student_full_name} sudah terdaftar — status diperbarui.`
          : `${q.student_full_name} berhasil dijadikan murid!`,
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
      toast.success("Teacher berhasil di-assign!");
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

  // ── Open edit modal ──────────────────────────────────────
  function openEdit(s) {
    setEditForm({
      full_name: s.full_name || "",
      email: s.email || "",
      phone: s.phone || "",
      parents_email: s.parents_email || "",
      parent_name: s.parent_name || "",
      parent_phone: s.parent_phone || "",
      instrument: s.instrument || "",
      level: s.level || "",
      billing_date: s.billing_date ?? "",
      monthly_fee: s.monthly_fee ?? "",
      is_active: s.is_active ?? true,
      joined_at: s.joined_at || "",
      notes: s.notes || "",
    });
    setEditModal(s);
  }

  // ── Save edit student ─────────────────────────────────────
  async function handleEditSave() {
    if (!editForm.full_name.trim()) {
      toast.error("Nama lengkap wajib diisi.");
      return;
    }
    setEditBusy(true);
    try {
      const payload = {
        full_name: editForm.full_name.trim(),
        email: editForm.email.trim() || null,
        phone: editForm.phone.trim() || null,
        parents_email: editForm.parents_email || null,
        parent_name: editForm.parent_name.trim() || null,
        parent_phone: editForm.parent_phone.trim() || null,
        instrument: editForm.instrument.trim() || null,
        level: editForm.level || null,
        billing_date:
          editForm.billing_date !== "" ? Number(editForm.billing_date) : null,
        monthly_fee:
          editForm.monthly_fee !== "" ? Number(editForm.monthly_fee) : null,
        is_active: editForm.is_active,
        joined_at: editForm.joined_at || null,
        notes: editForm.notes.trim() || null,
        updated_at: new Date().toISOString(),
      };
      const { error } = await supabase
        .from("students")
        .update(payload)
        .eq("id", editModal.id);
      if (error) throw error;
      toast.success("Data murid berhasil diperbarui.");
      setEditModal(null);
      await fetchStudents();
    } catch (err) {
      toast.error("Gagal update: " + err.message);
    } finally {
      setEditBusy(false);
    }
  }

  // ── Link akun user ke student ─────────────────────────────
  async function handleLinkAkun() {
    if (!linkEmail.trim()) {
      toast.error("Masukkan email akun.");
      return;
    }
    setLinkBusy(true);
    try {
      // Cari user by email di public.users
      const { data: userData, error: userErr } = await supabase
        .from("users")
        .select("id, role")
        .eq("email", linkEmail.trim().toLowerCase())
        .maybeSingle();
      if (userErr) throw userErr;
      if (!userData)
        throw new Error(
          `Akun dengan email "${linkEmail}" tidak ditemukan. Pastikan mereka sudah daftar.`,
        );

      // Update students.user_id
      const { error: sErr } = await supabase
        .from("students")
        .update({ user_id: userData.id, updated_at: new Date().toISOString() })
        .eq("id", linkModal.id);
      if (sErr) throw sErr;

      // Update users.role jadi student (kalau belum)
      if (userData.role !== "student") {
        const { error: rErr } = await supabase
          .from("users")
          .update({ role: "student" })
          .eq("id", userData.id);
        if (rErr) throw rErr;
      }

      toast.success(
        `Akun ${linkEmail} berhasil di-link & role diset ke student.`,
      );
      setLinkModal(null);
      setLinkEmail("");
      await fetchStudents();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLinkBusy(false);
    }
  }

  // ── Shared styles ─────────────────────────────────────────
  const pillBtn = (active) => ({
    padding: "0.48rem 1.1rem",
    fontSize: "var(--fs-xs)",
    fontWeight: 700,
    border: "none",
    cursor: "pointer",
    borderRadius: 10,
    fontFamily: "inherit",
    background: active
      ? "linear-gradient(135deg, #272925, #50553C)"
      : "transparent",
    color: active ? "#F8F6ED" : "var(--muted)",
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
          { key: "calon", label: "Calon Murid" },
          { key: "aktif", label: "Murid Aktif" },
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
                  fontSize: "var(--fs-xs)",
                  fontWeight: 700,
                  border: "none",
                  cursor: "pointer",
                  fontFamily: "inherit",
                  background: filterQStatus === s ? "#272925" : "var(--surface-soft)",
                  color: filterQStatus === s ? "#F8F6ED" : "var(--muted)",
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
                fontSize: "var(--fs-xs)",
                fontWeight: 600,
                border: "1px solid rgba(39,41,37,0.15)",
                background: "rgba(39,41,37,0.04)",
                cursor: "pointer",
                fontFamily: "inherit",
                color: "var(--text-soft)",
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
                  color: "var(--muted)",
                }}
              >
                Memuat…
              </p>
            ) : questionnaires.length === 0 ? (
              <div
                style={{
                  padding: "3rem",
                  textAlign: "center",
                  color: "var(--muted)",
                }}
              >
                <p style={{ margin: 0, fontSize: "var(--fs-sm)" }}>
                  Tidak ada calon murid dengan status "{filterQStatus}".
                </p>
              </div>
            ) : (
              <table
                style={{
                  width: "100%",
                  fontSize: "var(--fs-sm)",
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
                          fontSize: "var(--fs-xs)",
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
                            color: "var(--muted)",
                            fontSize: "var(--fs-xs)",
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
                                fontSize: "var(--fs-xs)",
                                color: "var(--muted)",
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
                          style={{ padding: "0.7rem 0.9rem", color: "var(--text-soft)" }}
                        >
                          {parentName}
                        </td>
                        <td style={{ padding: "0.7rem 0.9rem" }}>
                          <span
                            style={{
                              display: "inline-block",
                              padding: "0.2rem 0.65rem",
                              borderRadius: 999,
                              fontSize: "var(--fs-xs)",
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
                              fontSize: "var(--fs-xs)",
                              fontWeight: 700,
                              border: "none",
                              cursor: "pointer",
                              background: "var(--info-bg)",
                              color: "var(--info)",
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
                fontSize: "var(--fs-xs)",
                fontWeight: 600,
                border: "1px solid rgba(39,41,37,0.15)",
                background: "rgba(39,41,37,0.04)",
                cursor: "pointer",
                fontFamily: "inherit",
                color: "var(--text-soft)",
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
                  color: "var(--muted)",
                }}
              >
                Memuat…
              </p>
            ) : students.length === 0 ? (
              <div
                style={{
                  padding: "3rem",
                  textAlign: "center",
                  color: "var(--muted)",
                }}
              >
                <p style={{ margin: 0, fontSize: "var(--fs-sm)" }}>
                  Belum ada murid aktif.
                </p>
              </div>
            ) : (
              <table
                style={{
                  width: "100%",
                  fontSize: "var(--fs-sm)",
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
                          fontSize: "var(--fs-xs)",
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
                                fontSize: "var(--fs-xs)",
                                color: "var(--muted)",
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
                          style={{ padding: "0.7rem 0.9rem", color: "var(--text-soft)" }}
                        >
                          {s.level || (
                            <span style={{ color: "var(--muted)" }}>—</span>
                          )}
                        </td>
                        <td style={{ padding: "0.7rem 0.9rem" }}>
                          {linkedTeachers.length === 0 ? (
                            <span
                              style={{
                                color: "var(--warning)",
                                fontSize: "var(--fs-xs)",
                                fontWeight: 600,
                              }}
                            >
                              Belum ada teacher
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
                                    fontSize: "var(--fs-xs)",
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
                                    aria-label={`Lepas ${t.name}`}
                                    style={{
                                      background: "none",
                                      border: "none",
                                      cursor: "pointer",
                                      padding: 0,
                                      color: "var(--muted)",
                                    }}
                                  >
                                    <LuX size={16} aria-hidden="true" />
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
                            <span style={{ color: "var(--muted)" }}>—</span>
                          )}
                        </td>
                        <td
                          style={{
                            padding: "0.7rem 0.9rem",
                            textAlign: "center",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              gap: "0.35rem",
                              justifyContent: "center",
                              flexWrap: "wrap",
                            }}
                          >
                            <button
                              onClick={() => openEdit(s)}
                              style={{
                                padding: "0.3rem 0.65rem",
                                borderRadius: 7,
                                fontSize: "var(--fs-xs)",
                                fontWeight: 700,
                                border: "none",
                                cursor: "pointer",
                                background: "var(--info-bg)",
                                color: "var(--info)",
                                fontFamily: "inherit",
                              }}
                            >
                              Edit
                            </button>
                            <button
                              onClick={() => {
                                setAssignModal(s);
                                setAssignTeacherId("");
                              }}
                              style={{
                                padding: "0.3rem 0.65rem",
                                borderRadius: 7,
                                fontSize: "var(--fs-xs)",
                                fontWeight: 700,
                                border: "none",
                                cursor: "pointer",
                                background: "rgba(80,85,60,0.08)",
                                color: "#272925",
                                fontFamily: "inherit",
                              }}
                            >
                              + Teacher
                            </button>
                            {!s.user_id && (
                              <button
                                onClick={() => {
                                  setLinkModal(s);
                                  setLinkEmail("");
                                }}
                                style={{
                                  padding: "0.3rem 0.65rem",
                                  borderRadius: 7,
                                  fontSize: "var(--fs-xs)",
                                  fontWeight: 700,
                                  border: "none",
                                  cursor: "pointer",
                                  background: "var(--warning-bg)",
                                  color: "var(--warning)",
                                  fontFamily: "inherit",
                                }}
                              >
                                Link Akun
                              </button>
                            )}
                          </div>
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
        <Modal maxWidth={560} onClose={() => setDetailModal(null)}>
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
                fontSize: "var(--fs-base)",
                fontWeight: 700,
                color: "#272925",
              }}
            >
              Detail Pendaftaran
            </h3>
            <button
              onClick={() => setDetailModal(null)}
              aria-label="Tutup"
              style={{
                background: "none",
                border: "none",
                cursor: "pointer",
                padding: "0.25rem",
                color: "var(--muted)",
              }}
            >
              <LuX size={18} aria-hidden="true" />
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
                      fontSize: "var(--fs-xs)",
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
                    "Biaya Pendaftaran (legacy)",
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
                  ["Email Ortu", detailModal.parents_email],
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
                    fontSize: "var(--fs-xs)",
                    fontWeight: 800,
                    color: "var(--muted)",
                    textTransform: "uppercase",
                    letterSpacing: "0.08em",
                  }}
                >
                  {section.label}
                </p>
                <div
                  style={{
                    background: "var(--surface-soft)",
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
                            i === 0 ? "none" : "1px solid rgba(39,41,37,0.06)",
                        }}
                      >
                        <span
                          style={{
                            fontSize: "var(--fs-xs)",
                            color: "var(--muted)",
                            minWidth: 130,
                          }}
                        >
                          {label}
                        </span>
                        <span
                          style={{
                            fontSize: "var(--fs-xs)",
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
              <p style={{ margin: 0, fontSize: "var(--fs-xs)", color: "var(--muted)" }}>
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
                  fontSize: "var(--fs-sm)",
                  fontWeight: 700,
                  border: "1px solid var(--danger-line)",
                  background: "var(--danger-bg)",
                  color: "var(--danger)",
                  cursor: approveBusy ? "not-allowed" : "pointer",
                  fontFamily: "inherit",
                  opacity: approveBusy ? 0.6 : 1,
                }}
              >
                Tolak
              </button>
              <button
                onClick={() => handleApprove(detailModal)}
                disabled={approveBusy}
                style={{
                  padding: "0.55rem 1.25rem",
                  borderRadius: 999,
                  fontSize: "var(--fs-sm)",
                  fontWeight: 700,
                  border: "none",
                  background: approveBusy
                    ? "var(--muted)"
                    : "linear-gradient(135deg, #272925, #50553C)",
                  color: "#F8F6ED",
                  cursor: approveBusy ? "not-allowed" : "pointer",
                  fontFamily: "inherit",
                }}
              >
                {approveBusy ? "Memproses…" : "Jadikan Murid"}
              </button>
            </div>
          )}
        </Modal>
      )}

      {/* ════════════════════════════════════════════════════ */}
      {/* MODAL: Assign Teacher                               */}
      {/* ════════════════════════════════════════════════════ */}
      {assignModal && (
        <Modal maxWidth={420} onClose={() => setAssignModal(null)}>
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
                  fontSize: "var(--fs-base)",
                  fontWeight: 700,
                  color: "#272925",
                }}
              >
                Assign Teacher
              </h3>
              <p
                style={{
                  margin: "0.2rem 0 0",
                  fontSize: "var(--fs-xs)",
                  color: "var(--muted)",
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
              aria-label="Tutup"
              style={{
                background: "none",
                border: "none",
                cursor: "pointer",
                padding: "0.25rem",
                color: "var(--muted)",
              }}
            >
              <LuX size={18} aria-hidden="true" />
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
                      fontSize: "var(--fs-xs)",
                      fontWeight: 700,
                      color: "var(--muted)",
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
                          fontSize: "var(--fs-xs)",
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
                    fontSize: "var(--fs-sm)",
                    color: "var(--warning)",
                    fontWeight: 600,
                  }}
                >
                  Belum ada teacher yang di-assign.
                </p>
              );
            })()}

            {/* Dropdown pilih teacher baru */}
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: "var(--fs-sm)",
                  fontWeight: 600,
                  color: "var(--text-soft)",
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
                  fontSize: "var(--fs-sm)",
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
                fontSize: "var(--fs-sm)",
                fontWeight: 700,
                border: "1px solid rgba(39,41,37,0.15)",
                background: "transparent",
                color: "var(--text-soft)",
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
                fontSize: "var(--fs-sm)",
                fontWeight: 700,
                border: "none",
                background:
                  assignBusy || !assignTeacherId
                    ? "var(--muted)"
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
        </Modal>
      )}
      {/* ════════════════════════════════════════════════════ */}
      {/* MODAL: Edit Student                                 */}
      {/* ════════════════════════════════════════════════════ */}
      {editModal && (
        <Modal maxWidth={560} onClose={() => setEditModal(null)}>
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
                  fontSize: "var(--fs-base)",
                  fontWeight: 700,
                  color: "#272925",
                }}
              >
                Edit Data Murid
              </h3>
              <p
                style={{
                  margin: "0.2rem 0 0",
                  fontSize: "var(--fs-xs)",
                  color: "var(--muted)",
                }}
              >
                {editModal.full_name}
              </p>
            </div>
            <button
              onClick={() => setEditModal(null)}
              aria-label="Tutup"
              style={{
                background: "none",
                border: "none",
                cursor: "pointer",
                padding: "0.25rem",
                color: "var(--muted)",
              }}
            >
              <LuX size={18} aria-hidden="true" />
            </button>
          </div>

          <div
            style={{
              padding: "1.5rem",
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: "1rem",
            }}
          >
            {/* Helper inline input style */}
            {[
              { label: "Nama Lengkap *", key: "full_name", span: 2 },
              { label: "Email", key: "email" },
              { label: "No. HP", key: "phone" },
              { label: "Email Orang Tua", key: "parents_email" },
              { label: "Nama Orang Tua", key: "parent_name" },
              { label: "HP Orang Tua", key: "parent_phone" },
              { label: "Instrumen", key: "instrument" },
              { label: "Tanggal Bergabung", key: "joined_at", type: "date" },
            ].map(({ label, key, span, type }) => (
              <div
                key={key}
                style={{ gridColumn: span ? `span ${span}` : undefined }}
              >
                <label
                  style={{
                    display: "block",
                    fontSize: "var(--fs-xs)",
                    fontWeight: 600,
                    color: "var(--text-soft)",
                    marginBottom: "0.3rem",
                  }}
                >
                  {label}
                </label>
                <input
                  type={type || "text"}
                  value={editForm[key]}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, [key]: e.target.value }))
                  }
                  style={{
                    width: "100%",
                    padding: "0.55rem 0.8rem",
                    borderRadius: 10,
                    border: "2px solid rgba(39,41,37,0.15)",
                    fontSize: "var(--fs-sm)",
                    fontFamily: "inherit",
                    outline: "none",
                    boxSizing: "border-box",
                  }}
                />
              </div>
            ))}

            {/* Level */}
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: "var(--fs-xs)",
                  fontWeight: 600,
                  color: "var(--text-soft)",
                  marginBottom: "0.3rem",
                }}
              >
                Level
              </label>
              <select
                value={editForm.level}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, level: e.target.value }))
                }
                style={{
                  width: "100%",
                  padding: "0.55rem 0.8rem",
                  borderRadius: 10,
                  border: "2px solid rgba(39,41,37,0.15)",
                  fontSize: "var(--fs-sm)",
                  fontFamily: "inherit",
                  background: "#fff",
                  outline: "none",
                }}
              >
                <option value="">— Pilih Level —</option>
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </select>
            </div>

            {/* Biaya/bulan */}
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: "var(--fs-xs)",
                  fontWeight: 600,
                  color: "var(--text-soft)",
                  marginBottom: "0.3rem",
                }}
              >
                Biaya/Bulan (Rp)
              </label>
              <input
                type="number"
                min="0"
                value={editForm.monthly_fee}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, monthly_fee: e.target.value }))
                }
                style={{
                  width: "100%",
                  padding: "0.55rem 0.8rem",
                  borderRadius: 10,
                  border: "2px solid rgba(39,41,37,0.15)",
                  fontSize: "var(--fs-sm)",
                  fontFamily: "inherit",
                  outline: "none",
                  boxSizing: "border-box",
                }}
              />
            </div>

            {/* Billing date */}
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: "var(--fs-xs)",
                  fontWeight: 600,
                  color: "var(--text-soft)",
                  marginBottom: "0.3rem",
                }}
              >
                Tgl Tagihan (1–28)
              </label>
              <input
                type="number"
                min="1"
                max="28"
                value={editForm.billing_date}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, billing_date: e.target.value }))
                }
                style={{
                  width: "100%",
                  padding: "0.55rem 0.8rem",
                  borderRadius: 10,
                  border: "2px solid rgba(39,41,37,0.15)",
                  fontSize: "var(--fs-sm)",
                  fontFamily: "inherit",
                  outline: "none",
                  boxSizing: "border-box",
                }}
              />
            </div>

            {/* Status aktif */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.5rem",
                paddingTop: "1.5rem",
              }}
            >
              <input
                type="checkbox"
                id="is_active"
                checked={editForm.is_active}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, is_active: e.target.checked }))
                }
              />
              <label
                htmlFor="is_active"
                style={{
                  fontSize: "var(--fs-sm)",
                  fontWeight: 600,
                  color: "var(--text-soft)",
                  cursor: "pointer",
                }}
              >
                Murid Aktif
              </label>
            </div>

            {/* Notes */}
            <div style={{ gridColumn: "span 2" }}>
              <label
                style={{
                  display: "block",
                  fontSize: "var(--fs-xs)",
                  fontWeight: 600,
                  color: "var(--text-soft)",
                  marginBottom: "0.3rem",
                }}
              >
                Catatan
              </label>
              <textarea
                rows={3}
                value={editForm.notes}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, notes: e.target.value }))
                }
                style={{
                  width: "100%",
                  padding: "0.55rem 0.8rem",
                  borderRadius: 10,
                  border: "2px solid rgba(39,41,37,0.15)",
                  fontSize: "var(--fs-sm)",
                  fontFamily: "inherit",
                  outline: "none",
                  resize: "none",
                  boxSizing: "border-box",
                }}
              />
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
              onClick={() => setEditModal(null)}
              style={{
                padding: "0.55rem 1.25rem",
                borderRadius: 999,
                fontSize: "var(--fs-sm)",
                fontWeight: 700,
                border: "1px solid rgba(39,41,37,0.15)",
                background: "transparent",
                color: "var(--text-soft)",
                cursor: "pointer",
                fontFamily: "inherit",
              }}
            >
              Batal
            </button>
            <button
              onClick={handleEditSave}
              disabled={editBusy}
              style={{
                padding: "0.55rem 1.25rem",
                borderRadius: 999,
                fontSize: "var(--fs-sm)",
                fontWeight: 700,
                border: "none",
                background: editBusy
                  ? "var(--muted)"
                  : "linear-gradient(135deg, #272925, #50553C)",
                color: "#F8F6ED",
                cursor: editBusy ? "not-allowed" : "pointer",
                fontFamily: "inherit",
              }}
            >
              {editBusy ? "Menyimpan…" : "Simpan"}
            </button>
          </div>
        </Modal>
      )}

      {/* ════════════════════════════════════════════════════ */}
      {/* MODAL: Link Akun                                    */}
      {/* ════════════════════════════════════════════════════ */}
      {linkModal && (
        <Modal maxWidth={420} onClose={() => setLinkModal(null)}>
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
                  fontSize: "var(--fs-base)",
                  fontWeight: 700,
                  color: "#272925",
                }}
              >
                Link Akun
              </h3>
              <p
                style={{
                  margin: "0.2rem 0 0",
                  fontSize: "var(--fs-xs)",
                  color: "var(--muted)",
                }}
              >
                {linkModal.full_name}
              </p>
            </div>
            <button
              onClick={() => {
                setLinkModal(null);
                setLinkEmail("");
              }}
              aria-label="Tutup"
              style={{
                background: "none",
                border: "none",
                cursor: "pointer",
                padding: "0.25rem",
                color: "var(--muted)",
              }}
            >
              <LuX size={18} aria-hidden="true" />
            </button>
          </div>

          <div
            style={{
              padding: "1.5rem",
              display: "flex",
              flexDirection: "column",
              gap: "0.75rem",
            }}
          >
            <p
              style={{
                margin: 0,
                fontSize: "var(--fs-sm)",
                color: "var(--text-soft)",
                lineHeight: 1.5,
              }}
            >
              Masukkan email akun yang sudah didaftarkan murid ini. Sistem akan
              otomatis set role-nya jadi <strong>student</strong>.
            </p>
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: "var(--fs-xs)",
                  fontWeight: 600,
                  color: "var(--text-soft)",
                  marginBottom: "0.3rem",
                }}
              >
                Email Akun
              </label>
              <input
                type="email"
                value={linkEmail}
                onChange={(e) => setLinkEmail(e.target.value)}
                placeholder="email@contoh.com"
                style={{
                  width: "100%",
                  padding: "0.6rem 0.9rem",
                  borderRadius: 10,
                  border: "2px solid rgba(39,41,37,0.15)",
                  fontSize: "var(--fs-sm)",
                  fontFamily: "inherit",
                  outline: "none",
                  boxSizing: "border-box",
                }}
              />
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
                setLinkModal(null);
                setLinkEmail("");
              }}
              style={{
                padding: "0.55rem 1.25rem",
                borderRadius: 999,
                fontSize: "var(--fs-sm)",
                fontWeight: 700,
                border: "1px solid rgba(39,41,37,0.15)",
                background: "transparent",
                color: "var(--text-soft)",
                cursor: "pointer",
                fontFamily: "inherit",
              }}
            >
              Batal
            </button>
            <button
              onClick={handleLinkAkun}
              disabled={linkBusy || !linkEmail.trim()}
              style={{
                padding: "0.55rem 1.25rem",
                borderRadius: 999,
                fontSize: "var(--fs-sm)",
                fontWeight: 700,
                border: "none",
                background:
                  linkBusy || !linkEmail.trim()
                    ? "var(--muted)"
                    : "linear-gradient(135deg, #272925, #50553C)",
                color: "#F8F6ED",
                cursor:
                  linkBusy || !linkEmail.trim() ? "not-allowed" : "pointer",
                fontFamily: "inherit",
              }}
            >
              {linkBusy ? "Memproses…" : "Link Akun"}
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}

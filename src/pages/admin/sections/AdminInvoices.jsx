// src/pages/admin/sections/AdminInvoices.jsx
// Fase 7 — Admin: (1) Generate invoice SPP (bulk per bulan + manual per student), (2) Verifikasi bukti bayar
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../../../lib/supabaseClient";
import Modal from "../../../components/Modal";
import toast from "react-hot-toast";
import { LuExternalLink, LuX } from "react-icons/lu";

// ─────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────
const MONTHS = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

const fmtTgl = (d) =>
  d ? new Date(d).toLocaleDateString("id-ID", { dateStyle: "medium" }) : "-";

const fmtRp = (n) =>
  n == null ? "-" : "Rp " + Number(n).toLocaleString("id-ID");

const STATUS_INV = {
  unpaid: {
    bg: "rgba(80,85,60,0.12)",
    color: "var(--text-soft)",
    label: "Belum Bayar",
  },
  pending_verification: {
    bg: "var(--warning-bg)",
    color: "var(--warning)",
    label: "Menunggu Verifikasi",
  },
  paid: { bg: "var(--success-bg)", color: "var(--success)", label: "Lunas" },
  overdue: {
    bg: "var(--danger-bg)",
    color: "var(--danger)",
    label: "Terlambat",
  },
};

const now = new Date();

// ─────────────────────────────────────────────────────────────
// Component
// ─────────────────────────────────────────────────────────────
export default function AdminInvoices() {
  const [invoices, setInvoices] = useState([]);
  const [students, setStudents] = useState([]); // untuk map nama + dropdown manual
  const [loading, setLoading] = useState(false);
  const [filterStatus, setFilterStatus] = useState("all");

  // Bulk generate modal
  const [bulkModal, setBulkModal] = useState(false);
  const [bulkMonth, setBulkMonth] = useState(now.getMonth() + 1);
  const [bulkYear, setBulkYear] = useState(now.getFullYear());
  const [bulkBusy, setBulkBusy] = useState(false);

  // Manual generate modal
  const [manualModal, setManualModal] = useState(false);
  const [manualForm, setManualForm] = useState({
    student_id: "",
    period_month: now.getMonth() + 1,
    period_year: now.getFullYear(),
    amount: "",
    due_date: "",
    description: "",
  });
  const [manualBusy, setManualBusy] = useState(false);

  // Verify modal (approve/reject)
  const [verifyModal, setVerifyModal] = useState(null); // invoice row
  const [verifyNotes, setVerifyNotes] = useState("");
  const [verifyBusy, setVerifyBusy] = useState(false);

  // ── fetch ──────────────────────────────────────────────────
  useEffect(() => {
    fetchStudents();
  }, []);
  useEffect(() => {
    fetchInvoices();
  }, [filterStatus]);

  async function fetchStudents() {
    const { data, error } = await supabase
      .from("students")
      .select(
        "id, full_name, email, parents_email, monthly_fee, billing_date, is_active",
      )
      .order("full_name");
    if (error) toast.error("Gagal fetch students: " + error.message);
    setStudents(data || []);
  }

  async function markOverdueInvoices() {
    const today = new Date().toISOString().slice(0, 10);
    const { error } = await supabase
      .from("invoices")
      .update({ status: "overdue", updated_at: new Date().toISOString() })
      .eq("status", "unpaid")
      .lt("due_date", today);
    if (error) console.error("Gagal update overdue:", error.message);
  }

  async function fetchInvoices() {
    setLoading(true);
    await markOverdueInvoices(); // ← tambah baris ini
    let query = supabase
      .from("invoices")
      .select("*")
      .order("period_year", { ascending: false })
      .order("period_month", { ascending: false })
      .order("created_at", { ascending: false });
    if (filterStatus !== "all") query = query.eq("status", filterStatus);
    const { data, error } = await query;
    if (error) toast.error("Gagal fetch invoices: " + error.message);
    setInvoices(data || []);
    setLoading(false);
  }

  // Map student_id → nama (2 query terpisah, bukan nested select — RLS students & invoices beda scope)
  const studentMap = useMemo(() => {
    const map = new Map();
    students.forEach((s) => map.set(s.id, s));
    return map;
  }, [students]);

  const activeStudents = useMemo(
    () => students.filter((s) => s.is_active),
    [students],
  );

  // ── Email notif (item 35 & 37) — non-blocking, gagal kirim email gak boleh gagalin invoice ──
  async function sendInvoiceEmail({ to, subject, html }) {
    if (!to) return;
    try {
      const { error } = await supabase.functions.invoke("send-email", {
        body: { to, subject, html },
      });
      if (error)
        console.error("Gagal kirim email notif ke", to, ":", error.message);
    } catch (err) {
      console.error("Gagal kirim email notif ke", to, ":", err.message);
    }
  }

  function invoiceEmailHtml({
    studentName,
    month,
    year,
    amount,
    isConfirmation,
    isReject,
    reason,
  }) {
    const title = isReject
      ? "Bukti Pembayaran Belum Bisa Diverifikasi"
      : isConfirmation
        ? "Pembayaran Anda Telah Diverifikasi"
        : "Invoice Baru - Gurunada";
    const body = isReject
      ? `Mohon maaf, bukti pembayaran SPP <strong>${studentName}</strong> periode <strong>${month} ${year}</strong> sebesar <strong>${fmtRp(amount)}</strong> belum bisa kami verifikasi.<br/><br/><strong>Alasan:</strong> ${reason}<br/><br/>Silakan upload ulang bukti pembayaran yang sesuai melalui portal murid: <a href="https://gurunada.vercel.app/student/invoices">https://gurunada.vercel.app/student/invoices</a>`
      : isConfirmation
        ? `Pembayaran SPP <strong>${studentName}</strong> periode <strong>${month} ${year}</strong> sebesar <strong>${fmtRp(amount)}</strong> sudah kami verifikasi dan berstatus <strong>Lunas</strong>. Terima kasih!`
        : `Invoice SPP baru untuk <strong>${studentName}</strong> periode <strong>${month} ${year}</strong> sebesar <strong>${fmtRp(amount)}</strong> telah diterbitkan. Silakan lakukan pembayaran sebelum jatuh tempo.`;
    return `<div style="font-family:sans-serif;font-size:14px;color:#272925;"><h2>${title}</h2><p>${body}</p><p style="color:#94A3B8;font-size:12px;">Email otomatis dari Gurunada.</p></div>`;
  }

  // ── Bulk generate ──────────────────────────────────────────
  async function handleBulkGenerate() {
    setBulkBusy(true);
    try {
      const withFee = activeStudents.filter((s) => s.monthly_fee);
      const skippedNoFee = activeStudents.length - withFee.length;

      if (withFee.length === 0) {
        toast.error(
          "Tidak ada murid aktif dengan biaya/bulan yang sudah diset.",
        );
        return;
      }

      // Cek invoice yang udah ada buat periode ini (avoid duplikat)
      const { data: existing, error: existErr } = await supabase
        .from("invoices")
        .select("student_id")
        .eq("period_month", bulkMonth)
        .eq("period_year", bulkYear);
      if (existErr) throw existErr;
      const existingIds = new Set((existing || []).map((i) => i.student_id));

      const toInsert = withFee
        .filter((s) => !existingIds.has(s.id))
        .map((s) => {
          const day = s.billing_date || 1;
          const due = new Date(bulkYear, bulkMonth - 1, day);
          return {
            student_id: s.id,
            amount: s.monthly_fee,
            period_month: bulkMonth,
            period_year: bulkYear,
            due_date: due.toISOString().slice(0, 10),
            status: "unpaid",
          };
        });

      if (toInsert.length === 0) {
        toast.error("Semua murid aktif sudah punya invoice untuk periode ini.");
        return;
      }

      const { error: insErr } = await supabase
        .from("invoices")
        .insert(toInsert);
      if (insErr) throw insErr;

      // Item 35 — notif invoice baru (per murid, skip null email)
      toInsert.forEach((row) => {
        const s = studentMap.get(row.student_id);
        if (!s) return;
        const html = invoiceEmailHtml({
          studentName: s.full_name,
          month: MONTHS[bulkMonth - 1],
          year: bulkYear,
          amount: row.amount,
          isConfirmation: false,
        });
        sendInvoiceEmail({
          to: s.email,
          subject: "Invoice Baru - Gurunada",
          html,
        });
        sendInvoiceEmail({
          to: s.parents_email,
          subject: "Invoice Baru - Gurunada",
          html,
        });
      });

      toast.success(
        `${toInsert.length} invoice berhasil digenerate untuk ${MONTHS[bulkMonth - 1]} ${bulkYear}.` +
          (skippedNoFee > 0
            ? ` (${skippedNoFee} murid dilewati — belum ada biaya/bulan)`
            : ""),
      );
      setBulkModal(false);
      await fetchInvoices();
    } catch (err) {
      toast.error("Gagal generate: " + err.message);
    } finally {
      setBulkBusy(false);
    }
  }

  // ── Manual generate ────────────────────────────────────────
  function openManual() {
    setManualForm({
      student_id: "",
      period_month: now.getMonth() + 1,
      period_year: now.getFullYear(),
      amount: "",
      due_date: "",
      description: "",
    });
    setManualModal(true);
  }

  function onManualStudentChange(studentId) {
    const s = studentMap.get(studentId);
    setManualForm((f) => ({
      ...f,
      student_id: studentId,
      amount: s?.monthly_fee ?? f.amount,
    }));
  }

  async function handleManualGenerate() {
    if (!manualForm.student_id) return toast.error("Pilih murid dulu.");
    if (!manualForm.amount || Number(manualForm.amount) <= 0)
      return toast.error("Jumlah invoice harus lebih dari 0.");
    if (!manualForm.due_date)
      return toast.error("Tanggal jatuh tempo wajib diisi.");

    setManualBusy(true);
    try {
      const { error } = await supabase.from("invoices").insert([
        {
          student_id: manualForm.student_id,
          amount: Number(manualForm.amount),
          period_month: Number(manualForm.period_month),
          period_year: Number(manualForm.period_year),
          due_date: manualForm.due_date,
          description: manualForm.description.trim() || null,
          status: "unpaid",
        },
      ]);
      if (error) throw error;

      // Item 35 — notif invoice baru
      const s = studentMap.get(manualForm.student_id);
      if (s) {
        const html = invoiceEmailHtml({
          studentName: s.full_name,
          month: MONTHS[manualForm.period_month - 1],
          year: manualForm.period_year,
          amount: manualForm.amount,
          isConfirmation: false,
        });
        sendInvoiceEmail({
          to: s.email,
          subject: "Invoice Baru - Gurunada",
          html,
        });
        sendInvoiceEmail({
          to: s.parents_email,
          subject: "Invoice Baru - Gurunada",
          html,
        });
      }

      toast.success("Invoice manual berhasil dibuat.");
      setManualModal(false);
      await fetchInvoices();
    } catch (err) {
      toast.error("Gagal buat invoice: " + err.message);
    } finally {
      setManualBusy(false);
    }
  }

  // ── Verifikasi: approve / reject ──────────────────────────
  async function handleApprove() {
    setVerifyBusy(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const { error } = await supabase
        .from("invoices")
        .update({
          status: "paid",
          paid_at: new Date().toISOString(),
          verified_by: user.id,
          verified_at: new Date().toISOString(),
          notes: verifyNotes.trim() || null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", verifyModal.id);
      if (error) throw error;

      // Item 37 — notif konfirmasi verifikasi
      const s = studentMap.get(verifyModal.student_id);
      if (s) {
        const html = invoiceEmailHtml({
          studentName: s.full_name,
          month: MONTHS[verifyModal.period_month - 1],
          year: verifyModal.period_year,
          amount: verifyModal.amount,
          isConfirmation: true,
        });
        sendInvoiceEmail({
          to: s.email,
          subject: "Pembayaran Terverifikasi - Gurunada",
          html,
        });
        sendInvoiceEmail({
          to: s.parents_email,
          subject: "Pembayaran Terverifikasi - Gurunada",
          html,
        });
      }

      toast.success("Pembayaran diverifikasi & invoice lunas.");
      setVerifyModal(null);
      setVerifyNotes("");
      await fetchInvoices();
    } catch (err) {
      toast.error("Gagal approve: " + err.message);
    } finally {
      setVerifyBusy(false);
    }
  }

  async function handleReject() {
    if (!verifyNotes.trim())
      return toast.error("Isi alasan penolakan dulu di catatan.");
    setVerifyBusy(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const { error } = await supabase
        .from("invoices")
        .update({
          status: "unpaid",
          notes: verifyNotes.trim(),
          verified_by: user.id,
          verified_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", verifyModal.id);
      if (error) throw error;

      // Item reject notif — non-blocking, same pattern kayak item 35/37
      const s = studentMap.get(verifyModal.student_id);
      if (s) {
        const html = invoiceEmailHtml({
          studentName: s.full_name,
          month: MONTHS[verifyModal.period_month - 1],
          year: verifyModal.period_year,
          amount: verifyModal.amount,
          isReject: true,
          reason: verifyNotes.trim(),
        });
        sendInvoiceEmail({
          to: s.email,
          subject: "Bukti Pembayaran Ditolak - Gurunada",
          html,
        });
        sendInvoiceEmail({
          to: s.parents_email,
          subject: "Bukti Pembayaran Ditolak - Gurunada",
          html,
        });
      }

      toast.success("Bukti bayar ditolak — murid diminta upload ulang.");
      setVerifyModal(null);
      setVerifyNotes("");
      await fetchInvoices();
    } catch (err) {
      toast.error("Gagal reject: " + err.message);
    } finally {
      setVerifyBusy(false);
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

  const inputStyle = {
    width: "100%",
    padding: "0.55rem 0.8rem",
    borderRadius: 10,
    border: "2px solid rgba(39,41,37,0.15)",
    fontSize: "var(--fs-sm)",
    fontFamily: "inherit",
    outline: "none",
    boxSizing: "border-box",
  };

  const labelStyle = {
    display: "block",
    fontSize: "var(--fs-xs)",
    fontWeight: 600,
    color: "var(--text-soft)",
    marginBottom: "0.3rem",
  };

  const filterPills = [
    { key: "all", label: "Semua" },
    { key: "unpaid", label: STATUS_INV.unpaid.label },
    {
      key: "pending_verification",
      label: STATUS_INV.pending_verification.label,
    },
    { key: "paid", label: STATUS_INV.paid.label },
    { key: "overdue", label: STATUS_INV.overdue.label },
  ];

  // ─────────────────────────────────────────────────────────
  return (
    <section
      style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}
    >
      {/* Toolbar: filter + generate buttons */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "0.75rem",
        }}
      >
        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
          {filterPills.map((p) => (
            <button
              key={p.key}
              onClick={() => setFilterStatus(p.key)}
              style={{
                padding: "0.35rem 0.9rem",
                borderRadius: 999,
                fontSize: "var(--fs-xs)",
                fontWeight: 700,
                border: "none",
                cursor: "pointer",
                fontFamily: "inherit",
                background: filterStatus === p.key ? "#272925" : "var(--surface-soft)",
                color: filterStatus === p.key ? "#F8F6ED" : "var(--muted)",
              }}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div style={{ display: "flex", gap: "0.5rem" }}>
          <button
            onClick={() => setBulkModal(true)}
            style={{
              padding: "0.5rem 1rem",
              borderRadius: 10,
              fontSize: "var(--fs-xs)",
              fontWeight: 700,
              border: "1px solid rgba(39,41,37,0.15)",
              background: "rgba(39,41,37,0.04)",
              color: "#272925",
              cursor: "pointer",
              fontFamily: "inherit",
            }}
          >
            Generate Bulan Ini
          </button>
          <button
            onClick={openManual}
            style={{
              padding: "0.5rem 1rem",
              borderRadius: 10,
              fontSize: "var(--fs-xs)",
              fontWeight: 700,
              border: "none",
              background: "linear-gradient(135deg, #272925, #50553C)",
              color: "#F8F6ED",
              cursor: "pointer",
              fontFamily: "inherit",
              boxShadow: "0 3px 10px rgba(39,41,37,0.22)",
            }}
          >
            + Invoice Manual
          </button>
        </div>
      </div>

      {/* Tabel invoices */}
      <div
        style={{
          overflowX: "auto",
          borderRadius: 14,
          border: "1px solid rgba(39,41,37,0.1)",
          background: "#fff",
          boxShadow: "0 1px 4px rgba(39,41,37,0.06)",
        }}
      >
        {loading ? (
          <p style={{ padding: "3rem", textAlign: "center", color: "var(--muted)" }}>
            Memuat…
          </p>
        ) : invoices.length === 0 ? (
          <div
            style={{ padding: "3rem", textAlign: "center", color: "var(--muted)" }}
          >
            <p style={{ margin: 0, fontSize: "var(--fs-sm)" }}>
              Belum ada invoice untuk filter ini.
            </p>
          </div>
        ) : (
          <table
            style={{
              width: "100%",
              fontSize: "var(--fs-sm)",
              borderCollapse: "collapse",
              minWidth: 720,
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
                  "Periode",
                  "Murid",
                  "Jumlah",
                  "Jatuh Tempo",
                  "Status",
                  "Bukti Bayar",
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
              {invoices.map((inv) => {
                const si = STATUS_INV[inv.status] || STATUS_INV.unpaid;
                const student = studentMap.get(inv.student_id);
                return (
                  <tr
                    key={inv.id}
                    style={{ borderBottom: "1px solid rgba(39,41,37,0.07)" }}
                  >
                    <td
                      style={{
                        padding: "0.7rem 0.9rem",
                        color: "var(--text-soft)",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {MONTHS[inv.period_month - 1]} {inv.period_year}
                    </td>
                    <td
                      style={{
                        padding: "0.7rem 0.9rem",
                        fontWeight: 600,
                        color: "#272925",
                      }}
                    >
                      {student?.full_name || (
                        <span style={{ color: "var(--muted)" }}>Murid dihapus</span>
                      )}
                    </td>
                    <td
                      style={{
                        padding: "0.7rem 0.9rem",
                        fontWeight: 600,
                        color: "#272925",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {fmtRp(inv.amount)}
                    </td>
                    <td
                      style={{
                        padding: "0.7rem 0.9rem",
                        color: "var(--muted)",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {fmtTgl(inv.due_date)}
                    </td>
                    <td style={{ padding: "0.7rem 0.9rem" }}>
                      <span
                        style={{
                          display: "inline-block",
                          padding: "0.2rem 0.65rem",
                          borderRadius: 999,
                          fontSize: "var(--fs-xs)",
                          fontWeight: 700,
                          background: si.bg,
                          color: si.color,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {si.label}
                      </span>
                    </td>
                    <td style={{ padding: "0.7rem 0.9rem" }}>
                      {inv.proof_url ? (
                        <a
                          href={inv.proof_url}
                          target="_blank"
                          rel="noreferrer"
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "0.35rem",
                            color: "var(--info)",
                            fontSize: "var(--fs-xs)",
                            fontWeight: 600,
                            whiteSpace: "nowrap",
                          }}
                        >
                          Lihat bukti
                          <LuExternalLink size={16} aria-hidden="true" />
                        </a>
                      ) : (
                        <span style={{ color: "var(--muted)" }}>—</span>
                      )}
                    </td>
                    <td
                      style={{ padding: "0.7rem 0.9rem", textAlign: "center" }}
                    >
                      {inv.status === "pending_verification" ? (
                        <button
                          onClick={() => {
                            setVerifyModal(inv);
                            setVerifyNotes("");
                          }}
                          style={{
                            padding: "0.3rem 0.75rem",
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
                          Verifikasi
                        </button>
                      ) : (
                        <span style={{ color: "var(--muted)", fontSize: "var(--fs-xs)" }}>
                          —
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* ════════════════════════════════════════════════════ */}
      {/* MODAL: Bulk Generate                                 */}
      {/* ════════════════════════════════════════════════════ */}
      {bulkModal && (
        <Modal maxWidth={420} onClose={() => setBulkModal(false)}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: "1rem",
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
              Generate Invoice Bulanan
            </h3>
            <button
              onClick={() => setBulkModal(false)}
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

          <p
            style={{
              margin: "0 0 1rem",
              fontSize: "var(--fs-sm)",
              color: "var(--text-soft)",
              lineHeight: 1.5,
            }}
          >
            Generate invoice buat semua <strong>murid aktif</strong> yang sudah
            punya biaya/bulan diset, untuk periode di bawah. Murid yang sudah
            punya invoice di periode ini otomatis dilewati (gak duplikat).
          </p>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: "1rem",
              marginBottom: "1.25rem",
            }}
          >
            <div>
              <label style={labelStyle}>Bulan</label>
              <select
                value={bulkMonth}
                onChange={(e) => setBulkMonth(Number(e.target.value))}
                style={{ ...inputStyle, background: "#fff", cursor: "pointer" }}
              >
                {MONTHS.map((m, i) => (
                  <option key={m} value={i + 1}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label style={labelStyle}>Tahun</label>
              <input
                type="number"
                value={bulkYear}
                onChange={(e) => setBulkYear(Number(e.target.value))}
                style={inputStyle}
              />
            </div>
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              gap: "0.75rem",
            }}
          >
            <button
              onClick={() => setBulkModal(false)}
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
              onClick={handleBulkGenerate}
              disabled={bulkBusy}
              style={{
                padding: "0.55rem 1.25rem",
                borderRadius: 999,
                fontSize: "var(--fs-sm)",
                fontWeight: 700,
                border: "none",
                background: bulkBusy
                  ? "var(--muted)"
                  : "linear-gradient(135deg, #272925, #50553C)",
                color: "#F8F6ED",
                cursor: bulkBusy ? "not-allowed" : "pointer",
                fontFamily: "inherit",
              }}
            >
              {bulkBusy ? "Memproses…" : "Generate"}
            </button>
          </div>
        </Modal>
      )}

      {/* ════════════════════════════════════════════════════ */}
      {/* MODAL: Manual Generate                               */}
      {/* ════════════════════════════════════════════════════ */}
      {manualModal && (
        <Modal maxWidth={480} onClose={() => setManualModal(false)}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: "1rem",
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
              + Invoice Manual
            </h3>
            <button
              onClick={() => setManualModal(false)}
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
            style={{ display: "flex", flexDirection: "column", gap: "1rem" }}
          >
            <div>
              <label style={labelStyle}>Murid *</label>
              <select
                value={manualForm.student_id}
                onChange={(e) => onManualStudentChange(e.target.value)}
                style={{ ...inputStyle, background: "#fff", cursor: "pointer" }}
              >
                <option value="">— Pilih Murid —</option>
                {activeStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name}
                  </option>
                ))}
              </select>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "1rem",
              }}
            >
              <div>
                <label style={labelStyle}>Periode Bulan</label>
                <select
                  value={manualForm.period_month}
                  onChange={(e) =>
                    setManualForm((f) => ({
                      ...f,
                      period_month: e.target.value,
                    }))
                  }
                  style={{
                    ...inputStyle,
                    background: "#fff",
                    cursor: "pointer",
                  }}
                >
                  {MONTHS.map((m, i) => (
                    <option key={m} value={i + 1}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label style={labelStyle}>Periode Tahun</label>
                <input
                  type="number"
                  value={manualForm.period_year}
                  onChange={(e) =>
                    setManualForm((f) => ({
                      ...f,
                      period_year: e.target.value,
                    }))
                  }
                  style={inputStyle}
                />
              </div>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "1rem",
              }}
            >
              <div>
                <label style={labelStyle}>Jumlah (Rp) *</label>
                <input
                  type="number"
                  min="0"
                  value={manualForm.amount}
                  onChange={(e) =>
                    setManualForm((f) => ({ ...f, amount: e.target.value }))
                  }
                  style={inputStyle}
                />
                <p
                  style={{
                    fontSize: "var(--fs-xs)",
                    color: "var(--muted)",
                    marginTop: "0.3rem",
                  }}
                >
                  Otomatis dari biaya/bulan murid, bisa diubah.
                </p>
              </div>
              <div>
                <label style={labelStyle}>Jatuh Tempo *</label>
                <input
                  type="date"
                  value={manualForm.due_date}
                  onChange={(e) =>
                    setManualForm((f) => ({ ...f, due_date: e.target.value }))
                  }
                  style={inputStyle}
                />
              </div>
            </div>

            <div>
              <label style={labelStyle}>Catatan / Keterangan</label>
              <textarea
                rows={2}
                value={manualForm.description}
                onChange={(e) =>
                  setManualForm((f) => ({ ...f, description: e.target.value }))
                }
                placeholder="e.g. Invoice susulan bulan Juni"
                style={{ ...inputStyle, resize: "none" }}
              />
            </div>
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              gap: "0.75rem",
              marginTop: "1.25rem",
            }}
          >
            <button
              onClick={() => setManualModal(false)}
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
              onClick={handleManualGenerate}
              disabled={manualBusy}
              style={{
                padding: "0.55rem 1.25rem",
                borderRadius: 999,
                fontSize: "var(--fs-sm)",
                fontWeight: 700,
                border: "none",
                background: manualBusy
                  ? "var(--muted)"
                  : "linear-gradient(135deg, #272925, #50553C)",
                color: "#F8F6ED",
                cursor: manualBusy ? "not-allowed" : "pointer",
                fontFamily: "inherit",
              }}
            >
              {manualBusy ? "Menyimpan…" : "Buat Invoice"}
            </button>
          </div>
        </Modal>
      )}

      {/* ════════════════════════════════════════════════════ */}
      {/* MODAL: Verifikasi Bukti Bayar                        */}
      {/* ════════════════════════════════════════════════════ */}
      {verifyModal && (
        <Modal maxWidth={480} onClose={() => setVerifyModal(null)}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: "1rem",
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
                Verifikasi Pembayaran
              </h3>
              <p
                style={{
                  margin: "0.2rem 0 0",
                  fontSize: "var(--fs-xs)",
                  color: "var(--muted)",
                }}
              >
                {studentMap.get(verifyModal.student_id)?.full_name} —{" "}
                {MONTHS[verifyModal.period_month - 1]} {verifyModal.period_year}
              </p>
            </div>
            <button
              onClick={() => setVerifyModal(null)}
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
            style={{ display: "flex", flexDirection: "column", gap: "0.9rem" }}
          >
            <div
              style={{
                background: "var(--surface-soft)",
                borderRadius: 12,
                padding: "0.75rem 0.9rem",
                display: "flex",
                flexDirection: "column",
                gap: "0.4rem",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: "var(--fs-sm)",
                }}
              >
                <span style={{ color: "var(--muted)" }}>Jumlah</span>
                <span style={{ fontWeight: 700, color: "#272925" }}>
                  {fmtRp(verifyModal.amount)}
                </span>
              </div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: "var(--fs-sm)",
                }}
              >
                <span style={{ color: "var(--muted)" }}>Jatuh Tempo</span>
                <span style={{ color: "#272925" }}>
                  {fmtTgl(verifyModal.due_date)}
                </span>
              </div>
            </div>

            {verifyModal.proof_url ? (
              <a
                href={verifyModal.proof_url}
                target="_blank"
                rel="noreferrer"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.4rem",
                  padding: "0.6rem 0.9rem",
                  borderRadius: 10,
                  background: "var(--info-bg)",
                  color: "var(--info)",
                  fontSize: "var(--fs-sm)",
                  fontWeight: 600,
                  textDecoration: "none",
                }}
              >
                Lihat Bukti Bayar
                <LuExternalLink size={16} aria-hidden="true" />
              </a>
            ) : (
              <p style={{ margin: 0, fontSize: "var(--fs-sm)", color: "var(--warning)" }}>
                Belum ada bukti bayar di-upload.
              </p>
            )}

            <div>
              <label style={labelStyle}>Catatan (wajib kalau reject)</label>
              <textarea
                rows={2}
                value={verifyNotes}
                onChange={(e) => setVerifyNotes(e.target.value)}
                placeholder="e.g. Nominal transfer tidak sesuai"
                style={{ ...inputStyle, resize: "none" }}
              />
            </div>
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              gap: "0.75rem",
              marginTop: "1.25rem",
            }}
          >
            <button
              onClick={handleReject}
              disabled={verifyBusy}
              style={{
                padding: "0.55rem 1.25rem",
                borderRadius: 999,
                fontSize: "var(--fs-sm)",
                fontWeight: 700,
                border: "1px solid var(--danger-line)",
                background: "var(--danger-bg)",
                color: "var(--danger)",
                cursor: verifyBusy ? "not-allowed" : "pointer",
                fontFamily: "inherit",
                opacity: verifyBusy ? 0.6 : 1,
              }}
            >
              Tolak
            </button>
            <button
              onClick={handleApprove}
              disabled={verifyBusy}
              style={{
                padding: "0.55rem 1.25rem",
                borderRadius: 999,
                fontSize: "var(--fs-sm)",
                fontWeight: 700,
                border: "none",
                background: verifyBusy
                  ? "var(--muted)"
                  : "linear-gradient(135deg, #272925, #50553C)",
                color: "#F8F6ED",
                cursor: verifyBusy ? "not-allowed" : "pointer",
                fontFamily: "inherit",
              }}
            >
              {verifyBusy ? "Memproses…" : "Approve & Lunas"}
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}

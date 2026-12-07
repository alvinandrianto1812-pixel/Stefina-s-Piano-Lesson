// src/pages/admin/sections/AdminEventRegistrations.jsx
import { useEffect, useRef, useState } from "react";
import { supabase } from "../../../lib/supabaseClient";
import Modal from "../../../components/Modal";
import toast from "react-hot-toast";
import { resolveAdminProof } from "../../../lib/proofs";
import { WA_NUMBER } from "../../../lib/waLinks";

const STATUS_STYLES = {
  pending: { bg: "rgba(234,179,8,0.1)", color: "#92400e", label: "⏳ Pending" },
  verified: {
    bg: "rgba(22,163,74,0.08)",
    color: "#15803d",
    label: "✅ Verified",
  },
  rejected: {
    bg: "rgba(220,38,38,0.08)",
    color: "#DC2626",
    label: "❌ Rejected",
  },
};

export default function AdminEventRegistrations({ onCountUpdate }) {
  const [events, setEvents] = useState([]);
  const [selectedEvent, setSelectedEvent] = useState("all");
  const [registrations, setRegistrations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [filterStatus, setFilterStatus] = useState("all");
  const [proofModal, setProofModal] = useState(null);
  const proofReqRef = useRef(0); // only the latest "Lihat Bukti" may open the modal

  useEffect(() => {
    supabase
      .from("events")
      .select("id, title, is_paid, event_date")
      .order("event_date", { ascending: false })
      .then(({ data }) => setEvents(data || []));
  }, []);

  useEffect(() => {
    fetchRegistrations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedEvent, filterStatus]);

  const fetchRegistrations = async () => {
    setLoading(true);
    let query = supabase
      .from("event_registrations")
      .select(
        `
        *,
        event:events(id, title, is_paid, price, event_date)
      `,
      )
      .order("created_at", { ascending: false });

    if (selectedEvent !== "all") query = query.eq("event_id", selectedEvent);
    if (filterStatus !== "all") query = query.eq("status", filterStatus);

    const { data, error } = await query;
    if (error) console.error("fetch registrations error:", error);
    setRegistrations(data || []);
    if (onCountUpdate) onCountUpdate(data?.length || 0);
    setLoading(false);
  };

  const openProof = async (reg) => {
    const reqId = ++proofReqRef.current;
    try {
      const result = await resolveAdminProof({
        path: reg.payment_proof_path,
        legacyUrl: reg.payment_proof_url,
        kind: "event",
        eventId: reg.event_id,
      });
      if (reqId !== proofReqRef.current) return; // stale response
      setProofModal({
        ...result,
        fullName: reg.full_name,
        eventTitle: reg.event?.title,
      });
    } catch (err) {
      if (reqId !== proofReqRef.current) return;
      toast.error("Gagal membuka bukti: " + err.message);
    }
  };

  const closeProof = () => {
    proofReqRef.current++; // drop any request still in flight
    setProofModal(null);
  };

  const updateStatus = async (id, newStatus) => {
    const label = newStatus === "verified" ? "Verifikasi" : "Tolak";
    if (!window.confirm(`${label} pendaftaran ini?`)) return;

    const { data: userData } = await supabase.auth.getUser();
    const { error } = await supabase
      .from("event_registrations")
      .update({
        status: newStatus,
        verified_by: userData.user?.id,
        verified_at: new Date().toISOString(),
      })
      .eq("id", id);

    if (error) {
      toast.error("Gagal update status: " + error.message);
      return;
    }

    // ✅ Kirim email notifikasi
    const reg = registrations.find((r) => r.id === id);
    if (reg?.email) {
      await sendEmail(reg, newStatus);
      toast.success(
        newStatus === "verified"
          ? "✅ Diverifikasi! Email konfirmasi terkirim."
          : "❌ Ditolak. Email notifikasi terkirim.",
      );
    } else {
      toast.success(
        newStatus === "verified"
          ? "✅ Berhasil diverifikasi! (Pendaftar tidak punya email)"
          : "❌ Pendaftaran ditolak.",
      );
    }

    fetchRegistrations();
  };

  const pendingCount = registrations.filter(
    (r) => r.status === "pending",
  ).length;

  const sendEmail = async (reg, newStatus) => {
    if (!reg.email) return;

    const eventTitle = reg.event?.title || "Event Gurunada";
    const eventDate = reg.event?.event_date
      ? new Date(reg.event.event_date + "T00:00:00").toLocaleDateString(
          "id-ID",
          {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
          },
        )
      : null;

    const isVerified = newStatus === "verified";

    const subject = isVerified
      ? `Pendaftaran Event ${eventTitle} Dikonfirmasi! 🎉`
      : `Update Pendaftaran Event ${eventTitle}`;

    const html = isVerified
      ? `
      <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; background: #F8F6ED; padding: 2rem; border-radius: 16px;">
        <div style="background: #272925; border-radius: 12px; padding: 1.5rem; text-align: center; margin-bottom: 1.5rem;">
          <h1 style="color: #F8F6ED; margin: 0; font-size: 1.4rem;">🎉 Pendaftaran Dikonfirmasi!</h1>
        </div>
        <p style="color: #272925; font-size: 1rem;">Halo <strong>${reg.full_name}</strong>,</p>
        <p style="color: #475569;">Pendaftaran kamu untuk event berikut sudah <strong style="color: #15803d;">diverifikasi</strong>:</p>
        <div style="background: #fff; border-radius: 12px; padding: 1.25rem; margin: 1rem 0; border: 1px solid #E2E8F0;">
          <p style="margin: 0 0 0.5rem; font-size: 1.1rem; font-weight: 700; color: #272925;">${eventTitle}</p>
          ${eventDate ? `<p style="margin: 0; color: #64748B; font-size: 0.9rem;">📅 ${eventDate}</p>` : ""}
          ${reg.event?.location ? `<p style="margin: 0.25rem 0 0; color: #64748B; font-size: 0.9rem;">📍 ${reg.event.location}</p>` : ""}
        </div>
        <p style="color: #475569;">Sampai jumpa di event! Jika ada pertanyaan, hubungi kami via WhatsApp.</p>
        <div style="text-align: center; margin-top: 1.5rem;">
          <a href="https://gurunada.vercel.app/events" style="background: #272925; color: #F8F6ED; padding: 0.75rem 2rem; border-radius: 999px; text-decoration: none; font-weight: 700; font-size: 0.9rem;">
            Lihat Events Lainnya →
          </a>
        </div>
        <p style="color: #94A3B8; font-size: 0.75rem; text-align: center; margin-top: 2rem;">© 2026 Gurunada · Est. 2025</p>
      </div>
    `
      : `
      <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; background: #F8F6ED; padding: 2rem; border-radius: 16px;">
        <div style="background: #272925; border-radius: 12px; padding: 1.5rem; text-align: center; margin-bottom: 1.5rem;">
          <h1 style="color: #F8F6ED; margin: 0; font-size: 1.4rem;">Update Pendaftaran Event</h1>
        </div>
        <p style="color: #272925; font-size: 1rem;">Halo <strong>${reg.full_name}</strong>,</p>
        <p style="color: #475569;">Mohon maaf, pendaftaran kamu untuk event <strong>${eventTitle}</strong> tidak dapat kami konfirmasi saat ini.</p>
        <p style="color: #475569;">Silakan hubungi kami via WhatsApp untuk informasi lebih lanjut atau pendaftaran ulang.</p>
        <div style="text-align: center; margin-top: 1.5rem;">
          <a href="https://wa.me/${WA_NUMBER}" style="background: #272925; color: #F8F6ED; padding: 0.75rem 2rem; border-radius: 999px; text-decoration: none; font-weight: 700; font-size: 0.9rem;">
            Hubungi via WhatsApp →
          </a>
        </div>
        <p style="color: #94A3B8; font-size: 0.75rem; text-align: center; margin-top: 2rem;">© 2026 Gurunada · Est. 2025</p>
      </div>
    `;

    try {
      const { error } = await supabase.functions.invoke("send-email", {
        body: { to: reg.email, subject, html },
      });
      if (error) {
        console.warn("Email gagal terkirim:", error.message);
      }
    } catch (err) {
      console.warn("Email gagal terkirim:", err);
    }
  };

  return (
    <section className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-800">
            Event Registrations
          </h2>
          {pendingCount > 0 && (
            <p className="text-xs text-amber-600 font-medium mt-0.5">
              ⏳ {pendingCount} pendaftaran menunggu verifikasi
            </p>
          )}
        </div>
        <button
          onClick={fetchRegistrations}
          className="px-3 py-1.5 rounded border bg-slate-50 hover:bg-slate-100 text-xs font-medium transition"
        >
          Refresh
        </button>
      </div>

      {/* Filters */}
      <div className="flex gap-3 flex-wrap">
        <select
          value={selectedEvent}
          onChange={(e) => setSelectedEvent(e.target.value)}
          className="px-3 py-2 border-2 border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#272925] transition bg-white"
        >
          <option value="all">Semua Event</option>
          {events.map((ev) => (
            <option key={ev.id} value={ev.id}>
              {ev.title} {ev.is_paid ? "💳" : "🎟️"}
            </option>
          ))}
        </select>

        <div className="flex gap-1.5">
          {["all", "pending", "verified", "rejected"].map((s) => (
            <button
              key={s}
              onClick={() => setFilterStatus(s)}
              className="px-3 py-1.5 rounded-full text-xs font-semibold transition"
              style={{
                background: filterStatus === s ? "#272925" : "#F1F5F9",
                color: filterStatus === s ? "#F8F6ED" : "#64748B",
              }}
            >
              {s === "all" ? "Semua" : STATUS_STYLES[s]?.label}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      {loading ? (
        <div className="p-12 text-center text-slate-500">Memuat data…</div>
      ) : registrations.length === 0 ? (
        <div className="p-12 text-center text-slate-400">
          <div className="text-4xl mb-3">📋</div>
          <p>
            Belum ada pendaftaran
            {filterStatus !== "all" ? " dengan status ini" : ""}.
          </p>
        </div>
      ) : (
        <div className="border rounded-xl overflow-hidden bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table
              className="w-full text-sm text-left"
              style={{ minWidth: "700px" }}
            >
              <thead className="bg-slate-50 border-b">
                <tr>
                  <th className="p-3 font-semibold text-slate-700">
                    Pendaftar
                  </th>
                  <th className="p-3 font-semibold text-slate-700">Event</th>
                  <th className="p-3 font-semibold text-slate-700">Kontak</th>
                  <th className="p-3 font-semibold text-slate-700">Bukti</th>
                  <th className="p-3 font-semibold text-slate-700">Status</th>
                  <th className="p-3 font-semibold text-slate-700">Daftar</th>
                  <th className="p-3 font-semibold text-slate-700 text-center">
                    Aksi
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {registrations.map((reg) => (
                  <tr key={reg.id} className="hover:bg-slate-50/50">
                    <td className="p-3 align-top">
                      <p className="font-semibold text-slate-800">
                        {reg.full_name}
                      </p>
                      {reg.social_media && (
                        <p className="text-xs text-slate-400">
                          {reg.social_media}
                        </p>
                      )}
                    </td>

                    <td className="p-3 align-top">
                      <p className="text-xs font-medium text-slate-700">
                        {reg.event?.title || "—"}
                      </p>
                      {reg.event?.is_paid && (
                        <span className="text-[10px] text-blue-600 font-semibold">
                          💳 Rp{" "}
                          {Number(reg.event.price).toLocaleString("id-ID")}
                        </span>
                      )}
                    </td>

                    <td className="p-3 align-top">
                      <p className="text-xs text-slate-600">{reg.phone}</p>
                      {reg.email && (
                        <p className="text-xs text-slate-400">{reg.email}</p>
                      )}
                    </td>

                    <td className="p-3 align-top">
                      {reg.payment_proof_path || reg.payment_proof_url ? (
                        <button
                          onClick={() => openProof(reg)}
                          className="px-2.5 py-1 rounded-lg text-xs font-medium bg-blue-50 text-blue-700 hover:bg-blue-100 transition"
                        >
                          Lihat Bukti
                        </button>
                      ) : (
                        <span className="text-xs text-slate-300">
                          {reg.event?.is_paid ? "Belum upload" : "—"}
                        </span>
                      )}
                    </td>

                    <td className="p-3 align-top">
                      <span
                        className="px-2.5 py-1 rounded-full text-xs font-semibold"
                        style={{
                          background: STATUS_STYLES[reg.status]?.bg,
                          color: STATUS_STYLES[reg.status]?.color,
                        }}
                      >
                        {STATUS_STYLES[reg.status]?.label || reg.status}
                      </span>
                    </td>

                    <td className="p-3 align-top text-xs text-slate-500 whitespace-nowrap">
                      {new Date(reg.created_at).toLocaleDateString("id-ID", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </td>

                    <td className="p-3 align-top text-center">
                      {reg.status === "pending" ? (
                        <div className="flex justify-center gap-2">
                          <button
                            onClick={() => updateStatus(reg.id, "verified")}
                            className="px-3 py-1.5 rounded text-xs font-medium bg-green-50 text-green-700 hover:bg-green-100 transition"
                          >
                            ✓ Verify
                          </button>
                          <button
                            onClick={() => updateStatus(reg.id, "rejected")}
                            className="px-3 py-1.5 rounded text-xs font-medium bg-red-50 text-red-600 hover:bg-red-100 transition"
                          >
                            ✕ Tolak
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">
                          {reg.verified_at
                            ? new Date(reg.verified_at).toLocaleDateString(
                                "id-ID",
                                { day: "numeric", month: "short" },
                              )
                            : "—"}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal bukti bayar */}
      {proofModal && (
        <Modal maxWidth={520} onClose={closeProof}>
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
                  fontWeight: 700,
                  fontSize: "0.95rem",
                  color: "#272925",
                }}
              >
                Bukti Pembayaran
              </h3>
              <p
                style={{
                  margin: "0.2rem 0 0",
                  fontSize: "0.8rem",
                  color: "#64748B",
                  wordBreak: "break-word",
                }}
              >
                {proofModal.fullName || "—"} · {proofModal.eventTitle || "—"}
              </p>
            </div>
          </div>
          <div>
            {proofModal.untrusted ? (
              <div style={{ padding: "1rem 0" }}>
                <p
                  style={{
                    color: "#DC2626",
                    fontSize: "0.85rem",
                    fontWeight: 600,
                    marginBottom: "0.75rem",
                  }}
                >
                  URL bukti bukan dari storage Gurunada, jangan dibuka
                </p>
                <p
                  style={{
                    color: "#64748B",
                    fontSize: "0.8rem",
                    wordBreak: "break-all",
                  }}
                >
                  {proofModal.raw}
                </p>
              </div>
            ) : proofModal.isImage ? (
              <img
                src={proofModal.url}
                alt="Bukti pembayaran"
                style={{
                  width: "100%",
                  borderRadius: 12,
                  maxHeight: "65vh",
                  objectFit: "contain",
                }}
              />
            ) : (
              <div style={{ textAlign: "center", padding: "2rem 0" }}>
                <p style={{ fontSize: "2.5rem", marginBottom: "0.75rem" }}>
                  📄
                </p>
                <p
                  style={{
                    color: "#64748B",
                    fontSize: "0.85rem",
                    marginBottom: "1rem",
                  }}
                >
                  File tidak bisa dipreview langsung.
                </p>
                <a
                  href={proofModal.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    padding: "0.5rem 1.25rem",
                    borderRadius: 999,
                    background: "#272925",
                    color: "#F8F6ED",
                    fontSize: "0.8rem",
                    fontWeight: 600,
                    textDecoration: "none",
                  }}
                >
                  Buka File →
                </a>
              </div>
            )}
          </div>
          {!proofModal.untrusted && (
            <div
              style={{
                marginTop: "1rem",
                display: "flex",
                justifyContent: "flex-end",
              }}
            >
              <a
                href={proofModal.url}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  fontSize: "0.8rem",
                  color: "#64748B",
                  textDecoration: "none",
                }}
              >
                Buka di tab baru ↗
              </a>
            </div>
          )}
        </Modal>
      )}
    </section>
  );
}

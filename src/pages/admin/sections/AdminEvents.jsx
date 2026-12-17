import { useEffect, useState } from "react";
import { supabase } from "../../../lib/supabaseClient";
import Modal from "../../../components/Modal";
import toast from "react-hot-toast";
import { LuCalendarDays, LuCreditCard, LuStar } from "react-icons/lu";
import {
  HOUR_OPTIONS,
  joinTime,
  minuteOptions,
  splitLegacyTime,
  timeForSave,
} from "../../../lib/eventTime";

const EMPTY_EV = {
  title: "",
  subtitle: "",
  event_date: "",
  time_start: "",
  time_end: "",
  // Teks jam lama yang tidak bisa dibaca sebagai "HH:MM"; tetap disimpan.
  time_start_legacy: null,
  time_end_legacy: null,
  location: "",
  location_detail: "",
  city: "Jakarta, Indonesia",
  description: "",
  tags: "",
  highlight: false,
  is_published: true,
  // ✅ BARU
  is_paid: false,
  price: "",
  max_capacity: "",
};

// Input jam 24 jam ("HH:MM") dari dua <select> native (jam + menit), agar
// tampilannya selalu 24 jam di semua browser (input type="time" mengikuti
// locale dan bisa menampilkan AM/PM). Bila event lama menyimpan teks jam yang
// tidak bisa dibaca, teks itu ditampilkan dan tetap disimpan sampai admin
// memilih jam baru atau menghapusnya secara eksplisit.
function TimeField({ id, label, field, form, setForm }) {
  const legacyKey = `${field}_legacy`;
  const legacy = form[legacyKey];
  const noteId = `${id}-legacy`;
  const [hour = "", minute = ""] = (form[field] || "").split(":");
  const setTime = (h, m) =>
    setForm((s) => ({ ...s, [field]: joinTime(h, m) }));
  const selectClass =
    "w-full px-2 py-2 border-2 border-slate-200 rounded-xl text-sm bg-white focus:outline-none focus:border-[#272925] transition disabled:bg-slate-50 disabled:text-slate-400";
  return (
    <fieldset
      className="flex-1 min-w-0"
      aria-describedby={legacy && !form[field] ? noteId : undefined}
    >
      <legend className="block text-sm font-medium text-slate-700 mb-1">
        {label}
      </legend>
      <div className="flex items-center gap-1">
        <select
          id={`${id}-hour`}
          aria-label={`${label}: jam`}
          value={hour}
          onChange={(e) => setTime(e.target.value, minute)}
          className={selectClass}
        >
          <option value="">--</option>
          {HOUR_OPTIONS.map((h) => (
            <option key={h} value={h}>
              {h}
            </option>
          ))}
        </select>
        <span aria-hidden="true" className="text-slate-500">
          :
        </span>
        <select
          id={`${id}-minute`}
          aria-label={`${label}: menit`}
          value={hour ? minute || "00" : ""}
          disabled={!hour}
          onChange={(e) => setTime(hour, e.target.value)}
          className={selectClass}
        >
          {!hour && <option value="">--</option>}
          {minuteOptions(minute).map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </div>
      {legacy && !form[field] && (
        <p id={noteId} className="mt-1 text-xs text-amber-700">
          Tersimpan: &ldquo;{legacy}&rdquo; (tidak dikenali, tetap disimpan).{" "}
          <button
            type="button"
            onClick={() => setForm((s) => ({ ...s, [legacyKey]: null }))}
            className="underline hover:text-amber-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 rounded"
          >
            Hapus
          </button>
        </p>
      )}
    </fieldset>
  );
}

export default function AdminEvents({ onCountUpdate }) {
  const [eventsData, setEventsData] = useState([]);
  const [evLoading, setEvLoading] = useState(false);
  const [evModal, setEvModal] = useState(false);
  const [evEditing, setEvEditing] = useState(null);
  const [evForm, setEvForm] = useState(EMPTY_EV);

  useEffect(() => {
    fetchEvents();
  }, []);

  const fetchEvents = async () => {
    setEvLoading(true);
    const { data, error } = await supabase
      .from("events")
      .select("*")
      .order("event_date", { ascending: false });
    if (error) console.error("events fetch error:", error);
    setEventsData(data || []);
    if (onCountUpdate) onCountUpdate(data?.length || 0);
    setEvLoading(false);
  };

  const openAddEvent = () => {
    setEvEditing(null);
    setEvForm(EMPTY_EV);
    setEvModal(true);
  };

  const openEditEvent = (ev) => {
    setEvEditing(ev);
    const start = splitLegacyTime(ev.time_start);
    const end = splitLegacyTime(ev.time_end);
    setEvForm({
      title: ev.title || "",
      subtitle: ev.subtitle || "",
      event_date: ev.event_date || "",
      time_start: start.value,
      time_end: end.value,
      time_start_legacy: start.legacy,
      time_end_legacy: end.legacy,
      location: ev.location || "",
      location_detail: ev.location_detail || "",
      city: ev.city || "Jakarta, Indonesia",
      description: ev.description || "",
      tags: (ev.tags || []).join(", "),
      highlight: ev.highlight || false,
      is_published: ev.is_published !== false,
      is_paid: ev.is_paid || false,
      price: ev.price ? Number(ev.price) : null,
      max_capacity: ev.max_capacity ? Number(ev.max_capacity) : null,
    });
    setEvModal(true);
  };

  const saveEvent = async (e) => {
    e.preventDefault();

    // ✅ Tambah log untuk debug
    console.log("evForm saat save:", evForm);

    const payload = {
      title: evForm.title.trim(),
      subtitle: evForm.subtitle?.trim() || null,
      event_date: evForm.event_date || null,
      time_start: timeForSave(evForm.time_start, evForm.time_start_legacy),
      time_end: timeForSave(evForm.time_end, evForm.time_end_legacy),
      location: evForm.location?.trim() || null,
      location_detail: evForm.location_detail?.trim() || null,
      city: evForm.city?.trim() || null,
      description: evForm.description?.trim() || null,
      // ✅ Guard tags
      tags:
        typeof evForm.tags === "string" && evForm.tags.trim()
          ? evForm.tags
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean)
          : [],
      highlight: evForm.highlight,
      is_published: evForm.is_published,
      is_paid: evForm.is_paid,
      // ✅ Guard price & max_capacity
      price:
        evForm.is_paid && evForm.price !== "" && evForm.price !== null
          ? parseFloat(evForm.price)
          : 0,
      max_capacity:
        evForm.max_capacity !== "" && evForm.max_capacity !== null
          ? parseInt(evForm.max_capacity)
          : null,
    };

    console.log("payload yang dikirim:", payload);

    let error;
    if (evEditing) {
      ({ error } = await supabase
        .from("events")
        .update(payload)
        .eq("id", evEditing.id));
    } else {
      ({ error } = await supabase.from("events").insert([payload]));
    }

    if (error) {
      console.error("Supabase error detail:", error);
      toast.error("Gagal simpan: " + error.message);
      return;
    }

    setEvModal(false);
    await fetchEvents();
  };

  const deleteEvent = async (ev) => {
    if (!window.confirm(`Hapus event "${ev.title}"? Tidak bisa dibatalkan.`))
      return;
    const { error } = await supabase.from("events").delete().eq("id", ev.id);
    // Ditolak trigger DB (scripts/migration-event-amount-snapshot.sql): event
    // dengan pembayaran pendaftar yang sudah diverifikasi adalah riwayat pemasukan.
    if (error?.message === "EVENT_HAS_PAID_REGISTRATIONS")
      toast.error(
        "Event ini tidak bisa dihapus karena sudah ada pembayaran pendaftar yang diverifikasi (tercatat sebagai pemasukan). Ubah ke Draft untuk menyembunyikannya.",
        { duration: 8000 },
      );
    else if (error) toast.error("Gagal hapus: " + error.message);
    else await fetchEvents();
  };

  const toggleEventPublish = async (ev) => {
    const actionDesc = ev.is_published ? "sembunyikan" : "publikasikan";
    if (
      !window.confirm(
        `Apakah Anda yakin ingin ${actionDesc} event "${ev.title}"?`,
      )
    )
      return;
    setEventsData((prev) =>
      prev.map((item) =>
        item.id === ev.id ? { ...item, is_published: !ev.is_published } : item,
      ),
    );
    const { error } = await supabase
      .from("events")
      .update({ is_published: !ev.is_published })
      .eq("id", ev.id);
    if (error) {
      toast.error("Gagal memperbarui status: " + error.message);
      setEventsData((prev) =>
        prev.map((item) =>
          item.id === ev.id ? { ...item, is_published: ev.is_published } : item,
        ),
      );
    }
  };

  return (
    <section className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-slate-800">Daftar Events</h2>
        <div className="flex gap-2">
          <button
            onClick={fetchEvents}
            className="px-3 py-1.5 rounded border bg-slate-50 hover:bg-slate-100 text-xs font-medium transition"
          >
            Refresh
          </button>
          <button
            onClick={openAddEvent}
            className="px-4 py-1.5 rounded-full bg-[#272925] text-[#F8F6ED] text-xs font-semibold hover:bg-[#50553C] transition"
          >
            + Tambah Event
          </button>
        </div>
      </div>

      {evLoading ? (
        <div className="p-12 text-center text-slate-500">Memuat events…</div>
      ) : eventsData.length === 0 ? (
        <div className="p-12 text-center text-slate-400">
          <LuCalendarDays size={36} aria-hidden="true" className="mx-auto mb-3" />
          <p>Belum ada event. Tambahkan yang pertama!</p>
        </div>
      ) : (
        <div className="border rounded-xl overflow-hidden bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table
              className="w-full text-sm text-left"
              style={{ minWidth: "580px" }}
            >
              <thead className="bg-slate-50 border-b">
                <tr>
                  <th className="p-3 font-semibold text-slate-700">Tanggal</th>
                  <th className="p-3 font-semibold text-slate-700">Judul</th>
                  <th className="p-3 font-semibold text-slate-700">Lokasi</th>
                  <th className="p-3 font-semibold text-slate-700">Status</th>
                  <th className="p-3 font-semibold text-slate-700 text-center">
                    Aksi
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {eventsData.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-50/50">
                    <td className="p-3 align-top whitespace-nowrap text-slate-600 text-xs">
                      {ev.event_date || "—"}
                    </td>
                    <td className="p-3 align-top">
                      <p className="font-semibold text-slate-800">{ev.title}</p>
                      {ev.subtitle && (
                        <p className="text-xs text-slate-400 italic">
                          {ev.subtitle}
                        </p>
                      )}
                      {(ev.tags || []).length > 0 && (
                        <div className="flex gap-1 flex-wrap mt-1">
                          {ev.tags.map((t) => (
                            <span
                              key={t}
                              className="px-1.5 py-0.5 rounded text-2xs bg-slate-100 text-slate-500"
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="p-3 align-top text-xs text-slate-600">
                      {ev.location || "—"}
                      {ev.city && (
                        <span className="text-slate-400"> · {ev.city}</span>
                      )}
                    </td>
                    <td className="p-3 align-top">
                      <button
                        onClick={() => toggleEventPublish(ev)}
                        className={`px-2.5 py-1 rounded-full text-xs font-medium transition ${ev.is_published ? "bg-green-100 text-green-700 hover:bg-green-200" : "bg-slate-100 text-slate-500 hover:bg-slate-200"}`}
                      >
                        {ev.is_published ? "Published" : "Draft"}
                      </button>
                      {ev.highlight && (
                        <span className="ml-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-2xs bg-yellow-100 text-yellow-700">
                          <LuStar size={10} aria-hidden="true" />
                          Featured
                        </span>
                      )}
                      {ev.is_paid && (
                        <span className="ml-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-2xs bg-blue-100 text-blue-700">
                          <LuCreditCard size={10} aria-hidden="true" />
                          Paid{" "}
                          {ev.price
                            ? `· Rp ${Number(ev.price).toLocaleString("id-ID")}`
                            : ""}
                        </span>
                      )}
                    </td>
                    <td className="p-3 align-top text-center">
                      <div className="flex justify-center gap-2">
                        <button
                          onClick={() => openEditEvent(ev)}
                          className="px-3 py-1.5 rounded text-xs font-medium bg-blue-50 text-blue-700 hover:bg-blue-100 transition"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => deleteEvent(ev)}
                          className="px-3 py-1.5 rounded text-xs font-medium bg-red-50 text-red-600 hover:bg-red-100 transition"
                        >
                          Hapus
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {evModal && (
        <Modal maxWidth={720} onClose={() => setEvModal(false)}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: "1.25rem",
            }}
          >
            <h3
              style={{
                margin: 0,
                fontWeight: 700,
                fontSize: "var(--fs-base)",
                color: "#272925",
              }}
            >
              {evEditing ? "Edit Event" : "Tambah Event Baru"}
            </h3>
          </div>
          <form
            onSubmit={saveEvent}
            className="grid grid-cols-1 md:grid-cols-2 gap-4"
          >
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Judul *
              </label>
              <input
                required
                value={evForm.title}
                onChange={(e) =>
                  setEvForm((s) => ({ ...s, title: e.target.value }))
                }
                className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#272925] transition"
                placeholder="Nama event"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Subtitle
              </label>
              <input
                value={evForm.subtitle}
                onChange={(e) =>
                  setEvForm((s) => ({ ...s, subtitle: e.target.value }))
                }
                className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#272925] transition"
                placeholder="An Evening of Young Pianists"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Tanggal
              </label>
              <input
                type="date"
                value={evForm.event_date}
                onChange={(e) =>
                  setEvForm((s) => ({ ...s, event_date: e.target.value }))
                }
                className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#272925] transition"
              />
            </div>
            <div className="flex gap-2">
              <TimeField
                id="ev-time-start"
                label="Mulai"
                field="time_start"
                form={evForm}
                setForm={setEvForm}
              />
              <TimeField
                id="ev-time-end"
                label="Selesai"
                field="time_end"
                form={evForm}
                setForm={setEvForm}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Lokasi
              </label>
              <input
                value={evForm.location}
                onChange={(e) =>
                  setEvForm((s) => ({ ...s, location: e.target.value }))
                }
                placeholder="Jakarta Music Hall"
                className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#272925] transition"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Detail Lokasi
              </label>
              <input
                value={evForm.location_detail}
                onChange={(e) =>
                  setEvForm((s) => ({
                    ...s,
                    location_detail: e.target.value,
                  }))
                }
                placeholder="Ballroom A, 3rd Floor"
                className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#272925] transition"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Kota
              </label>
              <input
                value={evForm.city}
                onChange={(e) =>
                  setEvForm((s) => ({ ...s, city: e.target.value }))
                }
                className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#272925] transition"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Deskripsi
              </label>
              <textarea
                rows={3}
                value={evForm.description}
                onChange={(e) =>
                  setEvForm((s) => ({ ...s, description: e.target.value }))
                }
                className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#272925] transition resize-none"
                placeholder="Deskripsi singkat event"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Tags{" "}
                <span className="text-slate-400 font-normal">
                  (pisahkan dengan koma)
                </span>
              </label>
              <input
                value={evForm.tags}
                onChange={(e) =>
                  setEvForm((s) => ({ ...s, tags: e.target.value }))
                }
                placeholder="Recital, All Levels, Free Entry"
                className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#272925] transition"
              />
            </div>
            {/* Paid event toggle + price + capacity */}
            <div className="md:col-span-2 p-4 rounded-xl border-2 border-slate-100 bg-slate-50 space-y-3">
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={evForm.is_paid}
                  onChange={(e) =>
                    setEvForm((s) => ({
                      ...s,
                      is_paid: e.target.checked,
                      price: e.target.checked ? s.price : "",
                    }))
                  }
                  className="rounded"
                />
                Event Berbayar
              </label>

              {evForm.is_paid && (
                <div className="flex gap-3 pt-1">
                  <div className="flex-1">
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Harga (Rp)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={evForm.price}
                      onChange={(e) =>
                        setEvForm((s) => ({ ...s, price: e.target.value }))
                      }
                      placeholder="150000"
                      className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#272925] transition"
                    />
                  </div>
                  <div className="flex-1">
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Kapasitas Maks
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={evForm.max_capacity}
                      onChange={(e) =>
                        setEvForm((s) => ({
                          ...s,
                          max_capacity: e.target.value,
                        }))
                      }
                      placeholder="50"
                      className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#272925] transition"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Checkboxes Published & Featured — tidak berubah */}
            <div className="flex items-center gap-6">
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={evForm.is_published}
                  onChange={(e) =>
                    setEvForm((s) => ({
                      ...s,
                      is_published: e.target.checked,
                    }))
                  }
                  className="rounded"
                />
                Published
              </label>
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={evForm.highlight}
                  onChange={(e) =>
                    setEvForm((s) => ({ ...s, highlight: e.target.checked }))
                  }
                  className="rounded"
                />
                Featured
              </label>
            </div>
            <div className="md:col-span-2 flex justify-end gap-3 pt-2 border-t">
              <button
                type="button"
                onClick={() => setEvModal(false)}
                className="px-5 py-2 rounded-full border text-sm font-medium text-slate-600 hover:bg-slate-50 transition"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-6 py-2 rounded-full bg-[#272925] text-[#F8F6ED] text-sm font-semibold hover:bg-[#50553C] transition"
              >
                {evEditing ? "Simpan Perubahan" : "Tambah Event"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}

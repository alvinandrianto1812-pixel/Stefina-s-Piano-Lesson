import { useEffect, useRef, useState } from "react";
import { supabase } from "../../../lib/supabaseClient";
import { FiClipboard, FiDollarSign, FiCheck, FiX } from "react-icons/fi";

async function insertPresensi(payload) {
  const { error } = await supabase.from("teacher_attendance").insert([payload]);
  if (error) throw error;
  return { message: "success" };
}

async function deletePresensi(id) {
  const { error } = await supabase
    .from("teacher_attendance")
    .delete()
    .eq("id", id);
  if (error) throw error;
  return { message: "success" };
}

async function insertFinanceRecord(payload) {
  const { error } = await supabase.from("finance_records").insert([payload]);
  if (error) throw error;
  return { message: "success" };
}

async function deleteFinanceRecord(id) {
  const { error } = await supabase
    .from("finance_records")
    .delete()
    .eq("id", id);
  if (error) throw error;
  return { message: "success" };
}

const fmtRupiah = (n) => "Rp " + Number(n || 0).toLocaleString("en-GB");
const fmtTgl = (d) =>
  d ? new Date(d).toLocaleDateString("en-GB", { dateStyle: "medium" }) : "-";

const PENGELUARAN_TYPES = [
  { value: "outcome", label: "General Expense" },
  { value: "salary", label: "Teacher Salary" },
];

const EMPTY_PRESENSI = {
  teacher_id: "",
  tanggal: "",
  hadir: true,
  keterangan: "",
};
const EMPTY_PENGELUARAN = {
  tanggal: "",
  type: "outcome",
  description: "",
  amount: "",
};

export default function AdminFinance() {
  const [teachers, setTeachers] = useState([]);
  const [filterBulan, setFilterBulan] = useState(
    () => new Date().toISOString().slice(0, 7), // "YYYY-MM"
  );

  const [presensiList, setPresensiList] = useState([]);
  const [presensiLoading, setPresensiLoading] = useState(false);
  const [presensiForm, setPresensiForm] = useState(EMPTY_PRESENSI);
  const [presensiBusy, setPresensiBusy] = useState(false);
  const [presensiMsg, setPresensiMsg] = useState(null); // {ok, text}

  const [pengeluaranList, setPengeluaranList] = useState([]);
  const [pengeluaranLoading, setPengeluaranLoading] = useState(false);
  const [pengeluaranForm, setPengeluaranForm] = useState(EMPTY_PENGELUARAN);
  const [pengeluaranBusy, setPengeluaranBusy] = useState(false);
  const [pengeluaranMsg, setPengeluaranMsg] = useState(null);

  const timers = useRef({});

  useEffect(() => {
    fetchTeachers();
    fetchPresensi();
    fetchPengeluaran();
  }, [filterBulan]);

  const isBulanValid = /^\d{4}-\d{2}$/.test(filterBulan);
  const [year, month] = isBulanValid ? filterBulan.split("-") : ["", ""];
  const dateFrom = isBulanValid ? `${year}-${month}-01` : "";
  const dateTo = isBulanValid
    ? new Date(+year, +month, 0).toISOString().slice(0, 10)
    : "";

  async function fetchTeachers() {
    const { data } = await supabase
      .from("teachers")
      .select("id, name")
      .order("sort_order");
    setTeachers(data || []);
  }

  async function fetchPresensi() {
    if (!isBulanValid) return;
    setPresensiLoading(true);
    const { data, error } = await supabase
      .from("teacher_attendance")
      .select("*, teachers(name)")
      .gte("tanggal", dateFrom)
      .lte("tanggal", dateTo)
      .order("tanggal", { ascending: false });
    if (error) console.error("fetch presensi:", error);
    setPresensiList(data || []);
    setPresensiLoading(false);
  }

  async function fetchPengeluaran() {
    if (!isBulanValid) return;
    setPengeluaranLoading(true);
    const { data, error } = await supabase
      .from("finance_records")
      .select("id, type, description, amount, record_date, created_at")
      .in("type", ["outcome", "salary"])
      .gte("record_date", dateFrom)
      .lte("record_date", dateTo)
      .order("record_date", { ascending: false });
    if (error) console.error("fetch pengeluaran:", error);
    setPengeluaranList(data || []);
    setPengeluaranLoading(false);
  }

  function flash(key, ok, text) {
    const setter = key === "presensi" ? setPresensiMsg : setPengeluaranMsg;
    setter({ ok, text });
    clearTimeout(timers.current[key]);
    timers.current[key] = setTimeout(() => setter(null), 4000);
  }

  async function handlePresensiSubmit(e) {
    e.preventDefault();
    if (!presensiForm.teacher_id)
      return flash("presensi", false, "Please select a teacher first.");
    setPresensiBusy(true);
    try {
      const res = await insertPresensi({
        teacher_id: presensiForm.teacher_id,
        tanggal: presensiForm.tanggal,
        hadir: presensiForm.hadir,
        keterangan: presensiForm.keterangan.trim() || null,
      });
      flash(
        "presensi",
        true,
        res.message === "success" ? "Attendance saved." : res.message,
      );
      setPresensiForm(EMPTY_PRESENSI);
      await fetchPresensi();
    } catch (err) {
      flash("presensi", false, err.message || "Failed to save.");
    } finally {
      setPresensiBusy(false);
    }
  }

  async function handleDeletePresensi(id) {
    if (!confirm("Delete this attendance record?")) return;
    try {
      await deletePresensi(id);
      await fetchPresensi();
    } catch (err) {
      flash("presensi", false, err.message);
    }
  }

  async function handlePengeluaranSubmit(e) {
    e.preventDefault();
    const amount = parseFloat(pengeluaranForm.amount);
    if (!pengeluaranForm.tanggal)
      return flash("pengeluaran", false, "Date is required.");
    if (!pengeluaranForm.description.trim())
      return flash("pengeluaran", false, "Description is required.");
    if (!amount || amount <= 0)
      return flash("pengeluaran", false, "Amount must be greater than 0.");

    setPengeluaranBusy(true);
    try {
      const res = await insertFinanceRecord({
        type: pengeluaranForm.type,
        description: pengeluaranForm.description.trim(),
        amount,
        record_date: pengeluaranForm.tanggal,
      });
      flash(
        "pengeluaran",
        true,
        res.message === "success" ? "Expense saved." : res.message,
      );
      setPengeluaranForm(EMPTY_PENGELUARAN);
      await fetchPengeluaran();
    } catch (err) {
      flash("pengeluaran", false, err.message || "Failed to save.");
    } finally {
      setPengeluaranBusy(false);
    }
  }

  async function handleDeletePengeluaran(id) {
    if (!confirm("Delete this expense record?")) return;
    try {
      await deleteFinanceRecord(id);
      await fetchPengeluaran();
    } catch (err) {
      flash("pengeluaran", false, err.message);
    }
  }

  const inp =
    "w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#272925] transition bg-white";
  const lbl = "block text-sm font-medium text-slate-700 mb-1";
  const btn =
    "px-5 py-2 rounded-full bg-[#272925] text-[#F8F6ED] text-sm font-semibold hover:bg-[#50553C] transition disabled:opacity-60 disabled:cursor-not-allowed";

  function Msg({ state }) {
    if (!state) return null;
    const Icon = state.ok ? FiCheck : FiX;
    return (
      <span
        className={`text-sm font-medium inline-flex items-center gap-1 ${state.ok ? "text-green-700" : "text-red-600"}`}
      >
        <Icon style={{ fontSize: "0.9em" }} />
        {state.text}
      </span>
    );
  }

  const typeLabel = (v) =>
    PENGELUARAN_TYPES.find((t) => t.value === v)?.label ?? v;

  return (
    <div className="space-y-10">
      {/* Filter bulan */}
      <div className="flex items-center gap-3">
        <span className="text-sm font-medium text-slate-600">Month:</span>
        <input
          type="month"
          value={filterBulan}
          onChange={(e) => setFilterBulan(e.target.value)}
          className="px-3 py-1.5 border-2 border-slate-200 rounded-lg text-sm focus:outline-none focus:border-[#272925] transition"
        />
      </div>

      {/* ════════════ PRESENSI GURU ════════════ */}
      <section className="space-y-4">
        <h2 className="text-sm font-semibold text-slate-700 uppercase tracking-wider">
          <FiClipboard className="inline mr-2" style={{ fontSize: "0.9em" }} />
          Teacher Attendance
        </h2>

        {/* Form */}
        <div className="bg-white border rounded-xl shadow-sm p-5">
          <form
            onSubmit={handlePresensiSubmit}
            className="grid grid-cols-1 md:grid-cols-2 gap-4"
          >
            <div>
              <label className={lbl}>Teacher *</label>
              <select
                className={inp}
                value={presensiForm.teacher_id}
                onChange={(e) =>
                  setPresensiForm((s) => ({ ...s, teacher_id: e.target.value }))
                }
                required
              >
                <option value="">- Select Teacher -</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={lbl}>Date *</label>
              <input
                type="date"
                className={inp}
                value={presensiForm.tanggal}
                onChange={(e) =>
                  setPresensiForm((s) => ({ ...s, tanggal: e.target.value }))
                }
                required
              />
            </div>

            <div>
              <label className={lbl}>Attendance Status</label>
              <div className="flex gap-5 mt-2">
                {[
                  { v: true, label: "Present" },
                  { v: false, label: "Absent" },
                ].map(({ v, label }) => (
                  <label
                    key={String(v)}
                    className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer select-none"
                  >
                    <input
                      type="radio"
                      checked={presensiForm.hadir === v}
                      onChange={() =>
                        setPresensiForm((s) => ({ ...s, hadir: v }))
                      }
                    />
                    {label}
                  </label>
                ))}
              </div>
            </div>

            <div>
              <label className={lbl}>
                Notes{" "}
                <span className="text-slate-400 font-normal">(optional)</span>
              </label>
              <input
                type="text"
                className={inp}
                value={presensiForm.keterangan}
                onChange={(e) =>
                  setPresensiForm((s) => ({ ...s, keterangan: e.target.value }))
                }
                placeholder="Sick, excused, national holiday…"
              />
            </div>

            <div className="md:col-span-2 flex items-center justify-between gap-4 pt-1">
              <Msg state={presensiMsg} />
              <button
                type="submit"
                disabled={presensiBusy}
                className={`ml-auto ${btn}`}
              >
                {presensiBusy ? "Saving…" : "Save Attendance"}
              </button>
            </div>
          </form>
        </div>

        {/* Tabel */}
        <div className="bg-white border rounded-xl shadow-sm overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3 border-b">
            <span className="text-sm font-semibold text-slate-700">
              Summary for {filterBulan}{" "}
              <span className="text-slate-400 font-normal">
                ({presensiList.length} entries)
              </span>
            </span>
            <button
              onClick={fetchPresensi}
              className="px-3 py-1 rounded border bg-slate-50 hover:bg-slate-100 text-xs font-medium"
            >
              Refresh
            </button>
          </div>

          {presensiLoading ? (
            <p className="p-8 text-center text-sm text-slate-400">Loading…</p>
          ) : presensiList.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-400">
              No attendance records for this month yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b text-xs text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Teacher</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Notes</th>
                    <th className="px-4 py-3 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {presensiList.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/50">
                      <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                        {fmtTgl(p.tanggal)}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-800">
                        {p.teachers?.name ?? "-"}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2.5 py-1 rounded-full text-xs font-medium ${p.hadir ? "bg-green-100 text-green-700" : "bg-red-100 text-red-600"}`}
                        >
                          {p.hadir ? "Present" : "Absent"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-500 text-xs">
                        {p.keterangan || "-"}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <button
                          onClick={() => handleDeletePresensi(p.id)}
                          className="px-3 py-1.5 rounded text-xs font-medium bg-red-50 text-red-600 hover:bg-red-100 transition"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* ════════════ EXPENSES ════════════ */}
      <section className="space-y-4">
        <h2 className="text-sm font-semibold text-slate-700 uppercase tracking-wider">
          <FiDollarSign className="inline mr-2" style={{ fontSize: "0.9em" }} />
          Expenses
        </h2>

        {/* Form */}
        <div className="bg-white border rounded-xl shadow-sm p-5">
          <form
            onSubmit={handlePengeluaranSubmit}
            className="grid grid-cols-1 md:grid-cols-2 gap-4"
          >
            <div>
              <label className={lbl}>Date *</label>
              <input
                type="date"
                className={inp}
                value={pengeluaranForm.tanggal}
                onChange={(e) =>
                  setPengeluaranForm((s) => ({ ...s, tanggal: e.target.value }))
                }
                required
              />
            </div>

            <div>
              <label className={lbl}>Type *</label>
              <select
                className={inp}
                value={pengeluaranForm.type}
                onChange={(e) =>
                  setPengeluaranForm((s) => ({ ...s, type: e.target.value }))
                }
                required
              >
                {PENGELUARAN_TYPES.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className={lbl}>Description *</label>
              <input
                type="text"
                className={inp}
                value={pengeluaranForm.description}
                onChange={(e) =>
                  setPengeluaranForm((s) => ({
                    ...s,
                    description: e.target.value,
                  }))
                }
                placeholder="e.g. April electricity bill, Stefina's salary, printed materials"
                required
              />
            </div>

            <div>
              <label className={lbl}>Amount (Rp) *</label>
              <input
                type="number"
                min="0"
                className={inp}
                value={pengeluaranForm.amount}
                onChange={(e) =>
                  setPengeluaranForm((s) => ({ ...s, amount: e.target.value }))
                }
                placeholder="500000"
                required
              />
            </div>

            <div className="flex items-end">
              <div className="md:col-span-2 flex items-center justify-between gap-4 w-full">
                <Msg state={pengeluaranMsg} />
                <button
                  type="submit"
                  disabled={pengeluaranBusy}
                  className={`ml-auto ${btn}`}
                >
                  {pengeluaranBusy ? "Saving…" : "Save Expense"}
                </button>
              </div>
            </div>
          </form>
        </div>

        {/* Tabel */}
        <div className="bg-white border rounded-xl shadow-sm overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3 border-b">
            <span className="text-sm font-semibold text-slate-700">
              Summary for {filterBulan}{" "}
              <span className="text-slate-400 font-normal">
                ({pengeluaranList.length} entries)
              </span>
            </span>
            <button
              onClick={fetchPengeluaran}
              className="px-3 py-1 rounded border bg-slate-50 hover:bg-slate-100 text-xs font-medium"
            >
              Refresh
            </button>
          </div>

          {pengeluaranLoading ? (
            <p className="p-8 text-center text-sm text-slate-400">Loading…</p>
          ) : pengeluaranList.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-400">
              No expense records for this month yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b text-xs text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Description</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {pengeluaranList.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/50">
                      <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                        {fmtTgl(p.record_date)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2.5 py-1 rounded-full text-xs font-medium ${p.type === "salary" ? "bg-blue-100 text-blue-700" : "bg-orange-100 text-orange-700"}`}
                        >
                          {typeLabel(p.type)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-800">
                        {p.description}
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-slate-800 whitespace-nowrap">
                        {fmtRupiah(p.amount)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <button
                          onClick={() => handleDeletePengeluaran(p.id)}
                          className="px-3 py-1.5 rounded text-xs font-medium bg-red-50 text-red-600 hover:bg-red-100 transition"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

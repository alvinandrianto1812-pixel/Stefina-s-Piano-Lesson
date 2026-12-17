import { useEffect, useState } from "react";
import { supabase } from "../../../lib/supabaseClient";
import {
  currentMonthWIB,
  lastDayOfMonth,
  wibMonthStartIso,
} from "../../../lib/monthRange";
import toast from "react-hot-toast";

const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

// Sumber pemasukan, urutan tampil di rincian Total Pemasukan.
const INCOME_SOURCES = ["Invoice", "Event", "Pendaftaran (legacy)", "Lainnya"];

const fmtRupiah = (n) => "Rp " + Number(n || 0).toLocaleString("id-ID");
// Tanggal ditampilkan dalam WIB, sama dengan batas bulan laporan.
const fmtDate = (d) =>
  new Date(d).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
// payments.created_at bertipe timestamp tanpa zona (jam UTC). Tanpa penanda
// zona, browser membacanya sebagai jam lokal; tambahkan "Z" agar dibaca UTC.
const parseUtcTimestamp = (s) =>
  new Date(/(Z|[+-]\d{2}(:?\d{2})?)$/i.test(s) ? s : `${s}Z`);

export default function OwnerFinance() {
  const [filterBulan, setFilterBulan] = useState(() => currentMonthWIB());
  const [loading, setLoading] = useState(false);
  const [reportData, setReportData] = useState({
    totalOmset: 0,
    totalPengeluaran: 0,
    keuntunganBersih: 0,
    incomeBySource: {},
    eventTanpaNominal: 0,
    transactions: [],
  });

  useEffect(() => {
    fetchReport();
  }, [filterBulan]); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchReport = async () => {
    if (!/^\d{4}-\d{2}$/.test(filterBulan)) return;
    setLoading(true);
    try {
      const [year, month] = filterBulan.split("-");
      // Batas bulan WIB [dateFrom, dateTo) untuk kolom waktu (semua sumber
      // pemasukan). Kolom bertipe date (finance_records, teacher_attendance)
      // tetap memakai rentang tanggal YYYY-MM-DD.
      const dateFrom = wibMonthStartIso(year, month);
      const dateTo = wibMonthStartIso(year, +month + 1);
      const dateFromDate = `${year}-${month}-01`;
      const dateToDate = lastDayOfMonth(year, month);

      // 1. Payments verified (legacy registration)
      const { data: payments, error: errPay } = await supabase
        .from("payments")
        .select("id, amount, created_at")
        .eq("status", "verified")
        .gte("created_at", dateFrom)
        .lt("created_at", dateTo);
      if (errPay) throw errPay;

      // 2. Invoices paid (SPP bulanan)
      const { data: invoices, error: errInv } = await supabase
        .from("invoices")
        .select(
          "id, student_id, amount, paid_at, period_month, period_year, description",
        )
        .eq("status", "paid")
        .gte("paid_at", dateFrom)
        .lt("paid_at", dateTo);
      if (errInv) throw errInv;

      // 2b. Fetch nama murid buat invoice di atas (query terpisah, bukan nested select)
      const studentIds = [
        ...new Set((invoices || []).map((inv) => inv.student_id)),
      ];
      let studentNameMap = {};
      if (studentIds.length > 0) {
        const { data: studentsData, error: errStudents } = await supabase
          .from("students")
          .select("id, full_name")
          .in("id", studentIds);
        if (errStudents) throw errStudents;
        studentNameMap = Object.fromEntries(
          (studentsData || []).map((s) => [s.id, s.full_name]),
        );
      }

      // 2c. Pendaftaran event terverifikasi. amount_paid = nominal yang
      // di-snapshot server saat verifikasi (trigger DB), jadi perubahan harga
      // event sesudahnya tidak mengubah riwayat. Tanggal = verified_at (jam
      // server); baris tanpa verified_at tidak masuk rentang bulan mana pun.
      const { data: eventRegs, error: errEvt } = await supabase
        .from("event_registrations")
        .select(
          "id, full_name, verified_at, amount_paid, event:events(id, title, is_paid)",
        )
        .eq("status", "verified")
        .gte("verified_at", dateFrom)
        .lt("verified_at", dateTo);
      if (errEvt) throw errEvt;

      // 3. Finance records
      const { data: records, error: errRec } = await supabase
        .from("finance_records")
        .select("id, type, amount, record_date, description")
        .gte("record_date", dateFromDate)
        .lte("record_date", dateToDate);
      if (errRec) throw errRec;

      // 4. Presensi guru → salary
      const { data: presensi, error: errPres } = await supabase
        .from("teacher_attendance")
        .select("id, tanggal, teachers(name)")
        .eq("hadir", true)
        .gte("tanggal", dateFromDate)
        .lte("tanggal", dateToDate);
      if (errPres) throw errPres;

      let sumOmset = 0;
      let sumPengeluaran = 0;
      const incomeBySource = {};
      const combinedTrans = [];
      const addIncome = (row) => {
        sumOmset += row.amount;
        incomeBySource[row.source] =
          (incomeBySource[row.source] || 0) + row.amount;
        combinedTrans.push({ ...row, type: "income" });
      };

      for (const p of payments || []) {
        addIncome({
          id: p.id,
          date: parseUtcTimestamp(p.created_at),
          source: "Pendaftaran (legacy)",
          description: "Pembayaran Pendaftaran (legacy)",
          amount: parseFloat(p.amount || 0),
        });
      }

      for (const inv of invoices || []) {
        const namaMurid =
          studentNameMap[inv.student_id] || "Murid tidak ditemukan";
        addIncome({
          id: `inv-${inv.id}`,
          date: new Date(inv.paid_at),
          source: "Invoice",
          description: `SPP ${MONTH_NAMES[inv.period_month - 1]} ${inv.period_year} — ${namaMurid}${inv.description ? ` (${inv.description})` : ""}`,
          amount: parseFloat(inv.amount || 0),
        });
      }

      // Hanya nominal snapshot yang positif yang dihitung. Pendaftar event
      // gratis memang bukan pemasukan; baris lain tanpa nominal positif
      // (mis. event berbayar dengan harga kosong) dihitung untuk catatan.
      let eventTanpaNominal = 0;
      for (const reg of eventRegs || []) {
        const amt = Number(reg.amount_paid);
        if (!(amt > 0)) {
          if (reg.event?.is_paid !== false) eventTanpaNominal += 1;
          continue;
        }
        addIncome({
          id: `evt-${reg.id}`,
          date: new Date(reg.verified_at),
          source: "Event",
          description: `Event: ${reg.event?.title || "Event"} - ${reg.full_name}`,
          amount: amt,
        });
      }

      for (const r of records || []) {
        const amt = parseFloat(r.amount || 0);
        if (r.type === "income") {
          addIncome({
            id: r.id,
            date: new Date(r.record_date),
            source: "Lainnya",
            description: r.description || "Pemasukan Lainnya",
            amount: amt,
          });
        } else {
          sumPengeluaran += amt;
          combinedTrans.push({
            id: r.id,
            date: new Date(r.record_date),
            type: r.type,
            description: r.description || "Pengeluaran",
            amount: amt,
          });
        }
      }

      for (const pr of presensi || []) {
        const amt = 200000;
        sumPengeluaran += amt;
        combinedTrans.push({
          id: `pr-${pr.id}`,
          date: new Date(pr.tanggal),
          type: "salary",
          description: `Gaji Ajar: ${pr.teachers?.name || "Guru"} (Presensi)`,
          amount: amt,
        });
      }

      combinedTrans.sort((a, b) => b.date - a.date);

      setReportData({
        totalOmset: sumOmset,
        totalPengeluaran: sumPengeluaran,
        keuntunganBersih: sumOmset - sumPengeluaran,
        incomeBySource,
        eventTanpaNominal,
        transactions: combinedTrans,
      });
    } catch (err) {
      console.error("fetchReport error:", err);
      toast.error("Gagal memuat laporan: " + err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Filter bulan */}
      <div className="flex items-center gap-3 bg-white border border-slate-200 rounded-xl px-4 py-2 shadow-sm w-fit">
        <span className="text-sm font-medium text-slate-600">Bulan:</span>
        <input
          type="month"
          value={filterBulan}
          onChange={(e) => setFilterBulan(e.target.value)}
          className="px-2 py-1 border-none focus:ring-0 text-sm font-semibold text-[#272925] bg-transparent cursor-pointer"
        />
      </div>

      {loading ? (
        <div className="flex justify-center p-12">
          <div className="animate-pulse flex items-center space-x-2 text-slate-400">
            <div className="w-4 h-4 rounded-full bg-slate-300" />
            <div className="w-4 h-4 rounded-full bg-slate-300" />
            <div className="w-4 h-4 rounded-full bg-slate-300" />
          </div>
        </div>
      ) : (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 lg:gap-6">
            <div className="bg-white rounded-2xl p-5 shadow-[0_4px_20px_-4px_rgba(39,41,37,0.08)] border border-slate-100">
              <p className="text-sm font-semibold text-slate-500 uppercase tracking-wider mb-2">
                Total Pemasukan (Omset)
              </p>
              <h2 className="text-3xl font-bold text-green-600 tracking-tight">
                {fmtRupiah(reportData.totalOmset)}
              </h2>
              {INCOME_SOURCES.some((s) => reportData.incomeBySource[s]) && (
                <ul className="mt-3 space-y-0.5 text-xs text-slate-500">
                  {INCOME_SOURCES.filter(
                    (s) => reportData.incomeBySource[s],
                  ).map((s) => (
                    <li key={s} className="flex justify-between gap-3">
                      <span>{s}</span>
                      <span className="font-semibold text-slate-600">
                        {fmtRupiah(reportData.incomeBySource[s])}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {reportData.eventTanpaNominal > 0 && (
                <p className="mt-2 text-xs text-slate-400">
                  {reportData.eventTanpaNominal} pendaftaran event terverifikasi
                  tanpa nominal tidak dihitung.
                </p>
              )}
            </div>
            <div className="bg-white rounded-2xl p-5 shadow-[0_4px_20px_-4px_rgba(39,41,37,0.08)] border border-slate-100">
              <p className="text-sm font-semibold text-slate-500 uppercase tracking-wider mb-2">
                Total Pengeluaran
              </p>
              <h2 className="text-3xl font-bold text-red-500 tracking-tight">
                {fmtRupiah(reportData.totalPengeluaran)}
              </h2>
            </div>
            <div className="bg-gradient-to-br from-[#272925] to-[#50553C] rounded-2xl p-5 shadow-[0_8px_30px_-4px_rgba(39,41,37,0.4)]">
              <p className="text-sm font-medium text-[#D1A799] uppercase tracking-wider mb-2">
                Keuntungan Bersih
              </p>
              <h2
                className={`text-3xl font-bold tracking-tight ${reportData.keuntunganBersih < 0 ? "text-red-300" : "text-[#F8F6ED]"}`}
              >
                {fmtRupiah(reportData.keuntunganBersih)}
              </h2>
            </div>
          </div>

          {/* Buku besar */}
          <div className="bg-white rounded-2xl shadow-[0_4px_20px_-4px_rgba(39,41,37,0.08)] border border-slate-100 overflow-hidden">
            <div className="px-6 py-5 border-b border-slate-100 bg-slate-50/50">
              <h2 className="text-base font-semibold text-slate-800">
                Buku Besar Transaksi
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table
                className="w-full text-sm text-left"
                style={{ minWidth: 560 }}
              >
                <thead className="bg-[#F8F6ED] text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-6 py-3.5 font-semibold text-xs uppercase tracking-wide">
                      Tanggal
                    </th>
                    <th className="px-6 py-3.5 font-semibold text-xs uppercase tracking-wide">
                      Tipe
                    </th>
                    <th className="px-6 py-3.5 font-semibold text-xs uppercase tracking-wide">
                      Deskripsi
                    </th>
                    <th className="px-6 py-3.5 font-semibold text-xs uppercase tracking-wide text-right">
                      Debit (Masuk)
                    </th>
                    <th className="px-6 py-3.5 font-semibold text-xs uppercase tracking-wide text-right">
                      Kredit (Keluar)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reportData.transactions.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-12 text-center text-slate-400"
                      >
                        Tidak ada transaksi di bulan ini.
                      </td>
                    </tr>
                  ) : (
                    reportData.transactions.map((t, idx) => {
                      const isIncome = t.type === "income";
                      return (
                        <tr
                          key={`${t.id}-${idx}`}
                          className="hover:bg-slate-50/80 transition-colors"
                        >
                          <td className="px-6 py-3 whitespace-nowrap text-slate-500 font-medium">
                            {fmtDate(t.date)}
                          </td>
                          <td className="px-6 py-3">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded text-2xs font-bold uppercase tracking-wider ${
                                isIncome
                                  ? "bg-green-50 text-green-600 border border-green-100"
                                  : t.type === "salary"
                                    ? "bg-blue-50 text-blue-600 border border-blue-100"
                                    : "bg-red-50 text-red-600 border border-red-100"
                              }`}
                            >
                              {t.type}
                            </span>
                            {t.source && (
                              <span
                                className={`block w-fit mt-1 px-2 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap ${
                                  t.source === "Event"
                                    ? "bg-violet-50 text-violet-700 border border-violet-100"
                                    : "bg-slate-50 text-slate-500 border border-slate-100"
                                }`}
                              >
                                {t.source}
                              </span>
                            )}
                          </td>
                          <td className="px-6 py-3 text-slate-800">
                            {t.description}
                          </td>
                          <td className="px-6 py-3 text-right font-semibold text-green-600 whitespace-nowrap">
                            {isIncome ? fmtRupiah(t.amount) : "—"}
                          </td>
                          <td className="px-6 py-3 text-right font-semibold text-red-500 whitespace-nowrap">
                            {!isIncome ? fmtRupiah(t.amount) : "—"}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

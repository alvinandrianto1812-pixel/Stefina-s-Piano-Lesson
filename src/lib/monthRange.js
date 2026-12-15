// Tanggal terakhir sebuah bulan sebagai "YYYY-MM-DD".
// Dibuat dan diformat dalam UTC agar tidak bergeser oleh zona waktu browser:
// new Date(y, m, 0).toISOString() memberi H-1 di WIB/WITA/WIT (UTC+7..+9),
// sehingga hari terakhir bulan tidak ikut terhitung.
// month: 1-12 (angka atau string "01".."12").
export function lastDayOfMonth(year, month) {
  return new Date(Date.UTC(+year, +month, 0)).toISOString().slice(0, 10);
}

// Laporan keuangan memakai bulan WIB (Asia/Jakarta, UTC+7, tanpa DST).
// Awal bulan WIB (tanggal 1 pukul 00.00 WIB) sebagai ISO UTC, mis.
// wibMonthStartIso(2026, 12) = "2026-11-30T17:00:00.000Z".
// month boleh 13 (= Januari tahun berikutnya), jadi rentang satu bulan adalah
// [wibMonthStartIso(y, m), wibMonthStartIso(y, m + 1)).
// Benar untuk kolom timestamptz, dan juga untuk kolom timestamp tanpa zona yang
// menyimpan jam UTC (payments.created_at): PostgreSQL mengabaikan "Z" saat
// meng-cast ke timestamp tanpa zona.
export function wibMonthStartIso(year, month) {
  return new Date(Date.UTC(+year, +month - 1, 1, -7)).toISOString();
}

// "YYYY-MM" bulan berjalan menurut WIB, apa pun zona waktu browser.
export function currentMonthWIB(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const part = (type) => parts.find((p) => p.type === type).value;
  return `${part("year")}-${part("month")}`;
}

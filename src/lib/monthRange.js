// Tanggal terakhir sebuah bulan sebagai "YYYY-MM-DD".
// Dibuat dan diformat dalam UTC agar tidak bergeser oleh zona waktu browser:
// new Date(y, m, 0).toISOString() memberi H-1 di WIB/WITA/WIT (UTC+7..+9),
// sehingga hari terakhir bulan tidak ikut terhitung.
// month: 1-12 (angka atau string "01".."12").
export function lastDayOfMonth(year, month) {
  return new Date(Date.UTC(+year, +month, 0)).toISOString().slice(0, 10);
}

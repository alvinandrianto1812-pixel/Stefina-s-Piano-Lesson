// src/lib/eventTime.js
// Konversi jam event (kolom text events.time_start / time_end) ke format
// 24 jam "HH:MM" yang dipakai <input type="time">.
// Self-check: node scripts/check-event-time.mjs

const TIME_RE =
  /^(\d{1,2})(?:\s*[:.]\s*(\d{2}))?(?::\d{2})?\s*(a\.?\s*m\.?|p\.?\s*m\.?)?$/i;

/**
 * Ubah teks jam bebas ("7:00 PM", "19.00", "19:00:00", "7pm") menjadi "HH:MM".
 * Mengembalikan "" untuk input kosong, dan null bila tidak bisa dibaca
 * (pemanggil wajib mempertahankan nilai aslinya).
 */
export function toTime24(raw) {
  if (raw == null) return "";
  const s = String(raw).trim();
  if (!s) return "";

  const m = s.match(TIME_RE);
  if (!m) return null;

  let hour = Number(m[1]);
  const minute = m[2] === undefined ? 0 : Number(m[2]);
  const meridiem = m[3] ? m[3].replace(/[^ap]/gi, "").toLowerCase() : "";

  // Angka tanpa menit dan tanpa AM/PM ("7") terlalu ambigu.
  if (m[2] === undefined && !meridiem) return null;
  if (minute > 59) return null;

  if (meridiem) {
    if (hour < 1 || hour > 12) return null;
    if (meridiem === "a" && hour === 12) hour = 0;
    if (meridiem === "p" && hour !== 12) hour += 12;
  } else if (hour > 23) {
    return null;
  }

  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/**
 * Siapkan nilai untuk form edit.
 * value  : "HH:MM" untuk <input type="time"> ("" bila kosong/tidak terbaca)
 * legacy : teks asli yang tidak terbaca (null bila tidak ada) — disimpan
 *          kembali apa adanya kecuali admin memilih jam baru atau menghapusnya.
 */
export function splitLegacyTime(raw) {
  const parsed = toTime24(raw);
  if (parsed === null) return { value: "", legacy: String(raw).trim() };
  return { value: parsed, legacy: null };
}

/** Pilihan jam 00–23 untuk <select>. */
export const HOUR_OPTIONS = Array.from({ length: 24 }, (_, i) =>
  String(i).padStart(2, "0"),
);

/**
 * Pilihan menit (langkah 15 menit). Menit yang sudah tersimpan tapi di luar
 * langkah itu (mis. "19:10") ikut dimasukkan agar tidak hilang saat disimpan.
 */
export function minuteOptions(current) {
  const base = ["00", "15", "30", "45"];
  if (current && /^\d{2}$/.test(current) && !base.includes(current)) {
    return [...base, current].sort();
  }
  return base;
}

/**
 * Gabungkan pilihan jam & menit menjadi "HH:MM". Jam kosong = tidak ada jam.
 * Menit kosong dianggap "00".
 */
export function joinTime(hour, minute) {
  if (!hour) return "";
  return `${hour}:${minute || "00"}`;
}

/** Nilai yang dikirim ke database: jam baru, atau teks lama, atau null. */
export function timeForSave(value, legacy) {
  const v = (value || "").trim();
  if (v) return v;
  const l = (legacy || "").trim();
  return l || null;
}

/**
 * scripts/check-month-range.mjs
 * Self-check untuk src/lib/monthRange.js (tanpa test framework).
 * Jalankan: node scripts/check-month-range.mjs
 */

import assert from "node:assert/strict";
import {
  currentMonthWIB,
  lastDayOfMonth,
  wibMonthStartIso,
} from "../src/lib/monthRange.js";

const cases = [
  // year, month (seperti dari <input type="month">), expected
  ["2026", "12", "2026-12-31"],
  ["2026", "11", "2026-11-30"],
  ["2026", "01", "2026-01-31"],
  ["2026", "02", "2026-02-28"],
  ["2028", "02", "2028-02-29"],
  ["2100", "02", "2100-02-28"],
  [2026, 4, "2026-04-30"],
];

// Awal bulan WIB (00.00 Asia/Jakarta) dalam UTC. month 13 = Januari tahun berikutnya.
const wibStartCases = [
  ["2026", "12", "2026-11-30T17:00:00.000Z"],
  ["2026", 13, "2026-12-31T17:00:00.000Z"],
  ["2026", "01", "2025-12-31T17:00:00.000Z"],
  ["2028", "03", "2028-02-29T17:00:00.000Z"],
  [2026, 7, "2026-06-30T17:00:00.000Z"],
];

// Bulan berjalan menurut WIB di sekitar pergantian bulan.
const wibNowCases = [
  ["2026-11-30T16:59:59.999Z", "2026-11"], // 30 Nov 23.59 WIB
  ["2026-11-30T17:00:00.000Z", "2026-12"], // 1 Des 00.00 WIB
  ["2026-12-31T16:59:59.999Z", "2026-12"],
  ["2026-12-31T17:00:00.000Z", "2027-01"], // tahun baru WIB, masih 31 Des di UTC
];

// Zona waktu browser yang mungkin; offset = getTimezoneOffset() pada 15 Jan.
const zones = [
  ["Asia/Jakarta", -420],
  ["Asia/Makassar", -480],
  ["Asia/Jayapura", -540],
  ["UTC", 0],
  ["America/Los_Angeles", 480],
  ["Pacific/Kiritimati", -840],
];

for (const [tz, offset] of zones) {
  process.env.TZ = tz;
  // Pastikan pergantian zona benar-benar berlaku, supaya cek ini tidak lolos kosong.
  assert.equal(new Date(Date.UTC(2026, 0, 15)).getTimezoneOffset(), offset, `TZ ${tz} tidak aktif`);
  for (const [y, m, expected] of cases) {
    assert.equal(lastDayOfMonth(y, m), expected, `${tz}: lastDayOfMonth(${y}, ${m})`);
  }
  for (const [y, m, expected] of wibStartCases) {
    assert.equal(wibMonthStartIso(y, m), expected, `${tz}: wibMonthStartIso(${y}, ${m})`);
  }
  for (const [instant, expected] of wibNowCases) {
    assert.equal(currentMonthWIB(new Date(instant)), expected, `${tz}: currentMonthWIB(${instant})`);
  }
}

console.log(
  `monthRange: ${zones.length * (cases.length + wibStartCases.length + wibNowCases.length + 1)} checks passed.`,
);

/**
 * scripts/check-month-range.mjs
 * Self-check untuk src/lib/monthRange.js (tanpa test framework).
 * Jalankan: node scripts/check-month-range.mjs
 */

import assert from "node:assert/strict";
import { lastDayOfMonth } from "../src/lib/monthRange.js";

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
}

console.log(`monthRange: ${zones.length * (cases.length + 1)} checks passed.`);

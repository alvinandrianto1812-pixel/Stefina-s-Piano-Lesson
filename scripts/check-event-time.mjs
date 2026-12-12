/**
 * scripts/check-event-time.mjs
 * Self-check untuk src/lib/eventTime.js (tanpa test framework).
 * Jalankan: node scripts/check-event-time.mjs
 */

import assert from "node:assert/strict";
import {
  toTime24,
  splitLegacyTime,
  timeForSave,
  HOUR_OPTIONS,
  minuteOptions,
  joinTime,
} from "../src/lib/eventTime.js";

const cases = [
  // input, expected
  ["7:00 PM", "19:00"],
  ["9:30 PM", "21:30"],
  ["7:00 pm", "19:00"],
  ["7 PM", "19:00"],
  ["7pm", "19:00"],
  ["7.30 p.m.", "19:30"],
  ["12:00 AM", "00:00"],
  ["12:15 PM", "12:15"],
  ["12 am", "00:00"],
  ["19.00", "19:00"],
  ["19:00", "19:00"],
  ["19:00:00", "19:00"],
  ["9:05", "09:05"],
  ["09.05", "09:05"],
  ["0:00", "00:00"],
  ["  18:45  ", "18:45"],
  ["", ""],
  [null, ""],
  [undefined, ""],
  // tidak terbaca -> null (nilai asli harus dipertahankan pemanggil)
  ["7", null],
  ["19", null],
  ["24:00", null],
  ["13:00 PM", null],
  ["0:30 AM", null],
  ["7:60 PM", null],
  ["sekitar jam 7", null],
  ["19.00 WIB", null],
  ["7:00 - 9:00 PM", null],
  ["TBA", null],
];

let failed = 0;
for (const [input, expected] of cases) {
  const got = toTime24(input);
  try {
    assert.equal(got, expected);
  } catch {
    failed++;
    console.error(`FAIL toTime24(${JSON.stringify(input)}) -> ${JSON.stringify(got)}, expected ${JSON.stringify(expected)}`);
  }
}

// Round-trip edit -> save: nilai lama tidak boleh hilang.
const roundTrip = [
  ["7:00 PM", "19:00"],
  ["19.00", "19:00"],
  ["TBA", "TBA"],
  ["19.00 WIB", "19.00 WIB"],
  ["", null],
  [null, null],
];
for (const [stored, expectedSaved] of roundTrip) {
  const { value, legacy } = splitLegacyTime(stored);
  const saved = timeForSave(value, legacy);
  try {
    assert.equal(saved, expectedSaved);
  } catch {
    failed++;
    console.error(`FAIL round-trip ${JSON.stringify(stored)} -> ${JSON.stringify(saved)}, expected ${JSON.stringify(expectedSaved)}`);
  }
}

// Jam baru yang dipilih admin menggantikan teks lama.
assert.equal(timeForSave("20:00", "TBA"), "20:00");

// Picker select jam/menit (24 jam).
assert.equal(HOUR_OPTIONS.length, 24);
assert.equal(HOUR_OPTIONS[0], "00");
assert.equal(HOUR_OPTIONS[23], "23");
assert.deepEqual(minuteOptions(""), ["00", "15", "30", "45"]);
assert.deepEqual(minuteOptions("30"), ["00", "15", "30", "45"]);
// Menit di luar langkah 15 menit tetap tersedia (tidak hilang saat disimpan).
assert.deepEqual(minuteOptions("10"), ["00", "10", "15", "30", "45"]);
assert.equal(joinTime("", "30"), "");
assert.equal(joinTime("19", ""), "19:00");
assert.equal(joinTime("07", "45"), "07:45");
// "7:10 PM" lama -> dibuka di form -> disimpan tanpa berubah menit.
{
  const { value } = splitLegacyTime("7:10 PM");
  const [h, m] = value.split(":");
  assert.ok(HOUR_OPTIONS.includes(h));
  assert.ok(minuteOptions(m).includes(m));
  assert.equal(timeForSave(joinTime(h, m), null), "19:10");
}
const extraChecks = 12;

if (failed) {
  console.error(`\n${failed} check(s) failed.`);
  process.exit(1);
}
console.log(
  `eventTime: ${cases.length + roundTrip.length + 1 + extraChecks} checks passed.`,
);

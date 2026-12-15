-- =============================================================
-- ROLLBACK untuk: migration-event-amount-snapshot.sql
-- TUJUAN: mematikan snapshot nominal event dan penjaga hapus event bila
--   alur verifikasi / hapus event bermasalah di produksi.
--   Yang dihapus (default):
--   1. trigger trg_event_registrations_zz_amount_snapshot + fungsi
--      public.snapshot_event_reg_amount()
--   2. trigger trg_events_zz_guard_paid_delete + fungsi
--      public.guard_events_paid_delete()
--   TIDAK dihapus (default): kolom event_registrations.amount_paid beserta
--   CHECK-nya dan isinya. Klien baru (OwnerFinance.jsx) membaca kolom ini;
--   menghapusnya membuat laporan Finance GAGAL dimuat. Nominal yang sudah
--   dibekukan tetap terbaca.
--   OPSIONAL: DROP COLUMN di STEP 1, HANYA setelah klien dikembalikan ke versi
--   yang tidak membaca amount_paid. Nominal snapshot hilang permanen.
--   TIDAK otomatis dikembalikan: TRUNCATE, TRIGGER, REFERENCES pada events dan
--   event_registrations untuk anon/authenticated. Tidak dipakai klien;
--   membiarkannya tercabut aman dan lebih ketat. OPSIONAL: buka komentar baris
--   GRANT di STEP 1 hanya bila baris INFO C06 test fase 'pre' menunjukkan hak
--   itu memang ada sebelum migrasi dan ada alasan nyata.
-- PERINGATAN, selama rollback berlaku:
--   * Verifikasi baru TIDAK mengisi amount_paid (NULL): tidak dihitung di
--     Finance (muncul di catatan "tanpa nominal"), dan verified_at kembali
--     memakai jam browser.
--   * Admin/owner bisa menulis amount_paid sendiri dari console browser
--     (mengubah angka pemasukan di Finance).
--   * Event dengan pembayaran terverifikasi BISA dihapus lagi, dan FK CASCADE
--     ikut menghapus riwayat pemasukannya.
--   Pakai hanya darurat, lalu perbaiki dan jalankan migrasi lagi (backfill
--   migrasi mengisi baris verified yang amount_paid-nya NULL dari harga
--   SAAT ITU).
-- Seluruh rollback dalam satu transaksi BEGIN ... COMMIT. Aman dijalankan ulang.
-- [R4] Jalankan file UTUH. Jika editor melapor "current transaction is
--   aborted", jalankan `ROLLBACK;` sendirian. Andalkan SELECT verifikasi di akhir.
-- Jalankan di Supabase: Dashboard → SQL Editor → New query
-- =============================================================

BEGIN;
SET LOCAL lock_timeout = '5s';   -- [S1]

-- STEP 1 — hapus trigger dulu, baru fungsinya (tanpa CASCADE)
DROP TRIGGER IF EXISTS trg_event_registrations_zz_amount_snapshot ON public.event_registrations;
DROP FUNCTION IF EXISTS public.snapshot_event_reg_amount();
DROP TRIGGER IF EXISTS trg_events_zz_guard_paid_delete ON public.events;
DROP FUNCTION IF EXISTS public.guard_events_paid_delete();
-- OPSIONAL (lihat header; HANYA setelah klien tidak lagi membaca amount_paid):
-- ALTER TABLE public.event_registrations DROP COLUMN IF EXISTS amount_paid;
-- OPSIONAL (lihat header; hanya bila INFO C06 fase 'pre' menunjukkan hak ini ada sebelum migrasi):
-- GRANT TRUNCATE, TRIGGER, REFERENCES ON public.events TO anon, authenticated;
-- GRANT TRUNCATE, TRIGGER, REFERENCES ON public.event_registrations TO anon, authenticated;

-- STEP 2 — ASSERT sebelum COMMIT: kedua trigger dan fungsi sudah hilang
DO $$
DECLARE
  v_fail text[] := ARRAY[]::text[];
BEGIN
  IF EXISTS (SELECT 1 FROM pg_trigger t
              WHERE (t.tgrelid = 'public.event_registrations'::regclass
                     AND t.tgname = 'trg_event_registrations_zz_amount_snapshot')
                 OR (t.tgrelid = 'public.events'::regclass
                     AND t.tgname = 'trg_events_zz_guard_paid_delete')) THEN
    v_fail := v_fail || text 'trigger masih ada';
  END IF;
  IF to_regprocedure('public.snapshot_event_reg_amount()') IS NOT NULL
     OR to_regprocedure('public.guard_events_paid_delete()') IS NOT NULL THEN
    v_fail := v_fail || text 'fungsi masih ada';
  END IF;
  IF cardinality(v_fail) > 0 THEN
    RAISE EXCEPTION 'ROLLBACK ASSERT GAGAL, transaksi dibatalkan. %', array_to_string(v_fail, ' | ');
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- STEP 3 — Verifikasi (read-only, setelah COMMIT)
--   Harapan: 'trigger' hanya trg_event_registrations_updated_at;
--   'fungsi' = false untuk keduanya; 'kolom' amount_paid masih ada
--   (kecuali DROP COLUMN opsional dijalankan).
SELECT 'trigger' AS jenis, t.tgrelid::regclass::text || ' ' || t.tgname AS nama, pg_get_triggerdef(t.oid) AS detail
FROM pg_trigger t
WHERE t.tgrelid IN ('public.events'::regclass, 'public.event_registrations'::regclass) AND NOT t.tgisinternal
UNION ALL
SELECT 'fungsi', f.sig, (to_regprocedure(f.sig) IS NOT NULL)::text
FROM unnest(ARRAY['public.snapshot_event_reg_amount()', 'public.guard_events_paid_delete()']) AS f(sig)
UNION ALL
SELECT 'kolom', 'event_registrations.amount_paid',
       coalesce((SELECT format_type(a.atttypid, a.atttypmod) FROM pg_attribute a
                  WHERE a.attrelid = 'public.event_registrations'::regclass
                    AND a.attname = 'amount_paid' AND NOT a.attisdropped), 'TIDAK ADA')
ORDER BY 1, 2;

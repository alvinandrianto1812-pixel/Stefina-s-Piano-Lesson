-- =============================================================
-- ROLLBACK untuk: migration-invoice-guard.sql
-- TUJUAN: menghapus guard bila alur invoice bermasalah di produksi.
--   Yang dihapus: trigger trg_invoices_zz_guard_non_admin dan fungsi
--   public.guard_invoices_non_admin().
--   TIDAK otomatis dikembalikan: TRUNCATE, TRIGGER, REFERENCES pada
--   public.invoices untuk anon/authenticated yang dicabut migrasi. Hak ini
--   tidak dipakai klien, jadi membiarkannya tercabut aman dan lebih ketat.
--   OPSIONAL: hanya bila baris "INFO C07" dari test-invoice-guard.sql fase
--   'pre' menunjukkan hak itu memang ADA sebelum migrasi DAN Anda ingin
--   keadaan persis seperti semula, buka komentar baris GRANT di STEP 1.
--   Hal lain tidak diubah oleh migrasi (policy, trg_invoices_updated_at, data,
--   generate_invoice_h7 dan cron tidak disentuh), jadi tidak perlu dikembalikan.
-- PERINGATAN: menjalankan file ini MEMBUKA KEMBALI celah AUDIT-portal #2:
--   murid bisa menandai invoice-nya sendiri 'paid' dan mengubah amount dari
--   console browser. Pakai hanya darurat, lalu perbaiki dan jalankan migrasi lagi.
-- Seluruh rollback dalam satu transaksi BEGIN ... COMMIT.
-- [R4] Jalankan file UTUH. Jika editor melapor "current transaction is
--   aborted", jalankan `ROLLBACK;` sendirian. Andalkan SELECT verifikasi di akhir.
-- Jalankan di Supabase: Dashboard → SQL Editor → New query
-- =============================================================

BEGIN;
SET LOCAL lock_timeout = '5s';   -- [S1]

-- STEP 1 — hapus trigger dulu, baru fungsinya (tanpa CASCADE)
DROP TRIGGER IF EXISTS trg_invoices_zz_guard_non_admin ON public.invoices;
DROP FUNCTION IF EXISTS public.guard_invoices_non_admin();
-- OPSIONAL (lihat header; hanya bila INFO C07 fase 'pre' menunjukkan hak ini ada sebelum migrasi):
-- GRANT TRUNCATE, TRIGGER, REFERENCES ON public.invoices TO anon, authenticated;

-- STEP 2 — ASSERT sebelum COMMIT: trigger dan fungsi guard sudah hilang
DO $$
DECLARE
  v_fail text[] := ARRAY[]::text[];
BEGIN
  IF EXISTS (SELECT 1 FROM pg_trigger t
              WHERE t.tgrelid = 'public.invoices'::regclass
                AND t.tgname = 'trg_invoices_zz_guard_non_admin') THEN
    v_fail := v_fail || text 'trigger guard masih ada';
  END IF;
  IF to_regprocedure('public.guard_invoices_non_admin()') IS NOT NULL THEN
    v_fail := v_fail || text 'fungsi guard masih ada';
  END IF;
  IF cardinality(v_fail) > 0 THEN
    RAISE EXCEPTION 'ROLLBACK ASSERT GAGAL, transaksi dibatalkan. %', array_to_string(v_fail, ' | ');
  END IF;
END $$;

COMMIT;

-- STEP 3 — Verifikasi (read-only, setelah COMMIT)
--   Harapan: 'trigger' tidak lagi memuat trg_invoices_zz_guard_non_admin;
--   'fungsi_guard' = false.
--   Info saja: 'policy' (harusnya 3 policy yang sama seperti sebelum migrasi),
--   'grant' (tanpa TRUNCATE/REFERENCES/TRIGGER untuk anon/authenticated,
--   kecuali baris GRANT opsional di STEP 1 dijalankan).
SELECT 'trigger' AS jenis, t.tgname::text AS nama, pg_get_triggerdef(t.oid) AS detail
FROM pg_trigger t
WHERE t.tgrelid = 'public.invoices'::regclass AND NOT t.tgisinternal
UNION ALL
SELECT 'fungsi_guard', 'public.guard_invoices_non_admin()',
       (to_regprocedure('public.guard_invoices_non_admin()') IS NOT NULL)::text
UNION ALL
SELECT 'policy', p.policyname::text, p.cmd || ' ' || p.roles::text
FROM pg_policies p
WHERE p.schemaname = 'public' AND p.tablename = 'invoices'
UNION ALL
SELECT 'grant', r.rolname::text,
       coalesce((SELECT string_agg(pr.priv, ',' ORDER BY pr.ord)
                   FROM unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'])
                        WITH ORDINALITY AS pr(priv, ord)
                  WHERE has_table_privilege(r.oid, 'public.invoices', pr.priv)), '-')
FROM pg_roles r
WHERE r.rolname IN ('anon', 'authenticated', 'service_role')
ORDER BY 1, 2;

-- =============================================================
-- ROLLBACK untuk: migration-invoice-cron-lockdown.sql
-- TUJUAN: menghidupkan lagi pembuatan invoice otomatis H-7 dan/atau
--   mengembalikan search_path generate_invoice_h7 bila bermasalah.
--   Yang dikembalikan (default):
--   1. search_path generate_invoice_h7: ALTER FUNCTION ... RESET search_path
--      (proconfig kembali NULL seperti sebelum migrasi). Isi fungsi tidak disentuh.
--   2. Cron 'generate-invoice-h7-daily' diaktifkan lagi lewat
--      cron.alter_job(<jobid>, NULL, NULL, NULL, NULL, true), dicari lewat
--      jobname. Dilewati bila job atau pg_cron tidak ada; bila sudah aktif
--      tidak diubah.
--   TIDAK otomatis dikembalikan: EXECUTE untuk PUBLIC/anon/authenticated pada
--   generate_invoice_h7() dan refresh_available_slots(integer). Cron berjalan
--   sebagai postgres (pemilik fungsi), jadi TIDAK butuh grant ini untuk hidup
--   lagi, dan tidak ada pemanggil di klien (src/ hanya memanggil rpc
--   register_event dan submit_registration; grep 2026-12-13). Membiarkannya
--   tercabut aman dan lebih ketat.
--   OPSIONAL: hanya bila baris K08/R07 test-invoice-cron-lockdown.sql fase
--   'pre' menunjukkan hak itu memang ADA sebelum migrasi DAN ada alasan nyata
--   (mis. pemanggil RPC di luar repo ini yang rusak), buka komentar baris
--   GRANT di STEP 1.
--   >>> PERINGATAN GRANT OPSIONAL: baris itu MEMBUKA KEMBALI
--   POST /rest/v1/rpc/generate_invoice_h7 untuk SIAPA PUN TANPA LOGIN. Fungsi
--   itu SECURITY DEFINER milik postgres yang menulis public.invoices,
--   melewati RLS dan guard invoice. refresh_available_slots juga terbuka lagi
--   untuk anon (lewat PUBLIC) dan authenticated. Advisor
--   anon/authenticated_security_definer_function_executable muncul lagi. <<<
-- PERINGATAN langkah 2: cron menghidupkan lagi pembuatan invoice OTOMATIS
--   setiap hari (jadwal '0 1 * * *' menurut zona waktu pg_cron; di Supabase
--   umumnya UTC = 08.00 WIB) untuk murid aktif dengan monthly_fee, padahal
--   keputusan saat ini invoice dibuat manual per invoice. Murid yang sudah
--   punya invoice untuk periode itu dilewati (EXISTS di body + unique index
--   (student_id, period_month, period_year)), tetapi nominalnya diambil dari
--   students.monthly_fee, bukan dari tarif manual.
-- PERINGATAN langkah 1: advisor function_search_path_mutable untuk
--   generate_invoice_h7 muncul lagi (SECURITY DEFINER tanpa search_path tetap).
-- Hal lain tidak diubah oleh migrasi (isi fungsi, search_path
--   refresh_available_slots, cron lain, data), jadi tidak perlu dikembalikan.
-- Seluruh rollback dalam satu transaksi BEGIN ... COMMIT. Aman dijalankan ulang.
-- [R4] Jalankan file UTUH. Jika editor melapor "current transaction is
--   aborted", jalankan `ROLLBACK;` sendirian. Andalkan SELECT verifikasi di akhir.
-- Jalankan di Supabase: Dashboard → SQL Editor → New query
-- =============================================================

BEGIN;
SET LOCAL lock_timeout = '5s';   -- [S1]

-- STEP 0 — PREFLIGHT: fungsi ada, role ini pemiliknya, dan job cron (bila ada)
--          bisa diubah oleh role ini (cron.alter_job butuh pemilik job)
DO $$
DECLARE
  c_job     constant text := 'generate-invoice-h7-daily';
  v_missing text[] := ARRAY[]::text[];
  v_gen     oid := to_regprocedure('public.generate_invoice_h7()');
  v_n       integer;
  v_user    text;
BEGIN
  IF v_gen IS NULL THEN
    v_missing := v_missing || text 'fungsi public.generate_invoice_h7() tidak ada';
  ELSIF NOT pg_has_role((SELECT p.proowner FROM pg_proc p WHERE p.oid = v_gen), 'MEMBER') THEN
    v_missing := v_missing || ('role ' || current_user || ' bukan pemilik generate_invoice_h7 (jalankan sebagai postgres)');
  END IF;
  IF to_regclass('cron.job') IS NOT NULL THEN
    SELECT count(*), min(cj.username::text) INTO v_n, v_user
      FROM cron.job cj WHERE cj.jobname = c_job;
    IF v_n > 1 THEN
      v_missing := v_missing || ('ada ' || v_n || ' job cron bernama ' || c_job);
    ELSIF v_n = 1 AND v_user IS DISTINCT FROM current_user::text THEN
      v_missing := v_missing || ('job ' || c_job || ' milik ' || v_user || ', file dijalankan sebagai ' || current_user);
    ELSIF v_n = 1 AND to_regprocedure('cron.alter_job(bigint,text,text,text,text,boolean)') IS NULL THEN
      v_missing := v_missing || text 'cron.alter_job(bigint, text, text, text, text, boolean) tidak ada';
    END IF;
  END IF;
  IF cardinality(v_missing) > 0 THEN
    RAISE EXCEPTION 'ROLLBACK PREFLIGHT GAGAL, tidak ada perubahan. %', array_to_string(v_missing, '; ');
  END IF;
END $$;

-- STEP 1 — search_path kembali tidak dikunci (proconfig NULL seperti semula)
ALTER FUNCTION public.generate_invoice_h7() RESET search_path;
-- OPSIONAL (lihat header + PERINGATAN; hanya bila K08/R07 fase 'pre' menunjukkan hak ini ada sebelum migrasi):
-- GRANT EXECUTE ON FUNCTION public.generate_invoice_h7() TO PUBLIC, anon, authenticated;
-- GRANT EXECUTE ON FUNCTION public.refresh_available_slots(integer) TO PUBLIC, authenticated;

-- STEP 2 — cron aktif lagi (urutan argumen: job_id, schedule, command,
--          database, username, active; NULL = tidak diubah)
DO $$
DECLARE
  c_job    constant text := 'generate-invoice-h7-daily';
  v_id     bigint;
  v_active boolean;
BEGIN
  IF to_regclass('cron.job') IS NULL THEN
    PERFORM set_config('rb.lockdown_cron', 'pg_cron tidak terpasang: dilewati', false);
    RETURN;
  END IF;
  SELECT cj.jobid, cj.active INTO v_id, v_active FROM cron.job cj WHERE cj.jobname = c_job;
  IF v_id IS NULL THEN
    PERFORM set_config('rb.lockdown_cron', 'job ' || c_job || ' tidak ada: dilewati (buat ulang manual bila perlu)', false);
  ELSIF NOT v_active THEN
    PERFORM cron.alter_job(v_id, NULL::text, NULL::text, NULL::text, NULL::text, true);
    PERFORM set_config('rb.lockdown_cron', 'job ' || c_job || ' DIAKTIFKAN lagi', false);
  ELSE
    PERFORM set_config('rb.lockdown_cron', 'job ' || c_job || ' sudah aktif: tidak diubah', false);
  END IF;
END $$;

-- STEP 3 — ASSERT sebelum COMMIT
--   a. proconfig generate_invoice_h7 tanpa search_path; tetap SECURITY DEFINER owner postgres
--   b. postgres & service_role tetap punya EXECUTE kedua fungsi
--   c. job cron (bila ada) aktif, dan pemiliknya punya EXECUTE generate_invoice_h7
DO $$
DECLARE
  c_job  constant text := 'generate-invoice-h7-daily';
  v_fail text[] := ARRAY[]::text[];
  v_gen  oid := to_regprocedure('public.generate_invoice_h7()');
  v_slot oid := to_regprocedure('public.refresh_available_slots(integer)');
  v_user text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc p, unnest(p.proconfig) AS c(cfg)
              WHERE p.oid = v_gen AND c.cfg LIKE 'search\_path=%') THEN
    v_fail := v_fail || text 'a. search_path generate_invoice_h7 masih terkunci';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc p
                  WHERE p.oid = v_gen AND p.prosecdef AND pg_get_userbyid(p.proowner) = 'postgres') THEN
    v_fail := v_fail || text 'a. generate_invoice_h7 bukan SECURITY DEFINER owner postgres';
  END IF;
  IF NOT has_function_privilege('postgres', v_gen, 'EXECUTE')
     OR NOT has_function_privilege('service_role', v_gen, 'EXECUTE') THEN
    v_fail := v_fail || text 'b. postgres/service_role tanpa EXECUTE generate_invoice_h7';
  END IF;
  IF v_slot IS NOT NULL
     AND (NOT has_function_privilege('postgres', v_slot, 'EXECUTE')
          OR NOT has_function_privilege('service_role', v_slot, 'EXECUTE')) THEN
    v_fail := v_fail || text 'b. postgres/service_role tanpa EXECUTE refresh_available_slots';
  END IF;
  IF to_regclass('cron.job') IS NOT NULL THEN
    SELECT cj.username::text INTO v_user FROM cron.job cj WHERE cj.jobname = c_job;
    IF EXISTS (SELECT 1 FROM cron.job cj WHERE cj.jobname = c_job AND NOT cj.active) THEN
      v_fail := v_fail || ('c. job ' || c_job || ' masih nonaktif');
    END IF;
    IF v_user IS NOT NULL AND NOT has_function_privilege(v_user, v_gen, 'EXECUTE') THEN
      v_fail := v_fail || ('c. pemilik job ' || c_job || ' (' || v_user || ') tanpa EXECUTE generate_invoice_h7');
    END IF;
  END IF;
  IF cardinality(v_fail) > 0 THEN
    RAISE EXCEPTION 'ROLLBACK ASSERT GAGAL, transaksi dibatalkan. %', array_to_string(v_fail, ' | ');
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- STEP 4 — Verifikasi (read-only, setelah COMMIT)
--   Harapan:
--   * 'cron_aksi' : job generate-invoice-h7-daily DIAKTIFKAN lagi
--   * 'cron'      : generate-invoice-h7-daily username=postgres active=true schedule=0 1 * * *
--   * 'fungsi'    : generate_invoice_h7(): config=- (search_path tidak dikunci lagi)
--                   exec (PUBLIC/anon/authenticated/service_role/postgres)
--                   = false/false/false/true/true, kecuali GRANT opsional di
--                   STEP 1 dijalankan (maka true/true/true/true/true; refresh:
--                   true/true/true/true/true)
--   * 'acl'       : md5_src sama dengan sebelum rollback (isi tidak disentuh)
DO $$
DECLARE
  v text;
BEGIN
  BEGIN
    IF to_regclass('cron.job') IS NULL THEN
      v := 'pg_cron tidak terpasang';
    ELSE
      SELECT string_agg(coalesce(cj.jobname::text, cj.jobid::text) || ' username=' || cj.username::text
                        || ' active=' || cj.active::text || ' schedule=' || cj.schedule, ' | ' ORDER BY cj.jobid)
        INTO v
        FROM cron.job cj
       WHERE cj.command ~* '\m(generate_invoice_h7|refresh_available_slots)\M';
      v := coalesce(v, 'tidak ada job yang memanggil kedua fungsi');
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v := 'cron.job tidak terbaca (' || SQLSTATE || ')';
  END;
  PERFORM set_config('rb.lockdown_cron_now', v, false);
END $$;

SELECT 'cron_aksi' AS jenis, 'STEP 2' AS nama,
       coalesce(nullif(current_setting('rb.lockdown_cron', true), ''), '(tidak ada)') AS detail,
       '' AS ekstra
UNION ALL
SELECT 'cron', 'job', coalesce(nullif(current_setting('rb.lockdown_cron_now', true), ''), '(tidak ada)'), ''
UNION ALL
SELECT 'fungsi', p.oid::regprocedure::text,
       'secdef=' || p.prosecdef::text || ' owner=' || pg_get_userbyid(p.proowner)::text
         || ' config=' || coalesce(array_to_string(p.proconfig, ','), '-'),
       'exec=' || has_function_privilege('public', p.oid, 'EXECUTE')::text
         || '/' || has_function_privilege('anon', p.oid, 'EXECUTE')::text
         || '/' || has_function_privilege('authenticated', p.oid, 'EXECUTE')::text
         || '/' || has_function_privilege('service_role', p.oid, 'EXECUTE')::text
         || '/' || has_function_privilege('postgres', p.oid, 'EXECUTE')::text
FROM pg_proc p
WHERE p.pronamespace = 'public'::regnamespace
  AND p.proname IN ('generate_invoice_h7', 'refresh_available_slots')
UNION ALL
SELECT 'acl', p.oid::regprocedure::text, coalesce(p.proacl::text, '(NULL = hak default)'),
       'md5_src=' || md5(p.prosrc)
FROM pg_proc p
WHERE p.pronamespace = 'public'::regnamespace
  AND p.proname IN ('generate_invoice_h7', 'refresh_available_slots')
ORDER BY 1, 2;

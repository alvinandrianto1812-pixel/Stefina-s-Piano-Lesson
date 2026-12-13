-- =============================================================
-- Migration: Kunci fungsi cron invoice + matikan cron generate-invoice-h7-daily
-- MASALAH: RLS-CHECK.md B3, B4, P11 + advisor keamanan
--   (anon_security_definer_function_executable,
--    authenticated_security_definer_function_executable,
--    function_search_path_mutable).
--   * public.generate_invoice_h7() adalah SECURITY DEFINER milik postgres dan
--     EXECUTE-nya terbuka untuk PUBLIC, anon, authenticated. Siapa pun, TANPA
--     login, bisa memanggil POST /rest/v1/rpc/generate_invoice_h7 dan fungsi itu
--     menulis public.invoices sebagai postgres (melewati RLS dan guard
--     trg_invoices_zz_guard_non_admin). search_path-nya tidak dikunci
--     (proconfig NULL) padahal body memakai nama tabel tanpa schema
--     (students, invoices).
--   * public.refresh_available_slots(integer): SECURITY DEFINER milik postgres,
--     EXECUTE untuk PUBLIC (berarti anon juga) dan authenticated. Tabel
--     public.available_slots tidak ada, jadi fungsi ini selalu gagal dan cron
--     refresh-slots-daily gagal setiap hari.
--   * Cron generate-invoice-h7-daily ('0 1 * * *', SELECT generate_invoice_h7();)
--     masih aktif, padahal invoice baru kini dibuat manual per invoice
--     (keputusan user).
-- FIX (satu transaksi, idempoten):
--   a. REVOKE EXECUTE ON FUNCTION public.generate_invoice_h7()
--        FROM PUBLIC, anon, authenticated.
--      Yang tetap punya EXECUTE: postgres (pemilik; dipakai pg_cron dan SQL
--      Editor) dan service_role (edge function; saat ini tidak ada pemanggil).
--   b. ALTER FUNCTION public.generate_invoice_h7() SET search_path = public, pg_temp.
--      public wajib ada (body memakai students/invoices tanpa schema). pg_temp
--      ditaruh TERAKHIR sesuai dokumentasi PostgreSQL "Writing SECURITY DEFINER
--      Functions Safely", agar tabel sementara tidak bisa membayangi
--      students/invoices. pg_catalog tetap dicari paling dulu (implisit).
--      Isi fungsi TIDAK diubah (STEP 4 membuktikan md5(prosrc) sebelum = sesudah).
--      Preflight b5 memastikan body tidak memakai nama tanpa schema yang hanya
--      ada di schema lain (mis. uuid_generate_v4 di extensions), yang akan
--      putus setelah search_path dikunci.
--   c. Nonaktifkan cron 'generate-invoice-h7-daily' dengan
--      cron.alter_job(<jobid>, NULL, NULL, NULL, NULL, false). Job dicari lewat
--      jobname (jobid TIDAK di-hardcode) dan TIDAK dihapus, jadi bisa dihidupkan
--      lagi lewat rollback. Bila job sudah tidak ada atau pg_cron tidak
--      terpasang: dilewati tanpa error. Bila sudah nonaktif: tidak diubah.
--   d. REVOKE EXECUTE ON FUNCTION public.refresh_available_slots(integer)
--        FROM PUBLIC, anon, authenticated.
--      Cron refresh-slots-daily TIDAK disentuh (keputusan terpisah). STEP 4
--      memastikan pemilik job itu tetap punya EXECUTE, jadi perilakunya tidak
--      berubah (tetap gagal karena tabelnya tidak ada).
-- TIDAK DIUBAH: isi kedua fungsi, search_path refresh_available_slots, grant
--   postgres/service_role, cron lain (STEP 4 membuktikan sama persis), data
--   invoices (12 invoice lama tetap ada), policy, trigger, kode klien.
--   Pemanggil: tidak ada di src/ (rpc klien hanya register_event dan
--   submit_registration), supabase/functions/send-email, maupun dist/
--   (grep 2026-12-13). Preflight b6 juga memastikan tidak ada fungsi lain di
--   database yang memanggil kedua fungsi ini.
-- generate_invoice_h7 dan refresh_available_slots TIDAK dijalankan oleh file ini.
--
-- FAKTA PRODUKSI (dibaca user dari katalog, 2026-12-13):
--   * generate_invoice_h7(): RETURNS void, plpgsql, SECURITY DEFINER, owner
--     postgres, proconfig NULL, tanpa parameter, proacl
--     {=X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}.
--     Body: loop students (is_active, monthly_fee NOT NULL), hanya pada H-7
--     sebelum tanggal tagih, cek EXISTS di invoices lalu INSERT (student_id,
--     amount, due_date, period_month, period_year, status 'unpaid').
--   * refresh_available_slots(integer): SECURITY DEFINER, owner postgres,
--     proconfig {search_path=public}, EXECUTE untuk PUBLIC, postgres,
--     authenticated, service_role (anon lewat PUBLIC). public.available_slots
--     tidak ada.
--   * cron.job jobid 4 'generate-invoice-h7-daily', '0 1 * * *', active true,
--     'SELECT generate_invoice_h7();', berjalan sebagai postgres.
--   Preflight (STEP 1) membatalkan migrasi bila katalog tidak cocok dengan fakta
--   ini. Keadaan "sudah dimigrasi" juga diterima, agar file aman dijalankan ulang.
--
-- CARA MENJALANKAN:
--   0. Project ref sudah terisi (baris migr.project_ref di bawah). Preflight a
--      membatalkan migrasi bila ref tidak cocok dengan c_ref di guard invoice
--      yang sudah live (public.guard_invoices_non_admin), yaitu tanda database
--      yang dibuka bukan produksi.
--   1. Jalankan dulu scripts/test-invoice-cron-lockdown.sql fase 'pre' (harus FAIL=0).
--   2. Jalankan file ini UTUH. Jangan highlight sebagian (kecuali STEP 0).
--   3. Jalankan scripts/test-invoice-cron-lockdown.sql fase 'post' (harus FAIL=0).
--   Rollback: scripts/rollback-invoice-cron-lockdown.sql.
-- Transaksi eksplisit BEGIN ... COMMIT: jika preflight (STEP 1) atau assert
--   (STEP 4) gagal, TIDAK ADA yang berubah, termasuk cron. Menjalankan ulang
--   setelah sukses aman: REVOKE/ALTER tidak mengubah apa pun lagi dan cron yang
--   sudah nonaktif dilewati.
-- [R4] Jika editor melapor "current transaction is aborted", jalankan
--   `ROLLBACK;` sendirian. Jangan mengandalkan NOTICE/WARNING; andalkan baris
--   SELECT verifikasi di akhir file.
-- Jalankan di Supabase: Dashboard → SQL Editor → New query
-- =============================================================

-- >>> PROJECT REF (lihat CARA MENJALANKAN langkah 0). Sama dengan migration-invoice-guard.sql. <<<
SELECT set_config('migr.project_ref', 'grgkfcgvzawoyyztagbz', false);

BEGIN;
SET LOCAL lock_timeout = '5s';   -- [S1] gagal cepat bila katalog/cron sedang terkunci; coba lagi saat sepi


-- =============================================================
-- STEP 0 — Info (read-only, tanpa PII, tanpa isi kode fungsi/cron).
--   Highlight & Run sendiri untuk melihat hasilnya (SQL Editor hanya
--   menampilkan hasil terakhir). Status cron tampil di STEP 5 (cron.job tidak
--   dibaca di sini agar file tetap jalan bila pg_cron tidak ada).
--   'fungsi'    : exec = PUBLIC/anon/authenticated/service_role/postgres
--   'acl'       : proacl mentah + md5 isi fungsi (bandingkan dengan STEP 5: harus sama)
--   'pemanggil' : fungsi lain yang memanggil kedua fungsi (harus kosong)
--   'schema_public' : CREATE di schema public untuk role API (harus false agar
--                 search_path = public aman dari objek tiruan)
-- =============================================================
SELECT 'fungsi' AS jenis, p.oid::regprocedure::text AS nama,
       'secdef=' || p.prosecdef::text || ' owner=' || pg_get_userbyid(p.proowner)::text
         || ' lang=' || l.lanname::text
         || ' config=' || coalesce(array_to_string(p.proconfig, ','), '-') AS detail,
       'exec=' || has_function_privilege('public', p.oid, 'EXECUTE')::text
         || '/' || has_function_privilege('anon', p.oid, 'EXECUTE')::text
         || '/' || has_function_privilege('authenticated', p.oid, 'EXECUTE')::text
         || '/' || has_function_privilege('service_role', p.oid, 'EXECUTE')::text
         || '/' || has_function_privilege('postgres', p.oid, 'EXECUTE')::text AS ekstra
FROM pg_proc p
JOIN pg_language l ON l.oid = p.prolang
WHERE p.pronamespace = 'public'::regnamespace
  AND p.proname IN ('generate_invoice_h7', 'refresh_available_slots')
UNION ALL
SELECT 'acl', p.oid::regprocedure::text, coalesce(p.proacl::text, '(NULL = hak default)'),
       'md5_src=' || md5(p.prosrc)
FROM pg_proc p
WHERE p.pronamespace = 'public'::regnamespace
  AND p.proname IN ('generate_invoice_h7', 'refresh_available_slots')
UNION ALL
SELECT 'tabel', 'public.available_slots',
       'ada=' || (to_regclass('public.available_slots') IS NOT NULL)::text, ''
UNION ALL
SELECT 'schema_public', r.rolname::text,
       'CREATE=' || has_schema_privilege(r.oid, 'public', 'CREATE')::text,
       'USAGE=' || has_schema_privilege(r.oid, 'public', 'USAGE')::text
FROM pg_roles r
WHERE r.rolname IN ('anon', 'authenticated')
UNION ALL
SELECT 'pemanggil', p.oid::regprocedure::text,
       'secdef=' || p.prosecdef::text || ' owner=' || pg_get_userbyid(p.proowner)::text,
       'exec_anon=' || has_function_privilege('anon', p.oid, 'EXECUTE')::text
         || ' exec_auth=' || has_function_privilege('authenticated', p.oid, 'EXECUTE')::text
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
CROSS JOIN LATERAL (SELECT regexp_replace(regexp_replace(pg_get_functiondef(p.oid),
                             '/[*].*?[*]/', ' ', 'g'), '[-][-][^\n]*', ' ', 'g') AS def) d
WHERE p.prokind IN ('f', 'p')
  AND n.nspname NOT IN ('pg_catalog', 'information_schema')
  AND n.nspname NOT LIKE 'pg\_temp%' AND n.nspname NOT LIKE 'pg\_toast%'
  AND p.oid IS DISTINCT FROM to_regprocedure('public.generate_invoice_h7()')
  AND p.oid IS DISTINCT FROM to_regprocedure('public.refresh_available_slots(integer)')
  AND d.def ~* '\m(generate_invoice_h7|refresh_available_slots)\M"?[[:space:]]*\('
ORDER BY 1, 2;


-- =============================================================
-- STEP 1 — PREFLIGHT. Batalkan seluruh transaksi jika:
--   a. project ref (migr.project_ref) belum diisi / formatnya salah, atau tidak
--      sama dengan c_ref di public.guard_invoices_non_admin() (bila guard ada;
--      bila tidak ada: tidak cocok dengan host proof_url yang sudah ada);
--   b. generate_invoice_h7:
--      b1. public.generate_invoice_h7() tidak ada, atau ada overload lain di public;
--      b2. bukan SECURITY DEFINER / plpgsql / RETURNS void / owner postgres, atau
--          role ini bukan anggota owner (ALTER FUNCTION butuh owner);
--      b3. proconfig bukan NULL (fakta) dan bukan {search_path=public, pg_temp}
--          (sudah dimigrasi);
--      b4. ACL (juga untuk refresh_available_slots): NULL, ada entri selain
--          EXECUTE dari postgres untuk PUBLIC/postgres/anon/authenticated/
--          service_role, ada grant option, atau entri postgres/service_role hilang;
--      b5. body tidak menyebut students dan invoices, atau memakai nama tanpa
--          schema (panggilan fungsi, tabel setelah FROM/JOIN/INTO/UPDATE, tipe
--          setelah ::) yang TIDAK ada di public/pg_catalog tetapi ada di schema
--          lain: nama itu akan putus setelah search_path = public, pg_temp;
--      b6. ada fungsi/procedure lain yang memanggil generate_invoice_h7 atau
--          refresh_available_slots (komentar diabaikan; perlu ditinjau dulu,
--          karena bisa rusak atau justru menjadi jalan pintas setelah revoke);
--   c. refresh_available_slots: tidak ada / ada overload lain / bukan SECURITY
--      DEFINER owner postgres / proconfig bukan persis {search_path=public} /
--      tabel public.available_slots ADA (fakta: tidak ada; bila ada, fungsi
--      mungkin sedang dipakai);
--   d. cron (bila pg_cron terpasang): cron.job tidak terbaca; ada >1 job
--      bernama generate-invoice-h7-daily; job itu tidak berjalan sebagai
--      postgres, bukan milik role yang menjalankan file ini, atau command-nya
--      tidak memanggil generate_invoice_h7; cron.alter_job(bigint, text, text,
--      text, text, boolean) tidak ada; ada job LAIN yang memanggil
--      generate_invoice_h7.
--   Snapshot (untuk STEP 4): md5 isi kedua fungsi, md5 definisi job target,
--   md5 semua job cron lain.
-- =============================================================
DO $$
DECLARE
  c_job     constant text := 'generate-invoice-h7-daily';
  c_cfg_gen constant text[] := ARRAY['search_path=public, pg_temp'];
  c_api     constant text[] := ARRAY['PUBLIC', 'postgres', 'anon', 'authenticated', 'service_role'];
  v_missing text[] := ARRAY[]::text[];
  v_gen     oid := to_regprocedure('public.generate_invoice_h7()');
  v_slot    oid := to_regprocedure('public.refresh_available_slots(integer)');
  v_guard   oid := to_regprocedure('public.guard_invoices_non_admin()');
  v_ref     text;
  v_list    text;
  v_src     text;
  v_n       integer;
  r         record;
  j         record;
BEGIN
  -- a. project ref
  v_ref := coalesce(current_setting('migr.project_ref', true), '');
  IF v_ref !~ '^[a-z0-9]{20}$' THEN
    v_missing := v_missing || text 'a. project ref belum diisi atau formatnya salah (baris migr.project_ref, lihat CARA MENJALANKAN langkah 0)';
  ELSIF v_guard IS NOT NULL THEN
    IF NOT coalesce((SELECT p.prosrc ~ ('c_ref[[:space:]]+constant[[:space:]]+text[[:space:]]*:=[[:space:]]*'''
                                        || v_ref || '''' || '[[:space:]]*;')
                       FROM pg_proc p WHERE p.oid = v_guard), false) THEN
      v_missing := v_missing || ('a. project ref "' || v_ref || '" berbeda dari c_ref di guard invoice yang live (database yang dibuka bukan produksi?)');
    END IF;
  ELSIF to_regclass('public.invoices') IS NOT NULL THEN
    -- guard tidak ada: cocokkan dengan host proof_url (sama dengan preflight i migration-invoice-guard.sql)
    SELECT string_agg(DISTINCT substring(i.proof_url from '^https://[^/]+'), ', ') INTO v_list
      FROM public.invoices i
     WHERE i.proof_url ~ '^https://[^/]+[.]supabase[.]co/storage/v1/object/public/payment-proofs/';
    IF v_list IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.invoices i
                        WHERE i.proof_url ~ ('^https://' || v_ref || '[.](storage[.])?supabase[.]co/storage/v1/object/public/payment-proofs/')) THEN
      v_missing := v_missing || ('a. project ref "' || v_ref || '" tidak cocok dengan host proof_url yang sudah ada: ' || v_list);
    END IF;
  END IF;

  -- b1. generate_invoice_h7 ada, tanpa overload
  SELECT count(*) INTO v_n FROM pg_proc p
   WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'generate_invoice_h7';
  IF v_gen IS NULL THEN
    v_missing := v_missing || text 'b1. fungsi public.generate_invoice_h7() tidak ada';
  ELSE
    IF v_n <> 1 THEN
      v_missing := v_missing || ('b1. ada ' || v_n || ' fungsi bernama generate_invoice_h7 di public (fakta: 1, tanpa parameter)');
    END IF;

    -- b2. atribut + hak ALTER
    IF NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang
                    WHERE p.oid = v_gen AND p.prosecdef AND p.prokind = 'f'
                      AND p.prorettype = 'void'::regtype AND l.lanname = 'plpgsql'
                      AND pg_get_userbyid(p.proowner) = 'postgres') THEN
      v_missing := v_missing || text 'b2. generate_invoice_h7 bukan (SECURITY DEFINER, plpgsql, RETURNS void, owner postgres)';
    ELSIF NOT pg_has_role((SELECT p.proowner FROM pg_proc p WHERE p.oid = v_gen), 'MEMBER') THEN
      v_missing := v_missing || ('b2. role ' || current_user || ' bukan pemilik generate_invoice_h7 (ALTER FUNCTION butuh pemilik; jalankan sebagai postgres)');
    END IF;

    -- b3. proconfig: NULL (belum) atau persis hasil migrasi ini (dijalankan ulang)
    IF (SELECT p.proconfig FROM pg_proc p WHERE p.oid = v_gen) IS NOT NULL
       AND (SELECT p.proconfig FROM pg_proc p WHERE p.oid = v_gen) IS DISTINCT FROM c_cfg_gen THEN
      v_missing := v_missing || ('b3. proconfig generate_invoice_h7 tak terduga: '
                                 || (SELECT p.proconfig::text FROM pg_proc p WHERE p.oid = v_gen));
    END IF;

    -- b5. body (komentar blok dan komentar baris dibuang dulu; pola ditulis
    --     /[*] dan [-][-] agar editor tidak mengira string ini awal komentar)
    SELECT regexp_replace(regexp_replace(p.prosrc, '/[*].*?[*]/', ' ', 'g'), '[-][-][^\n]*', ' ', 'g')
      INTO v_src FROM pg_proc p WHERE p.oid = v_gen;
    IF v_src !~* '\mstudents\M' OR v_src !~* '\minvoices\M' THEN
      v_missing := v_missing || text 'b5. body generate_invoice_h7 tidak menyebut students dan invoices (bukan fungsi yang dibaca user?)';
    END IF;
    WITH nm AS (
      SELECT lower(m[1]) AS n
        FROM regexp_matches(v_src, '(?<![.$"[:alnum:]_])([A-Za-z_][A-Za-z0-9_$]*)(?=[[:space:]]*\()', 'g') AS m
      UNION
      SELECT lower(m[1])
        FROM regexp_matches(v_src, '\m(?:from|join|into|update|table)[[:space:]]+([A-Za-z_][A-Za-z0-9_$]*)(?![A-Za-z0-9_$])(?![[:space:]]*[.])', 'gi') AS m
      UNION
      SELECT lower(m[1])
        FROM regexp_matches(v_src, '::[[:space:]]*([A-Za-z_][A-Za-z0-9_$]*)(?![A-Za-z0-9_$])(?![[:space:]]*[.])', 'g') AS m
    ), obj AS (
      SELECT p.proname::text AS n, p.pronamespace AS ns FROM pg_proc p
      UNION ALL SELECT c.relname::text, c.relnamespace FROM pg_class c
      UNION ALL SELECT t.typname::text, t.typnamespace FROM pg_type t
    )
    SELECT string_agg(x.n || ' (' || x.sch || ')', ', ' ORDER BY x.n) INTO v_list
      FROM (SELECT nm.n, string_agg(DISTINCT ns.nspname::text, '/') AS sch
              FROM nm
              JOIN obj ON obj.n = nm.n
              JOIN pg_namespace ns ON ns.oid = obj.ns
             WHERE ns.nspname NOT IN ('information_schema')
               AND ns.nspname NOT LIKE 'pg\_temp%' AND ns.nspname NOT LIKE 'pg\_toast%'
               AND NOT EXISTS (SELECT 1 FROM obj o2
                                WHERE o2.n = nm.n
                                  AND o2.ns IN ('pg_catalog'::regnamespace, 'public'::regnamespace))
             GROUP BY nm.n) x;
    IF v_list IS NOT NULL THEN
      v_missing := v_missing || ('b5. body generate_invoice_h7 memakai nama tanpa schema yang tidak ada di public/pg_catalog (akan putus dengan search_path = public, pg_temp): ' || v_list);
    END IF;
  END IF;

  -- b4. ACL kedua fungsi
  FOR r IN
    SELECT f.label, f.foid
      FROM (VALUES ('generate_invoice_h7()', v_gen),
                   ('refresh_available_slots(integer)', v_slot)) AS f(label, foid)
     WHERE f.foid IS NOT NULL
  LOOP
    IF (SELECT p.proacl IS NULL FROM pg_proc p WHERE p.oid = r.foid) THEN
      v_missing := v_missing || ('b4. ACL ' || r.label || ' NULL (hak default), tidak sesuai fakta');
      CONTINUE;
    END IF;
    SELECT string_agg(CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee)::text END
                      || '=' || a.privilege_type || CASE WHEN a.is_grantable THEN '*' ELSE '' END
                      || '/' || pg_get_userbyid(a.grantor)::text, ', ') INTO v_list
      FROM pg_proc p, aclexplode(p.proacl) a
     WHERE p.oid = r.foid
       AND NOT (a.privilege_type = 'EXECUTE' AND NOT a.is_grantable
                AND pg_get_userbyid(a.grantor) = 'postgres'
                AND (CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee)::text END) = ANY (c_api));
    IF v_list IS NOT NULL THEN
      v_missing := v_missing || ('b4. ACL ' || r.label || ' punya entri tak terduga: ' || v_list);
    END IF;
    SELECT count(DISTINCT pg_get_userbyid(a.grantee)) INTO v_n
      FROM pg_proc p, aclexplode(p.proacl) a
     WHERE p.oid = r.foid AND a.privilege_type = 'EXECUTE'
       AND a.grantee <> 0 AND pg_get_userbyid(a.grantee) IN ('postgres', 'service_role');
    IF v_n <> 2 THEN
      v_missing := v_missing || ('b4. ACL ' || r.label || ' tanpa entri EXECUTE postgres dan/atau service_role');
    END IF;
  END LOOP;

  -- b6. fungsi lain yang memanggil kedua fungsi (komentar dibuang)
  SELECT string_agg(p.oid::regprocedure::text || ' secdef=' || p.prosecdef::text, ', ') INTO v_list
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
   CROSS JOIN LATERAL (SELECT regexp_replace(regexp_replace(pg_get_functiondef(p.oid),
                                '/[*].*?[*]/', ' ', 'g'), '[-][-][^\n]*', ' ', 'g') AS def) d
   WHERE p.prokind IN ('f', 'p')
     AND n.nspname NOT IN ('pg_catalog', 'information_schema')
     AND n.nspname NOT LIKE 'pg\_temp%' AND n.nspname NOT LIKE 'pg\_toast%'
     AND p.oid IS DISTINCT FROM v_gen AND p.oid IS DISTINCT FROM v_slot
     AND d.def ~* '\m(generate_invoice_h7|refresh_available_slots)\M"?[[:space:]]*\(';
  IF v_list IS NOT NULL THEN
    v_missing := v_missing || ('b6. fungsi lain memanggil generate_invoice_h7/refresh_available_slots (tinjau dulu): ' || v_list);
  END IF;

  -- c. refresh_available_slots
  SELECT count(*) INTO v_n FROM pg_proc p
   WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'refresh_available_slots';
  IF v_slot IS NULL THEN
    v_missing := v_missing || text 'c. fungsi public.refresh_available_slots(integer) tidak ada';
  ELSE
    IF v_n <> 1 THEN
      v_missing := v_missing || ('c. ada ' || v_n || ' fungsi bernama refresh_available_slots di public (fakta: 1, (integer))');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_proc p
                    WHERE p.oid = v_slot AND p.prosecdef
                      AND pg_get_userbyid(p.proowner) = 'postgres'
                      AND p.proconfig = ARRAY['search_path=public']) THEN
      v_missing := v_missing || ('c. refresh_available_slots bukan (SECURITY DEFINER, owner postgres, proconfig {search_path=public}): config='
                                 || coalesce((SELECT p.proconfig::text FROM pg_proc p WHERE p.oid = v_slot), 'NULL'));
    END IF;
  END IF;
  IF to_regclass('public.available_slots') IS NOT NULL THEN
    v_missing := v_missing || text 'c. tabel public.available_slots ADA (fakta: tidak ada); refresh_available_slots mungkin sedang dipakai, tinjau dulu';
  END IF;

  -- d. cron (pg_cron tidak terpasang = job tidak ada = dilewati)
  IF to_regclass('cron.job') IS NOT NULL THEN
    BEGIN
      SELECT count(*) INTO v_n FROM cron.job cj WHERE cj.jobname = c_job;
      IF v_n > 1 THEN
        v_missing := v_missing || ('d. ada ' || v_n || ' job cron bernama ' || c_job);
      ELSIF v_n = 1 THEN
        SELECT cj.jobid, cj.jobname::text AS jobname, cj.schedule, cj.command, cj.database,
               cj.username::text AS username, cj.active
          INTO j FROM cron.job cj WHERE cj.jobname = c_job;
        IF j.username IS DISTINCT FROM 'postgres' THEN
          v_missing := v_missing || ('d. job ' || c_job || ' berjalan sebagai ' || coalesce(j.username, '-') || ' (fakta: postgres)');
        ELSIF j.username IS DISTINCT FROM current_user::text THEN
          v_missing := v_missing || ('d. job ' || c_job || ' milik ' || j.username || ', file dijalankan sebagai '
                                     || current_user || ' (cron.alter_job butuh pemilik job)');
        END IF;
        IF j.command !~* '\mgenerate_invoice_h7\M' THEN
          v_missing := v_missing || ('d. command job ' || c_job || ' tidak memanggil generate_invoice_h7');
        END IF;
        IF to_regprocedure('cron.alter_job(bigint,text,text,text,text,boolean)') IS NULL THEN
          v_missing := v_missing || text 'd. cron.alter_job(bigint, text, text, text, text, boolean) tidak ada';
        END IF;
        PERFORM set_config('migr.lockdown_job',
          md5(concat_ws('|', j.jobid, j.jobname, j.schedule, j.command, j.database, j.username)), true);
      END IF;
      SELECT string_agg(coalesce(cj.jobname::text, cj.jobid::text), ', ') INTO v_list
        FROM cron.job cj
       WHERE cj.jobname IS DISTINCT FROM c_job AND cj.command ~* '\mgenerate_invoice_h7\M';
      IF v_list IS NOT NULL THEN
        v_missing := v_missing || ('d. job cron LAIN memanggil generate_invoice_h7 (tinjau dulu): ' || v_list);
      END IF;
      SELECT md5(coalesce(string_agg(concat_ws('|', cj.jobid, cj.jobname, cj.schedule, cj.command,
                                               cj.database, cj.username, cj.active), E'\n' ORDER BY cj.jobid), ''))
        INTO v_list
        FROM cron.job cj WHERE cj.jobname IS DISTINCT FROM c_job;
      PERFORM set_config('migr.lockdown_others', v_list, true);
    EXCEPTION WHEN insufficient_privilege THEN
      v_missing := v_missing || ('d. cron.job tidak bisa dibaca: ' || SQLERRM);
    END;
  END IF;

  -- snapshot isi fungsi (STEP 4: harus sama)
  PERFORM set_config('migr.lockdown_src_gen',
    coalesce((SELECT md5(p.prosrc) FROM pg_proc p WHERE p.oid = v_gen), ''), true);
  PERFORM set_config('migr.lockdown_src_slot',
    coalesce((SELECT md5(p.prosrc) FROM pg_proc p WHERE p.oid = v_slot), ''), true);

  IF cardinality(v_missing) > 0 THEN
    RAISE EXCEPTION 'PREFLIGHT GAGAL, tidak ada perubahan. %', array_to_string(v_missing, '; ');
  END IF;
END $$;


-- =============================================================
-- STEP 2 — Cabut EXECUTE + kunci search_path (isi fungsi tidak disentuh)
--   REVOKE dari role yang tidak punya hak (mis. dijalankan ulang) = no-op.
-- =============================================================
REVOKE EXECUTE ON FUNCTION public.generate_invoice_h7() FROM PUBLIC, anon, authenticated;
ALTER FUNCTION public.generate_invoice_h7() SET search_path = public, pg_temp;

REVOKE EXECUTE ON FUNCTION public.refresh_available_slots(integer) FROM PUBLIC, anon, authenticated;


-- =============================================================
-- STEP 3 — Nonaktifkan cron generate-invoice-h7-daily (TIDAK dihapus)
--   Urutan argumen cron.alter_job: job_id, schedule, command, database,
--   username, active. NULL = tidak diubah. Hasil tampil di baris 'cron_aksi' STEP 5.
-- =============================================================
DO $$
DECLARE
  c_job    constant text := 'generate-invoice-h7-daily';
  v_id     bigint;
  v_active boolean;
BEGIN
  IF to_regclass('cron.job') IS NULL THEN
    PERFORM set_config('migr.lockdown_cron', 'pg_cron tidak terpasang: dilewati', false);
    RETURN;
  END IF;
  SELECT cj.jobid, cj.active INTO v_id, v_active FROM cron.job cj WHERE cj.jobname = c_job;
  IF v_id IS NULL THEN
    PERFORM set_config('migr.lockdown_cron', 'job ' || c_job || ' tidak ada: dilewati', false);
  ELSIF v_active THEN
    PERFORM cron.alter_job(v_id, NULL::text, NULL::text, NULL::text, NULL::text, false);
    PERFORM set_config('migr.lockdown_cron', 'job ' || c_job || ' DINONAKTIFKAN (tidak dihapus)', false);
  ELSE
    PERFORM set_config('migr.lockdown_cron', 'job ' || c_job || ' sudah nonaktif: tidak diubah', false);
  END IF;
END $$;


-- =============================================================
-- STEP 4 — ASSERT katalog sebelum COMMIT (gagal = seluruh transaksi batal)
--   a. kedua fungsi: PUBLIC/anon/authenticated TANPA EXECUTE; postgres dan
--      service_role TETAP punya; ACL persis postgres + service_role
--   b. generate_invoice_h7: proconfig persis {search_path=public, pg_temp};
--      refresh_available_slots: proconfig tetap {search_path=public};
--      keduanya tetap SECURITY DEFINER owner postgres; md5 isi = snapshot STEP 1
--   c. cron (bila terpasang): job target tidak aktif dan definisinya
--      (jobname/schedule/command/database/username) tidak berubah; semua job lain
--      sama persis (termasuk refresh-slots-daily); setiap job yang memanggil
--      kedua fungsi berjalan sebagai role yang tetap punya EXECUTE
-- =============================================================
DO $$
DECLARE
  c_job  constant text := 'generate-invoice-h7-daily';
  v_fail text[] := ARRAY[]::text[];
  v_gen  oid := to_regprocedure('public.generate_invoice_h7()');
  v_slot oid := to_regprocedure('public.refresh_available_slots(integer)');
  v_list text;
  r      record;
BEGIN
  -- a
  FOR r IN
    SELECT f.label, f.foid
      FROM (VALUES ('generate_invoice_h7', v_gen), ('refresh_available_slots', v_slot)) AS f(label, foid)
  LOOP
    IF r.foid IS NULL THEN
      v_fail := v_fail || ('a. ' || r.label || ' hilang');
      CONTINUE;
    END IF;
    IF has_function_privilege('public', r.foid, 'EXECUTE')
       OR has_function_privilege('anon', r.foid, 'EXECUTE')
       OR has_function_privilege('authenticated', r.foid, 'EXECUTE') THEN
      v_fail := v_fail || ('a. ' || r.label || ': PUBLIC/anon/authenticated masih punya EXECUTE');
    END IF;
    IF NOT has_function_privilege('postgres', r.foid, 'EXECUTE')
       OR NOT has_function_privilege('service_role', r.foid, 'EXECUTE') THEN
      v_fail := v_fail || ('a. ' || r.label || ': postgres/service_role kehilangan EXECUTE');
    END IF;
    SELECT string_agg(g.who, ',' ORDER BY g.who COLLATE "C") INTO v_list
      FROM (SELECT CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee)::text END AS who
              FROM pg_proc p, aclexplode(p.proacl) a
             WHERE p.oid = r.foid) g;
    IF v_list IS DISTINCT FROM 'postgres,service_role' THEN
      v_fail := v_fail || ('a. ACL ' || r.label || ' bukan persis postgres,service_role: ' || coalesce(v_list, '-'));
    END IF;
  END LOOP;

  -- b
  IF NOT EXISTS (SELECT 1 FROM pg_proc p
                  WHERE p.oid = v_gen AND p.prosecdef AND pg_get_userbyid(p.proowner) = 'postgres'
                    AND p.proconfig = ARRAY['search_path=public, pg_temp']) THEN
    v_fail := v_fail || ('b. generate_invoice_h7 bukan (SECURITY DEFINER, owner postgres, {search_path=public, pg_temp}): config='
                         || coalesce((SELECT p.proconfig::text FROM pg_proc p WHERE p.oid = v_gen), 'NULL'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc p
                  WHERE p.oid = v_slot AND p.prosecdef AND pg_get_userbyid(p.proowner) = 'postgres'
                    AND p.proconfig = ARRAY['search_path=public']) THEN
    v_fail := v_fail || text 'b. refresh_available_slots berubah (secdef/owner/search_path)';
  END IF;
  IF (SELECT md5(p.prosrc) FROM pg_proc p WHERE p.oid = v_gen)
       IS DISTINCT FROM nullif(current_setting('migr.lockdown_src_gen', true), '')
     OR (SELECT md5(p.prosrc) FROM pg_proc p WHERE p.oid = v_slot)
       IS DISTINCT FROM nullif(current_setting('migr.lockdown_src_slot', true), '') THEN
    v_fail := v_fail || text 'b. isi fungsi berubah (md5 prosrc beda dari snapshot STEP 1)';
  END IF;

  -- c
  IF to_regclass('cron.job') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM cron.job cj WHERE cj.jobname = c_job AND cj.active) THEN
      v_fail := v_fail || ('c. job ' || c_job || ' masih aktif');
    END IF;
    IF (SELECT md5(concat_ws('|', cj.jobid, cj.jobname, cj.schedule, cj.command, cj.database, cj.username))
          FROM cron.job cj WHERE cj.jobname = c_job)
       IS DISTINCT FROM nullif(current_setting('migr.lockdown_job', true), '') THEN
      v_fail := v_fail || ('c. definisi job ' || c_job || ' berubah/hilang (selain kolom active)');
    END IF;
    IF (SELECT md5(coalesce(string_agg(concat_ws('|', cj.jobid, cj.jobname, cj.schedule, cj.command,
                                                  cj.database, cj.username, cj.active), E'\n' ORDER BY cj.jobid), ''))
          FROM cron.job cj WHERE cj.jobname IS DISTINCT FROM c_job)
       IS DISTINCT FROM nullif(current_setting('migr.lockdown_others', true), '') THEN
      v_fail := v_fail || text 'c. job cron lain ikut berubah';
    END IF;
    FOR r IN
      SELECT coalesce(cj.jobname::text, cj.jobid::text) AS jn, cj.username::text AS un,
             cj.command ~* '\mgenerate_invoice_h7\M' AS g, cj.command ~* '\mrefresh_available_slots\M' AS s
        FROM cron.job cj
       WHERE cj.command ~* '\m(generate_invoice_h7|refresh_available_slots)\M'
    LOOP
      BEGIN
        IF NOT ((NOT r.g OR has_function_privilege(r.un, v_gen, 'EXECUTE'))
                AND (NOT r.s OR has_function_privilege(r.un, v_slot, 'EXECUTE'))) THEN
          v_fail := v_fail || ('c. cron ' || r.jn || ' (username ' || r.un || ') kehilangan EXECUTE');
        END IF;
      EXCEPTION WHEN undefined_object THEN
        v_fail := v_fail || ('c. cron ' || r.jn || ': role ' || r.un || ' tidak ada');
      END;
    END LOOP;
  END IF;

  IF cardinality(v_fail) > 0 THEN
    RAISE EXCEPTION 'ASSERT GAGAL, transaksi dibatalkan. %', array_to_string(v_fail, ' | ');
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;


-- =============================================================
-- STEP 5 — Verifikasi (read-only, setelah COMMIT)
--   Harapan:
--   * 'cron_aksi' : job generate-invoice-h7-daily DINONAKTIFKAN (tidak dihapus)
--                   (jalankan ulang: "sudah nonaktif: tidak diubah")
--   * 'cron'      : generate-invoice-h7-daily username=postgres active=false
--                   schedule=0 1 * * *; refresh-slots-daily tidak berubah
--   * 'fungsi'    : generate_invoice_h7(): secdef=true owner=postgres
--                   config=search_path=public, pg_temp, exec=false/false/false/true/true
--                   refresh_available_slots(integer): config=search_path=public,
--                   exec=false/false/false/true/true
--                   (exec = PUBLIC/anon/authenticated/service_role/postgres)
--   * 'acl'       : {postgres=X/postgres,service_role=X/postgres} untuk keduanya;
--                   md5_src SAMA dengan STEP 0 / test fase 'pre' (isi tidak berubah)
--   * 'tabel'     : public.available_slots ada=false
-- =============================================================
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
  PERFORM set_config('migr.lockdown_cron_now', v, false);
END $$;

SELECT 'cron_aksi' AS jenis, 'STEP 3' AS nama,
       coalesce(nullif(current_setting('migr.lockdown_cron', true), ''), '(tidak ada)') AS detail,
       '' AS ekstra
UNION ALL
SELECT 'cron', 'job', coalesce(nullif(current_setting('migr.lockdown_cron_now', true), ''), '(tidak ada)'), ''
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
UNION ALL
SELECT 'tabel', 'public.available_slots',
       'ada=' || (to_regclass('public.available_slots') IS NOT NULL)::text, ''
ORDER BY 1, 2;

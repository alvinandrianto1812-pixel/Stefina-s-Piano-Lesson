-- =============================================================
-- Migration: tambah pilihan "Diploma" pada exam_grade form waiting list
-- MASALAH: form pendaftaran (src/pages/user/Questionnaire.jsx, EXAM_GRADES) kini
--   menawarkan "Diploma" setelah grade "8", tetapi RPC public.submit_registration
--   (live di produksi, dipanggil anon) hanya menerima
--     c_exam_grades = ARRAY['Preparatory','1','2','3','4','5','6','7','8']
--   dan menolak nilai lain dengan P0001 INVALID_FIELD / DETAIL exam_grade.
-- FIX: ganti HANYA literal daftar itu menjadi
--     ARRAY['Preparatory','1','2','3','4','5','6','7','8','Diploma']
--   Caranya: definisi fungsi YANG LIVE dibaca lewat pg_get_functiondef(), literal
--   daftar diganti dengan replace(), lalu dijalankan ulang (CREATE OR REPLACE).
--   Dengan begitu SELURUH badan fungsi tetap persis seperti di produksi (tidak
--   ada salinan fungsi di file ini yang bisa menyimpang dari produksi), dan
--   SECURITY DEFINER, SET search_path = '', LANGUAGE, VOLATILE, owner, ACL, dan
--   COMMENT ikut terbawa. CREATE OR REPLACE tidak mengubah owner/ACL; grant
--   tetap diulang eksplisit (STEP 3) mengikuti migration-public-forms-rpc.sql
--   STEP 6, lalu STEP 4 membandingkan owner/ACL/config/comment sebelum vs
--   sesudah (harus identik).
-- TIDAK DIUBAH: tabel questionnaire, policy, RLS, grant tabel, submit_registration
--   selain daftar nilai itu, register_event, klien selain Questionnaire.jsx.
-- CHECK constraint tabel: STEP 1 GAGAL (fail-closed) bila ada CHECK pada
--   public.questionnaire yang menyebut exam_grade, karena constraint itu juga
--   harus diubah dan isinya belum diketahui (bootstrap schema: exam_grade text
--   biasa, tanpa CHECK). Kirim hasil STEP 0 ke Claude bila itu terjadi.
-- Idempoten: bila daftar sudah memuat 'Diploma', STEP 2 tidak mengubah apa pun.
--
-- URUTAN KERJA (4 langkah; urutan penting):
--   1. Jalankan scripts/test-public-forms-rpc.sql (test.phase='post', default
--      file itu) SEBELUM migrasi. Harapan: FAIL=1, hanya S49 (Diploma belum
--      diterima; V17 tampil SKIP). Bila FAIL lain, berhenti dan kirim hasilnya.
--   2. Jalankan file ini UTUH (jangan highlight sebagian). Bila preflight gagal,
--      tidak ada yang berubah; kirim pesan galatnya.
--   3. Jalankan test-public-forms-rpc.sql lagi. Harapan: FAIL=0 (S49, S50, V17 PASS).
--   4. BARU SETELAH ITU commit/merge/deploy klien (Questionnaire.jsx).
--   Mengapa urutan ini: klien baru yang mengirim "Diploma" SEBELUM migrasi
--   ditolak server dengan INVALID_FIELD (exam_grade), jadi pendaftar melihat error.
--   Klien lama aman terhadap migrasi (tidak mengirim Diploma).
--   Project ref dikunci di baris migr.project_ref di bawah (preflight a).
--   Rollback: scripts/rollback-diploma-option.sql (kembalikan klien dulu).
-- Transaksi eksplisit BEGIN ... COMMIT: jika preflight (STEP 1), assert (STEP 4)
--   atau self-test (STEP 5) gagal, TIDAK ADA yang berubah. STEP 5 memanggil RPC
--   sebagai anon di sub-transaksi yang SELALU dibatalkan (tidak ada baris uji
--   yang tersisa).
-- [R4] Jika editor melapor "current transaction is aborted", jalankan
--   `ROLLBACK;` sendirian. Andalkan baris SELECT verifikasi di akhir file.
-- Jalankan di Supabase: Dashboard → SQL Editor → New query
-- =============================================================

-- >>> PROJECT REF produksi (sama dengan migration-invoice-guard.sql). Preflight a. <<<
SELECT set_config('migr.project_ref', 'grgkfcgvzawoyyztagbz', false);

BEGIN;
SET LOCAL lock_timeout = '5s';


-- =============================================================
-- STEP 0 — Info (read-only, tanpa PII). Highlight & Run sendiri untuk melihat hasilnya.
-- =============================================================
SELECT 'fungsi' AS jenis, p.oid::regprocedure::text AS nama,
       'secdef=' || p.prosecdef::text || ' owner=' || pg_get_userbyid(p.proowner)::text
         || ' config=' || coalesce(array_to_string(p.proconfig, ','), '-') AS detail,
       'acl=' || coalesce(p.proacl::text, '(default)') AS ekstra
FROM pg_proc p
WHERE p.proname = 'submit_registration' AND p.pronamespace = 'public'::regnamespace
UNION ALL
SELECT 'check_questionnaire', c.conname::text, pg_get_constraintdef(c.oid), ''
FROM pg_constraint c
WHERE c.conrelid = 'public.questionnaire'::regclass AND c.contype = 'c'
UNION ALL
SELECT 'trigger_questionnaire', t.tgname::text, pg_get_triggerdef(t.oid), 'enabled=' || t.tgenabled::text
FROM pg_trigger t
WHERE t.tgrelid = 'public.questionnaire'::regclass AND NOT t.tgisinternal
UNION ALL
SELECT 'exam_grade', coalesce(q.exam_grade, '(null)'), count(*)::text, ''
FROM public.questionnaire q
GROUP BY 2
ORDER BY 1, 2;


-- =============================================================
-- STEP 1 — PREFLIGHT. Batalkan seluruh transaksi jika:
--   a. project ref (migr.project_ref) salah format, atau tidak sama dengan c_ref
--      di public.guard_invoices_non_admin() (bila ada; bila tidak ada: tidak
--      cocok dengan host proof_url invoices yang sudah ada) = database yang
--      dibuka bukan produksi;
--   b. submit_registration(jsonb) tidak ada / bukan satu-satunya overload;
--   c. bukan SECURITY DEFINER, search_path bukan '', owner bukan postgres,
--      return bukan uuid, bukan VOLATILE;
--   d. EXECUTE anon/authenticated/service_role tidak ada, atau PUBLIC punya EXECUTE;
--   e. daftar exam_grade tidak ditemukan persis sekali (versi lama) dan tidak
--      pula sudah memuat 'Diploma' (fungsi produksi menyimpang dari yang diketahui);
--   f. ada CHECK constraint pada public.questionnaire yang menyebut exam_grade;
--   g. ada trigger non-internal pada public.questionnaire (efek samping yang
--      belum ditinjau; tampil di STEP 0).
--   Lalu simpan potret atribut/owner/ACL/comment (migr.diploma_before), md5
--   isi fungsi yang DIHARAPKAN sesudah ganti literal (migr.diploma_md5), dan
--   jumlah overload (migr.diploma_overloads) untuk STEP 4.
-- =============================================================
DO $$
DECLARE
  v_fn      oid := to_regprocedure('public.submit_registration(jsonb)');
  v_guard   oid := to_regprocedure('public.guard_invoices_non_admin()');
  v_ref     text;
  v_missing text[] := ARRAY[]::text[];
  v_list    text;
  v_def     text;
  v_src     text;
  v_old constant text := $s$ARRAY['Preparatory', '1', '2', '3', '4', '5', '6', '7', '8']$s$;
  v_new constant text := $s$ARRAY['Preparatory', '1', '2', '3', '4', '5', '6', '7', '8', 'Diploma']$s$;
  v_n       int;
BEGIN
  -- a. project ref
  v_ref := coalesce(current_setting('migr.project_ref', true), '');
  IF v_ref !~ '^[a-z0-9]{20}$' THEN
    v_missing := v_missing || text 'a. project ref belum diisi atau formatnya salah (baris migr.project_ref)';
  ELSIF v_guard IS NOT NULL THEN
    IF NOT coalesce((SELECT p.prosrc ~ ('c_ref[[:space:]]+constant[[:space:]]+text[[:space:]]*:=[[:space:]]*'''
                                        || v_ref || '''' || '[[:space:]]*;')
                       FROM pg_proc p WHERE p.oid = v_guard), false) THEN
      v_missing := v_missing || ('a. project ref "' || v_ref || '" berbeda dari c_ref di guard invoice yang live (database yang dibuka bukan produksi?)');
    END IF;
  ELSIF to_regclass('public.invoices') IS NOT NULL THEN
    SELECT string_agg(DISTINCT substring(i.proof_url from '^https://[^/]+'), ', ') INTO v_list
      FROM public.invoices i
     WHERE i.proof_url ~ '^https://[^/]+[.]supabase[.]co/storage/v1/object/public/payment-proofs/';
    IF v_list IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.invoices i
                        WHERE i.proof_url ~ ('^https://' || v_ref || '[.](storage[.])?supabase[.]co/storage/v1/object/public/payment-proofs/')) THEN
      v_missing := v_missing || ('a. project ref "' || v_ref || '" tidak cocok dengan host proof_url yang sudah ada: ' || v_list);
    END IF;
  END IF;

  IF v_fn IS NULL THEN
    RAISE EXCEPTION 'PREFLIGHT GAGAL, tidak ada perubahan. % Fungsi public.submit_registration(jsonb) tidak ada.',
                    array_to_string(v_missing, '; ');
  END IF;

  -- b
  SELECT count(*) INTO v_n FROM pg_proc p
   WHERE p.proname = 'submit_registration' AND p.pronamespace = 'public'::regnamespace;
  IF v_n <> 1 THEN
    v_missing := v_missing || text 'b. ada lebih dari satu overload submit_registration';
  END IF;
  PERFORM set_config('migr.diploma_overloads', v_n::text, true);

  -- c
  IF NOT EXISTS (SELECT 1 FROM pg_proc p
                  WHERE p.oid = v_fn AND p.prosecdef AND p.provolatile = 'v'
                    AND p.prorettype = 'uuid'::regtype
                    AND p.proconfig @> ARRAY['search_path=""']
                    AND pg_get_userbyid(p.proowner)::text = 'postgres') THEN
    v_missing := v_missing || text 'c. atribut fungsi berbeda dari produksi yang diketahui (secdef/volatile/uuid/search_path/owner postgres)';
  END IF;

  -- d
  IF NOT has_function_privilege('anon', v_fn, 'EXECUTE')
     OR NOT has_function_privilege('authenticated', v_fn, 'EXECUTE')
     OR NOT has_function_privilege('service_role', v_fn, 'EXECUTE') THEN
    v_missing := v_missing || text 'd. anon/authenticated/service_role tidak semuanya punya EXECUTE';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc p, LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
              WHERE p.oid = v_fn AND a.grantee = 0 AND a.privilege_type = 'EXECUTE') THEN
    v_missing := v_missing || text 'd. PUBLIC punya EXECUTE (harusnya dicabut)';
  END IF;

  -- e
  SELECT p.prosrc INTO v_src FROM pg_proc p WHERE p.oid = v_fn;
  v_def := pg_get_functiondef(v_fn);
  v_n := (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old);
  IF position(v_new IN v_def) = 0 AND v_n <> 1 THEN
    v_missing := v_missing || ('e. daftar c_exam_grades versi lama ditemukan ' || v_n || 'x (harus 1x) dan belum ada Diploma');
  END IF;
  -- md5 isi fungsi yang diharapkan sesudah STEP 2 (sama dengan md5 sekarang bila sudah ada Diploma)
  PERFORM set_config('migr.diploma_md5',
                     md5(CASE WHEN position(v_new IN v_src) > 0 THEN v_src ELSE replace(v_src, v_old, v_new) END), true);

  -- f
  SELECT string_agg(c.conname::text || ' ' || pg_get_constraintdef(c.oid), '; ') INTO v_list
    FROM pg_constraint c
   WHERE c.conrelid = 'public.questionnaire'::regclass AND c.contype = 'c'
     AND pg_get_constraintdef(c.oid) ~* 'exam_grade';
  IF v_list IS NOT NULL THEN
    v_missing := v_missing || ('f. CHECK pada questionnaire menyebut exam_grade, tangani dulu: ' || v_list);
  END IF;

  -- g
  SELECT string_agg(t.tgname::text, ', ') INTO v_list
    FROM pg_trigger t
   WHERE t.tgrelid = 'public.questionnaire'::regclass AND NOT t.tgisinternal;
  IF v_list IS NOT NULL THEN
    v_missing := v_missing || ('g. trigger pada questionnaire (tinjau efek sampingnya dulu): ' || v_list);
  END IF;

  IF cardinality(v_missing) > 0 THEN
    RAISE EXCEPTION 'PREFLIGHT GAGAL, tidak ada perubahan. %', array_to_string(v_missing, '; ');
  END IF;

  -- potret sebelum (dibandingkan di STEP 4)
  PERFORM set_config('migr.diploma_before', (
    SELECT jsonb_build_object(
             'owner',  pg_get_userbyid(p.proowner)::text,
             'config', coalesce(array_to_string(p.proconfig, ','), ''),
             'secdef', p.prosecdef,
             'lang',   p.prolang::text,
             'volat',  p.provolatile::text,
             'strict', p.proisstrict,
             'parallel', p.proparallel::text,
             'cost',   p.procost::text,
             'leakproof', p.proleakproof,
             'argnames', coalesce(array_to_string(p.proargnames, ','), ''),
             'comment', coalesce(obj_description(p.oid, 'pg_proc'), ''),
             'acl', (SELECT string_agg(a.grantee::text || ':' || a.privilege_type || ':' || a.is_grantable::text,
                                       ',' ORDER BY a.grantee, a.privilege_type)
                       FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a))::text
      FROM pg_proc p WHERE p.oid = v_fn), true);
END $$;


-- =============================================================
-- STEP 2 — Ganti HANYA literal daftar exam_grade pada definisi live
-- =============================================================
DO $$
DECLARE
  v_fn  oid := to_regprocedure('public.submit_registration(jsonb)');
  v_old constant text := $s$ARRAY['Preparatory', '1', '2', '3', '4', '5', '6', '7', '8']$s$;
  v_new constant text := $s$ARRAY['Preparatory', '1', '2', '3', '4', '5', '6', '7', '8', 'Diploma']$s$;
  v_def text := pg_get_functiondef(v_fn);
BEGIN
  IF position(v_new IN v_def) > 0 THEN
    RAISE NOTICE 'Daftar sudah memuat Diploma; tidak ada perubahan fungsi.';
    RETURN;
  END IF;
  EXECUTE replace(v_def, v_old, v_new);
END $$;


-- =============================================================
-- STEP 3 — Owner + hak EXECUTE (sama dengan migration-public-forms-rpc.sql STEP 6)
-- =============================================================
ALTER FUNCTION public.submit_registration(jsonb) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.submit_registration(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_registration(jsonb) TO anon, authenticated, service_role;


-- =============================================================
-- STEP 4 — ASSERT sebelum COMMIT (gagal = seluruh transaksi batal)
--   a. definisi memuat 'Diploma' dan daftar lama tanpa Diploma sudah tidak ada
--   b. md5(prosrc) sekarang = md5 hasil replace() yang dihitung di STEP 1
--      (membuktikan HANYA literal itu yang berubah, tidak ada baris lain)
--   c. jumlah overload tetap sama (1)
--   d. owner, config, secdef, language, volatility, strict, parallel, cost,
--      leakproof, nama argumen, COMMENT, ACL IDENTIK dengan potret STEP 1
--   e. anon/authenticated/service_role EXECUTE = true, PUBLIC = false
-- =============================================================
DO $$
DECLARE
  v_fn     oid := to_regprocedure('public.submit_registration(jsonb)');
  v_before jsonb := current_setting('migr.diploma_before', true)::jsonb;
  v_after  jsonb;
  v_def    text := pg_get_functiondef(v_fn);
  v_n      int;
  v_fail   text[] := ARRAY[]::text[];
BEGIN
  SELECT jsonb_build_object(
           'owner',  pg_get_userbyid(p.proowner)::text,
           'config', coalesce(array_to_string(p.proconfig, ','), ''),
           'secdef', p.prosecdef,
           'lang',   p.prolang::text,
           'volat',  p.provolatile::text,
           'strict', p.proisstrict,
           'parallel', p.proparallel::text,
           'cost',   p.procost::text,
           'leakproof', p.proleakproof,
           'argnames', coalesce(array_to_string(p.proargnames, ','), ''),
           'comment', coalesce(obj_description(p.oid, 'pg_proc'), ''),
           'acl', (SELECT string_agg(a.grantee::text || ':' || a.privilege_type || ':' || a.is_grantable::text,
                                     ',' ORDER BY a.grantee, a.privilege_type)
                     FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a))
    INTO v_after
    FROM pg_proc p WHERE p.oid = v_fn;

  -- a
  IF position($s$ARRAY['Preparatory', '1', '2', '3', '4', '5', '6', '7', '8', 'Diploma']$s$ IN v_def) = 0 THEN
    v_fail := v_fail || text 'a. daftar c_exam_grades belum memuat Diploma';
  END IF;
  IF position($s$'7', '8']$s$ IN v_def) > 0 THEN
    v_fail := v_fail || text 'a. daftar lama tanpa Diploma masih ada';
  END IF;

  -- b
  IF (SELECT md5(p.prosrc) FROM pg_proc p WHERE p.oid = v_fn)
     IS DISTINCT FROM current_setting('migr.diploma_md5', true) THEN
    v_fail := v_fail || text 'b. isi fungsi berbeda dari hasil replace() yang diharapkan (ada perubahan selain daftar)';
  END IF;

  -- c
  SELECT count(*) INTO v_n FROM pg_proc p
   WHERE p.proname = 'submit_registration' AND p.pronamespace = 'public'::regnamespace;
  IF v_n::text IS DISTINCT FROM current_setting('migr.diploma_overloads', true) THEN
    v_fail := v_fail || ('c. jumlah overload berubah menjadi ' || v_n);
  END IF;

  -- d
  IF v_before IS NULL THEN
    v_fail := v_fail || text 'd. potret sebelum hilang';
  ELSIF v_before IS DISTINCT FROM v_after THEN
    v_fail := v_fail || ('d. atribut/owner/ACL berubah. sebelum=' || v_before::text || ' sesudah=' || v_after::text);
  END IF;

  -- e
  IF NOT has_function_privilege('anon', v_fn, 'EXECUTE')
     OR NOT has_function_privilege('authenticated', v_fn, 'EXECUTE')
     OR NOT has_function_privilege('service_role', v_fn, 'EXECUTE') THEN
    v_fail := v_fail || text 'e. anon/authenticated/service_role kehilangan EXECUTE';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc p, LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
              WHERE p.oid = v_fn AND a.grantee = 0 AND a.privilege_type = 'EXECUTE') THEN
    v_fail := v_fail || text 'e. PUBLIC punya EXECUTE';
  END IF;

  IF cardinality(v_fail) > 0 THEN
    RAISE EXCEPTION 'ASSERT GAGAL, transaksi dibatalkan. %', array_to_string(v_fail, ' | ');
  END IF;
END $$;


-- =============================================================
-- STEP 5 — SELF-TEST fungsional sebelum COMMIT (gagal = seluruh transaksi batal)
--   Memanggil RPC sebagai anon (jalur sebenarnya) di sub-transaksi yang SELALU
--   dibatalkan (SELFTEST_ROLLBACK); baris questionnaire uji tidak tersisa.
--   T1 exam_grade 'Diploma'  -> OK, baris tersimpan exam_grade = 'Diploma'
--   T2 exam_grade '8'        -> OK (nilai lama tetap diterima)
--   T3 exam_grade 'diploma'  -> INVALID_FIELD, detail exam_grade (case-sensitive)
--   T4 exam_grade '9'        -> INVALID_FIELD, detail exam_grade
-- =============================================================
DO $$
DECLARE
  v_base jsonb := jsonb_build_object(
    'student_full_name', 'Uji Diploma', 'student_gender', 'female',
    'student_dob', '2015-05-20', 'student_phone', '0812-3456-7890',
    'instrument', 'Piano', 'preferred_day', 'monday', 'preferred_time', '13:00',
    'learned_before', true, 'learned_duration', '> 3 years',
    'took_exam_before', true, 'exam_type', 'ABRSM');
  v_id1  uuid;
  v_id2  uuid;
  v_got  text;
  v_det  text;
  v_g1   text;
  v_fail text[] := ARRAY[]::text[];
BEGIN
  BEGIN  -- sub-transaksi, SELALU dibatalkan di akhir
    EXECUTE 'SET LOCAL ROLE anon';
    PERFORM set_config('request.jwt.claim.sub', '', true);
    PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);

    BEGIN
      v_id1 := public.submit_registration(v_base || '{"exam_grade":"Diploma"}');
    EXCEPTION WHEN OTHERS THEN
      v_fail := v_fail || ('T1 Diploma ditolak: ' || SQLSTATE || ' ' || SQLERRM);
    END;

    BEGIN
      v_id2 := public.submit_registration(v_base || '{"exam_grade":"8"}');
    EXCEPTION WHEN OTHERS THEN
      v_fail := v_fail || ('T2 grade 8 ditolak: ' || SQLSTATE || ' ' || SQLERRM);
    END;

    BEGIN
      PERFORM public.submit_registration(v_base || '{"exam_grade":"diploma"}');
      v_fail := v_fail || text 'T3 "diploma" huruf kecil TIDAK ditolak';
    EXCEPTION WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS v_det = PG_EXCEPTION_DETAIL;
      v_got := CASE WHEN SQLSTATE = 'P0001' THEN SQLERRM ELSE SQLSTATE || ':' || SQLERRM END;
      IF v_got <> 'INVALID_FIELD' OR v_det IS DISTINCT FROM 'exam_grade' THEN
        v_fail := v_fail || ('T3 harap INVALID_FIELD/exam_grade, dapat ' || v_got || '/' || coalesce(v_det, '-'));
      END IF;
    END;

    BEGIN
      PERFORM public.submit_registration(v_base || '{"exam_grade":"9"}');
      v_fail := v_fail || text 'T4 grade 9 TIDAK ditolak';
    EXCEPTION WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS v_det = PG_EXCEPTION_DETAIL;
      v_got := CASE WHEN SQLSTATE = 'P0001' THEN SQLERRM ELSE SQLSTATE || ':' || SQLERRM END;
      IF v_got <> 'INVALID_FIELD' OR v_det IS DISTINCT FROM 'exam_grade' THEN
        v_fail := v_fail || ('T4 harap INVALID_FIELD/exam_grade, dapat ' || v_got || '/' || coalesce(v_det, '-'));
      END IF;
    END;

    EXECUTE 'RESET ROLE';
    IF v_id1 IS NOT NULL THEN
      SELECT q.exam_grade INTO v_g1 FROM public.questionnaire q WHERE q.id = v_id1;
      IF v_g1 IS DISTINCT FROM 'Diploma' THEN
        v_fail := v_fail || ('T1 baris tersimpan exam_grade=' || coalesce(v_g1, '(null)'));
      END IF;
    END IF;

    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'SELFTEST_ROLLBACK';
  EXCEPTION
    WHEN raise_exception THEN
      IF SQLERRM <> 'SELFTEST_ROLLBACK' THEN RAISE; END IF;
    WHEN OTHERS THEN
      RAISE EXCEPTION 'SELF-TEST ERROR, transaksi dibatalkan: % %', SQLSTATE, SQLERRM;
  END;

  -- Sampai di sini: role kembali seperti semula, baris uji sudah dibatalkan.
  -- (variabel plpgsql v_fail tidak ikut dibatalkan oleh rollback sub-transaksi)
  IF cardinality(v_fail) > 0 THEN
    RAISE EXCEPTION 'SELF-TEST GAGAL, transaksi dibatalkan. %', array_to_string(v_fail, ' | ');
  END IF;
END $$;

COMMIT;


-- =============================================================
-- STEP 6 — Verifikasi (read-only, setelah COMMIT)
--   Harapan: fungsi secdef=true owner=postgres config=search_path="",
--   exec_anon/auth/service=true, exec_public=false, memuat_diploma=true,
--   acl sama seperti STEP 0 sebelum migrasi. Lalu jalankan
--   test-public-forms-rpc.sql lagi (FAIL=0), baru deploy klien.
-- =============================================================
SELECT 'fungsi' AS jenis, p.oid::regprocedure::text AS nama,
       'secdef=' || p.prosecdef::text || ' owner=' || pg_get_userbyid(p.proowner)::text
         || ' config=' || coalesce(array_to_string(p.proconfig, ','), '-') AS detail,
       'exec_anon=' || has_function_privilege('anon', p.oid, 'EXECUTE')::text
         || ' exec_auth=' || has_function_privilege('authenticated', p.oid, 'EXECUTE')::text
         || ' exec_service=' || has_function_privilege('service_role', p.oid, 'EXECUTE')::text
         || ' exec_public=' || EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                                        WHERE a.grantee = 0 AND a.privilege_type = 'EXECUTE')::text
         || ' memuat_diploma=' || (position($s$'8', 'Diploma']$s$ IN pg_get_functiondef(p.oid)) > 0)::text
         || ' acl=' || coalesce(p.proacl::text, '(default)') AS ekstra
FROM pg_proc p
WHERE p.oid = to_regprocedure('public.submit_registration(jsonb)');

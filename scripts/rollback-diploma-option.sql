-- =============================================================
-- ROLLBACK untuk: migration-diploma-option.sql
-- TUJUAN: mengembalikan daftar c_exam_grades di public.submit_registration ke
--   ARRAY['Preparatory','1','2','3','4','5','6','7','8'] (tanpa 'Diploma').
--   Caranya sama dengan migrasi: definisi live dibaca, hanya literal daftar
--   yang diganti, sisa fungsi/owner/ACL/config/COMMENT tidak berubah (md5 isi,
--   jumlah overload, dan atribut dicek sebelum vs sesudah, STEP 2).
-- URUTAN (penting):
--   1. KEMBALIKAN KLIEN DULU (Questionnaire.jsx tanpa "Diploma", deploy), baru
--      jalankan file ini. Bila dibalik, pelamar yang memilih "Diploma" melihat
--      error INVALID_FIELD.
--   2. Jalankan file ini UTUH.
--   3. Jalankan test-public-forms-rpc.sql: S49 akan FAIL (wajar, Diploma
--      memang dicabut); selain itu tidak boleh ada FAIL baru.
-- PERINGATAN:
--   * Setelah rollback, scripts/migration-public-forms-rpc.sql baris 289 dan
--     src/pages/user/Questionnaire.jsx baris 83 TIDAK SINKRON dengan produksi
--     (keduanya masih memuat Diploma). Kembalikan keduanya di git bila
--     rollback bersifat permanen; jangan jalankan ulang migration-public-forms-rpc.sql.
--   * Baris questionnaire yang SUDAH tersimpan dengan exam_grade 'Diploma' TIDAK
--     diubah/dihapus (jumlahnya tampil di STEP 4). Tidak ada constraint yang
--     menolaknya, jadi tetap terbaca normal di admin.
-- Idempoten: bila daftar sudah tanpa 'Diploma', fungsi tidak diubah.
-- Seluruh rollback dalam satu transaksi BEGIN ... COMMIT.
-- [R4] Jalankan file UTUH. Jika editor melapor "current transaction is
--   aborted", jalankan `ROLLBACK;` sendirian. Andalkan SELECT verifikasi di akhir.
-- Jalankan di Supabase: Dashboard → SQL Editor → New query
-- =============================================================

-- >>> PROJECT REF produksi (sama dengan migration-diploma-option.sql). <<<
SELECT set_config('migr.project_ref', 'grgkfcgvzawoyyztagbz', false);

BEGIN;
SET LOCAL lock_timeout = '5s';

-- STEP 1 — preflight (ref, overload, atribut, ACL) + potret, lalu ganti literal daftar
DO $$
DECLARE
  v_fn      oid := to_regprocedure('public.submit_registration(jsonb)');
  v_guard   oid := to_regprocedure('public.guard_invoices_non_admin()');
  v_ref     text;
  v_missing text[] := ARRAY[]::text[];
  v_list    text;
  v_old constant text := $s$ARRAY['Preparatory', '1', '2', '3', '4', '5', '6', '7', '8', 'Diploma']$s$;
  v_new constant text := $s$ARRAY['Preparatory', '1', '2', '3', '4', '5', '6', '7', '8']$s$;
  v_def     text;
  v_src     text;
  v_n       int;
BEGIN
  -- a. project ref (sama dengan preflight a migration-diploma-option.sql)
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
    RAISE EXCEPTION 'ROLLBACK GAGAL, tidak ada perubahan. % Fungsi public.submit_registration(jsonb) tidak ada.',
                    array_to_string(v_missing, '; ');
  END IF;

  SELECT count(*) INTO v_n FROM pg_proc p
   WHERE p.proname = 'submit_registration' AND p.pronamespace = 'public'::regnamespace;
  IF v_n <> 1 THEN
    v_missing := v_missing || text 'b. ada lebih dari satu overload submit_registration';
  END IF;
  PERFORM set_config('migr.diploma_overloads', v_n::text, true);

  IF NOT has_function_privilege('anon', v_fn, 'EXECUTE')
     OR NOT has_function_privilege('authenticated', v_fn, 'EXECUTE')
     OR NOT has_function_privilege('service_role', v_fn, 'EXECUTE')
     OR EXISTS (SELECT 1 FROM pg_proc p, LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                 WHERE p.oid = v_fn AND a.grantee = 0 AND a.privilege_type = 'EXECUTE') THEN
    v_missing := v_missing || text 'c. ACL tidak seperti produksi (anon/authenticated/service_role EXECUTE, PUBLIC tanpa EXECUTE)';
  END IF;

  SELECT p.prosrc INTO v_src FROM pg_proc p WHERE p.oid = v_fn;
  v_def := pg_get_functiondef(v_fn);
  v_n := (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old);
  IF position(v_old IN v_def) > 0 AND v_n <> 1 THEN
    v_missing := v_missing || ('d. daftar dengan Diploma ditemukan ' || v_n || 'x (harus 1x)');
  END IF;
  PERFORM set_config('migr.diploma_md5',
                     md5(CASE WHEN position(v_old IN v_src) > 0 THEN replace(v_src, v_old, v_new) ELSE v_src END), true);

  IF cardinality(v_missing) > 0 THEN
    RAISE EXCEPTION 'ROLLBACK GAGAL, tidak ada perubahan. %', array_to_string(v_missing, '; ');
  END IF;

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

  IF position(v_old IN v_def) = 0 THEN
    RAISE NOTICE 'Daftar sudah tanpa Diploma; tidak ada perubahan fungsi.';
    RETURN;
  END IF;
  EXECUTE replace(v_def, v_old, v_new);
END $$;

-- Owner + EXECUTE tetap seperti produksi (migration-public-forms-rpc.sql STEP 6)
ALTER FUNCTION public.submit_registration(jsonb) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.submit_registration(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_registration(jsonb) TO anon, authenticated, service_role;

-- STEP 2 — ASSERT sebelum COMMIT: tanpa Diploma, hanya literal yang berubah
--   (md5 isi), jumlah overload sama, atribut/ACL identik dengan potret
DO $$
DECLARE
  v_fn     oid := to_regprocedure('public.submit_registration(jsonb)');
  v_before jsonb := current_setting('migr.diploma_before', true)::jsonb;
  v_after  jsonb;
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

  IF position($s$'Diploma'$s$ IN pg_get_functiondef(v_fn)) > 0 THEN
    v_fail := v_fail || text 'fungsi masih memuat Diploma';
  END IF;
  IF position($s$'7', '8']$s$ IN pg_get_functiondef(v_fn)) = 0 THEN
    v_fail := v_fail || text 'daftar c_exam_grades versi lama tidak ditemukan';
  END IF;
  IF (SELECT md5(p.prosrc) FROM pg_proc p WHERE p.oid = v_fn)
     IS DISTINCT FROM current_setting('migr.diploma_md5', true) THEN
    v_fail := v_fail || text 'isi fungsi berbeda dari hasil replace() yang diharapkan (ada perubahan selain daftar)';
  END IF;
  SELECT count(*) INTO v_n FROM pg_proc p
   WHERE p.proname = 'submit_registration' AND p.pronamespace = 'public'::regnamespace;
  IF v_n::text IS DISTINCT FROM current_setting('migr.diploma_overloads', true) THEN
    v_fail := v_fail || ('jumlah overload berubah menjadi ' || v_n);
  END IF;
  IF v_before IS DISTINCT FROM v_after THEN
    v_fail := v_fail || ('atribut/owner/ACL berubah. sebelum=' || coalesce(v_before::text, '?') || ' sesudah=' || v_after::text);
  END IF;
  IF NOT has_function_privilege('anon', v_fn, 'EXECUTE')
     OR NOT has_function_privilege('authenticated', v_fn, 'EXECUTE')
     OR NOT has_function_privilege('service_role', v_fn, 'EXECUTE')
     OR EXISTS (SELECT 1 FROM pg_proc p, LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                 WHERE p.oid = v_fn AND a.grantee = 0 AND a.privilege_type = 'EXECUTE') THEN
    v_fail := v_fail || text 'EXECUTE anon/authenticated/service_role tidak sesuai (atau PUBLIC punya EXECUTE)';
  END IF;

  IF cardinality(v_fail) > 0 THEN
    RAISE EXCEPTION 'ROLLBACK ASSERT GAGAL, transaksi dibatalkan. %', array_to_string(v_fail, ' | ');
  END IF;
END $$;

-- STEP 3 — SELF-TEST fungsional (sub-transaksi yang SELALU dibatalkan, sebagai anon)
--   T1 'Diploma' -> INVALID_FIELD/exam_grade;  T2 '8' -> OK
DO $$
DECLARE
  v_base jsonb := jsonb_build_object(
    'student_full_name', 'Uji Rollback', 'student_gender', 'female',
    'student_dob', '2015-05-20', 'student_phone', '0812-3456-7890',
    'instrument', 'Piano', 'preferred_day', 'monday', 'preferred_time', '13:00',
    'learned_before', true, 'learned_duration', '> 3 years',
    'took_exam_before', true, 'exam_type', 'ABRSM');
  v_got  text;
  v_det  text;
  v_fail text[] := ARRAY[]::text[];
BEGIN
  BEGIN
    EXECUTE 'SET LOCAL ROLE anon';
    PERFORM set_config('request.jwt.claim.sub', '', true);
    PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);

    BEGIN
      PERFORM public.submit_registration(v_base || '{"exam_grade":"Diploma"}');
      v_fail := v_fail || text 'T1 Diploma masih diterima setelah rollback';
    EXCEPTION WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS v_det = PG_EXCEPTION_DETAIL;
      v_got := CASE WHEN SQLSTATE = 'P0001' THEN SQLERRM ELSE SQLSTATE || ':' || SQLERRM END;
      IF v_got <> 'INVALID_FIELD' OR v_det IS DISTINCT FROM 'exam_grade' THEN
        v_fail := v_fail || ('T1 harap INVALID_FIELD/exam_grade, dapat ' || v_got || '/' || coalesce(v_det, '-'));
      END IF;
    END;

    BEGIN
      PERFORM public.submit_registration(v_base || '{"exam_grade":"8"}');
    EXCEPTION WHEN OTHERS THEN
      v_fail := v_fail || ('T2 grade 8 ditolak: ' || SQLSTATE || ' ' || SQLERRM);
    END;

    EXECUTE 'RESET ROLE';
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'SELFTEST_ROLLBACK';
  EXCEPTION
    WHEN raise_exception THEN
      IF SQLERRM <> 'SELFTEST_ROLLBACK' THEN RAISE; END IF;
    WHEN OTHERS THEN
      RAISE EXCEPTION 'SELF-TEST ERROR, transaksi dibatalkan: % %', SQLSTATE, SQLERRM;
  END;

  IF cardinality(v_fail) > 0 THEN
    RAISE EXCEPTION 'SELF-TEST GAGAL, transaksi dibatalkan. %', array_to_string(v_fail, ' | ');
  END IF;
END $$;

COMMIT;

-- STEP 4 — Verifikasi (read-only, setelah COMMIT)
--   Harapan: 'fungsi' memuat_diploma=false, secdef=true, owner=postgres,
--   search_path="", EXECUTE anon/auth/service = true.
--   'baris_diploma' = jumlah baris questionnaire exam_grade 'Diploma' yang
--   sudah tersimpan (tidak diubah rollback; info saja).
SELECT 'fungsi' AS jenis, p.oid::regprocedure::text AS nama,
       'secdef=' || p.prosecdef::text || ' owner=' || pg_get_userbyid(p.proowner)::text
         || ' config=' || coalesce(array_to_string(p.proconfig, ','), '-')
         || ' memuat_diploma=' || (position($s$'Diploma'$s$ IN pg_get_functiondef(p.oid)) > 0)::text AS detail,
       'exec_anon=' || has_function_privilege('anon', p.oid, 'EXECUTE')::text
         || ' exec_auth=' || has_function_privilege('authenticated', p.oid, 'EXECUTE')::text
         || ' exec_service=' || has_function_privilege('service_role', p.oid, 'EXECUTE')::text
         || ' acl=' || coalesce(p.proacl::text, '(default)') AS ekstra
FROM pg_proc p
WHERE p.oid = to_regprocedure('public.submit_registration(jsonb)')
UNION ALL
SELECT 'baris_diploma', 'public.questionnaire', count(*)::text, 'tidak diubah rollback'
FROM public.questionnaire q
WHERE q.exam_grade = 'Diploma'
ORDER BY 1, 2;

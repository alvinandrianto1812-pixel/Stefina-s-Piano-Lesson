-- =============================================================
-- Test: kunci fungsi cron invoice (migration-invoice-cron-lockdown.sql)
-- >>> ATUR FASE DI BARIS PERTAMA YANG DIJALANKAN (di bawah header ini) <<<
--   'pre'  = SEBELUM migrasi. Membuktikan fakta produksi: generate_invoice_h7
--            dan refresh_available_slots bisa di-EXECUTE PUBLIC/anon/
--            authenticated, search_path generate_invoice_h7 belum dikunci,
--            cron generate-invoice-h7-daily aktif.
--   'post' = SETELAH migrasi. PUBLIC/anon/authenticated tanpa EXECUTE (katalog
--            + panggilan nyata ditolak 42501), postgres & service_role tetap
--            punya, search_path = public, pg_temp, cron nonaktif tapi masih ada.
--   Kedua fase harus berakhir FAIL=0.
-- TIDAK menjalankan generate_invoice_h7 maupun refresh_available_slots:
--   * postgres dan service_role hanya dicek lewat katalog (has_function_privilege).
--   * Panggilan sebagai anon/authenticated (X01-X04) HANYA di fase 'post' dan
--     HANYA bila katalog sudah menyatakan role itu TANPA EXECUTE. PostgreSQL
--     menolak (42501) sebelum isi fungsi berjalan, jadi tidak ada yang ditulis.
--     Bila katalog masih menyatakan ada EXECUTE, skenario FAIL tanpa memanggil.
--   * Di fase 'pre' X01-X04 SKIP: memanggil berarti MENJALANKAN fungsi.
-- CARA KERJA: set fase -> BEGIN; fungsi bantu di pg_temp -> cek katalog,
--   cron, panggilan -> ERROR ringkasan -> ROLLBACK;
--   * Tidak ada data yang ditulis. Blok terakhir SENGAJA melempar ERROR
--     "HASIL UJI ..." berisi daftar PASS/FAIL/SKIP/INFO, agar fungsi bantu
--     pg_temp dan setelan role/JWT ikut di-rollback.
--   * [R5] JALANKAN FILE UTUH. Jangan hapus BEGIN, blok ERROR ringkasan,
--     maupun ROLLBACK.
--   * PROJECT REF: baris test.project_ref harus SAMA dengan migrasi. P01
--     mencocokkannya dengan c_ref di guard invoice yang live.
--   * Tidak mencetak data pribadi maupun isi kode fungsi/cron; hanya label,
--     SQLSTATE, nama fungsi/job, flag, dan md5 isi fungsi (I01: bandingkan pre
--     vs post, harus SAMA = isi fungsi tidak diubah migrasi).
--   * Jika setelahnya editor melapor "current transaction is aborted",
--     jalankan `ROLLBACK;` sendirian. Tidak ada yang ter-commit.
-- KODE: P = project ref, K = generate_invoice_h7, R = refresh_available_slots,
--   J = cron, X = panggilan sebagai anon/authenticated, I = info.
--   ACL ditulis sebagai daftar grantee EXECUTE dari postgres (urut "C");
--   entri lain tampil dengan detail dalam kurung.
-- Jalankan di Supabase: Dashboard → SQL Editor → New query
-- =============================================================

SELECT set_config('test.phase', 'pre', false);   -- <<< ganti 'pre' menjadi 'post' setelah migrasi
SELECT set_config('test.project_ref', 'grgkfcgvzawoyyztagbz', false);   -- <<< project ref, sama dengan migrasi

BEGIN;
SET LOCAL lock_timeout = '5s';


-- =============================================================
-- STEP 1 — Fungsi bantu di pg_temp (ikut di-rollback, hilang saat sesi selesai)
-- =============================================================
CREATE FUNCTION pg_temp.lk_add(p_status text, p_line text)
 RETURNS void
 LANGUAGE sql
AS $f$
  SELECT set_config('test.log', coalesce(current_setting('test.log', true), '')
                                || E'\n' || p_status || ' ' || p_line, true);
$f$;

-- PASS bila p_got sama dengan p_exp (NULL = NULL dianggap sama)
CREATE FUNCTION pg_temp.lk_expect(p_id text, p_label text, p_exp text, p_got text)
 RETURNS void
 LANGUAGE sql
AS $f$
  SELECT pg_temp.lk_add(CASE WHEN p_got IS NOT DISTINCT FROM p_exp THEN 'PASS' ELSE 'FAIL' END,
                        p_id || ' ' || p_label || ' [fase ' || coalesce(current_setting('test.phase', true), '?')
                        || ': harap ' || coalesce(p_exp, 'NULL') || ', dapat ' || coalesce(p_got, 'NULL') || ']');
$f$;

-- ACL fungsi sebagai daftar grantee. Entri yang bukan "EXECUTE dari postgres
-- tanpa grant option" diberi detail dalam kurung (agar pasti FAIL bila ada).
CREATE FUNCTION pg_temp.lk_acl(p_fn oid)
 RETURNS text
 LANGUAGE sql
AS $f$
  SELECT CASE
           WHEN p_fn IS NULL THEN NULL
           WHEN (SELECT p.proacl IS NULL FROM pg_proc p WHERE p.oid = p_fn) THEN '(NULL = hak default)'
           ELSE (SELECT coalesce(string_agg(g.who, ',' ORDER BY g.who COLLATE "C"), '-')
                   FROM (SELECT CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee)::text END
                                || CASE WHEN a.privilege_type = 'EXECUTE' AND NOT a.is_grantable
                                             AND pg_get_userbyid(a.grantor) = 'postgres' THEN ''
                                        ELSE '(' || a.privilege_type || CASE WHEN a.is_grantable THEN '*' ELSE '' END
                                             || '/' || pg_get_userbyid(a.grantor)::text || ')' END AS who
                           FROM pg_proc p, aclexplode(p.proacl) a
                          WHERE p.oid = p_fn) g)
         END
$f$;

-- Nama tanpa schema di body fungsi (panggilan fungsi, tabel setelah
-- FROM/JOIN/INTO/UPDATE/TABLE, tipe setelah ::) yang TIDAK ada di public/
-- pg_catalog tetapi ada di schema lain = akan putus dengan search_path = public.
-- Komentar dibuang dulu (pola /[*] dan [-][-] agar editor tidak mengira awal komentar).
-- '-' = tidak ada.
CREATE FUNCTION pg_temp.lk_unresolved(p_fn oid)
 RETURNS text
 LANGUAGE sql
AS $f$
  WITH s AS (
    SELECT regexp_replace(regexp_replace(p.prosrc, '/[*].*?[*]/', ' ', 'g'), '[-][-][^\n]*', ' ', 'g') AS src
      FROM pg_proc p WHERE p.oid = p_fn
  ), nm AS (
    SELECT lower(m[1]) AS n
      FROM s, regexp_matches(s.src, '(?<![.$"[:alnum:]_])([A-Za-z_][A-Za-z0-9_$]*)(?=[[:space:]]*\()', 'g') AS m
    UNION
    SELECT lower(m[1])
      FROM s, regexp_matches(s.src, '\m(?:from|join|into|update|table)[[:space:]]+([A-Za-z_][A-Za-z0-9_$]*)(?![A-Za-z0-9_$])(?![[:space:]]*[.])', 'gi') AS m
    UNION
    SELECT lower(m[1])
      FROM s, regexp_matches(s.src, '::[[:space:]]*([A-Za-z_][A-Za-z0-9_$]*)(?![A-Za-z0-9_$])(?![[:space:]]*[.])', 'g') AS m
  ), obj AS (
    SELECT p.proname::text AS n, p.pronamespace AS ns FROM pg_proc p
    UNION ALL SELECT c.relname::text, c.relnamespace FROM pg_class c
    UNION ALL SELECT t.typname::text, t.typnamespace FROM pg_type t
  )
  SELECT CASE WHEN p_fn IS NULL THEN NULL
              ELSE coalesce((SELECT string_agg(x.n || ' (' || x.sch || ')', ', ' ORDER BY x.n)
                               FROM (SELECT nm.n, string_agg(DISTINCT ns.nspname::text, '/') AS sch
                                       FROM nm
                                       JOIN obj ON obj.n = nm.n
                                       JOIN pg_namespace ns ON ns.oid = obj.ns
                                      WHERE ns.nspname NOT IN ('information_schema')
                                        AND ns.nspname NOT LIKE 'pg\_temp%' AND ns.nspname NOT LIKE 'pg\_toast%'
                                        AND NOT EXISTS (SELECT 1 FROM obj o2
                                                         WHERE o2.n = nm.n
                                                           AND o2.ns IN ('pg_catalog'::regnamespace, 'public'::regnamespace))
                                      GROUP BY nm.n) x), '-')
         END
$f$;

-- Panggil p_sql sebagai p_role HANYA bila katalog menyatakan p_role TANPA
-- EXECUTE p_fn (jadi isi fungsi tidak pernah berjalan). Label:
--   DITOLAK_42501 | DITOLAK_42501(<pesan bukan soal function>) | BOLEH |
--   ERROR_LAIN(<SQLSTATE>) | MASIH_PUNYA_EXECUTE(tidak dipanggil) | SKIP
CREATE FUNCTION pg_temp.lk_call(p_role text, p_fn oid, p_sql text)
 RETURNS text
 LANGUAGE plpgsql
AS $f$
DECLARE
  v text;
BEGIN
  IF p_fn IS NULL THEN
    RETURN 'FUNGSI_TIDAK_ADA';
  END IF;
  IF NOT pg_has_role(p_role, 'MEMBER') THEN
    RETURN 'SKIP';
  END IF;
  IF has_function_privilege(p_role, p_fn, 'EXECUTE') THEN
    RETURN 'MASIH_PUNYA_EXECUTE(tidak dipanggil)';
  END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('role', p_role)::text, true);
  EXECUTE format('SET LOCAL ROLE %I', p_role);
  BEGIN
    EXECUTE p_sql;
    v := 'BOLEH';
  EXCEPTION WHEN OTHERS THEN
    v := CASE WHEN SQLSTATE = '42501' AND SQLERRM ILIKE '%function%' THEN 'DITOLAK_42501'
              WHEN SQLSTATE = '42501' THEN 'DITOLAK_42501(' || SQLERRM || ')'
              ELSE 'ERROR_LAIN(' || SQLSTATE || ')' END;
  END;
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN v;
END $f$;


-- =============================================================
-- STEP 2 — Cek (sebagai postgres)
--   P01 project ref = c_ref guard invoice (SKIP bila guard tidak ada)
--   K01-K10 generate_invoice_h7   R01-R08 refresh_available_slots
--   J01-J03 cron   X01-X04 panggilan anon/authenticated (post)   I01-I02 info
-- =============================================================
DO $$
DECLARE
  v_phase text := coalesce(current_setting('test.phase', true), '');
  v_post  boolean;
  v_gen   oid := to_regprocedure('public.generate_invoice_h7()');
  v_slot  oid := to_regprocedure('public.refresh_available_slots(integer)');
  v_guard oid := to_regprocedure('public.guard_invoices_non_admin()');
  v_ref   text := coalesce(current_setting('test.project_ref', true), '');
  v_list  text;
  v_n     integer;
  v_ok    boolean;
  r       record;
BEGIN
  PERFORM set_config('test.log', '', true);
  IF v_phase NOT IN ('pre', 'post') THEN
    PERFORM pg_temp.lk_add('FAIL', 'test.phase harus ''pre'' atau ''post'' [dapat ' || v_phase || ']');
    RETURN;
  END IF;
  v_post := v_phase = 'post';

  -- P01
  IF v_ref !~ '^[a-z0-9]{20}$' THEN
    PERFORM pg_temp.lk_add('FAIL', 'P01 test.project_ref belum diisi / format salah');
  ELSIF v_guard IS NULL THEN
    PERFORM pg_temp.lk_add('SKIP', 'P01 project ref (guard_invoices_non_admin tidak ada, tidak bisa dicocokkan)');
  ELSE
    PERFORM pg_temp.lk_expect('P01', 'test.project_ref sama dengan c_ref di guard invoice yang live', 'true',
      coalesce((SELECT p.prosrc ~ ('c_ref[[:space:]]+constant[[:space:]]+text[[:space:]]*:=[[:space:]]*'''
                                   || v_ref || '''' || '[[:space:]]*;')
                  FROM pg_proc p WHERE p.oid = v_guard), false)::text);
  END IF;

  -- ---------- generate_invoice_h7 ----------
  SELECT count(*) INTO v_n FROM pg_proc p
   WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'generate_invoice_h7';
  PERFORM pg_temp.lk_expect('K01',
    'generate_invoice_h7(): satu-satunya di public, SECURITY DEFINER, plpgsql, RETURNS void, owner postgres', 'true',
    (v_n = 1 AND EXISTS (SELECT 1 FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang
                          WHERE p.oid = v_gen AND p.prosecdef AND p.prokind = 'f'
                            AND p.prorettype = 'void'::regtype AND l.lanname = 'plpgsql'
                            AND pg_get_userbyid(p.proowner) = 'postgres'))::text);
  PERFORM pg_temp.lk_expect('K02', 'generate_invoice_h7 EXECUTE PUBLIC',
    CASE WHEN v_post THEN 'false' ELSE 'true' END, has_function_privilege('public', v_gen, 'EXECUTE')::text);
  PERFORM pg_temp.lk_expect('K03', 'generate_invoice_h7 EXECUTE anon',
    CASE WHEN v_post THEN 'false' ELSE 'true' END, has_function_privilege('anon', v_gen, 'EXECUTE')::text);
  PERFORM pg_temp.lk_expect('K04', 'generate_invoice_h7 EXECUTE authenticated',
    CASE WHEN v_post THEN 'false' ELSE 'true' END, has_function_privilege('authenticated', v_gen, 'EXECUTE')::text);
  PERFORM pg_temp.lk_expect('K05', 'generate_invoice_h7 EXECUTE service_role (tetap)',
    'true', has_function_privilege('service_role', v_gen, 'EXECUTE')::text);
  PERFORM pg_temp.lk_expect('K06', 'generate_invoice_h7 EXECUTE postgres (pemilik, dipakai pg_cron; tetap)',
    'true', has_function_privilege('postgres', v_gen, 'EXECUTE')::text);
  PERFORM pg_temp.lk_expect('K07', 'generate_invoice_h7 proconfig',
    CASE WHEN v_post THEN '{"search_path=public, pg_temp"}' ELSE NULL END,
    (SELECT p.proconfig::text FROM pg_proc p WHERE p.oid = v_gen));
  PERFORM pg_temp.lk_expect('K08', 'generate_invoice_h7 ACL (grantee EXECUTE)',
    CASE WHEN v_post THEN 'postgres,service_role' ELSE 'PUBLIC,anon,authenticated,postgres,service_role' END,
    pg_temp.lk_acl(v_gen));
  PERFORM pg_temp.lk_expect('K09',
    'body generate_invoice_h7 tidak memakai nama tanpa schema yang hanya ada di schema lain (aman untuk search_path = public, pg_temp)',
    '-', pg_temp.lk_unresolved(v_gen));

  -- K10 fungsi lain yang memanggil kedua fungsi (komentar dibuang)
  SELECT coalesce(string_agg(p.oid::regprocedure::text || ' secdef=' || p.prosecdef::text, ', '), '-') INTO v_list
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
   CROSS JOIN LATERAL (SELECT regexp_replace(regexp_replace(pg_get_functiondef(p.oid),
                                '/[*].*?[*]/', ' ', 'g'), '[-][-][^\n]*', ' ', 'g') AS def) d
   WHERE p.prokind IN ('f', 'p')
     AND n.nspname NOT IN ('pg_catalog', 'information_schema')
     AND n.nspname NOT LIKE 'pg\_temp%' AND n.nspname NOT LIKE 'pg\_toast%'
     AND p.oid IS DISTINCT FROM v_gen AND p.oid IS DISTINCT FROM v_slot
     AND d.def ~* '\m(generate_invoice_h7|refresh_available_slots)\M"?[[:space:]]*\(';
  PERFORM pg_temp.lk_expect('K10', 'tidak ada fungsi lain yang memanggil generate_invoice_h7/refresh_available_slots',
    '-', v_list);

  -- ---------- refresh_available_slots ----------
  SELECT count(*) INTO v_n FROM pg_proc p
   WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'refresh_available_slots';
  PERFORM pg_temp.lk_expect('R01',
    'refresh_available_slots(integer): satu-satunya di public, SECURITY DEFINER, owner postgres, proconfig {search_path=public} (tidak diubah)',
    'true',
    (v_n = 1 AND EXISTS (SELECT 1 FROM pg_proc p
                          WHERE p.oid = v_slot AND p.prosecdef
                            AND pg_get_userbyid(p.proowner) = 'postgres'
                            AND p.proconfig = ARRAY['search_path=public']))::text);
  PERFORM pg_temp.lk_expect('R02', 'refresh_available_slots EXECUTE PUBLIC',
    CASE WHEN v_post THEN 'false' ELSE 'true' END, has_function_privilege('public', v_slot, 'EXECUTE')::text);
  PERFORM pg_temp.lk_expect('R03', 'refresh_available_slots EXECUTE anon (pre: lewat PUBLIC)',
    CASE WHEN v_post THEN 'false' ELSE 'true' END, has_function_privilege('anon', v_slot, 'EXECUTE')::text);
  PERFORM pg_temp.lk_expect('R04', 'refresh_available_slots EXECUTE authenticated',
    CASE WHEN v_post THEN 'false' ELSE 'true' END, has_function_privilege('authenticated', v_slot, 'EXECUTE')::text);
  PERFORM pg_temp.lk_expect('R05', 'refresh_available_slots EXECUTE service_role (tetap)',
    'true', has_function_privilege('service_role', v_slot, 'EXECUTE')::text);
  PERFORM pg_temp.lk_expect('R06', 'refresh_available_slots EXECUTE postgres (tetap)',
    'true', has_function_privilege('postgres', v_slot, 'EXECUTE')::text);
  PERFORM pg_temp.lk_expect('R07', 'refresh_available_slots ACL (grantee EXECUTE)',
    CASE WHEN v_post THEN 'postgres,service_role' ELSE 'PUBLIC,authenticated,postgres,service_role' END,
    pg_temp.lk_acl(v_slot));
  PERFORM pg_temp.lk_expect('R08', 'tabel public.available_slots tidak ada (cron refresh-slots-daily memang gagal)',
    'false', (to_regclass('public.available_slots') IS NOT NULL)::text);

  -- ---------- cron ----------
  IF to_regclass('cron.job') IS NULL THEN
    PERFORM pg_temp.lk_add('SKIP', 'J01-J03 cron (pg_cron tidak terpasang)');
  ELSE
    BEGIN
      SELECT count(*) INTO v_n FROM cron.job cj WHERE cj.jobname = 'generate-invoice-h7-daily';
      IF v_n = 0 THEN
        IF v_post THEN
          PERFORM pg_temp.lk_add('SKIP', 'J01 job generate-invoice-h7-daily tidak ada (migrasi melewatinya dan TIDAK menghapus job; cek siapa yang menghapus)');
        ELSE
          PERFORM pg_temp.lk_add('FAIL', 'J01 job generate-invoice-h7-daily tidak ada (fakta: ada, jobid 4)');
        END IF;
      ELSE
        SELECT CASE WHEN v_n > 1 THEN 'ada ' || v_n || ' job'
                    ELSE 'username=' || cj.username::text || ' schedule=' || cj.schedule
                         || ' panggil_generate=' || (cj.command ~* '\mgenerate_invoice_h7\M')::text
                         || ' active=' || cj.active::text END
          INTO v_list
          FROM cron.job cj WHERE cj.jobname = 'generate-invoice-h7-daily'
         LIMIT 1;
        PERFORM pg_temp.lk_expect('J01', 'cron generate-invoice-h7-daily',
          'username=postgres schedule=0 1 * * * panggil_generate=true active=' || CASE WHEN v_post THEN 'false' ELSE 'true' END,
          v_list);
      END IF;

      v_n := 0;
      FOR r IN
        SELECT coalesce(cj.jobname::text, cj.jobid::text) AS jn, cj.username::text AS un, cj.active,
               cj.command ~* '\mgenerate_invoice_h7\M' AS g, cj.command ~* '\mrefresh_available_slots\M' AS s,
               cj.jobid
          FROM cron.job cj
         WHERE cj.command ~* '\m(generate_invoice_h7|refresh_available_slots)\M'
         ORDER BY cj.jobid
      LOOP
        v_n := v_n + 1;
        BEGIN
          v_ok := (NOT r.g OR has_function_privilege(r.un, v_gen, 'EXECUTE'))
                  AND (NOT r.s OR has_function_privilege(r.un, v_slot, 'EXECUTE'));
        EXCEPTION WHEN undefined_object THEN
          v_ok := false;
        END;
        PERFORM pg_temp.lk_expect('J02', 'cron ' || r.jn || ' (username ' || r.un
                                  || ') tetap punya EXECUTE fungsi yang dipanggilnya', 'true', v_ok::text);
        v_list := NULL;
        IF to_regclass('cron.job_run_details') IS NOT NULL THEN
          SELECT d.status::text INTO v_list FROM cron.job_run_details d
           WHERE d.jobid = r.jobid ORDER BY d.start_time DESC NULLS LAST LIMIT 1;
        END IF;
        PERFORM pg_temp.lk_add('INFO', 'J03 cron ' || r.jn || ' active=' || r.active::text
                               || ' run_terakhir=' || coalesce(v_list, '-'));
      END LOOP;
      IF v_n = 0 THEN
        PERFORM pg_temp.lk_add('INFO', 'J02/J03 tidak ada cron job yang memanggil kedua fungsi');
      END IF;
    EXCEPTION WHEN OTHERS THEN
      PERFORM pg_temp.lk_add('SKIP', 'J01-J03 cron.job tidak terbaca (' || SQLSTATE || ')');
    END;
  END IF;

  -- ---------- panggilan sebagai anon/authenticated (hanya post) ----------
  IF NOT v_post THEN
    PERFORM pg_temp.lk_add('SKIP', 'X01-X04 fase pre: anon/authenticated masih punya EXECUTE; memanggil = MENJALANKAN fungsi (tidak dilakukan)');
  ELSE
    FOR r IN
      SELECT * FROM (VALUES
        ('X01', 'anon',          v_gen,  'SELECT public.generate_invoice_h7()'),
        ('X02', 'authenticated', v_gen,  'SELECT public.generate_invoice_h7()'),
        ('X03', 'anon',          v_slot, 'SELECT public.refresh_available_slots(1)'),
        ('X04', 'authenticated', v_slot, 'SELECT public.refresh_available_slots(1)')
      ) AS t(id, rol, fn, sql)
    LOOP
      v_list := pg_temp.lk_call(r.rol, r.fn, r.sql);
      IF v_list = 'SKIP' THEN
        PERFORM pg_temp.lk_add('SKIP', r.id || ' ' || r.rol || ': ' || r.sql || ' (role ini tidak bisa SET ROLE)');
      ELSE
        PERFORM pg_temp.lk_expect(r.id, r.rol || ': ' || r.sql || ' ditolak sebelum isi fungsi berjalan',
                                  'DITOLAK_42501', v_list);
      END IF;
    END LOOP;
  END IF;

  -- ---------- info ----------
  PERFORM pg_temp.lk_add('INFO', 'I01 md5 isi (pre dan post harus SAMA): generate_invoice_h7='
    || coalesce((SELECT md5(p.prosrc) FROM pg_proc p WHERE p.oid = v_gen), '-')
    || ' refresh_available_slots='
    || coalesce((SELECT md5(p.prosrc) FROM pg_proc p WHERE p.oid = v_slot), '-'));
  PERFORM pg_temp.lk_add('INFO', 'I02 CREATE di schema public (harus false agar search_path = public aman): anon='
    || has_schema_privilege('anon', 'public', 'CREATE')::text
    || ' authenticated=' || has_schema_privilege('authenticated', 'public', 'CREATE')::text);
END $$;


-- =============================================================
-- STEP 3 — Ringkasan. SENGAJA ERROR agar seluruh transaksi di-ROLLBACK.
-- =============================================================
DO $$
DECLARE
  v_log  text := coalesce(current_setting('test.log', true), '');
  v_fail int;
  v_pass int;
  v_skip int;
BEGIN
  v_fail := (char_length(v_log) - char_length(replace(v_log, E'\nFAIL ', ''))) / char_length(E'\nFAIL ');
  v_pass := (char_length(v_log) - char_length(replace(v_log, E'\nPASS ', ''))) / char_length(E'\nPASS ');
  v_skip := (char_length(v_log) - char_length(replace(v_log, E'\nSKIP ', ''))) / char_length(E'\nSKIP ');
  RAISE EXCEPTION USING
    MESSAGE = format('HASIL UJI invoice cron lockdown fase=%s (sengaja ERROR agar semua di-ROLLBACK): PASS=%s FAIL=%s SKIP=%s%s',
                     coalesce(current_setting('test.phase', true), '?'), v_pass, v_fail, v_skip, v_log);
END $$;

ROLLBACK;

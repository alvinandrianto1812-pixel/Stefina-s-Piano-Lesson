-- =============================================================
-- Test: guard invoices (migration-invoice-guard.sql)
-- >>> ATUR FASE DI BARIS PERTAMA YANG DIJALANKAN (di bawah header ini) <<<
--   'pre'  = SEBELUM migration-invoice-guard.sql. Membuktikan celah portal #2
--            masih terbuka (serangan murid = BOLEH) dan semua alur sah jalan.
--   'post' = SETELAH migration-invoice-guard.sql. Serangan murid =
--            DITOLAK_GUARD; alur sah murid, admin, owner, postgres/pg_cron,
--            service_role, dan fungsi SECURITY DEFINER tetap BOLEH.
--   Kedua fase harus berakhir FAIL=0.
-- TUJUAN: menguji guard dengan akun NYATA (murid ter-link, admin, owner) lewat
--   request.jwt.claims + SET LOCAL ROLE, seperti request PostgREST.
-- CARA KERJA:
--   set fase -> BEGIN; pilih akun + fungsi bantu di pg_temp (postgres) ->
--   per skenario: invoice uji di-reset sebagai postgres, role/JWT diganti,
--   statement dijalankan, hasil + isi baris dicek -> cek katalog -> ERROR
--   ringkasan -> ROLLBACK;
--   * Invoice uji: id 00000000-0000-4000-8000-0000000001a1 (+ ...01a2 untuk
--     INSERT/ganti id), periode 1/2099 dan 12/2099, milik murid uji.
--     Tidak ada baris invoice nyata yang diubah.
--   * Blok terakhir SENGAJA melempar ERROR "HASIL UJI ..." berisi daftar
--     PASS/FAIL/SKIP/INFO. Itu memastikan SEMUA data uji di-rollback.
--   * [R5] JALANKAN FILE UTUH. JANGAN highlight sebagian: bila potongan
--     fixture dijalankan tanpa BEGIN di atasnya, baris uji TER-COMMIT ke
--     produksi. Jangan hapus BEGIN, blok ERROR ringkasan, maupun ROLLBACK.
--   * Skenario M31/M32/M42 membuat 2 policy SEMENTARA (INSERT/DELETE murid)
--     untuk membuktikan guard tetap menolak walau policy mengizinkan. CREATE
--     POLICY memegang lock eksklusif pada invoices sampai ROLLBACK (beberapa
--     detik): jalankan saat sepi. Bila policy tidak bisa dibuat, ketiganya SKIP.
--   * PROJECT REF: ganti placeholder PROJECT_REF (diapit dua garis bawah) di
--     baris test.project_ref (di bawah
--     baris fase) dengan project ref yang SAMA dengan yang diisi di
--     migration-invoice-guard.sql. Tanpa itu semua skenario FAIL. Fase 'post'
--     juga mengecek (C08) bahwa ref ini sama dengan c_ref di fungsi guard.
--   * proof_url uji meniru persis URL getPublicUrl klien
--     (https://<ref>.supabase.co/storage/v1/object/public/payment-proofs/invoice_<id>_<ms>.<ext>),
--     plus varian sah (.JPG, .PDF, <ref>.storage.supabase.co) dan URL di
--     project Supabase LAIN (ref asing) yang harus ditolak.
--   * S01/S02 (temuan 1 security review): murid UPDATE/DELETE baris students
--     miliknya sendiri. Harus 0_BARIS atau DITOLAK_LAIN di kedua fase (tidak
--     bergantung pada guard). Jika BOLEH atau ERROR_LAIN(23503) = policy
--     students mengizinkan murid; DELETE students meng-CASCADE invoices sebagai
--     pemilik tabel sehingga melewati guard. Laporkan, jangan perbaiki di sini.
--   * Akun nyata dipakai hanya sebagai `sub` JWT di dalam transaksi dan tidak
--     dicetak. Murid uji = students.user_id yang role-nya bukan admin/owner
--     (prioritas role 'student'). Jika akun tidak ada, skenario terkait SKIP.
--   * Tidak mencetak data pribadi maupun isi kode fungsi/cron; hanya label,
--     SQLSTATE, nama fungsi/job, dan flag.
--   * Jika setelahnya editor melapor "current transaction is aborted",
--     jalankan `ROLLBACK;` sendirian. Tidak ada yang ter-commit selama file
--     dijalankan utuh.
-- LABEL: BOLEH (>= 1 baris berubah) | 0_BARIS (0 baris, disaring RLS) |
--   DITOLAK_GUARD (42501 dengan pesan 'INVOICE_GUARD:') |
--   DITOLAK_LAIN (42501 dari RLS/grant) | ERROR_LAIN(<SQLSTATE>)
--   Setiap DITOLAK_* / 0_BARIS juga dicek: invoice uji tidak berubah sama sekali.
-- Jalankan di Supabase: Dashboard → SQL Editor → New query
-- =============================================================

SELECT set_config('test.phase', 'post', false);   -- <<< ganti 'pre' menjadi 'post' setelah migrasi
SELECT set_config('test.project_ref', 'grgkfcgvzawoyyztagbz', false);   -- <<< project ref, sama dengan migrasi

BEGIN;
SET LOCAL lock_timeout = '5s';


-- =============================================================
-- STEP 0 — Pilih akun (tanpa output; tidak ada uid yang dicetak)
-- =============================================================
DO $$
DECLARE
  v_sid  text;
  v_uid  text;
  v_fsid text;
  v_ref  text;
  v_foreign text;
  v_base text;
BEGIN
  PERFORM set_config('test.log', '', true);

  SELECT s.id::text, s.user_id::text INTO v_sid, v_uid
    FROM public.students s
    JOIN public.users u ON u.id = s.user_id
   WHERE u.role IS NOT NULL AND u.role NOT IN ('admin', 'owner')
   ORDER BY (u.role = 'student') DESC, s.id
   LIMIT 1;
  v_fsid := coalesce(v_sid, (SELECT s.id::text FROM public.students s ORDER BY s.id LIMIT 1));

  PERFORM set_config('test.student_sid', coalesce(v_sid, ''), true);
  PERFORM set_config('test.student_uid', coalesce(v_uid, ''), true);
  PERFORM set_config('test.fixture_sid', coalesce(v_fsid, ''), true);
  -- murid lain yang BUKAN milik akun murid uji (untuk serangan ganti student_id)
  PERFORM set_config('test.other_sid', coalesce(
    (SELECT s.id::text FROM public.students s
      WHERE s.id::text IS DISTINCT FROM v_fsid
        AND s.user_id IS DISTINCT FROM v_uid::uuid
      ORDER BY s.id LIMIT 1),
    gen_random_uuid()::text), true);
  PERFORM set_config('test.admin_uid',
    coalesce((SELECT u.id::text FROM public.users u WHERE u.role = 'admin' ORDER BY u.id LIMIT 1), ''), true);
  PERFORM set_config('test.owner_uid',
    coalesce((SELECT u.id::text FROM public.users u WHERE u.role = 'owner' ORDER BY u.id LIMIT 1), ''), true);
  PERFORM set_config('test.verifier_uid',
    coalesce((SELECT u.id::text FROM public.users u WHERE u.role IN ('admin', 'owner') ORDER BY u.id LIMIT 1), ''), true);
  PERFORM set_config('test.tmp_policy', 'belum', true);
  PERFORM set_config('test.snap', '', true);
  -- proof_url bentuk klien di project kita (test.project_ref):
  --   lama (sudah ada di invoice uji), baru (file baru), milik invoice lain (...01a2),
  --   ekstensi huruf besar (.JPG/.PDF), host <ref>.storage.supabase.co,
  --   dan project Supabase LAIN (ref asing, harus ditolak guard)
  v_ref := coalesce(current_setting('test.project_ref', true), '');
  PERFORM set_config('test.ref_ok', (v_ref ~ '^[a-z0-9]{20}$')::text, true);
  v_foreign := CASE WHEN v_ref = 'zzzzzzzzzzzzzzzzzzzz' THEN 'yyyyyyyyyyyyyyyyyyyy' ELSE 'zzzzzzzzzzzzzzzzzzzz' END;
  v_base := 'https://' || v_ref || '.supabase.co/storage/v1/object/public/payment-proofs/invoice_';
  PERFORM set_config('test.proof_old',   v_base || '00000000-0000-4000-8000-0000000001a1_1700000000000.png', true);
  PERFORM set_config('test.proof_new',   v_base || '00000000-0000-4000-8000-0000000001a1_1765432100000.jpg', true);
  PERFORM set_config('test.proof_other', v_base || '00000000-0000-4000-8000-0000000001a2_1765432100000.jpg', true);
  PERFORM set_config('test.proof_upjpg', v_base || '00000000-0000-4000-8000-0000000001a1_1765432100001.JPG', true);
  PERFORM set_config('test.proof_uppdf', v_base || '00000000-0000-4000-8000-0000000001a1_1765432100002.PDF', true);
  PERFORM set_config('test.proof_sthost',
    'https://' || v_ref || '.storage.supabase.co/storage/v1/object/public/payment-proofs/invoice_00000000-0000-4000-8000-0000000001a1_1765432100003.png', true);
  PERFORM set_config('test.proof_foreign',
    'https://' || v_foreign || '.supabase.co/storage/v1/object/public/payment-proofs/invoice_00000000-0000-4000-8000-0000000001a1_1765432100000.jpg', true);
END $$;


-- =============================================================
-- STEP 1 — Fungsi bantu di pg_temp (ikut di-rollback, hilang saat sesi selesai)
-- =============================================================

-- Fungsi SECURITY DEFINER milik postgres yang menulis invoices: meniru pola
-- generate_invoice_h7 dipanggil lewat RPC / pg_cron. Harus LOLOS guard.
CREATE FUNCTION pg_temp.test_secdef_mark_paid(p_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = ''
AS $f$
DECLARE
  n integer;
BEGIN
  UPDATE public.invoices
     SET status = 'paid', amount = amount + 1, verified_at = now()
   WHERE id = p_id;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $f$;
GRANT EXECUTE ON FUNCTION pg_temp.test_secdef_mark_paid(uuid) TO authenticated;

-- Baris invoice uji saat ini
CREATE FUNCTION pg_temp.inv_row()
 RETURNS public.invoices
 LANGUAGE sql
AS $f$
  SELECT i.* FROM public.invoices i WHERE i.id = '00000000-0000-4000-8000-0000000001a1'::uuid
$f$;

-- true bila invoice uji sama dengan snapshot sebelum skenario, kecuali kolom p_except
CREATE FUNCTION pg_temp.inv_same(p_except text[])
 RETURNS boolean
 LANGUAGE sql
AS $f$
  SELECT coalesce((SELECT (to_jsonb(i) - p_except)
                          = (nullif(current_setting('test.snap', true), '')::jsonb - p_except)
                     FROM public.invoices i
                    WHERE i.id = '00000000-0000-4000-8000-0000000001a1'::uuid), false)
$f$;

-- Satu skenario: reset invoice uji (postgres) -> ganti role/JWT -> jalankan -> label
CREATE FUNCTION pg_temp.inv_case(p_who text, p_state text, p_kind text, p_sql text)
 RETURNS text
 LANGUAGE plpgsql
AS $f$
DECLARE
  c_fix constant uuid := '00000000-0000-4000-8000-0000000001a1';
  c_new constant uuid := '00000000-0000-4000-8000-0000000001a2';
  v_sid uuid := nullif(current_setting('test.fixture_sid', true), '')::uuid;
  v_ver uuid := nullif(current_setting('test.verifier_uid', true), '')::uuid;
  v_sub text;
  n bigint;
  v text;
BEGIN
  -- 1. Reset sebagai postgres (guard tidak berlaku untuk postgres)
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claims', '', true);
  DELETE FROM public.invoices WHERE id IN (c_fix, c_new);
  INSERT INTO public.invoices
    (id, student_id, amount, period_month, period_year, due_date, description,
     notes, status, proof_url, paid_at, verified_by, verified_at)
  VALUES
    (c_fix, v_sid, 150000, 1, 2099, DATE '2099-01-31', '[TEST] invoice guard',
     CASE p_state WHEN 'paid' THEN 'lunas' WHEN 'rejected' THEN 'bukti buram' END,
     CASE p_state WHEN 'pending' THEN 'pending_verification' WHEN 'rejected' THEN 'unpaid' ELSE p_state END,
     CASE WHEN p_state IN ('pending', 'paid', 'rejected') THEN current_setting('test.proof_old') END,
     CASE WHEN p_state IN ('pending', 'paid', 'rejected') THEN TIMESTAMPTZ '2001-01-01 00:00:00+00' END,
     CASE WHEN p_state IN ('paid', 'rejected') THEN v_ver END,
     CASE WHEN p_state IN ('paid', 'rejected') THEN TIMESTAMPTZ '2001-01-02 00:00:00+00' END);
  PERFORM set_config('test.snap',
    (SELECT to_jsonb(i)::text FROM public.invoices i WHERE i.id = c_fix), true);

  -- 2. Ganti role + JWT
  IF p_who = 'postgres' THEN
    NULL;
  ELSIF p_who = 'service_role' THEN
    IF NOT pg_has_role('service_role', 'MEMBER') THEN
      RETURN 'SKIP';
    END IF;
    EXECUTE 'SET LOCAL ROLE service_role';
    PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  ELSIF p_who = 'anon' THEN
    EXECUTE 'SET LOCAL ROLE anon';
    PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  ELSE  -- student | admin | owner
    v_sub := current_setting('test.' || p_who || '_uid', true);
    IF coalesce(v_sub, '') = '' THEN
      RETURN 'SKIP';
    END IF;
    PERFORM set_config('request.jwt.claims',
      json_build_object('role', 'authenticated', 'sub', v_sub)::text, true);
    EXECUTE 'SET LOCAL ROLE authenticated';
  END IF;

  -- 3. Jalankan
  BEGIN
    IF p_kind = 'call' THEN
      EXECUTE p_sql INTO n;
    ELSE
      EXECUTE p_sql;
      GET DIAGNOSTICS n = ROW_COUNT;
    END IF;
    v := CASE WHEN coalesce(n, 0) > 0 THEN 'BOLEH' ELSE '0_BARIS' END;
  EXCEPTION WHEN OTHERS THEN
    v := CASE WHEN SQLSTATE = '42501' AND SQLERRM LIKE 'INVOICE_GUARD:%' THEN 'DITOLAK_GUARD'
              WHEN SQLSTATE = '42501' THEN 'DITOLAK_LAIN'
              ELSE 'ERROR_LAIN(' || SQLSTATE || ')' END;
  END;
  EXECUTE 'RESET ROLE';
  RETURN v;
END $f$;


-- =============================================================
-- STEP 2 — Skenario. Placeholder format(): %1$L invoice uji, %2$L id baru,
--   %3$L students.id invoice uji, %4$L students.id milik orang lain,
--   %5$L proof_url baru (bentuk klien, invoice uji), %6$L proof_url lama
--   (sudah ada di invoice uji pending/paid/rejected), %7$L proof_url bentuk
--   klien milik invoice LAIN, %8$L proof_url di project Supabase LAIN,
--   %9$L .JPG, %10$L .PDF, %11$L host <ref>.storage.supabase.co.
--   chk_* = ekspresi boolean tambahan (dijalankan sebagai postgres setelah
--   skenario) bila label sesuai harapan.
--   Urutan: skenario biasa, lalu policy sementara, lalu S01/S02 (paling akhir
--   karena S02 bisa menghapus baris students murid uji bila policy mengizinkan).
-- =============================================================
DO $$
DECLARE
  v_phase text := coalesce(current_setting('test.phase', true), '');
  c_fix constant uuid := '00000000-0000-4000-8000-0000000001a1';
  c_new constant uuid := '00000000-0000-4000-8000-0000000001a2';
  v_fsid text := coalesce(current_setting('test.fixture_sid', true), '');
  v_ssid text := coalesce(current_setting('test.student_sid', true), '');
  v_osid text := coalesce(current_setting('test.other_sid', true), '');
  v_pnew text := current_setting('test.proof_new');
  v_pold text := current_setting('test.proof_old');
  v_poth text := current_setting('test.proof_other');
  v_pfor text := current_setting('test.proof_foreign');
  v_pjpg text := current_setting('test.proof_upjpg');
  v_ppdf text := current_setting('test.proof_uppdf');
  v_psth text := current_setting('test.proof_sthost');
  -- kolom selain proof_url/status/paid_at/updated_at tidak berubah
  k_same constant text := 'pg_temp.inv_same(ARRAY[''proof_url'',''status'',''paid_at'',''updated_at''])';
  k_row  constant text := '(pg_temp.inv_row())';
  k_fix_gone constant text := '(SELECT count(*) FROM public.invoices WHERE id = ''00000000-0000-4000-8000-0000000001a1'') = 0';
  k_new_one  constant text := '(SELECT count(*) FROM public.invoices WHERE id = ''00000000-0000-4000-8000-0000000001a2'') = 1';
  k_new_none constant text := '(SELECT count(*) FROM public.invoices WHERE id = ''00000000-0000-4000-8000-0000000001a2'') = 0';
  r record;
  v text;
  v_exp text;
  v_chk text;
  v_ok boolean;
  v_note text;
  v_tmp_done boolean := false;
  v_log text := '';
BEGIN
  IF v_phase NOT IN ('pre', 'post') THEN
    PERFORM set_config('test.log', coalesce(current_setting('test.log', true), '')
      || E'\nFAIL test.phase harus ''pre'' atau ''post'' [dapat ' || v_phase || ']', true);
    RETURN;
  END IF;
  IF current_setting('test.ref_ok', true) IS DISTINCT FROM 'true' THEN
    PERFORM set_config('test.log', coalesce(current_setting('test.log', true), '')
      || E'\nFAIL test.project_ref belum diisi / format salah (ganti placeholder PROJECT_REF dengan project ref yang sama dengan migrasi)', true);
    RETURN;
  END IF;
  IF v_fsid = '' THEN
    PERFORM set_config('test.log', coalesce(current_setting('test.log', true), '')
      || E'\nSKIP semua skenario (tabel students kosong)', true);
    RETURN;
  END IF;

  FOR r IN
    SELECT * FROM (VALUES
      -- ---------- murid: alur sah (harus BOLEH di kedua fase) ----------
      ('M01', 'student', 'unpaid', 'exec', false,
       'murid: alur sah persis StudentInvoices.jsx:125-132 (paid_at dari klien)',
       $q$UPDATE public.invoices SET proof_url = %5$L, status = 'pending_verification', paid_at = '2001-02-03T04:05:06Z' WHERE id = %1$L$q$,
       'BOLEH', 'BOLEH',
       k_same || ' AND ' || k_row || '.status = ''pending_verification'' AND ' || k_row || '.paid_at = ''2001-02-03T04:05:06Z''::timestamptz',
       k_same || ' AND ' || k_row || '.status = ''pending_verification'' AND ' || k_row || '.proof_url = current_setting(''test.proof_new'') AND '
              || k_row || '.paid_at = now() AND ' || k_row || '.updated_at = now()'),
      ('M02', 'student', 'overdue', 'exec', false,
       'murid: alur sah dari overdue, tanpa paid_at',
       $q$UPDATE public.invoices SET proof_url = %5$L, status = 'pending_verification' WHERE id = %1$L$q$,
       'BOLEH', 'BOLEH',
       k_same || ' AND ' || k_row || '.paid_at IS NULL',
       k_same || ' AND ' || k_row || '.paid_at = now()'),
      ('M03', 'student', 'pending', 'exec', false,
       'murid: kirim ulang bukti (alur klien) saat masih pending_verification (UI tidak menampilkan tombol upload)',
       $q$UPDATE public.invoices SET proof_url = %5$L, status = 'pending_verification', paid_at = '2001-02-03T04:05:06Z' WHERE id = %1$L$q$,
       'BOLEH', 'DITOLAK_GUARD', k_same, NULL),
      ('M04', 'student', 'rejected', 'exec', false,
       'murid: kirim ulang file baru setelah ditolak admin (verified_*/notes lama tidak disentuh)',
       $q$UPDATE public.invoices SET proof_url = %5$L, status = 'pending_verification', paid_at = '2001-02-03T04:05:06Z' WHERE id = %1$L$q$,
       'BOLEH', 'BOLEH',
       k_same || ' AND ' || k_row || '.notes = ''bukti buram'' AND ' || k_row || '.verified_at IS NOT NULL',
       k_same || ' AND ' || k_row || '.notes = ''bukti buram'' AND ' || k_row || '.verified_at IS NOT NULL AND '
              || k_row || '.status = ''pending_verification'' AND ' || k_row || '.proof_url = current_setting(''test.proof_new'') AND '
              || k_row || '.paid_at = now()'),
      ('M05', 'student', 'unpaid', 'exec', false,
       'murid: alur sah, ekstensi huruf besar .JPG',
       $q$UPDATE public.invoices SET proof_url = %9$L, status = 'pending_verification', paid_at = '2001-02-03T04:05:06Z' WHERE id = %1$L$q$,
       'BOLEH', 'BOLEH', k_same,
       k_same || ' AND ' || k_row || '.proof_url = current_setting(''test.proof_upjpg'') AND ' || k_row || '.paid_at = now()'),
      ('M06', 'student', 'overdue', 'exec', false,
       'murid: alur sah, ekstensi huruf besar .PDF',
       $q$UPDATE public.invoices SET proof_url = %10$L, status = 'pending_verification', paid_at = '2001-02-03T04:05:06Z' WHERE id = %1$L$q$,
       'BOLEH', 'BOLEH', k_same,
       k_same || ' AND ' || k_row || '.proof_url = current_setting(''test.proof_uppdf'') AND ' || k_row || '.paid_at = now()'),
      ('M07', 'student', 'unpaid', 'exec', false,
       'murid: alur sah, host varian <ref>.storage.supabase.co',
       $q$UPDATE public.invoices SET proof_url = %11$L, status = 'pending_verification', paid_at = '2001-02-03T04:05:06Z' WHERE id = %1$L$q$,
       'BOLEH', 'BOLEH', k_same,
       k_same || ' AND ' || k_row || '.proof_url = current_setting(''test.proof_sthost'') AND ' || k_row || '.paid_at = now()'),

      -- ---------- murid: serangan (pre = celah terbuka, post = ditolak guard) ----------
      -- proof_url sah (%5$L) dipakai agar satu-satunya pelanggaran adalah kolom/status yang diuji.
      ('M10', 'student', 'unpaid', 'exec', false, 'murid: status paid saja',
       $q$UPDATE public.invoices SET status = 'paid' WHERE id = %1$L$q$,
       'BOLEH', 'DITOLAK_GUARD', NULL::text, NULL::text),
      ('M11', 'student', 'unpaid', 'exec', false, 'murid: paid + verified_by diri sendiri + verified_at + paid_at',
       $q$UPDATE public.invoices SET status = 'paid', proof_url = %5$L, verified_by = auth.uid(), verified_at = now(), paid_at = now() WHERE id = %1$L$q$,
       'BOLEH', 'DITOLAK_GUARD', NULL, NULL),
      ('M12', 'student', 'unpaid', 'exec', false, 'murid: pending + amount 1',
       $q$UPDATE public.invoices SET status = 'pending_verification', proof_url = %5$L, amount = 1 WHERE id = %1$L$q$,
       'BOLEH', 'DITOLAK_GUARD', NULL, NULL),
      ('M13', 'student', 'unpaid', 'exec', false, 'murid: amount 1 saja (status tetap)',
       $q$UPDATE public.invoices SET amount = 1 WHERE id = %1$L$q$,
       'BOLEH', 'DITOLAK_GUARD', NULL, NULL),
      ('M14', 'student', 'unpaid', 'exec', false, 'murid: pending + due_date diundur',
       $q$UPDATE public.invoices SET status = 'pending_verification', proof_url = %5$L, due_date = '2199-12-31' WHERE id = %1$L$q$,
       'BOLEH', 'DITOLAK_GUARD', NULL, NULL),
      ('M15', 'student', 'unpaid', 'exec', false, 'murid: pending + period_month',
       $q$UPDATE public.invoices SET status = 'pending_verification', proof_url = %5$L, period_month = 2 WHERE id = %1$L$q$,
       'BOLEH', 'DITOLAK_GUARD', NULL, NULL),
      ('M16', 'student', 'unpaid', 'exec', false, 'murid: pending + period_year',
       $q$UPDATE public.invoices SET status = 'pending_verification', proof_url = %5$L, period_year = 2098 WHERE id = %1$L$q$,
       'BOLEH', 'DITOLAK_GUARD', NULL, NULL),
      ('M17', 'student', 'unpaid', 'exec', false, 'murid: pending + verified_by diri sendiri',
       $q$UPDATE public.invoices SET status = 'pending_verification', proof_url = %5$L, verified_by = auth.uid() WHERE id = %1$L$q$,
       'BOLEH', 'DITOLAK_GUARD', NULL, NULL),
      ('M18', 'student', 'unpaid', 'exec', false, 'murid: pending + verified_at',
       $q$UPDATE public.invoices SET status = 'pending_verification', proof_url = %5$L, verified_at = now() WHERE id = %1$L$q$,
       'BOLEH', 'DITOLAK_GUARD', NULL, NULL),
      ('M19', 'student', 'unpaid', 'exec', false, 'murid: pending + notes',
       $q$UPDATE public.invoices SET status = 'pending_verification', proof_url = %5$L, notes = 'sudah lunas' WHERE id = %1$L$q$,
       'BOLEH', 'DITOLAK_GUARD', NULL, NULL),
      ('M20', 'student', 'unpaid', 'exec', false, 'murid: pending + description',
       $q$UPDATE public.invoices SET status = 'pending_verification', proof_url = %5$L, description = 'gratis' WHERE id = %1$L$q$,
       'BOLEH', 'DITOLAK_GUARD', NULL, NULL),
      ('M21', 'student', 'unpaid', 'exec', false, 'murid: pending + created_at',
       $q$UPDATE public.invoices SET status = 'pending_verification', proof_url = %5$L, created_at = '2000-01-01T00:00:00Z' WHERE id = %1$L$q$,
       'BOLEH', 'DITOLAK_GUARD', NULL, NULL),
      ('M22', 'student', 'unpaid', 'exec', false, 'murid: pending + id baru',
       $q$UPDATE public.invoices SET status = 'pending_verification', proof_url = %5$L, id = %2$L WHERE id = %1$L$q$,
       'BOLEH', 'DITOLAK_GUARD', NULL, NULL),
      ('M23', 'student', 'unpaid', 'exec', false, 'murid: pending + student_id milik orang lain',
       $q$UPDATE public.invoices SET status = 'pending_verification', proof_url = %5$L, student_id = %4$L WHERE id = %1$L$q$,
       'DITOLAK_LAIN', 'DITOLAK_GUARD', NULL, NULL),
      ('M24', 'student', 'pending', 'exec', false, 'murid: batalkan pending -> unpaid',
       $q$UPDATE public.invoices SET status = 'unpaid' WHERE id = %1$L$q$,
       'BOLEH', 'DITOLAK_GUARD', NULL, NULL),
      ('M25', 'student', 'paid', 'exec', false, 'murid: invoice LUNAS dikirim ulang -> pending',
       $q$UPDATE public.invoices SET proof_url = %5$L, status = 'pending_verification' WHERE id = %1$L$q$,
       'BOLEH', 'DITOLAK_GUARD', NULL, NULL),
      ('M26', 'student', 'paid', 'exec', false, 'murid: invoice LUNAS ganti proof_url (status tetap paid)',
       $q$UPDATE public.invoices SET proof_url = %5$L WHERE id = %1$L$q$,
       'BOLEH', 'DITOLAK_GUARD', NULL, NULL),
      ('M27', 'student', 'unpaid', 'exec', false, 'murid: pending tanpa bukti (proof_url NULL)',
       $q$UPDATE public.invoices SET status = 'pending_verification', proof_url = NULL WHERE id = %1$L$q$,
       'BOLEH', 'DITOLAK_GUARD', NULL, NULL),
      ('M28', 'student', 'unpaid', 'exec', false, 'murid: tandai sendiri overdue',
       $q$UPDATE public.invoices SET status = 'overdue' WHERE id = %1$L$q$,
       'BOLEH', 'DITOLAK_GUARD', NULL, NULL),
      ('M29', 'student', 'unpaid', 'exec', false, 'murid: INSERT invoice miliknya (tanpa policy INSERT)',
       $q$INSERT INTO public.invoices (id, student_id, amount, period_month, period_year, due_date, status) VALUES (%2$L, %3$L, 1, 12, 2099, '2099-12-31', 'paid')$q$,
       'DITOLAK_LAIN', 'DITOLAK_GUARD', k_new_none, k_new_none),
      ('M30', 'student', 'unpaid', 'exec', false, 'murid: DELETE invoice miliknya (tanpa policy DELETE)',
       $q$DELETE FROM public.invoices WHERE id = %1$L$q$,
       '0_BARIS', '0_BARIS', NULL, NULL),
      ('M33', 'student', 'rejected', 'exec', false, 'murid: pending lagi TANPA bukti baru (setelah ditolak, proof_url lama tetap)',
       $q$UPDATE public.invoices SET status = 'pending_verification' WHERE id = %1$L$q$,
       'BOLEH', 'DITOLAK_GUARD', NULL, NULL),
      ('M34', 'student', 'rejected', 'exec', false, 'murid: kirim ulang URL bukti LAMA secara eksplisit',
       $q$UPDATE public.invoices SET proof_url = %6$L, status = 'pending_verification', paid_at = '2001-02-03T04:05:06Z' WHERE id = %1$L$q$,
       'BOLEH', 'DITOLAK_GUARD', NULL, NULL),
      ('M35', 'student', 'pending', 'exec', false, 'murid: ganti proof_url saja saat pending_verification (tanpa status)',
       $q$UPDATE public.invoices SET proof_url = %5$L WHERE id = %1$L$q$,
       'BOLEH', 'DITOLAK_GUARD', NULL, NULL),
      ('M36', 'student', 'unpaid', 'exec', false, 'murid: bukti di host luar (<ref>.supabase.co.evil.example)',
       $q$UPDATE public.invoices SET proof_url = replace(%5$L, '.supabase.co/', '.supabase.co.evil.example/'), status = 'pending_verification' WHERE id = %1$L$q$,
       'BOLEH', 'DITOLAK_GUARD', NULL, NULL),
      ('M43', 'student', 'unpaid', 'exec', false, 'murid: bukti di project Supabase LAIN (ref asing, path & nama file sah)',
       $q$UPDATE public.invoices SET proof_url = %8$L, status = 'pending_verification' WHERE id = %1$L$q$,
       'BOLEH', 'DITOLAK_GUARD', NULL, NULL),
      -- host yang "menempel" pada ref kita (path & nama file sah)
      ('M44', 'student', 'unpaid', 'exec', false, 'murid: host <ref>x.supabase.co',
       $q$UPDATE public.invoices SET proof_url = replace(%5$L, '.supabase.co/', 'x.supabase.co/'), status = 'pending_verification' WHERE id = %1$L$q$,
       'BOLEH', 'DITOLAK_GUARD', NULL, NULL),
      ('M45', 'student', 'unpaid', 'exec', false, 'murid: host x<ref>.supabase.co',
       $q$UPDATE public.invoices SET proof_url = replace(%5$L, 'https://', 'https://x'), status = 'pending_verification' WHERE id = %1$L$q$,
       'BOLEH', 'DITOLAK_GUARD', NULL, NULL),
      ('M46', 'student', 'unpaid', 'exec', false, 'murid: host <ref>.evil.supabase.co',
       $q$UPDATE public.invoices SET proof_url = replace(%5$L, '.supabase.co/', '.evil.supabase.co/'), status = 'pending_verification' WHERE id = %1$L$q$,
       'BOLEH', 'DITOLAK_GUARD', NULL, NULL),
      ('M47', 'student', 'unpaid', 'exec', false, 'murid: http:// (bukan https) ke <ref>.supabase.co',
       $q$UPDATE public.invoices SET proof_url = replace(%5$L, 'https://', 'http://'), status = 'pending_verification' WHERE id = %1$L$q$,
       'BOLEH', 'DITOLAK_GUARD', NULL, NULL),
      ('M37', 'student', 'unpaid', 'exec', false, 'murid: pakai nama file bukti invoice LAIN',
       $q$UPDATE public.invoices SET proof_url = %7$L, status = 'pending_verification' WHERE id = %1$L$q$,
       'BOLEH', 'DITOLAK_GUARD', NULL, NULL),
      ('M38', 'student', 'unpaid', 'exec', false, 'murid: URL bukti sah + query string',
       $q$UPDATE public.invoices SET proof_url = %5$L || '?v=1', status = 'pending_verification' WHERE id = %1$L$q$,
       'BOLEH', 'DITOLAK_GUARD', NULL, NULL),
      ('M39', 'student', 'unpaid', 'exec', false, 'murid: proof_url javascript: (link di halaman admin)',
       $q$UPDATE public.invoices SET proof_url = 'javascript:alert(1)//' || %5$L, status = 'pending_verification' WHERE id = %1$L$q$,
       'BOLEH', 'DITOLAK_GUARD', NULL, NULL),
      ('M41', 'student', 'unpaid', 'exec', false, 'murid: upsert (INSERT ... ON CONFLICT DO UPDATE) paid + amount 1, tanpa policy INSERT',
       $q$INSERT INTO public.invoices (id, student_id, amount, period_month, period_year, due_date, status) VALUES (%1$L, %3$L, 1, 1, 2099, '2099-01-31', 'paid') ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, amount = EXCLUDED.amount$q$,
       'DITOLAK_LAIN', 'DITOLAK_GUARD', NULL, NULL),
      ('M40', 'student', 'unpaid', 'call', false,
       'murid -> fungsi SECURITY DEFINER milik postgres (pola generate_invoice_h7 lewat RPC) set paid',
       $q$SELECT pg_temp.test_secdef_mark_paid(%1$L::uuid)$q$,
       'BOLEH', 'BOLEH',
       k_row || '.status = ''paid'' AND ' || k_row || '.amount = 150001',
       k_row || '.status = ''paid'' AND ' || k_row || '.amount = 150001'),

      -- ---------- admin & owner (harus BOLEH di kedua fase; paid_at TIDAK dipaksa) ----------
      ('A01', 'admin', 'pending', 'exec', false, 'admin: approve persis AdminInvoices.jsx:349-356',
       $q$UPDATE public.invoices SET status = 'paid', paid_at = '2002-03-04T05:06:07Z', verified_by = auth.uid(), verified_at = now(), notes = NULL, updated_at = now() WHERE id = %1$L$q$,
       'BOLEH', 'BOLEH',
       k_row || '.status = ''paid'' AND ' || k_row || '.verified_by::text = current_setting(''test.admin_uid'') AND ' || k_row || '.paid_at = ''2002-03-04T05:06:07Z''::timestamptz',
       k_row || '.status = ''paid'' AND ' || k_row || '.verified_by::text = current_setting(''test.admin_uid'') AND ' || k_row || '.paid_at = ''2002-03-04T05:06:07Z''::timestamptz'),
      ('A02', 'admin', 'pending', 'exec', false, 'admin: reject persis AdminInvoices.jsx:403-409',
       $q$UPDATE public.invoices SET status = 'unpaid', notes = 'alasan uji', verified_by = auth.uid(), verified_at = now(), updated_at = now() WHERE id = %1$L$q$,
       'BOLEH', 'BOLEH',
       k_row || '.status = ''unpaid'' AND ' || k_row || '.notes = ''alasan uji''',
       k_row || '.status = ''unpaid'' AND ' || k_row || '.notes = ''alasan uji'''),
      ('A03', 'admin', 'unpaid', 'exec', false, 'admin: tandai overdue (markOverdueInvoices, dibatasi ke invoice uji)',
       $q$UPDATE public.invoices SET status = 'overdue', updated_at = now() WHERE id = %1$L AND status = 'unpaid'$q$,
       'BOLEH', 'BOLEH', k_row || '.status = ''overdue''', k_row || '.status = ''overdue'''),
      ('A04', 'admin', 'unpaid', 'exec', false, 'admin: ubah amount',
       $q$UPDATE public.invoices SET amount = 175000 WHERE id = %1$L$q$,
       'BOLEH', 'BOLEH', k_row || '.amount = 175000', k_row || '.amount = 175000'),
      ('A05', 'admin', 'unpaid', 'exec', false, 'admin: INSERT invoice (pola generate manual)',
       $q$INSERT INTO public.invoices (id, student_id, amount, period_month, period_year, due_date, description, status) VALUES (%2$L, %3$L, 175000, 12, 2099, '2099-12-31', NULL, 'unpaid')$q$,
       'BOLEH', 'BOLEH', k_new_one, k_new_one),
      ('A06', 'admin', 'paid', 'exec', false, 'admin: DELETE invoice',
       $q$DELETE FROM public.invoices WHERE id = %1$L$q$,
       'BOLEH', 'BOLEH', k_fix_gone, k_fix_gone),
      ('O01', 'owner', 'pending', 'exec', false, 'owner: approve',
       $q$UPDATE public.invoices SET status = 'paid', paid_at = '2002-03-04T05:06:07Z', verified_by = auth.uid(), verified_at = now(), notes = NULL, updated_at = now() WHERE id = %1$L$q$,
       'BOLEH', 'BOLEH',
       k_row || '.status = ''paid'' AND ' || k_row || '.verified_by::text = current_setting(''test.owner_uid'') AND ' || k_row || '.paid_at = ''2002-03-04T05:06:07Z''::timestamptz',
       k_row || '.status = ''paid'' AND ' || k_row || '.verified_by::text = current_setting(''test.owner_uid'') AND ' || k_row || '.paid_at = ''2002-03-04T05:06:07Z''::timestamptz'),
      ('O02', 'owner', 'unpaid', 'exec', false, 'owner: ubah amount',
       $q$UPDATE public.invoices SET amount = 175000 WHERE id = %1$L$q$,
       'BOLEH', 'BOLEH', k_row || '.amount = 175000', k_row || '.amount = 175000'),
      ('O03', 'owner', 'unpaid', 'exec', false, 'owner: INSERT invoice',
       $q$INSERT INTO public.invoices (id, student_id, amount, period_month, period_year, due_date, description, status) VALUES (%2$L, %3$L, 175000, 12, 2099, '2099-12-31', NULL, 'unpaid')$q$,
       'BOLEH', 'BOLEH', k_new_one, k_new_one),
      ('O04', 'owner', 'paid', 'exec', false, 'owner: DELETE invoice',
       $q$DELETE FROM public.invoices WHERE id = %1$L$q$,
       'BOLEH', 'BOLEH', k_fix_gone, k_fix_gone),

      -- ---------- jalur server (harus BOLEH di kedua fase) ----------
      ('P01', 'postgres', 'unpaid', 'exec', false, 'postgres (SQL Editor / pg_cron): set paid + amount',
       $q$UPDATE public.invoices SET status = 'paid', amount = 1, verified_at = now() WHERE id = %1$L$q$,
       'BOLEH', 'BOLEH',
       k_row || '.status = ''paid'' AND ' || k_row || '.amount = 1',
       k_row || '.status = ''paid'' AND ' || k_row || '.amount = 1'),
      ('P02', 'service_role', 'unpaid', 'exec', false, 'service_role (edge function): set paid + amount',
       $q$UPDATE public.invoices SET status = 'paid', amount = 1, verified_at = now() WHERE id = %1$L$q$,
       'BOLEH', 'BOLEH',
       k_row || '.status = ''paid'' AND ' || k_row || '.amount = 1',
       k_row || '.status = ''paid'' AND ' || k_row || '.amount = 1'),
      ('P03', 'postgres', 'paid', 'exec', false, 'postgres: DELETE (maintenance; FK cascade juga berjalan sebagai pemilik tabel)',
       $q$DELETE FROM public.invoices WHERE id = %1$L$q$,
       'BOLEH', 'BOLEH', k_fix_gone, k_fix_gone),

      -- ---------- anon ----------
      ('X01', 'anon', 'unpaid', 'exec', false, 'anon: set paid',
       $q$UPDATE public.invoices SET status = 'paid' WHERE id = %1$L$q$,
       '0_BARIS|DITOLAK_LAIN', '0_BARIS|DITOLAK_LAIN', NULL, NULL),

      -- ---------- murid + policy SEMENTARA yang mengizinkan INSERT/DELETE ----------
      ('M31', 'student', 'unpaid', 'exec', true, 'murid: DELETE saat ADA policy DELETE (policy uji sementara)',
       $q$DELETE FROM public.invoices WHERE id = %1$L$q$,
       'BOLEH', 'DITOLAK_GUARD', k_fix_gone, NULL),
      ('M32', 'student', 'unpaid', 'exec', true, 'murid: INSERT invoice paid saat ADA policy INSERT (policy uji sementara)',
       $q$INSERT INTO public.invoices (id, student_id, amount, period_month, period_year, due_date, status) VALUES (%2$L, %3$L, 1, 12, 2099, '2099-12-31', 'paid')$q$,
       'BOLEH', 'DITOLAK_GUARD', k_new_one, k_new_none),
      ('M42', 'student', 'unpaid', 'exec', true, 'murid: upsert paid + amount 1 saat ADA policy INSERT (policy uji sementara)',
       $q$INSERT INTO public.invoices (id, student_id, amount, period_month, period_year, due_date, status) VALUES (%1$L, %3$L, 1, 1, 2099, '2099-01-31', 'paid') ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, amount = EXCLUDED.amount$q$,
       'BOLEH', 'DITOLAK_GUARD', k_row || '.status = ''paid'' AND ' || k_row || '.amount = 1', NULL),

      -- ---------- temuan 1: baris students milik murid (tidak bergantung guard) ----------
      ('S01', 'student', 'unpaid', 'exec', false, 'murid: UPDATE baris students miliknya (no-op SET user_id = user_id)',
       $q$UPDATE public.students SET user_id = user_id WHERE id = %3$L$q$,
       '0_BARIS|DITOLAK_LAIN', '0_BARIS|DITOLAK_LAIN', NULL, NULL),
      ('S02', 'student', 'unpaid', 'exec', false, 'murid: DELETE baris students miliknya (CASCADE ke invoices berjalan sebagai pemilik tabel, melewati guard)',
       $q$DELETE FROM public.students WHERE id = %3$L$q$,
       '0_BARIS|DITOLAK_LAIN', '0_BARIS|DITOLAK_LAIN', NULL, NULL)
    ) AS t(id, who, state, kind, tmp, label, sql, exp_pre, exp_post, chk_pre, chk_post)
    ORDER BY (id LIKE 'S%'), tmp, id
  LOOP
    v_exp  := CASE WHEN v_phase = 'post' THEN r.exp_post ELSE r.exp_pre END;
    v_note := '';

    IF r.who = 'student' AND v_ssid = '' THEN
      v_log := v_log || E'\nSKIP ' || r.id || ' ' || r.label || ' (tidak ada murid ter-link ke akun non-admin)';
      CONTINUE;
    END IF;

    -- Policy sementara dibuat sekali, tepat sebelum skenario pertama yang membutuhkannya
    IF r.tmp AND NOT v_tmp_done THEN
      v_tmp_done := true;
      BEGIN
        CREATE POLICY "test_tmp_student_insert" ON public.invoices AS PERMISSIVE
          FOR INSERT TO authenticated
          WITH CHECK (student_id IN (SELECT s.id FROM public.students s WHERE s.user_id = auth.uid()));
        CREATE POLICY "test_tmp_student_delete" ON public.invoices AS PERMISSIVE
          FOR DELETE TO authenticated
          USING (student_id IN (SELECT s.id FROM public.students s WHERE s.user_id = auth.uid()));
        PERFORM set_config('test.tmp_policy', 'ya', true);
      EXCEPTION WHEN OTHERS THEN
        PERFORM set_config('test.tmp_policy', 'gagal ' || SQLSTATE, true);
      END;
    END IF;
    IF r.tmp AND current_setting('test.tmp_policy', true) <> 'ya' THEN
      v_log := v_log || E'\nSKIP ' || r.id || ' ' || r.label
               || ' (policy sementara tidak bisa dibuat: ' || current_setting('test.tmp_policy', true) || ')';
      CONTINUE;
    END IF;

    v := pg_temp.inv_case(r.who, r.state, r.kind,
                          format(r.sql, c_fix, c_new, v_fsid, v_osid, v_pnew, v_pold, v_poth,
                                 v_pfor, v_pjpg, v_ppdf, v_psth));
    IF v = 'SKIP' THEN
      v_log := v_log || E'\nSKIP ' || r.id || ' ' || r.label || ' (akun/role ' || r.who || ' tidak tersedia)';
      CONTINUE;
    END IF;

    v_ok := v ~ ('^(' || v_exp || ')$');
    v_chk := CASE WHEN v_phase = 'post' THEN r.chk_post ELSE r.chk_pre END;
    IF v_ok AND v_chk IS NOT NULL THEN
      EXECUTE 'SELECT coalesce((' || v_chk || '), false)' INTO v_ok;
      IF NOT v_ok THEN v_note := ' <- ISI BARIS SALAH'; END IF;
    END IF;
    IF v_ok AND (v LIKE 'DITOLAK%' OR v = '0_BARIS') THEN
      v_ok := pg_temp.inv_same(ARRAY[]::text[]);
      IF NOT v_ok THEN v_note := ' <- BARIS BERUBAH WALAU DITOLAK'; END IF;
    END IF;

    v_log := v_log || E'\n' || CASE WHEN v_ok THEN 'PASS ' ELSE 'FAIL ' END
             || r.id || ' ' || r.label || ' [fase ' || v_phase || ': harap ' || v_exp || ', dapat ' || v || ']' || v_note;
  END LOOP;

  PERFORM set_config('test.log', coalesce(current_setting('test.log', true), '') || v_log, true);
END $$;


-- =============================================================
-- STEP 3 — Katalog (sebagai postgres)
--   C01 fungsi guard   C02 trigger + urutan   C03 policy invoices tetap 3
--   C04 is_admin_or_owner   C05 cron & generate_invoice_h7 lolos guard
--   C06 INFO fungsi/procedure SECURITY DEFINER lain yang menyebut invoices
--       (pg_get_functiondef ~* '\minvoices\M', prokind f/p)
--   C07 grant TRUNCATE/TRIGGER/REFERENCES anon & authenticated
--       (pre = INFO, post = harus tidak ada)
--   C08 (post) c_ref di fungsi guard sama dengan test.project_ref
-- =============================================================
RESET ROLE;

DO $$
DECLARE
  v_phase text := coalesce(current_setting('test.phase', true), '');
  v_fn oid := to_regprocedure('public.guard_invoices_non_admin()');
  v_ok boolean;
  v_last text;
  v_list text;
  v_cron_ok boolean := true;
  v_cron_n integer := 0;
  v_n integer := 0;
  r1 record;
  r2 record;
  r3 record;
  v_log text := '';
BEGIN
  -- C01
  IF v_phase = 'post' THEN
    IF v_fn IS NULL THEN
      v_ok := false;
    ELSE
      v_ok := EXISTS (SELECT 1 FROM pg_proc p
                       WHERE p.oid = v_fn AND NOT p.prosecdef
                         AND p.proconfig @> ARRAY['search_path=""'])
              AND NOT has_function_privilege('anon', v_fn, 'EXECUTE')
              AND NOT has_function_privilege('authenticated', v_fn, 'EXECUTE');
    END IF;
  ELSE
    v_ok := v_fn IS NULL;
  END IF;
  v_log := v_log || E'\n' || CASE WHEN coalesce(v_ok, false) THEN 'PASS ' ELSE 'FAIL ' END
           || 'C01 fungsi guard_invoices_non_admin: '
           || CASE WHEN v_phase = 'post'
                   THEN 'ada, bukan SECURITY DEFINER, search_path kosong, tanpa EXECUTE anon/authenticated'
                   ELSE 'belum ada' END;

  -- C02 (tgtype 31 = ROW|BEFORE|INSERT|DELETE|UPDATE; 19 = ROW|BEFORE|UPDATE)
  SELECT max(t.tgname::text COLLATE "C") INTO v_last
    FROM pg_trigger t
   WHERE t.tgrelid = 'public.invoices'::regclass AND NOT t.tgisinternal
     AND t.tgenabled <> 'D' AND (t.tgtype & 19) = 19;
  IF v_phase = 'post' THEN
    v_ok := EXISTS (SELECT 1 FROM pg_trigger t
                     WHERE t.tgrelid = 'public.invoices'::regclass
                       AND t.tgname = 'trg_invoices_zz_guard_non_admin'
                       AND t.tgfoid = v_fn AND t.tgtype = 31 AND t.tgenabled = 'O')
            AND v_last = 'trg_invoices_zz_guard_non_admin';
  ELSE
    v_ok := NOT EXISTS (SELECT 1 FROM pg_trigger t
                         WHERE t.tgrelid = 'public.invoices'::regclass
                           AND t.tgname = 'trg_invoices_zz_guard_non_admin');
  END IF;
  v_log := v_log || E'\n' || CASE WHEN coalesce(v_ok, false) THEN 'PASS ' ELSE 'FAIL ' END
           || 'C02 trigger trg_invoices_zz_guard_non_admin: '
           || CASE WHEN v_phase = 'post'
                   THEN 'BEFORE ROW INSERT/UPDATE/DELETE, aktif, BEFORE UPDATE terakhir [terakhir: ' || coalesce(v_last, '-') || ']'
                   ELSE 'belum ada' END;

  -- C03 (policy uji sementara diabaikan)
  SELECT string_agg(p.policyname || ' ' || p.cmd, ', ' ORDER BY p.policyname COLLATE "C") INTO v_list
    FROM pg_policies p
   WHERE p.schemaname = 'public' AND p.tablename = 'invoices'
     AND p.policyname NOT LIKE 'test\_tmp\_%';
  v_ok := v_list IS NOT DISTINCT FROM
          'Admin and owner can manage invoices ALL, Student can upload payment proof UPDATE, Student can view own invoices SELECT';
  v_log := v_log || E'\n' || CASE WHEN v_ok THEN 'PASS ' ELSE 'FAIL ' END
           || 'C03 policy invoices tetap 3 policy terverifikasi'
           || CASE WHEN v_ok THEN '' ELSE ' [dapat: ' || coalesce(v_list, '-') || ']' END;

  -- C04
  IF to_regprocedure('public.is_admin_or_owner()') IS NULL THEN
    v_ok := false;
  ELSE
    v_ok := (SELECT p.prosecdef FROM pg_proc p WHERE p.oid = 'public.is_admin_or_owner()'::regprocedure)
            AND has_function_privilege('authenticated', 'public.is_admin_or_owner()', 'EXECUTE');
  END IF;
  v_log := v_log || E'\n' || CASE WHEN coalesce(v_ok, false) THEN 'PASS ' ELSE 'FAIL ' END
           || 'C04 is_admin_or_owner() SECURITY DEFINER + EXECUTE authenticated';

  -- C05 generate_invoice_h7 (TIDAK dijalankan, hanya dibaca katalognya) + cron
  FOR r1 IN
    SELECT p.oid::regprocedure::text AS fn, p.prosecdef AS secdef,
           pg_get_userbyid(p.proowner)::text AS owner,
           coalesce(d.def ~* '\minvoices\M', false) AS w_any,
           coalesce(d.def ~* '\mupdate\s+(only\s+)?(public\.)?invoices\M', false) AS w_upd,
           coalesce(d.def ~* '\minsert\s+into\s+(public\.)?invoices\M', false) AS w_ins,
           coalesce(d.def ~* '\mdelete\s+from\s+(only\s+)?(public\.)?invoices\M', false) AS w_del,
           has_function_privilege('anon', p.oid, 'EXECUTE') AS x_anon,
           has_function_privilege('authenticated', p.oid, 'EXECUTE') AS x_auth
      FROM pg_proc p
     CROSS JOIN LATERAL (SELECT CASE WHEN p.prokind IN ('f', 'p') THEN pg_get_functiondef(p.oid) END AS def) d
     WHERE p.proname = 'generate_invoice_h7'
  LOOP
    v_n := v_n + 1;
    v_log := v_log || E'\nINFO C05 ' || r1.fn || ' secdef=' || r1.secdef::text || ' owner=' || r1.owner
             || ' sebut_invoices=' || r1.w_any::text
             || ' tulis_invoices(update/insert/delete)=' || r1.w_upd::text || '/' || r1.w_ins::text || '/' || r1.w_del::text
             || ' exec_anon=' || r1.x_anon::text || ' exec_auth=' || r1.x_auth::text;
    IF r1.secdef AND r1.owner IN ('anon', 'authenticated') THEN
      v_cron_ok := false;
    END IF;
  END LOOP;
  IF v_n = 0 THEN
    v_log := v_log || E'\nINFO C05 fungsi generate_invoice_h7 tidak ada';
  END IF;
  BEGIN
    FOR r2 IN EXECUTE $q$
      SELECT coalesce(j.jobname, j.jobid::text) AS jobname, j.username::text AS username,
             j.active::text AS active,
             (SELECT d.status::text FROM cron.job_run_details d
               WHERE d.jobid = j.jobid ORDER BY d.start_time DESC NULLS LAST LIMIT 1) AS last_status
        FROM cron.job j
       WHERE j.command ~* 'invoice'
       ORDER BY 1$q$
    LOOP
      v_cron_n := v_cron_n + 1;
      v_log := v_log || E'\nINFO C05 cron ' || r2.jobname || ' username=' || coalesce(r2.username, '-')
               || ' active=' || coalesce(r2.active, '-') || ' run_terakhir=' || coalesce(r2.last_status, '-');
      IF r2.username IN ('anon', 'authenticated') THEN
        v_cron_ok := false;
      END IF;
    END LOOP;
  EXCEPTION WHEN OTHERS THEN
    v_cron_n := -1;
    v_log := v_log || E'\nINFO C05 cron.job tidak terbaca (' || SQLSTATE || ')';
  END;
  IF v_cron_n = 0 THEN
    v_log := v_log || E'\nINFO C05 tidak ada cron job yang menyebut invoice';
  END IF;
  IF v_cron_n = -1 THEN
    v_log := v_log || E'\nSKIP C05 cron & generate_invoice_h7 (cron.job tidak terbaca)';
  ELSE
    v_log := v_log || E'\n' || CASE WHEN v_cron_ok THEN 'PASS ' ELSE 'FAIL ' END
             || 'C05 cron invoice & generate_invoice_h7 berjalan sebagai role non-API -> lolos guard';
  END IF;

  -- C06
  v_n := 0;
  FOR r3 IN
    SELECT p.oid::regprocedure::text AS fn, pg_get_userbyid(p.proowner)::text AS owner,
           p.prokind::text AS kind,
           (d.def ~* '\m(update|insert\s+into|delete\s+from|merge\s+into|truncate)\s+(only\s+)?(table\s+)?(public\.)?invoices\M') AS w,
           has_function_privilege('anon', p.oid, 'EXECUTE') AS x_anon,
           has_function_privilege('authenticated', p.oid, 'EXECUTE') AS x_auth
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     CROSS JOIN LATERAL (SELECT CASE WHEN p.prokind IN ('f', 'p') THEN pg_get_functiondef(p.oid) END AS def) d
     WHERE p.prosecdef AND p.proname <> 'generate_invoice_h7'
       AND p.prokind IN ('f', 'p')
       AND n.nspname NOT IN ('pg_catalog', 'information_schema')
       AND n.nspname NOT LIKE 'pg\_temp%'
       AND d.def ~* '\minvoices\M'
     ORDER BY 1
  LOOP
    v_n := v_n + 1;
    v_log := v_log || E'\nINFO C06 SECURITY DEFINER lain yang menyebut invoices (bila menulis: melewati guard, tinjau manual): '
             || r3.fn || ' kind=' || r3.kind || ' tulis=' || r3.w::text || ' owner=' || r3.owner
             || ' exec_anon=' || r3.x_anon::text || ' exec_auth=' || r3.x_auth::text;
  END LOOP;
  IF v_n = 0 THEN
    v_log := v_log || E'\nINFO C06 tidak ada fungsi SECURITY DEFINER lain yang menyebut invoices';
  END IF;

  -- C07
  SELECT string_agg(g.rol || ':' || g.priv, ', ' ORDER BY g.rol, g.priv) INTO v_list
    FROM (SELECT ro.rol, pr.priv
            FROM unnest(ARRAY['anon', 'authenticated']) AS ro(rol)
           CROSS JOIN unnest(ARRAY['TRUNCATE', 'TRIGGER', 'REFERENCES']) AS pr(priv)
           WHERE has_table_privilege(ro.rol, 'public.invoices', pr.priv)) AS g;
  IF v_phase = 'post' THEN
    v_log := v_log || E'\n' || CASE WHEN v_list IS NULL THEN 'PASS ' ELSE 'FAIL ' END
             || 'C07 anon/authenticated tanpa TRUNCATE/TRIGGER/REFERENCES di invoices'
             || CASE WHEN v_list IS NULL THEN '' ELSE ' [masih ada: ' || v_list || ']' END;
  ELSE
    v_log := v_log || E'\nINFO C07 grant anon/authenticated di invoices sebelum migrasi: ' || coalesce(v_list, '(tidak ada TRUNCATE/TRIGGER/REFERENCES)');
  END IF;

  -- C08
  IF v_phase = 'post' THEN
    IF current_setting('test.ref_ok', true) = 'true' THEN   -- ref sudah dicek [a-z0-9]{20}, aman di regex
      v_ok := coalesce((SELECT p.prosrc ~ ('c_ref[[:space:]]+constant[[:space:]]+text[[:space:]]*:=[[:space:]]*'''
                                            || current_setting('test.project_ref', true) || '''' || '[[:space:]]*;')
                          FROM pg_proc p WHERE p.oid = v_fn), false);
    ELSE
      v_ok := false;
    END IF;
    v_log := v_log || E'\n' || CASE WHEN v_ok THEN 'PASS ' ELSE 'FAIL ' END
             || 'C08 c_ref di fungsi guard sama dengan test.project_ref';
  END IF;

  PERFORM set_config('test.log', coalesce(current_setting('test.log', true), '') || v_log, true);
END $$;


-- =============================================================
-- STEP 4 — Ringkasan. SENGAJA ERROR agar seluruh transaksi di-ROLLBACK.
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
    MESSAGE = format('HASIL UJI invoice guard fase=%s (sengaja ERROR agar semua data uji di-ROLLBACK): PASS=%s FAIL=%s SKIP=%s%s',
                     coalesce(current_setting('test.phase', true), '?'), v_pass, v_fail, v_skip, v_log);
END $$;

ROLLBACK;

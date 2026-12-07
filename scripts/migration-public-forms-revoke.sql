-- =============================================================
-- Migration: Cabut akses langsung anon/user login ke tabel form publik
-- MASALAH: AUDIT-publik #2, #3, #5, #6, #10 + RLS-CHECK.md.
--   Policy target (teks persis pg_policies produksi 2026-11-29):
--   questionnaire
--     "Allow anonymous insert on questionnaire"                 PERMISSIVE INSERT {anon}               CHECK true
--     "Allow anonymous select own submission on questionnaire"  PERMISSIVE SELECT {anon}               USING (user_id IS NULL)
--     "insert own questionnaire"                                PERMISSIVE INSERT {authenticated}      CHECK (user_id = ( SELECT auth.uid() AS uid))
--   payments
--     "Allow anonymous insert on payments"                      PERMISSIVE INSERT {anon,authenticated} CHECK true
--     "insert own payment"                                      PERMISSIVE INSERT {authenticated}      CHECK (user_id = ( SELECT auth.uid() AS uid))
--   event_registrations
--     "Public can register for events"                          PERMISSIVE INSERT {anon,authenticated} CHECK true
--     ("Authenticated can view registrations" SELECT USING true SUDAH di-drop di
--      tahap 1 / migration-public-forms-rpc.sql STEP 7 [A]; file ini hanya
--      memastikan ia tetap tidak ada. Kebalikannya: ROLLBACK A di file rpc.)
--   storage.objects
--     "Allow anonymous upload to proofs"                        PERMISSIVE INSERT {anon,authenticated} CHECK (bucket_id = 'proofs'::text)
--     "Anyone can upload proof"                                 PERMISSIVE INSERT {public}             CHECK (bucket_id = 'proofs'::text)
--     "Anyone can upload payment proof"                         PERMISSIVE INSERT {anon,authenticated} CHECK (bucket_id = 'payment-proofs'::text)
--     "user upload own proofs"                                  PERMISSIVE INSERT {authenticated}      CHECK ((bucket_id = 'proofs'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text))
-- FIX: drop ke-10 policy di atas, REVOKE hak tabel anon, cabut EXECUTE anon
--      pada normalize_phone_id, tambah CHECK status payments, lalu assert
--      hasil sebelum COMMIT. Semua penulisan publik sekarang lewat
--      submit_registration / register_event.
-- KEPUTUSAN USER (final): drop "insert own payment" & "insert own questionnaire"
--   (YA); drop "user upload own proofs" [R8] (YA); admin di questionnaire
--   cukup SELECT + UPDATE (tidak ditambah FOR ALL).
--
-- CARA MENJALANKAN (WAJIB) [S2]:
--   1. Pastikan migration-public-forms-rpc.sql + migration-public-forms-storage.sql
--      sukses, klien baru SUDAH live di produksi, dan rollback-public-forms-revoke.sql siap.
--   2. Smoke test lewat klien baru dalam 24 jam terakhir: kirim 1 form waiting
--      list sungguhan (baris questionnaire baru dengan amount NULL; klien lama
--      selalu menulis amount) + 1 pendaftaran event. Admin boleh me-reject baris
--      uji itu setelahnya.
--   3. Hapus tanda komentar pada baris `SET LOCAL migr.client_deployed = 'yes';`
--      tepat di bawah BEGIN. Tanpa itu preflight sengaja GAGAL.
--   4. Jalankan file UTUH.
-- Klien LAMA akan RUSAK setelah file ini (memang tujuannya).
-- Transaksi eksplisit BEGIN ... COMMIT: jika preflight (STEP 1) atau assert
-- (STEP 7) gagal, TIDAK ADA yang berubah. Menjalankan ulang setelah sukses
-- akan gagal di preflight (policy target sudah tidak ada) — itu disengaja.
-- [R4] Jika editor melapor "current transaction is aborted", jalankan
--   `ROLLBACK;` sendirian. Jangan mengandalkan WARNING (bisa tidak tampil);
--   andalkan baris SELECT verifikasi di akhir file.
-- RISIKO yang tetap ada setelah file ini (didokumentasikan): [S1] kuota event
--   bisa dihabiskan anon lewat RPC; tanpa CAPTCHA. [R6] upload bukti event
--   bergantung pada policy events "public read published events" (TO public).
-- Jalankan di Supabase: Dashboard → SQL Editor → New query
-- =============================================================

BEGIN;
SET LOCAL lock_timeout = '5s';   -- [S1] gagal cepat bila tabel/policy sedang terkunci
-- SET LOCAL migr.client_deployed = 'yes';   -- [S2] hapus "-- " di depan baris ini HANYA setelah klien baru live

-- =============================================================
-- STEP 0 — Info data lama (read-only, tanpa PII). Highlight & Run sendiri
--   untuk melihat hasilnya (SQL Editor hanya menampilkan hasil terakhir).
--   Bukti lama di payments.proof_url dibuka admin lewat resolveAdminProof:
--   URL /storage/v1/object/public/proofs/... dan path dikonversi ke signed URL;
--   URL http lain diperlakukan "untrusted".
--   Hasil produksi 2026-11-29: http_public_proofs=7, path_anonymous=1,
--   http_OTHER=0; event_registrations.payment_proof_url: 1 URL publik
--   payment-proofs, 2 NULL.
-- =============================================================
SELECT 'payments.proof_url' AS kolom,
       CASE
         WHEN proof_url IS NULL THEN 'null'
         WHEN proof_url ~* '^https?://' AND proof_url LIKE '%/object/public/proofs/%' THEN 'http_public_proofs'
         WHEN proof_url ~* '^https?://' THEN 'http_OTHER'
         WHEN proof_url LIKE 'anonymous/%' THEN 'path_anonymous'
         ELSE 'path_lain'
       END AS bentuk,
       count(*) AS jumlah
FROM public.payments
GROUP BY 2
UNION ALL
SELECT 'event_registrations.payment_proof_url',
       CASE
         WHEN payment_proof_url IS NULL THEN 'null'
         WHEN payment_proof_url ~* '^https?://' AND payment_proof_url LIKE '%/object/public/payment-proofs/%' THEN 'http_public_payment_proofs'
         WHEN payment_proof_url ~* '^https?://' THEN 'http_OTHER'
         ELSE 'non_http'
       END,
       count(*)
FROM public.event_registrations
GROUP BY 2
ORDER BY 1, 2;


-- =============================================================
-- STEP 1 — PREFLIGHT. Batalkan seluruh transaksi jika:
--   * operator belum menyatakan klien baru live (migr.client_deployed), atau
--     belum ada bukti smoke test (questionnaire amount NULL < 24 jam) [S2];
--   * salah satu dari 10 policy target TIDAK ada (nama persis);
--   * policy tahap 1 "Authenticated can view registrations" MASIH ada
--     (berarti migration-public-forms-rpc.sql belum/gagal dijalankan) [A];
--   * kedua RPC belum ada / anon & authenticated belum punya EXECUTE;
--   * policy yang harus TETAP ada hilang ATAU berubah: dicek nama + cmd +
--     roles (persis) + potongan ekspresi [S3].
-- =============================================================
DO $$
DECLARE
  v_missing text[] := ARRAY[]::text[];
  r record;
BEGIN
  -- [S2] penjaga operator + heuristik smoke test lewat RPC baru
  IF coalesce(current_setting('migr.client_deployed', true), '') <> 'yes' THEN
    v_missing := v_missing || text 'migr.client_deployed belum "yes": hapus komentar baris SET LOCAL migr.client_deployed di bawah BEGIN setelah klien baru live';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.questionnaire q
                  WHERE q.amount IS NULL AND q.created_at > now() - interval '24 hours') THEN
    v_missing := v_missing || text 'tidak ada questionnaire amount NULL dalam 24 jam terakhir: lakukan smoke test form waiting list lewat klien baru dulu';
  END IF;

  -- [A] policy tahap 1 harus SUDAH tidak ada
  IF EXISTS (SELECT 1 FROM pg_policies p
              WHERE p.schemaname = 'public' AND p.tablename = 'event_registrations'
                AND p.policyname = 'Authenticated can view registrations') THEN
    v_missing := v_missing || text 'policy "Authenticated can view registrations" masih ada: jalankan migration-public-forms-rpc.sql (STEP 7) dulu';
  END IF;

  -- 10 policy target harus ada
  FOR r IN
    SELECT * FROM (VALUES
      ('public',  'questionnaire',       'Allow anonymous insert on questionnaire'),
      ('public',  'questionnaire',       'Allow anonymous select own submission on questionnaire'),
      ('public',  'questionnaire',       'insert own questionnaire'),
      ('public',  'payments',            'Allow anonymous insert on payments'),
      ('public',  'payments',            'insert own payment'),
      ('public',  'event_registrations', 'Public can register for events'),
      ('storage', 'objects',             'Allow anonymous upload to proofs'),
      ('storage', 'objects',             'Anyone can upload proof'),
      ('storage', 'objects',             'Anyone can upload payment proof'),
      ('storage', 'objects',             'user upload own proofs')
    ) AS t(sch, tbl, pol)
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_policies p
                    WHERE p.schemaname = r.sch AND p.tablename = r.tbl AND p.policyname = r.pol) THEN
      v_missing := v_missing || (text 'target hilang: ' || r.sch || '.' || r.tbl || ' "' || r.pol || '"');
    END IF;
  END LOOP;

  -- RPC + EXECUTE
  IF to_regprocedure('public.submit_registration(jsonb)') IS NULL THEN
    v_missing := v_missing || text 'function public.submit_registration(jsonb)';
  ELSIF NOT has_function_privilege('anon', 'public.submit_registration(jsonb)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.submit_registration(jsonb)', 'EXECUTE') THEN
    v_missing := v_missing || text 'EXECUTE anon/authenticated submit_registration';
  END IF;
  IF to_regprocedure('public.register_event(uuid,text,text,text,text,text)') IS NULL THEN
    v_missing := v_missing || text 'function public.register_event(...)';
  ELSIF NOT has_function_privilege('anon', 'public.register_event(uuid,text,text,text,text,text)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.register_event(uuid,text,text,text,text,text)', 'EXECUTE') THEN
    v_missing := v_missing || text 'EXECUTE anon/authenticated register_event';
  END IF;

  -- Policy yang harus TETAP ada: nama + cmd + roles persis + potongan ekspresi
  FOR r IN
    SELECT * FROM (VALUES
      ('public',  'payments',            'admin_owner_payments',                     'ALL',
         ARRAY['authenticated']::name[],         '%''admin''::text, ''owner''::text%'),
      ('public',  'event_registrations', 'Admin and owner can manage registrations', 'ALL',
         ARRAY['authenticated']::name[],         '%is_admin_or_owner()%'),
      ('public',  'questionnaire',       'owner_all_questionnaire',                  'ALL',
         ARRAY['authenticated']::name[],         '%users.role = ''owner''::text%'),
      ('public',  'questionnaire',       'admin select questionnaire',               'SELECT',
         ARRAY['authenticated']::name[],         '%users.role = ''admin''::text%'),
      ('public',  'questionnaire',       'admin update questionnaire',               'UPDATE',
         ARRAY['public']::name[],                '%users.role = ''admin''::text%'),
      ('storage', 'objects',             'admin read all proofs',                    'SELECT',
         ARRAY['authenticated']::name[],         '%''proofs''::text%''admin''::text, ''owner''::text%'),
      ('storage', 'objects',             'Authenticated insert payment-proofs',      'INSERT',
         ARRAY['authenticated']::name[],         '%(bucket_id = ''payment-proofs''::text)%'),
      ('storage', 'objects',             'Public upload event proofs',               'INSERT',
         ARRAY['anon', 'authenticated']::name[], '%''proofs''::text%is_paid = true%')
    ) AS t(sch, tbl, pol, cmd, roles, expr)
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies p
       WHERE p.schemaname = r.sch AND p.tablename = r.tbl AND p.policyname = r.pol
         AND p.cmd = r.cmd
         AND p.roles @> r.roles AND p.roles <@ r.roles
         AND (coalesce(p.qual, '') || ' ' || coalesce(p.with_check, '')) LIKE r.expr
    ) THEN
      v_missing := v_missing || (text 'prasyarat hilang/berubah: ' || r.sch || '.' || r.tbl || ' "' || r.pol || '" (' || r.cmd || ')');
    END IF;
  END LOOP;

  IF cardinality(v_missing) > 0 THEN
    RAISE EXCEPTION 'PREFLIGHT GAGAL, tidak ada perubahan. %', array_to_string(v_missing, '; ');
  END IF;
END $$;


-- =============================================================
-- STEP 2 — Drop policy tabel (nama persis dari pg_policies produksi)
--   * questionnaire / payments / event_registrations: insert WITH CHECK true,
--     baca anonim. (Baca semua pendaftar oleh akun login sudah ditutup di tahap 1.)
--   * "insert own payment": akun login mana pun bisa insert payments
--     status 'verified', questionnaire_id NULL, nominal bebas -> omset palsu
--     di OwnerFinance.jsx (sisa temuan #10).
--   * "insert own questionnaire": akun login bisa insert questionnaire tanpa
--     validasi RPC dan dengan status bebas.
--   Setelah klien baru, tidak ada kode di src/ yang insert langsung ke
--   ketiga tabel ini (dicek grep 2026-11-29).
-- =============================================================
DROP POLICY IF EXISTS "Allow anonymous insert on questionnaire" ON public.questionnaire;
DROP POLICY IF EXISTS "Allow anonymous select own submission on questionnaire" ON public.questionnaire;
DROP POLICY IF EXISTS "insert own questionnaire" ON public.questionnaire;

DROP POLICY IF EXISTS "Allow anonymous insert on payments" ON public.payments;
DROP POLICY IF EXISTS "insert own payment" ON public.payments;

DROP POLICY IF EXISTS "Public can register for events" ON public.event_registrations;


-- =============================================================
-- STEP 3 — Cabut hak tabel anon (sebelumnya arwdDxtm = ALL; tidak ada entri
--   PUBLIC, tidak ada grant per kolom). RPC SECURITY DEFINER tidak terpengaruh.
--   authenticated tetap punya grant (dibatasi RLS) karena admin/owner memakai
--   role authenticated. Tabel events TIDAK dicabut (dibaca publik + dipakai
--   policy storage).
-- =============================================================
REVOKE ALL ON TABLE public.questionnaire       FROM anon;
REVOKE ALL ON TABLE public.payments            FROM anon;
REVOKE ALL ON TABLE public.event_registrations FROM anon;

-- [R3] anon tidak lagi menulis langsung ke event_registrations, jadi tidak
--      perlu mengevaluasi kolom generated. authenticated (admin) tetap perlu.
REVOKE EXECUTE ON FUNCTION public.normalize_phone_id(text) FROM anon;


-- =============================================================
-- STEP 4 — CHECK status (cek data lama dulu; tidak menghapus/mengubah data)
--   payments: belum ada CHECK. Data 2026-11-29: 8 baris, semua 'verified'.
--   event_registrations: event_registrations_status_check SUDAH ADA, dilewati.
--   Jika ada data di luar set, constraint TIDAK dibuat (WARNING) dan script
--   tetap lanjut; STEP 8 menunjukkan statusnya (jangan andalkan WARNING).
-- =============================================================
DO $$
DECLARE
  v_bad bigint;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = 'public.payments'::regclass AND conname = 'payments_status_check') THEN
    SELECT count(*) INTO v_bad FROM public.payments
     WHERE status IS NOT NULL AND status NOT IN ('pending', 'verified', 'rejected');
    IF v_bad > 0 THEN
      RAISE WARNING 'payments_status_check TIDAK dibuat: % baris status di luar pending/verified/rejected.', v_bad;
    ELSE
      ALTER TABLE public.payments
        ADD CONSTRAINT payments_status_check CHECK (status IN ('pending', 'verified', 'rejected'));
    END IF;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = 'public.event_registrations'::regclass AND conname = 'event_registrations_status_check') THEN
    SELECT count(*) INTO v_bad FROM public.event_registrations
     WHERE status NOT IN ('pending', 'verified', 'rejected');
    IF v_bad > 0 THEN
      RAISE WARNING 'event_registrations_status_check TIDAK dibuat: % baris status di luar pending/verified/rejected.', v_bad;
    ELSE
      ALTER TABLE public.event_registrations
        ADD CONSTRAINT event_registrations_status_check CHECK (status IN ('pending', 'verified', 'rejected'));
    END IF;
  END IF;
END $$;


-- =============================================================
-- STEP 5 — Storage
--   proofs: drop dua policy INSERT path-bebas (anon/public) dan
--     "user upload own proofs" [R8] (folder <uid>/, tidak dipakai lagi sejak
--     form waiting list tanpa upload). Yang tersisa untuk INSERT ke proofs:
--     "Public upload event proofs" (anon+authenticated, event/<id paid>/<uuid>.<ext>).
--     "user read own proofs" (SELECT folder sendiri) dibiarkan untuk file lama.
--   payment-proofs: drop INSERT anon. Yang tersisa:
--     "Authenticated insert payment-proofs" (authenticated saja, SPP murid).
-- =============================================================
DROP POLICY IF EXISTS "Allow anonymous upload to proofs" ON storage.objects;
DROP POLICY IF EXISTS "Anyone can upload proof" ON storage.objects;
DROP POLICY IF EXISTS "Anyone can upload payment proof" ON storage.objects;
DROP POLICY IF EXISTS "user upload own proofs" ON storage.objects;


-- =============================================================
-- STEP 6 — (cadangan nomor; tidak ada perubahan)
-- =============================================================


-- =============================================================
-- STEP 7 — ASSERT sebelum COMMIT (gagal = seluruh transaksi batal) [S3]
--   a. tidak ada satu pun dari 10 policy target yang tersisa
--   b. tidak ada policy di 3 tabel untuk anon/authenticated/public dengan
--      USING atau WITH CHECK = 'true' (ini juga menjamin policy tahap 1
--      "Authenticated can view registrations" tetap tidak ada)
--   c. anon tidak punya SELECT/INSERT/UPDATE/DELETE di 3 tabel, dan tidak
--      punya EXECUTE normalize_phone_id
--   d. storage.objects: tidak ada INSERT/ALL untuk anon/public selain
--      "Public upload event proofs"; dan tidak ada INSERT/ALL ke bucket
--      'proofs' untuk role APA PUN selain policy itu
--   e. setiap policy yang tersisa di 3 tabel harus berbasis admin/owner
--      (is_admin_or_owner() / role 'admin' / 'owner'), KECUALI SELECT milik
--      sendiri persis USING (user_id = ( SELECT auth.uid() AS uid)).
--      Tidak boleh ada UPDATE/DELETE/SELECT non-admin lain.
-- =============================================================
DO $$
DECLARE
  v_fail text[] := ARRAY[]::text[];
  v_list text;
BEGIN
  -- a
  SELECT string_agg(p.schemaname || '.' || p.tablename || ' "' || p.policyname || '"', ', ') INTO v_list
    FROM pg_policies p
   WHERE (p.schemaname, p.tablename, p.policyname) IN (
           ('public',  'questionnaire',       'Allow anonymous insert on questionnaire'),
           ('public',  'questionnaire',       'Allow anonymous select own submission on questionnaire'),
           ('public',  'questionnaire',       'insert own questionnaire'),
           ('public',  'payments',            'Allow anonymous insert on payments'),
           ('public',  'payments',            'insert own payment'),
           ('public',  'event_registrations', 'Public can register for events'),
           ('storage', 'objects',             'Allow anonymous upload to proofs'),
           ('storage', 'objects',             'Anyone can upload proof'),
           ('storage', 'objects',             'Anyone can upload payment proof'),
           ('storage', 'objects',             'user upload own proofs'));
  IF v_list IS NOT NULL THEN
    v_fail := v_fail || (text 'a. target masih ada: ' || v_list);
  END IF;

  -- b
  SELECT string_agg(p.tablename || ' "' || p.policyname || '"', ', ') INTO v_list
    FROM pg_policies p
   WHERE p.schemaname = 'public'
     AND p.tablename IN ('questionnaire', 'payments', 'event_registrations')
     AND p.roles && ARRAY['anon', 'authenticated', 'public']::name[]
     AND (btrim(coalesce(p.qual, '')) = 'true' OR btrim(coalesce(p.with_check, '')) = 'true');
  IF v_list IS NOT NULL THEN
    v_fail := v_fail || (text 'b. policy true tersisa: ' || v_list);
  END IF;

  -- c
  SELECT string_agg(t.tbl, ', ') INTO v_list
    FROM unnest(ARRAY['public.questionnaire', 'public.payments', 'public.event_registrations']) AS t(tbl)
   WHERE has_table_privilege('anon', t.tbl, 'SELECT,INSERT,UPDATE,DELETE');
  IF v_list IS NOT NULL THEN
    v_fail := v_fail || (text 'c. anon masih punya hak tabel: ' || v_list);
  END IF;
  IF has_function_privilege('anon', 'public.normalize_phone_id(text)', 'EXECUTE') THEN
    v_fail := v_fail || text 'c. anon masih punya EXECUTE normalize_phone_id';
  END IF;

  -- d (anon/public, bucket apa pun)
  SELECT string_agg('"' || p.policyname || '"', ', ') INTO v_list
    FROM pg_policies p
   WHERE p.schemaname = 'storage' AND p.tablename = 'objects'
     AND p.cmd IN ('INSERT', 'ALL')
     AND p.roles && ARRAY['anon', 'public']::name[]
     AND p.policyname <> 'Public upload event proofs';
  IF v_list IS NOT NULL THEN
    v_fail := v_fail || (text 'd. INSERT storage anon/public tersisa: ' || v_list);
  END IF;
  -- d (bucket proofs, role apa pun). LIKE '''proofs''::text' tidak cocok dengan 'payment-proofs'.
  SELECT string_agg('"' || p.policyname || '" ' || p.roles::text, ', ') INTO v_list
    FROM pg_policies p
   WHERE p.schemaname = 'storage' AND p.tablename = 'objects'
     AND p.cmd IN ('INSERT', 'ALL')
     AND (coalesce(p.qual, '') || ' ' || coalesce(p.with_check, '')) LIKE '%''proofs''::text%'
     AND p.policyname <> 'Public upload event proofs';
  IF v_list IS NOT NULL THEN
    v_fail := v_fail || (text 'd. INSERT ke bucket proofs tersisa: ' || v_list);
  END IF;

  -- e
  SELECT string_agg(p.tablename || ' "' || p.policyname || '" ' || p.cmd || ' ' || p.roles::text, ', ') INTO v_list
    FROM pg_policies p
   WHERE p.schemaname = 'public'
     AND p.tablename IN ('questionnaire', 'payments', 'event_registrations')
     AND NOT (coalesce(p.qual, p.with_check, '') ~ '(is_admin_or_owner\(\)|''admin''::text|''owner''::text)')
     AND NOT (p.cmd = 'SELECT' AND p.qual = '(user_id = ( SELECT auth.uid() AS uid))');
  IF v_list IS NOT NULL THEN
    v_fail := v_fail || (text 'e. policy non-admin tersisa: ' || v_list);
  END IF;

  IF cardinality(v_fail) > 0 THEN
    RAISE EXCEPTION 'ASSERT GAGAL, transaksi dibatalkan. %', array_to_string(v_fail, ' | ');
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;


-- =============================================================
-- STEP 8 — Verifikasi (read-only, setelah COMMIT)
--   Harapan (daftar LENGKAP policy yang tersisa di 3 tabel):
--   * questionnaire: "admin select questionnaire", "admin update questionnaire",
--     "owner_all_questionnaire", "select own questionnaire".
--   * payments: "admin_owner_payments", "select own payment".
--   * event_registrations: "Admin and owner can manage registrations".
--   * 'grant_anon' : relacl TANPA entri anon=.
--   * 'fn_anon_exec_normalize' : false.
--   * 'constraint' : payments_status_check & event_registrations_status_check ADA.
--   * 'policy' storage: INSERT proofs hanya "Public upload event proofs";
--     payment-proofs hanya "Authenticated insert payment-proofs".
-- =============================================================
SELECT 'policy' AS jenis, p.schemaname || '.' || p.tablename AS objek, p.policyname::text AS nama,
       p.cmd || ' ' || p.roles::text AS detail,
       coalesce(p.qual, '') || ' | ' || coalesce(p.with_check, '') AS ekspresi
FROM pg_policies p
WHERE (p.schemaname = 'public' AND p.tablename IN ('questionnaire', 'payments', 'event_registrations'))
   OR (p.schemaname = 'storage' AND p.tablename = 'objects'
       AND (coalesce(p.qual, '') || coalesce(p.with_check, '')) ~ '(proofs|payment-proofs)')
UNION ALL
SELECT 'grant_anon', c.oid::regclass::text, '', coalesce(c.relacl::text, ''), ''
FROM pg_class c
WHERE c.oid IN ('public.questionnaire'::regclass, 'public.payments'::regclass, 'public.event_registrations'::regclass)
UNION ALL
SELECT 'fn_anon_exec_normalize', 'public.normalize_phone_id(text)', '',
       has_function_privilege('anon', 'public.normalize_phone_id(text)', 'EXECUTE')::text, 'harus false'
UNION ALL
SELECT 'constraint', con.conrelid::regclass::text, con.conname::text, pg_get_constraintdef(con.oid), ''
FROM pg_constraint con
WHERE con.conname IN ('payments_status_check', 'event_registrations_status_check')
ORDER BY 1, 2, 3;

-- =============================================================
-- Migration: Guard tulis public.invoices untuk akun non-admin/owner
-- MASALAH: AUDIT-portal #2 + RLS-CHECK.md P1 (prasyarat P-B tagihan per sesi).
--   Policy "Student can upload payment proof" (UPDATE, authenticated) hanya
--   mengecek student_id milik sendiri di USING/WITH CHECK, tanpa batas kolom
--   (tidak ada grant per kolom). Murid bisa menjalankan dari console browser:
--     supabase.from('invoices').update({status:'paid', amount:1, verified_at:...})
--   dan invoice itu dihitung sebagai omset di OwnerFinance.jsx:66-73.
-- FIX: satu trigger BEFORE INSERT OR UPDATE OR DELETE FOR EACH ROW
--   trg_invoices_zz_guard_non_admin -> public.guard_invoices_non_admin()
--   (SECURITY INVOKER; SECURITY DEFINER tidak dibutuhkan karena fungsi ini
--   tidak membaca tabel apa pun selain lewat is_admin_or_owner(); search_path = '').
--   * Hanya berlaku bila current_user = anon/authenticated DAN
--     public.is_admin_or_owner() = false. Yang lolos tanpa cek: postgres
--     (SQL Editor, pg_cron), service_role (edge function), pemilik fungsi
--     SECURITY DEFINER (mis. generate_invoice_h7, cron & RPC), dan aksi FK
--     (students ON DELETE CASCADE, verified_by ON DELETE SET NULL) yang
--     berjalan sebagai pemilik tabel.
--     [ASUMSI-A] anon ikut dijaga (lebih ketat dari "authenticated saja"); anon
--     tidak punya policy tulis di invoices, jadi tidak ada alur yang berubah.
--   * Non-admin: INSERT dan DELETE selalu ditolak, juga bila suatu saat ada
--     policy yang mengizinkannya.
--   * Non-admin UPDATE hanya boleh "kirim bukti bayar":
--       status lama unpaid/overdue -> pending_verification (sama dengan tombol
--       upload di StudentInvoices.jsx:341-342; invoice yang sudah
--       pending_verification tidak bisa diganti buktinya oleh murid),
--       proof_url wajib URL publik bucket payment-proofs di project KITA, dengan
--       nama file buatan klien untuk invoice INI (StudentInvoices.jsx:112-122):
--         https://<ref>[.storage].supabase.co/storage/v1/object/public/payment-proofs/invoice_<id>_<angka>.<ext>
--       dan wajib BERBEDA dari proof_url lama (file baru),
--       paid_at & updated_at dipaksa now() (jam server).
--       Host dikunci ke project ref kita (bukan sekadar *.supabase.co): ini
--       mencegah murid mengarahkan proof_url ke project Supabase MILIKNYA
--       SENDIRI (bukti palsu / link yang ia kendalikan di halaman admin).
--       Varian host <ref>.storage.supabase.co ikut diterima untuk berjaga bila
--       SDK kelak memakai hostname storage terpisah. Jika memakai custom domain
--       Supabase, guard ini harus ikut diubah.
--       Kolom lain dibandingkan GENERIK: to_jsonb(NEW) - kolom_boleh harus sama
--       dengan to_jsonb(OLD) - kolom_boleh. Kolom BARU di masa depan otomatis
--       ikut terkunci untuk murid (amount, due_date, period_*, student_id,
--       verified_*, notes, description, id, created_at sudah termasuk).
--   * Guard diberi nama "zz" agar menjadi BEFORE trigger TERAKHIR (urutan
--     alfabet) dan memeriksa baris final setelah trg_invoices_updated_at.
--   * Error: SQLSTATE 42501, MESSAGE diawali 'INVOICE_GUARD:' (PostgREST -> 403).
--   * Hardening: REVOKE TRUNCATE, TRIGGER, REFERENCES ON public.invoices FROM
--     anon, authenticated (default Supabase, tidak dipakai klien; TRUNCATE
--     tidak tunduk pada RLS maupun trigger baris). SELECT/INSERT/UPDATE/DELETE
--     tidak disentuh.
-- TIDAK DIUBAH: policy invoices, trg_invoices_updated_at, generate_invoice_h7,
--   cron generate-invoice-h7-daily, kode klien.
--   Alur murid StudentInvoices.jsx:125-132 mengirim persis
--   {proof_url, status:'pending_verification', paid_at} dan tetap jalan tanpa
--   perubahan klien; bedanya paid_at kini jam server, bukan jam browser.
--   Alur admin (AdminInvoices.jsx approve 347-357, reject 401-410, overdue
--   104-112, insert 221-223 & 295-305) tidak dibatasi.
--
-- FAKTA PRODUKSI (diverifikasi read-only 2026-12-12; tipe dari output katalog
--   sesi sebelumnya):
--   * invoices: id uuid PK default gen_random_uuid(), student_id uuid NOT NULL
--     FK students ON DELETE CASCADE, amount numeric NOT NULL, description text,
--     notes text, due_date date NOT NULL, period_month int NOT NULL
--     (CHECK 1..12), period_year int NOT NULL, status text NOT NULL default
--     'unpaid' (CHECK unpaid|pending_verification|paid|overdue), proof_url text,
--     paid_at/verified_at/created_at/updated_at timestamptz, verified_by uuid
--     FK auth.users ON DELETE SET NULL. UNIQUE (student_id, period_month, period_year).
--   * Policy: "Admin and owner can manage invoices" ALL is_admin_or_owner();
--     "Student can upload payment proof" UPDATE authenticated (USING/CHECK
--     student_id milik sendiri, tanpa batas kolom); "Student can view own invoices" SELECT.
--   * Trigger non-internal satu-satunya: trg_invoices_updated_at
--     (BEFORE UPDATE -> update_updated_at_column()).
--   * 12 baris: 8 overdue, 3 paid, 1 unpaid.
--   * generate_invoice_h7: SECURITY DEFINER (advisor 2026-11-29), definisinya
--     BELUM diketahui; dipanggil cron 'generate-invoice-h7-daily' (SELECT
--     generate_invoice_h7();). File ini tidak menyentuhnya; STEP 1 hanya
--     memastikan owner-nya bukan role API.
--
-- CARA MENJALANKAN:
--   0. ISI PROJECT REF: ganti SEMUA placeholder PROJECT_REF (diapit dua garis
--      bawah di kiri-kanannya) di file ini (2 tempat:
--      baris migr.project_ref di bawah dan c_ref di fungsi guard) dengan
--      project ref Supabase, yaitu bagian sebelum ".supabase.co" pada
--      VITE_SUPABASE_URL (sama dengan Dashboard → Project Settings → General →
--      Project ID). Pakai Find & Replace "Replace all". Preflight (STEP 1) dan
--      assert (STEP 4) membatalkan migrasi bila ref belum diisi, formatnya
--      salah, kedua tempat berbeda, atau tidak cocok dengan host proof_url yang
--      sudah ada di invoices.
--   1. Jalankan dulu scripts/test-invoice-guard.sql fase 'pre' (harus FAIL=0).
--   2. Jalankan file ini UTUH. Jangan highlight sebagian (kecuali STEP 0).
--   3. Jalankan scripts/test-invoice-guard.sql fase 'post' (harus FAIL=0).
--   Rollback: scripts/rollback-invoice-guard.sql.
-- Transaksi eksplisit BEGIN ... COMMIT: jika preflight (STEP 1), assert
--   (STEP 4) atau self-test (STEP 5) gagal, TIDAK ADA yang berubah.
--   STEP 5 menjalankan alur sah murid + serangan + approve admin pada invoice
--   uji di dalam sub-transaksi yang SELALU dibatalkan; data produksi tidak disentuh.
--   Menjalankan ulang setelah sukses aman (CREATE OR REPLACE).
-- [R4] Jika editor melapor "current transaction is aborted", jalankan
--   `ROLLBACK;` sendirian. Jangan mengandalkan NOTICE/WARNING; andalkan baris
--   SELECT verifikasi di akhir file.
-- Jalankan di Supabase: Dashboard → SQL Editor → New query
-- =============================================================

-- >>> PROJECT REF (lihat CARA MENJALANKAN langkah 0). Harus sama dengan c_ref di STEP 2. <<<
SELECT set_config('migr.project_ref', 'grgkfcgvzawoyyztagbz', false);

BEGIN;
SET LOCAL lock_timeout = '5s';   -- [S1] gagal cepat bila invoices sedang terkunci; coba lagi saat sepi


-- =============================================================
-- STEP 0 — Info (read-only, tanpa PII, tanpa isi kode fungsi/cron).
--   Highlight & Run sendiri untuk melihat hasilnya (SQL Editor hanya
--   menampilkan hasil terakhir).
--   'fn_invoices' = fungsi/procedure yang definisinya menyebut tabel invoices
--   (pg_get_functiondef ~* '\minvoices\M'); 'tulis=true' = tampak menulis.
--   Yang secdef=true melewati guard (berjalan sebagai owner-nya).
--   'grant' = hak tabel invoices per role API (dicatat sebelum hardening).
-- =============================================================
SELECT 'kolom' AS jenis, a.attname::text AS nama,
       format_type(a.atttypid, a.atttypmod) AS detail,
       CASE WHEN a.attnotnull THEN 'NOT NULL' ELSE 'NULL' END
         || CASE WHEN a.attgenerated <> '' THEN ' GENERATED' ELSE '' END AS ekstra
FROM pg_attribute a
WHERE a.attrelid = 'public.invoices'::regclass AND a.attnum > 0 AND NOT a.attisdropped
UNION ALL
SELECT 'policy', p.policyname::text, p.cmd || ' ' || p.roles::text,
       'USING ' || coalesce(p.qual, '-') || ' | CHECK ' || coalesce(p.with_check, '-')
FROM pg_policies p
WHERE p.schemaname = 'public' AND p.tablename = 'invoices'
UNION ALL
SELECT 'trigger', t.tgname::text, pg_get_triggerdef(t.oid), 'enabled=' || t.tgenabled::text
FROM pg_trigger t
WHERE t.tgrelid = 'public.invoices'::regclass AND NOT t.tgisinternal
UNION ALL
SELECT 'constraint', c.conname::text, pg_get_constraintdef(c.oid), ''
FROM pg_constraint c
WHERE c.conrelid = 'public.invoices'::regclass
UNION ALL
SELECT 'tabel', 'public.invoices', 'owner=' || pg_get_userbyid(c.relowner)::text,
       'rls=' || c.relrowsecurity::text || ' force=' || c.relforcerowsecurity::text
FROM pg_class c
WHERE c.oid = 'public.invoices'::regclass
UNION ALL
SELECT 'status', i.status, count(*)::text, ''
FROM public.invoices i
GROUP BY i.status
UNION ALL
SELECT 'proof_host', coalesce(substring(i.proof_url from '^[A-Za-z]+://[^/]+'), '(bukan URL)'),
       count(*)::text, ''
FROM public.invoices i
WHERE i.proof_url IS NOT NULL
GROUP BY 2
UNION ALL
SELECT 'fn_invoices', p.oid::regprocedure::text,
       'secdef=' || p.prosecdef::text || ' owner=' || pg_get_userbyid(p.proowner)::text
         || ' kind=' || p.prokind::text,
       'tulis=' || (d.def ~* '\m(update|insert\s+into|delete\s+from|merge\s+into|truncate)\s+(only\s+)?(table\s+)?(public\.)?invoices\M')::text
         || ' exec_anon=' || has_function_privilege('anon', p.oid, 'EXECUTE')::text
         || ' exec_auth=' || has_function_privilege('authenticated', p.oid, 'EXECUTE')::text
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
CROSS JOIN LATERAL (SELECT CASE WHEN p.prokind IN ('f', 'p') THEN pg_get_functiondef(p.oid) END AS def) d
WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
  AND p.prokind IN ('f', 'p')
  AND d.def ~* '\minvoices\M'
UNION ALL
SELECT 'grant', r.rolname::text,
       coalesce((SELECT string_agg(pr.priv, ',' ORDER BY pr.ord)
                   FROM unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'])
                        WITH ORDINALITY AS pr(priv, ord)
                  WHERE has_table_privilege(r.oid, 'public.invoices', pr.priv)), '-'),
       ''
FROM pg_roles r
WHERE r.rolname IN ('anon', 'authenticated', 'service_role')
UNION ALL
SELECT 'view', c.oid::regclass::text, 'owner=' || pg_get_userbyid(c.relowner)::text,
       coalesce(array_to_string(c.reloptions, ','), '')
FROM pg_class c
WHERE c.relkind IN ('v', 'm')
  AND EXISTS (SELECT 1
                FROM pg_rewrite rw
                JOIN pg_depend d ON d.classid = 'pg_rewrite'::regclass AND d.objid = rw.oid
               WHERE rw.ev_class = c.oid AND d.refobjid = 'public.invoices'::regclass)
ORDER BY 1, 2;


-- =============================================================
-- STEP 1 — PREFLIGHT. Batalkan seluruh transaksi jika:
--   a. tabel/kolom terverifikasi hilang, atau ada kolom GENERATED (nilainya
--      belum final di BEFORE trigger, sehingga perbandingan generik bisa
--      salah tolak; tinjau dulu);
--   b. RLS invoices mati, owner tabel adalah role API, atau role ini tidak
--      berhak membuat trigger;
--   c. policy invoices bukan PERSIS 3 policy terverifikasi;
--   d. ada trigger non-internal lain selain trg_invoices_updated_at;
--   e. is_admin_or_owner() hilang / bukan SECURITY DEFINER / tanpa EXECUTE
--      authenticated / error saat search_path kosong (dipanggil dari guard);
--   f. generate_invoice_h7 SECURITY DEFINER dimiliki anon/authenticated;
--   g. cron job yang menyebut invoice berjalan sebagai anon/authenticated;
--   h. project ref (migr.project_ref) belum diisi / bukan tepat 20 karakter [a-z0-9];
--   i. sudah ada proof_url berbentuk URL storage Supabase payment-proofs di
--      invoices, tetapi TIDAK SATU PUN memakai host project ref ini (ref salah).
-- =============================================================
DO $$
DECLARE
  v_missing text[] := ARRAY[]::text[];
  v_list text;
  v_col text;
  v_sp text;
  v_ref text;
  r record;
BEGIN
  IF to_regclass('public.invoices') IS NULL THEN
    RAISE EXCEPTION 'PREFLIGHT GAGAL, tidak ada perubahan. Tabel public.invoices tidak ada.';
  END IF;

  -- a. kolom terverifikasi (kolom tambahan boleh: otomatis ikut terkunci)
  FOREACH v_col IN ARRAY ARRAY['id', 'student_id', 'amount', 'description', 'notes',
                               'due_date', 'period_month', 'period_year', 'status',
                               'proof_url', 'paid_at', 'verified_at', 'verified_by',
                               'created_at', 'updated_at']
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_attribute a
                    WHERE a.attrelid = 'public.invoices'::regclass AND a.attname = v_col
                      AND a.attnum > 0 AND NOT a.attisdropped) THEN
      v_missing := v_missing || ('kolom hilang: ' || v_col);
    END IF;
  END LOOP;
  SELECT string_agg(a.attname::text, ', ') INTO v_list
    FROM pg_attribute a
   WHERE a.attrelid = 'public.invoices'::regclass AND a.attnum > 0
     AND NOT a.attisdropped AND a.attgenerated <> '';
  IF v_list IS NOT NULL THEN
    v_missing := v_missing || ('ada kolom GENERATED, tinjau guard dulu: ' || v_list);
  END IF;

  -- b. RLS, owner, hak TRIGGER
  IF NOT (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = 'public.invoices'::regclass) THEN
    v_missing := v_missing || text 'RLS public.invoices tidak aktif';
  END IF;
  IF (SELECT pg_get_userbyid(c.relowner)::text FROM pg_class c WHERE c.oid = 'public.invoices'::regclass)
     IN ('anon', 'authenticated') THEN
    v_missing := v_missing || text 'owner public.invoices adalah role API';
  END IF;
  IF NOT has_table_privilege('public.invoices', 'TRIGGER') THEN
    v_missing := v_missing || ('role ' || current_user || ' tidak punya hak TRIGGER di public.invoices');
  END IF;

  -- c. policy: persis 3 policy terverifikasi (nama + cmd + potongan ekspresi)
  FOR r IN
    SELECT * FROM (VALUES
      ('Admin and owner can manage invoices', 'ALL',    '%is_admin_or_owner()%'),
      ('Student can upload payment proof',    'UPDATE', '%students%auth.uid()%'),
      ('Student can view own invoices',       'SELECT', '%')
    ) AS t(pol, cmd, expr)
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_policies p
                    WHERE p.schemaname = 'public' AND p.tablename = 'invoices'
                      AND p.policyname = r.pol AND p.cmd = r.cmd
                      AND (coalesce(p.qual, '') || ' ' || coalesce(p.with_check, '')) LIKE r.expr) THEN
      v_missing := v_missing || ('policy hilang/berubah: "' || r.pol || '" (' || r.cmd || ')');
    END IF;
  END LOOP;
  SELECT string_agg('"' || p.policyname || '" ' || p.cmd, ', ') INTO v_list
    FROM pg_policies p
   WHERE p.schemaname = 'public' AND p.tablename = 'invoices'
     AND p.policyname NOT IN ('Admin and owner can manage invoices',
                              'Student can upload payment proof',
                              'Student can view own invoices');
  IF v_list IS NOT NULL THEN
    v_missing := v_missing || ('policy invoices tak terduga (cek ulang dulu): ' || v_list);
  END IF;

  -- d. trigger non-internal (guard ini sendiri boleh ada bila file dijalankan ulang)
  SELECT string_agg(t.tgname::text, ', ') INTO v_list
    FROM pg_trigger t
   WHERE t.tgrelid = 'public.invoices'::regclass AND NOT t.tgisinternal
     AND t.tgname NOT IN ('trg_invoices_updated_at', 'trg_invoices_zz_guard_non_admin');
  IF v_list IS NOT NULL THEN
    v_missing := v_missing || ('trigger tak terduga di invoices: ' || v_list);
  END IF;

  -- e. is_admin_or_owner()
  IF to_regprocedure('public.is_admin_or_owner()') IS NULL THEN
    v_missing := v_missing || text 'fungsi public.is_admin_or_owner() tidak ada';
  ELSE
    IF NOT (SELECT p.prosecdef FROM pg_proc p WHERE p.oid = 'public.is_admin_or_owner()'::regprocedure) THEN
      v_missing := v_missing || text 'is_admin_or_owner() bukan SECURITY DEFINER';
    END IF;
    IF NOT has_function_privilege('authenticated', 'public.is_admin_or_owner()', 'EXECUTE') THEN
      v_missing := v_missing || text 'authenticated tidak punya EXECUTE is_admin_or_owner()';
    END IF;
    v_sp := current_setting('search_path');
    BEGIN
      PERFORM set_config('search_path', '', true);
      PERFORM public.is_admin_or_owner();
      PERFORM set_config('search_path', v_sp, true);
    EXCEPTION WHEN OTHERS THEN
      v_missing := v_missing || ('is_admin_or_owner() gagal dengan search_path kosong (' || SQLSTATE || ')');
    END;
  END IF;

  -- f. generate_invoice_h7 (TIDAK diubah)
  SELECT string_agg(p.oid::regprocedure::text, ', ') INTO v_list
    FROM pg_proc p
   WHERE p.proname = 'generate_invoice_h7' AND p.prosecdef
     AND pg_get_userbyid(p.proowner)::text IN ('anon', 'authenticated');
  IF v_list IS NOT NULL THEN
    v_missing := v_missing || ('generate_invoice_h7 SECURITY DEFINER dimiliki role API: ' || v_list);
  END IF;

  -- g. cron (lewati bila cron.job tidak terbaca; dicek ulang di test C05)
  BEGIN
    EXECUTE $q$SELECT string_agg(coalesce(j.jobname, j.jobid::text), ', ')
                 FROM cron.job j
                WHERE j.command ~* 'invoice' AND j.username IN ('anon', 'authenticated')$q$
       INTO v_list;
    IF v_list IS NOT NULL THEN
      v_missing := v_missing || ('cron job invoice berjalan sebagai role API: ' || v_list);
    END IF;
  EXCEPTION WHEN undefined_table OR invalid_schema_name OR insufficient_privilege THEN
    NULL;
  END;

  -- h. project ref
  v_ref := coalesce(current_setting('migr.project_ref', true), '');
  IF v_ref !~ '^[a-z0-9]{20}$' THEN
    v_missing := v_missing || text 'project ref belum diisi atau formatnya salah (ganti semua placeholder PROJECT_REF, lihat CARA MENJALANKAN langkah 0)';
  ELSE
    -- i. cocokkan dengan host proof_url yang sudah ada (bila ada)
    SELECT string_agg(DISTINCT substring(i.proof_url from '^https://[^/]+'), ', ') INTO v_list
      FROM public.invoices i
     WHERE i.proof_url ~ '^https://[^/]+[.]supabase[.]co/storage/v1/object/public/payment-proofs/';
    IF v_list IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.invoices i
                        WHERE i.proof_url ~ ('^https://' || v_ref || '[.](storage[.])?supabase[.]co/storage/v1/object/public/payment-proofs/')) THEN
      v_missing := v_missing || ('project ref "' || v_ref || '" tidak cocok dengan host proof_url yang sudah ada: ' || v_list);
    END IF;
  END IF;

  IF cardinality(v_missing) > 0 THEN
    RAISE EXCEPTION 'PREFLIGHT GAGAL, tidak ada perubahan. %', array_to_string(v_missing, '; ');
  END IF;
END $$;


-- =============================================================
-- STEP 2 — Fungsi guard
-- =============================================================
CREATE OR REPLACE FUNCTION public.guard_invoices_non_admin()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path = ''
AS $function$
DECLARE
  -- Kolom yang boleh berubah saat murid mengirim bukti bayar. Kolom lain,
  -- termasuk kolom yang DITAMBAHKAN di masa depan, otomatis terkunci.
  c_allowed constant text[] := ARRAY['proof_url', 'status', 'paid_at', 'updated_at'];
  -- URL publik buatan klien (StudentInvoices.jsx:112-122, supabase-js getPublicUrl):
  --   https://<ref>.supabase.co/storage/v1/object/public/payment-proofs/invoice_<id invoice>_<Date.now()>.<ext>
  -- Host dikunci ke project KITA agar murid tidak bisa menunjuk project Supabase
  -- miliknya sendiri; (storage[.])? = varian hostname storage SDK di masa depan.
  -- [.] dipakai (bukan \.) agar tidak bergantung pada standard_conforming_strings.
  c_ref        constant text := 'grgkfcgvzawoyyztagbz';   -- <<< project ref, sama dengan migr.project_ref
  c_proof_head constant text := '^https://' || c_ref
                                || '[.](storage[.])?supabase[.]co/storage/v1/object/public/payment-proofs/invoice_';
  c_proof_tail constant text := '_[0-9]+[.][A-Za-z0-9_-]+$';
  v_new  jsonb;
  v_old  jsonb;
  v_cols text;
BEGIN
  -- 1. Hanya role API yang dijaga. postgres (SQL Editor, pg_cron), service_role,
  --    pemilik fungsi SECURITY DEFINER (mis. generate_invoice_h7) dan aksi FK
  --    (berjalan sebagai pemilik tabel) lolos tanpa cek.
  IF current_user NOT IN ('anon', 'authenticated') THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  -- 2. Admin/owner: kriteria yang sama dengan policy "Admin and owner can manage invoices".
  IF public.is_admin_or_owner() THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  -- 3. Non-admin tidak boleh membuat/menghapus invoice, apa pun policy-nya.
  IF TG_OP = 'INSERT' THEN
    RAISE EXCEPTION 'INVOICE_GUARD: hanya admin/owner yang boleh membuat invoice'
      USING ERRCODE = '42501';
  ELSIF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'INVOICE_GUARD: hanya admin/owner yang boleh menghapus invoice'
      USING ERRCODE = '42501';
  END IF;

  -- 4. UPDATE non-admin = hanya kirim bukti bayar untuk invoice unpaid/overdue
  --    (sama dengan tombol upload StudentInvoices.jsx:341-342).
  IF NOT coalesce(OLD.status IN ('unpaid', 'overdue'), false)
     OR NEW.status IS DISTINCT FROM 'pending_verification' THEN
    RAISE EXCEPTION 'INVOICE_GUARD: murid hanya boleh mengirim bukti untuk invoice yang belum dibayar (unpaid/overdue)'
      USING ERRCODE = '42501',
            DETAIL = format('status %s -> %s tidak diizinkan', OLD.status, NEW.status);
  END IF;

  -- proof_url = file upload portal untuk invoice INI (NULL/format lain/invoice lain/host lain ditolak)
  IF NOT coalesce(NEW.proof_url ~ (c_proof_head || NEW.id::text || c_proof_tail), false) THEN
    RAISE EXCEPTION 'INVOICE_GUARD: bukti pembayaran harus file yang diupload dari portal untuk invoice ini'
      USING ERRCODE = '42501',
            DETAIL = 'Format: https://' || c_ref || '.supabase.co/storage/v1/object/public/payment-proofs/invoice_<id invoice>_<angka>.<ext>';
  END IF;

  IF NEW.proof_url IS NOT DISTINCT FROM OLD.proof_url THEN
    RAISE EXCEPTION 'INVOICE_GUARD: bukti pembayaran harus file baru, bukan bukti lama'
      USING ERRCODE = '42501';
  END IF;

  v_new := to_jsonb(NEW) - c_allowed;
  v_old := to_jsonb(OLD) - c_allowed;
  IF v_new IS DISTINCT FROM v_old THEN
    SELECT string_agg(k.key, ', ' ORDER BY k.key) INTO v_cols
      FROM (SELECT jsonb_object_keys(v_new) AS key
            UNION
            SELECT jsonb_object_keys(v_old)) AS k
     WHERE (v_new -> k.key) IS DISTINCT FROM (v_old -> k.key);
    RAISE EXCEPTION 'INVOICE_GUARD: murid hanya boleh mengubah bukti pembayaran'
      USING ERRCODE = '42501',
            DETAIL = 'Kolom terkunci: ' || coalesce(v_cols, '?');
  END IF;

  -- 5. Waktu dari server, bukan dari jam browser.
  NEW.paid_at    := now();
  NEW.updated_at := now();
  RETURN NEW;
END;
$function$;

COMMENT ON FUNCTION public.guard_invoices_non_admin() IS
  'Guard invoices (AUDIT-portal #2): anon/authenticated non-admin hanya boleh '
  'unpaid/overdue -> pending_verification + proof_url baru milik invoice ini; '
  'INSERT/DELETE ditolak. Lihat scripts/migration-invoice-guard.sql.';


-- =============================================================
-- STEP 3 — Hak EXECUTE + trigger + hardening grant tabel
--   Trigger tidak memeriksa EXECUTE saat menyala (hanya saat CREATE TRIGGER),
--   jadi REVOKE fungsi ini tidak memengaruhi murid; STEP 5 membuktikannya.
--   TRUNCATE (melewati RLS & trigger baris), TRIGGER, REFERENCES tidak dipakai
--   klien mana pun; dicabut dari role API. Rollback TIDAK mengembalikannya
--   (GRANT di rollback hanya opsional, lihat header rollback-invoice-guard.sql).
-- =============================================================
REVOKE ALL ON FUNCTION public.guard_invoices_non_admin() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE TRIGGER trg_invoices_zz_guard_non_admin
  BEFORE INSERT OR UPDATE OR DELETE ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.guard_invoices_non_admin();

REVOKE TRUNCATE, TRIGGER, REFERENCES ON public.invoices FROM anon, authenticated;


-- =============================================================
-- STEP 4 — ASSERT katalog sebelum COMMIT (gagal = seluruh transaksi batal)
--   a. fungsi: bukan SECURITY DEFINER, return trigger, search_path kosong,
--      owner bukan role API, tanpa EXECUTE anon/authenticated
--   b. trigger: BEFORE ROW INSERT+UPDATE+DELETE (tgtype 31), aktif ('O')
--   c. guard = BEFORE ROW UPDATE trigger TERAKHIR (urutan nama collation C)
--   d. policy invoices tetap 3 policy yang sama
--   e. anon/authenticated tidak lagi punya TRUNCATE/TRIGGER/REFERENCES
--      (gagal bila grant berasal dari grantor lain yang tidak bisa dicabut role ini)
--   f. c_ref di fungsi guard PERSIS sama dengan migr.project_ref (yang sudah
--      lolos cek format di preflight h) dan langsung diikuti ';' (tidak boleh
--      ada ekspresi tambahan setelah tanda kutip penutup)
-- =============================================================
DO $$
DECLARE
  v_fail text[] := ARRAY[]::text[];
  v_fn   oid := to_regprocedure('public.guard_invoices_non_admin()');
  v_last text;
BEGIN
  -- a
  IF v_fn IS NULL OR NOT EXISTS (
       SELECT 1 FROM pg_proc p
        WHERE p.oid = v_fn AND NOT p.prosecdef
          AND p.prorettype = 'trigger'::regtype
          AND p.proconfig @> ARRAY['search_path=""']
          AND pg_get_userbyid(p.proowner)::text NOT IN ('anon', 'authenticated')) THEN
    v_fail := v_fail || text 'a. fungsi guard tidak sesuai (secdef/return/search_path/owner)';
  ELSIF has_function_privilege('anon', v_fn, 'EXECUTE')
     OR has_function_privilege('authenticated', v_fn, 'EXECUTE') THEN
    v_fail := v_fail || text 'a. anon/authenticated masih punya EXECUTE fungsi guard';
  END IF;

  -- b
  IF NOT EXISTS (SELECT 1 FROM pg_trigger t
                  WHERE t.tgrelid = 'public.invoices'::regclass
                    AND t.tgname = 'trg_invoices_zz_guard_non_admin'
                    AND t.tgfoid = v_fn AND t.tgtype = 31 AND t.tgenabled = 'O') THEN
    v_fail := v_fail || text 'b. trigger trg_invoices_zz_guard_non_admin tidak sesuai';
  END IF;

  -- c  (tgtype bit: 1 ROW, 2 BEFORE, 16 UPDATE)
  SELECT max(t.tgname::text COLLATE "C") INTO v_last
    FROM pg_trigger t
   WHERE t.tgrelid = 'public.invoices'::regclass AND NOT t.tgisinternal
     AND t.tgenabled <> 'D' AND (t.tgtype & 19) = 19;
  IF v_last IS DISTINCT FROM 'trg_invoices_zz_guard_non_admin' THEN
    v_fail := v_fail || ('c. guard bukan BEFORE UPDATE trigger terakhir (terakhir: ' || coalesce(v_last, '-') || ')');
  END IF;

  -- d
  IF (SELECT string_agg(p.policyname || ' ' || p.cmd, ', ' ORDER BY p.policyname COLLATE "C")
        FROM pg_policies p
       WHERE p.schemaname = 'public' AND p.tablename = 'invoices')
     IS DISTINCT FROM
     'Admin and owner can manage invoices ALL, Student can upload payment proof UPDATE, Student can view own invoices SELECT' THEN
    v_fail := v_fail || text 'd. daftar policy invoices berubah';
  END IF;

  -- e
  SELECT string_agg(r.rol || ':' || r.priv, ', ') INTO v_last
    FROM (SELECT ro.rol, pr.priv
            FROM unnest(ARRAY['anon', 'authenticated']) AS ro(rol)
           CROSS JOIN unnest(ARRAY['TRUNCATE', 'TRIGGER', 'REFERENCES']) AS pr(priv)
           WHERE has_table_privilege(ro.rol, 'public.invoices', pr.priv)) AS r;
  IF v_last IS NOT NULL THEN
    v_fail := v_fail || ('e. grant masih ada setelah REVOKE: ' || v_last);
  END IF;

  -- f
  IF NOT coalesce((SELECT p.prosrc ~ ('c_ref[[:space:]]+constant[[:space:]]+text[[:space:]]*:=[[:space:]]*'''
                                      || current_setting('migr.project_ref') || '''' || '[[:space:]]*;')
                     FROM pg_proc p WHERE p.oid = v_fn), false) THEN
    v_fail := v_fail || text 'f. c_ref di fungsi guard berbeda dari migr.project_ref (ganti SEMUA placeholder PROJECT_REF)';
  END IF;

  IF cardinality(v_fail) > 0 THEN
    RAISE EXCEPTION 'ASSERT GAGAL, transaksi dibatalkan. %', array_to_string(v_fail, ' | ');
  END IF;
END $$;


-- =============================================================
-- STEP 5 — SELF-TEST fungsional sebelum COMMIT (gagal = seluruh transaksi batal)
--   Invoice uji (id ...01b1, periode 1/2099) dibuat lalu SELALU dibatalkan
--   (sub-transaksi diakhiri SELFTEST_ROLLBACK). Akun nyata dipakai hanya
--   sebagai `sub` JWT dan tidak dicetak.
--   T1 murid set status paid + amount  -> harus ditolak guard (42501)
--   T2 murid alur sah StudentInvoices  -> harus 1 baris, paid_at = jam server
--      (unpaid -> pending_verification, proof_url berbentuk URL getPublicUrl klien)
--   T3 admin/owner approve             -> harus 1 baris, paid_at admin dipakai apa adanya
--   T1/T2 SKIP bila tidak ada murid ter-link ke akun non-admin; T3 SKIP bila
--   tidak ada admin/owner. Hasil tampil di baris 'selftest' STEP 6.
-- =============================================================
DO $$
DECLARE
  c_fix constant uuid := '00000000-0000-4000-8000-0000000001b1';
  v_sid  uuid;   -- students.id milik akun murid (bukan admin/owner)
  v_uid  uuid;   -- akun murid tersebut
  v_any  uuid;   -- students.id mana pun (fixture T3 bila tidak ada murid ter-link)
  v_adm  uuid;   -- akun admin (atau owner)
  -- URL bentuk persis getPublicUrl klien untuk invoice uji
  v_url  text := 'https://' || current_setting('migr.project_ref')
                 || '.supabase.co/storage/v1/object/public/payment-proofs/invoice_'
                 || c_fix::text || '_1765500000000.png';
  v_n    bigint;
  v_ok   boolean;
  v_res  text[] := ARRAY[]::text[];
  v_fail text[] := ARRAY[]::text[];
BEGIN
  SELECT s.id, s.user_id INTO v_sid, v_uid
    FROM public.students s
    JOIN public.users u ON u.id = s.user_id
   WHERE u.role IS NOT NULL AND u.role NOT IN ('admin', 'owner')
   ORDER BY (u.role = 'student') DESC, s.id
   LIMIT 1;
  SELECT s.id INTO v_any FROM public.students s ORDER BY s.id LIMIT 1;
  SELECT u.id INTO v_adm FROM public.users u
   WHERE u.role IN ('admin', 'owner')
   ORDER BY (u.role = 'admin') DESC, u.id
   LIMIT 1;

  IF coalesce(v_sid, v_any) IS NULL THEN
    PERFORM set_config('migr.invoice_guard_selftest', 'SKIP semua: tabel students kosong', false);
    RETURN;
  END IF;

  BEGIN  -- sub-transaksi, SELALU dibatalkan di akhir
    INSERT INTO public.invoices (id, student_id, amount, period_month, period_year,
                                 due_date, description, status)
    VALUES (c_fix, coalesce(v_sid, v_any), 150000, 1, 2099,
            DATE '2099-01-31', '[SELFTEST] invoice guard', 'unpaid');
    PERFORM set_config('request.jwt.claim.sub', '', true);

    IF v_sid IS NULL THEN
      v_res := v_res || text 'T1/T2 SKIP (tidak ada murid ter-link ke akun non-admin)';
    ELSE
      PERFORM set_config('request.jwt.claims',
        json_build_object('role', 'authenticated', 'sub', v_uid)::text, true);
      EXECUTE 'SET LOCAL ROLE authenticated';

      -- T1 serangan portal #2
      BEGIN
        UPDATE public.invoices SET status = 'paid', amount = 1 WHERE id = c_fix;
        GET DIAGNOSTICS v_n = ROW_COUNT;
        v_fail := v_fail || ('T1 murid set paid TIDAK ditolak (' || v_n || ' baris)');
      EXCEPTION WHEN insufficient_privilege THEN
        IF SQLERRM LIKE 'INVOICE_GUARD:%' THEN
          v_res := v_res || text 'T1 PASS murid set paid ditolak guard';
        ELSE
          v_fail := v_fail || ('T1 ditolak, tapi bukan oleh guard: ' || SQLERRM);
        END IF;
      END;

      -- T2 alur sah persis StudentInvoices.jsx:127-131
      BEGIN
        UPDATE public.invoices
           SET proof_url = v_url,
               status    = 'pending_verification',
               paid_at   = '2001-02-03T04:05:06Z'
         WHERE id = c_fix;
        GET DIAGNOSTICS v_n = ROW_COUNT;
      EXCEPTION WHEN OTHERS THEN
        v_n := -1;
        v_fail := v_fail || ('T2 alur sah murid GAGAL: ' || SQLSTATE || ' ' || SQLERRM);
      END;
      EXECUTE 'RESET ROLE';
      IF v_n = 1 THEN
        SELECT i.status = 'pending_verification' AND i.paid_at = now() AND i.amount = 150000
               AND i.proof_url = v_url
          INTO v_ok
          FROM public.invoices i WHERE i.id = c_fix;
        IF coalesce(v_ok, false) THEN
          v_res := v_res || text 'T2 PASS alur sah murid jalan, paid_at = jam server';
        ELSE
          v_fail := v_fail || text 'T2 isi baris salah setelah alur sah murid';
        END IF;
      ELSIF v_n <> -1 THEN
        v_fail := v_fail || ('T2 alur sah murid mengubah ' || v_n || ' baris (harus 1)');
      END IF;
    END IF;

    -- T3 approve persis AdminInvoices.jsx:349-356
    IF v_adm IS NULL THEN
      v_res := v_res || text 'T3 SKIP (tidak ada akun admin/owner)';
    ELSE
      PERFORM set_config('request.jwt.claims',
        json_build_object('role', 'authenticated', 'sub', v_adm)::text, true);
      EXECUTE 'SET LOCAL ROLE authenticated';
      BEGIN
        UPDATE public.invoices
           SET status = 'paid', paid_at = '2002-03-04T05:06:07Z', verified_by = v_adm,
               verified_at = now(), notes = NULL, updated_at = now()
         WHERE id = c_fix;
        GET DIAGNOSTICS v_n = ROW_COUNT;
      EXCEPTION WHEN OTHERS THEN
        v_n := -1;
        v_fail := v_fail || ('T3 approve admin/owner GAGAL: ' || SQLSTATE || ' ' || SQLERRM);
      END;
      EXECUTE 'RESET ROLE';
      IF v_n = 1 THEN
        SELECT i.status = 'paid' AND i.paid_at = '2002-03-04T05:06:07Z'::timestamptz
               AND i.verified_by = v_adm
          INTO v_ok
          FROM public.invoices i WHERE i.id = c_fix;
        IF coalesce(v_ok, false) THEN
          v_res := v_res || text 'T3 PASS approve admin/owner jalan';
        ELSE
          v_fail := v_fail || text 'T3 isi baris salah setelah approve';
        END IF;
      ELSIF v_n <> -1 THEN
        v_fail := v_fail || ('T3 approve mengubah ' || v_n || ' baris (harus 1)');
      END IF;
    END IF;

    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'SELFTEST_ROLLBACK';
  EXCEPTION
    WHEN raise_exception THEN
      IF SQLERRM <> 'SELFTEST_ROLLBACK' THEN RAISE; END IF;
    WHEN OTHERS THEN
      RAISE EXCEPTION 'SELF-TEST ERROR (fixture/role), transaksi dibatalkan: % %', SQLSTATE, SQLERRM;
  END;
  -- Sampai di sini: role & JWT kembali seperti semula, invoice uji sudah dibatalkan.

  IF cardinality(v_fail) > 0 THEN
    RAISE EXCEPTION 'SELF-TEST GAGAL, transaksi dibatalkan. %', array_to_string(v_fail, ' | ');
  END IF;
  PERFORM set_config('migr.invoice_guard_selftest', array_to_string(v_res, ' | '), false);
END $$;

COMMIT;


-- =============================================================
-- STEP 6 — Verifikasi (read-only, setelah COMMIT)
--   Harapan:
--   * 'selftest' : T1 PASS | T2 PASS | T3 PASS  (SKIP hanya bila akunnya memang tidak ada)
--   * 'fungsi'   : secdef=false, config=search_path="", exec_anon=false, exec_auth=false
--   * 'trigger'  : trg_invoices_updated_at dan trg_invoices_zz_guard_non_admin
--                  (BEFORE INSERT OR DELETE OR UPDATE ... FOR EACH ROW), enabled=O
--   * 'policy'   : 3 policy yang sama seperti sebelumnya
--   * 'grant'    : anon & authenticated tanpa TRUNCATE/REFERENCES/TRIGGER
--   * 'project_ref' : ref yang dipakai guard; 'proof_host' : host proof_url
--     yang sudah ada + cocok_ref (bukti lama boleh tidak cocok, tapi ref harus
--     benar: cek juga dengan upload uji di browser)
--   * 'fn_invoices' : fungsi/procedure yang menyebut invoices. secdef=true
--     dengan owner postgres -> lolos guard (mis. generate_invoice_h7). Kirim
--     baris ini ke Claude untuk ditinjau.
-- =============================================================
SELECT 'selftest' AS jenis, 'hasil' AS nama,
       coalesce(nullif(current_setting('migr.invoice_guard_selftest', true), ''), '(tidak ada)') AS detail,
       '' AS ekstra
UNION ALL
SELECT 'fungsi', p.oid::regprocedure::text,
       'secdef=' || p.prosecdef::text || ' owner=' || pg_get_userbyid(p.proowner)::text,
       'config=' || coalesce(array_to_string(p.proconfig, ','), '-')
         || ' exec_anon=' || has_function_privilege('anon', p.oid, 'EXECUTE')::text
         || ' exec_auth=' || has_function_privilege('authenticated', p.oid, 'EXECUTE')::text
FROM pg_proc p
WHERE p.oid = to_regprocedure('public.guard_invoices_non_admin()')
UNION ALL
SELECT 'trigger', t.tgname::text, pg_get_triggerdef(t.oid), 'enabled=' || t.tgenabled::text
FROM pg_trigger t
WHERE t.tgrelid = 'public.invoices'::regclass AND NOT t.tgisinternal
UNION ALL
SELECT 'policy', p.policyname::text, p.cmd || ' ' || p.roles::text, ''
FROM pg_policies p
WHERE p.schemaname = 'public' AND p.tablename = 'invoices'
UNION ALL
SELECT 'grant', r.rolname::text,
       coalesce((SELECT string_agg(pr.priv, ',' ORDER BY pr.ord)
                   FROM unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'])
                        WITH ORDINALITY AS pr(priv, ord)
                  WHERE has_table_privilege(r.oid, 'public.invoices', pr.priv)), '-'),
       ''
FROM pg_roles r
WHERE r.rolname IN ('anon', 'authenticated', 'service_role')
UNION ALL
SELECT 'project_ref', coalesce(nullif(current_setting('migr.project_ref', true), ''), '(tidak ada)'),
       'host bukti sah: <ref>.supabase.co atau <ref>.storage.supabase.co', ''
UNION ALL
SELECT 'proof_host', coalesce(substring(i.proof_url from '^[A-Za-z]+://[^/]+'), '(bukan URL)'),
       count(*)::text,
       'cocok_ref=' || coalesce(bool_or(CASE WHEN current_setting('migr.project_ref', true) ~ '^[a-z0-9]{20}$'
                                             THEN coalesce(i.proof_url ~ ('^https://' || current_setting('migr.project_ref', true)
                                                                          || '[.](storage[.])?supabase[.]co/'), false)
                                        END)::text, '(ref tidak valid)')
FROM public.invoices i
WHERE i.proof_url IS NOT NULL
GROUP BY 2
UNION ALL
SELECT 'fn_invoices', p.oid::regprocedure::text,
       'secdef=' || p.prosecdef::text || ' owner=' || pg_get_userbyid(p.proowner)::text
         || ' kind=' || p.prokind::text,
       'tulis=' || (d.def ~* '\m(update|insert\s+into|delete\s+from|merge\s+into|truncate)\s+(only\s+)?(table\s+)?(public\.)?invoices\M')::text
         || ' exec_anon=' || has_function_privilege('anon', p.oid, 'EXECUTE')::text
         || ' exec_auth=' || has_function_privilege('authenticated', p.oid, 'EXECUTE')::text
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
CROSS JOIN LATERAL (SELECT CASE WHEN p.prokind IN ('f', 'p') THEN pg_get_functiondef(p.oid) END AS def) d
WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
  AND p.prokind IN ('f', 'p')
  AND d.def ~* '\minvoices\M'
ORDER BY 1, 2;

-- =============================================================
-- Migration: Snapshot nominal pembayaran event + kunci hapus event berbayar
-- MASALAH: halaman Finance owner (OwnerFinance.jsx) belum menghitung
--   pendaftaran event berbayar yang sudah diverifikasi sebagai pemasukan.
--   Menghitungnya dari events.price saja tidak aman:
--   * harga event bisa diubah admin kapan saja (AdminEvents.jsx saveEvent),
--     sehingga pemasukan bulan lalu ikut berubah;
--   * FK event_registrations.event_id ON DELETE CASCADE: menghapus event
--     (AdminEvents.jsx deleteEvent) ikut menghapus semua pendaftarnya, jadi
--     riwayat pemasukan event hilang.
-- KEPUTUSAN USER (2026-12-13):
--   (a) batas bulan laporan memakai WIB untuk semua sumber pemasukan (klien);
--   (b) nominal dibekukan (snapshot) saat verifikasi; event yang punya
--       pendaftar verified berbayar tidak boleh dihapus.
-- FIX (satu transaksi):
--   STEP 2  kolom event_registrations.amount_paid numeric(12,2) NULL,
--           CHECK (amount_paid >= 0). NULL = belum verified.
--   STEP 3  backfill: baris verified yang amount_paid-nya NULL diisi dari harga
--           event SEKARANG: is_paid ? greatest(coalesce(price, 0), 0) : 0.  [ASUMSI-B1]
--   STEP 4  public.snapshot_event_reg_amount() (SECURITY INVOKER, search_path '')
--           + trigger trg_event_registrations_zz_amount_snapshot
--             BEFORE INSERT OR UPDATE FOR EACH ROW:
--           * Saat baris MENJADI verified (INSERT berstatus verified, atau UPDATE
--             dari status lain ke verified), untuk SEMUA role:
--               amount_paid := is_paid ? greatest(coalesce(price, 0), 0) : 0
--               verified_at := now()   (jam server, bukan jam browser)
--           * Role API (anon/authenticated, TERMASUK admin/owner) tidak boleh
--             menulis amount_paid sama sekali (INSERT dengan nilai, UPDATE yang
--             mengubahnya), dan tidak boleh mengubah verified_at baris yang
--             tetap verified (itu memindahkan pemasukan ke bulan lain).
--             Error: SQLSTATE 42501, MESSAGE diawali 'EVENT_AMOUNT_GUARD:'.
--           * postgres (SQL Editor), service_role (edge function) dan pemilik
--             fungsi SECURITY DEFINER (register_event) boleh mengoreksi
--             amount_paid / verified_at baris yang sudah verified.
--           * SECURITY INVOKER: harga dibaca dengan hak pemanggil. Admin/owner
--             membaca semua event lewat policy events. Bila event tidak
--             terbaca, trigger MENOLAK (gagal tertutup), bukan mengisi 0.
--           * Nama "zz": BEFORE trigger terakhir (urutan alfabet), jadi nilai
--             final yang disimpan selalu hasil trigger ini.
--   STEP 5  public.guard_events_paid_delete() (SECURITY DEFINER, search_path '')
--           + trigger trg_events_zz_guard_paid_delete BEFORE DELETE FOR EACH ROW:
--           tolak hapus event yang punya pendaftar verified dengan
--           amount_paid > 0, untuk SEMUA role (termasuk postgres).
--           Error: SQLSTATE P0001, MESSAGE persis 'EVENT_HAS_PAID_REGISTRATIONS'
--           (kontrak sama dengan RPC: MESSAGE = kode; AdminEvents.jsx
--           menampilkan pesan ramah), DETAIL = jumlah baris, HINT = solusi.
--           SECURITY DEFINER dipakai agar hitungan tidak bergantung pada RLS
--           pemanggil: bila kelak ada role yang boleh menghapus event tetapi
--           tidak bisa membaca pendaftar, guard tidak boleh lolos diam-diam
--           (CASCADE berjalan sebagai pemilik tabel dan melewati RLS).
--           Fungsi trigger tidak bisa dipanggil lewat RPC; EXECUTE tetap dicabut.
--           Hardening: REVOKE TRUNCATE, TRIGGER, REFERENCES ON events dan
--           event_registrations FROM anon, authenticated (TRUNCATE melewati
--           trigger baris; tidak dipakai klien). SELECT/INSERT/UPDATE/DELETE
--           tidak disentuh.
--   STEP 6  ASSERT katalog.  STEP 7 SELF-TEST (sub-transaksi, SELALU dibatalkan).
--   STEP 8  SELECT verifikasi (setelah COMMIT).
-- TIDAK DIUBAH: policy (STEP 6 membuktikan sama persis), register_event,
--   trg_event_registrations_updated_at, kolom lain. Data yang berubah hanya
--   amount_paid baris verified (STEP 3) dan updated_at baris yang sama
--   (trigger updated_at ikut menyala; kolom ini tidak ditampilkan di klien).
-- KLIEN:
--   * AdminEventRegistrations.jsx updateStatus (status, verified_by,
--     verified_at; .eq('status','pending')) tetap jalan TANPA perubahan;
--     verified_at dari browser diganti jam server.
--   * OwnerFinance.jsx (klien baru) membaca kolom amount_paid: file ini WAJIB
--     sukses SEBELUM klien baru di-deploy (kolom belum ada = laporan Finance
--     gagal dimuat).
-- FAKTA PRODUKSI (dari katalog 2026-11-29, scripts/branch-bootstrap-schema.sql
--   dan migration-public-forms-*.sql; BELUM dicek ulang hari ini, preflight
--   membatalkan migrasi bila tidak cocok):
--   * events: is_paid boolean NOT NULL default false, price numeric(12,2)
--     default 0 NULL, policy "admin_owner_events" ALL is_admin_or_owner() dan
--     "public read published events" SELECT; tanpa trigger.
--   * event_registrations: status text NOT NULL CHECK pending|verified|rejected,
--     verified_at timestamptz, FK event_id -> events ON DELETE CASCADE; trigger
--     hanya trg_event_registrations_updated_at (BEFORE UPDATE); policy hanya
--     "Admin and owner can manage registrations" (ALL is_admin_or_owner());
--     anon tanpa hak tabel; INSERT publik lewat register_event (SECURITY
--     DEFINER milik postgres, selalu status 'pending').
-- ASUMSI:
--   [ASUMSI-B1] Backfill memakai harga event SEKARANG karena riwayat harga
--     tidak disimpan. Bila harga pernah diubah setelah pendaftar diverifikasi,
--     nominal lama tidak bisa dipulihkan otomatis: cek baris INFO D di test
--     fase 'pre' dan koreksi manual (UPDATE amount_paid sebagai postgres).
--   [ASUMSI-B2] Baris verified tanpa verified_at TIDAK diisi otomatis; baris
--     itu tidak masuk laporan bulan mana pun (lihat INFO D01 di test).
--   [ASUMSI-B3] Event berbayar dengan harga NULL/0/negatif -> amount_paid 0:
--     tidak dihitung, dan halaman Finance menampilkan jumlahnya sebagai catatan.
--
-- CARA MENJALANKAN:
--   0. Project ref sudah terisi (baris migr.project_ref di bawah). Preflight a
--      membatalkan migrasi bila ref tidak cocok dengan c_ref di guard invoice
--      yang live (public.guard_invoices_non_admin), tanda database yang dibuka
--      bukan produksi. Untuk staging: ganti ref di file ini DAN di test.
--   1. Jalankan dulu scripts/test-event-amount-snapshot.sql fase 'pre'
--      (harus FAIL=0; catat baris INFO D01-D03).
--   2. Jalankan file ini UTUH. Jangan highlight sebagian (kecuali STEP 0).
--   3. Jalankan scripts/test-event-amount-snapshot.sql fase 'post' (harus FAIL=0).
--   4. Baru deploy klien baru (OwnerFinance.jsx, AdminEvents.jsx).
--   Rollback: scripts/rollback-event-amount-snapshot.sql.
-- Transaksi eksplisit BEGIN ... COMMIT: jika preflight (STEP 1), assert
--   (STEP 6) atau self-test (STEP 7) gagal, TIDAK ADA yang berubah.
--   Menjalankan ulang setelah sukses aman (IF NOT EXISTS / CREATE OR REPLACE;
--   backfill hanya menyentuh amount_paid yang masih NULL).
-- [R4] Jika editor melapor "current transaction is aborted", jalankan
--   `ROLLBACK;` sendirian. Jangan mengandalkan NOTICE/WARNING; andalkan baris
--   SELECT verifikasi di akhir file.
-- Jalankan di Supabase: Dashboard → SQL Editor → New query
-- =============================================================

-- >>> PROJECT REF (lihat CARA MENJALANKAN langkah 0). Sama dengan migration-invoice-guard.sql. <<<
SELECT set_config('migr.project_ref', 'grgkfcgvzawoyyztagbz', false);

BEGIN;
SET LOCAL lock_timeout = '5s';   -- [S1] gagal cepat bila tabel sedang terkunci; coba lagi saat sepi


-- =============================================================
-- STEP 0 — Info (read-only, tanpa PII). Highlight & Run sendiri untuk melihat
--   hasilnya (SQL Editor hanya menampilkan hasil terakhir).
--   'data' = jumlah pendaftar verified per jenis (tanpa nama/nomor).
-- =============================================================
SELECT 'kolom' AS jenis, a.attrelid::regclass::text || '.' || a.attname::text AS nama,
       format_type(a.atttypid, a.atttypmod) AS detail,
       CASE WHEN a.attnotnull THEN 'NOT NULL' ELSE 'NULL' END
         || CASE WHEN a.attgenerated <> '' THEN ' GENERATED' ELSE '' END AS ekstra
FROM pg_attribute a
WHERE a.attrelid IN ('public.events'::regclass, 'public.event_registrations'::regclass)
  AND a.attnum > 0 AND NOT a.attisdropped
  AND a.attname IN ('id', 'title', 'is_paid', 'price', 'event_id', 'full_name', 'status',
                    'verified_at', 'verified_by', 'updated_at', 'amount_paid')
UNION ALL
SELECT 'policy', p.tablename || ' "' || p.policyname || '"', p.cmd || ' ' || p.roles::text,
       'USING ' || coalesce(p.qual, '-') || ' | CHECK ' || coalesce(p.with_check, '-')
FROM pg_policies p
WHERE p.schemaname = 'public' AND p.tablename IN ('events', 'event_registrations')
UNION ALL
SELECT 'trigger', t.tgrelid::regclass::text || ' ' || t.tgname, pg_get_triggerdef(t.oid), 'enabled=' || t.tgenabled::text
FROM pg_trigger t
WHERE t.tgrelid IN ('public.events'::regclass, 'public.event_registrations'::regclass) AND NOT t.tgisinternal
UNION ALL
SELECT 'constraint', c.conrelid::regclass::text || ' ' || c.conname, pg_get_constraintdef(c.oid), ''
FROM pg_constraint c
WHERE c.conrelid = 'public.event_registrations'::regclass AND c.contype IN ('c', 'f')
UNION ALL
SELECT 'tabel', c.oid::regclass::text, 'owner=' || pg_get_userbyid(c.relowner)::text,
       'rls=' || c.relrowsecurity::text || ' force=' || c.relforcerowsecurity::text
FROM pg_class c
WHERE c.oid IN ('public.events'::regclass, 'public.event_registrations'::regclass)
UNION ALL
SELECT 'grant', t.tbl || ' ' || r.rolname,
       coalesce((SELECT string_agg(pr.priv, ',' ORDER BY pr.ord)
                   FROM unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'])
                        WITH ORDINALITY AS pr(priv, ord)
                  WHERE has_table_privilege(r.oid, t.tbl, pr.priv)), '-'),
       ''
FROM pg_roles r
CROSS JOIN unnest(ARRAY['public.events', 'public.event_registrations']) AS t(tbl)
WHERE r.rolname IN ('anon', 'authenticated', 'service_role')
UNION ALL
SELECT 'data', 'verified ' || CASE WHEN e.is_paid THEN 'berbayar' ELSE 'gratis' END,
       count(*)::text || ' baris',
       'verified_at_null=' || count(*) FILTER (WHERE r.verified_at IS NULL)
         || ' harga_null_atau_<=0=' || count(*) FILTER (WHERE e.is_paid AND coalesce(e.price, 0) <= 0)
FROM public.event_registrations r
JOIN public.events e ON e.id = r.event_id
WHERE r.status = 'verified'
GROUP BY e.is_paid
ORDER BY 1, 2;


-- =============================================================
-- STEP 1 — PREFLIGHT. Batalkan seluruh transaksi jika:
--   a. project ref (migr.project_ref) belum diisi / formatnya salah, atau tidak
--      sama dengan c_ref di public.guard_invoices_non_admin() (bila guard ada;
--      bila tidak ada: tidak cocok dengan host proof_url invoices yang ada);
--   b. tabel/kolom terverifikasi hilang atau tipenya lain;
--   c. amount_paid sudah ada tetapi bukan numeric(12,2) dengan CHECK
--      event_registrations_amount_paid_check (bukan hasil file ini);
--   d. RLS mati, owner tabel adalah role API, atau role ini bukan pemilik
--      tabel (ALTER TABLE / CREATE TRIGGER butuh pemilik);
--   e. ada trigger non-internal lain selain yang terverifikasi / milik file ini;
--   f. CHECK status pending|verified|rejected tidak ada;
--   g. role ini (calon pemilik guard SECURITY DEFINER) tidak bisa membaca semua
--      baris event_registrations (bukan BYPASSRLS dan bukan pemilik tabel
--      tanpa FORCE RLS): guard bisa salah lolos.
--   Snapshot (untuk STEP 6): md5 daftar policy events + event_registrations.
-- =============================================================
DO $$
DECLARE
  v_missing text[] := ARRAY[]::text[];
  v_guard   oid := to_regprocedure('public.guard_invoices_non_admin()');
  v_ref     text;
  v_list    text;
  v_type    text;
  r         record;
BEGIN
  IF to_regclass('public.events') IS NULL OR to_regclass('public.event_registrations') IS NULL THEN
    RAISE EXCEPTION 'PREFLIGHT GAGAL, tidak ada perubahan. Tabel public.events / public.event_registrations tidak ada.';
  END IF;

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
    SELECT string_agg(DISTINCT substring(i.proof_url from '^https://[^/]+'), ', ') INTO v_list
      FROM public.invoices i
     WHERE i.proof_url ~ '^https://[^/]+[.]supabase[.]co/storage/v1/object/public/payment-proofs/';
    IF v_list IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.invoices i
                        WHERE i.proof_url ~ ('^https://' || v_ref || '[.](storage[.])?supabase[.]co/storage/v1/object/public/payment-proofs/')) THEN
      v_missing := v_missing || ('a. project ref "' || v_ref || '" tidak cocok dengan host proof_url yang sudah ada: ' || v_list);
    END IF;
  END IF;

  -- b. kolom + tipe
  FOR r IN
    SELECT * FROM (VALUES
      ('public.events',              'id',          'uuid'),
      ('public.events',              'title',       'text'),
      ('public.events',              'is_paid',     'boolean'),
      ('public.events',              'price',       'numeric(12,2)'),
      ('public.event_registrations', 'id',          'uuid'),
      ('public.event_registrations', 'event_id',    'uuid'),
      ('public.event_registrations', 'full_name',   'text'),
      ('public.event_registrations', 'status',      'text'),
      ('public.event_registrations', 'verified_at', 'timestamp with time zone'),
      ('public.event_registrations', 'updated_at',  'timestamp with time zone')
    ) AS t(tbl, col, typ)
  LOOP
    SELECT format_type(a.atttypid, a.atttypmod) INTO v_type
      FROM pg_attribute a
     WHERE a.attrelid = r.tbl::regclass AND a.attname = r.col AND a.attnum > 0 AND NOT a.attisdropped;
    IF v_type IS NULL THEN
      v_missing := v_missing || ('b. kolom hilang: ' || r.tbl || '.' || r.col);
    ELSIF v_type <> r.typ THEN
      v_missing := v_missing || ('b. tipe ' || r.tbl || '.' || r.col || ' = ' || v_type || ' (fakta: ' || r.typ || ')');
    END IF;
  END LOOP;

  -- c. amount_paid (boleh sudah ada bila file ini dijalankan ulang / setelah rollback default)
  SELECT format_type(a.atttypid, a.atttypmod) INTO v_type
    FROM pg_attribute a
   WHERE a.attrelid = 'public.event_registrations'::regclass AND a.attname = 'amount_paid'
     AND a.attnum > 0 AND NOT a.attisdropped;
  IF v_type IS NOT NULL
     AND (v_type <> 'numeric(12,2)'
          OR NOT EXISTS (SELECT 1 FROM pg_constraint c
                          WHERE c.conrelid = 'public.event_registrations'::regclass
                            AND c.conname = 'event_registrations_amount_paid_check' AND c.contype = 'c')) THEN
    v_missing := v_missing || ('c. kolom amount_paid sudah ada tetapi bukan hasil file ini (tipe ' || v_type || ' / CHECK hilang): tinjau dulu');
  END IF;

  -- d. RLS, owner, hak pemilik
  FOR r IN
    SELECT c.oid::regclass::text AS tbl, c.relrowsecurity AS rls, c.relowner,
           pg_get_userbyid(c.relowner)::text AS owner
      FROM pg_class c
     WHERE c.oid IN ('public.events'::regclass, 'public.event_registrations'::regclass)
  LOOP
    IF NOT r.rls THEN
      v_missing := v_missing || ('d. RLS ' || r.tbl || ' tidak aktif');
    END IF;
    IF r.owner IN ('anon', 'authenticated') THEN
      v_missing := v_missing || ('d. owner ' || r.tbl || ' adalah role API');
    END IF;
    IF NOT pg_has_role(r.relowner, 'MEMBER') THEN
      v_missing := v_missing || ('d. role ' || current_user || ' bukan pemilik ' || r.tbl || ' (jalankan sebagai postgres)');
    END IF;
  END LOOP;

  -- e. trigger non-internal (milik file ini boleh ada bila dijalankan ulang)
  SELECT string_agg(t.tgrelid::regclass::text || ' ' || t.tgname, ', ') INTO v_list
    FROM pg_trigger t
   WHERE NOT t.tgisinternal
     AND ((t.tgrelid = 'public.event_registrations'::regclass
           AND t.tgname NOT IN ('trg_event_registrations_updated_at', 'trg_event_registrations_zz_amount_snapshot'))
       OR (t.tgrelid = 'public.events'::regclass
           AND t.tgname NOT IN ('trg_events_zz_guard_paid_delete')));
  IF v_list IS NOT NULL THEN
    v_missing := v_missing || ('e. trigger tak terduga (tinjau dulu): ' || v_list);
  END IF;

  -- f. CHECK status
  IF NOT EXISTS (SELECT 1 FROM pg_constraint c
                  WHERE c.conrelid = 'public.event_registrations'::regclass AND c.contype = 'c'
                    AND pg_get_constraintdef(c.oid) ~ 'pending' AND pg_get_constraintdef(c.oid) ~ 'verified'
                    AND pg_get_constraintdef(c.oid) ~ 'rejected' AND pg_get_constraintdef(c.oid) ~ 'status') THEN
    v_missing := v_missing || text 'f. CHECK status pending|verified|rejected di event_registrations tidak ada';
  END IF;

  -- g. calon pemilik guard bisa membaca semua pendaftar
  IF NOT (SELECT r2.rolbypassrls FROM pg_roles r2 WHERE r2.rolname = current_user)
     AND NOT (SELECT pg_has_role(c.relowner, 'MEMBER') AND NOT c.relforcerowsecurity
                FROM pg_class c WHERE c.oid = 'public.event_registrations'::regclass) THEN
    v_missing := v_missing || ('g. role ' || current_user || ' bukan BYPASSRLS dan bukan pemilik event_registrations tanpa FORCE RLS');
  END IF;

  PERFORM set_config('migr.evsnap_policies',
    (SELECT md5(coalesce(string_agg(p.tablename || '|' || p.policyname || '|' || p.permissive || '|' || p.cmd || '|'
                                    || p.roles::text || '|' || coalesce(p.qual, '') || '|' || coalesce(p.with_check, ''),
                                    E'\n' ORDER BY p.tablename, p.policyname COLLATE "C"), ''))
       FROM pg_policies p
      WHERE p.schemaname = 'public' AND p.tablename IN ('events', 'event_registrations')), true);

  IF cardinality(v_missing) > 0 THEN
    RAISE EXCEPTION 'PREFLIGHT GAGAL, tidak ada perubahan. %', array_to_string(v_missing, '; ');
  END IF;
END $$;


-- =============================================================
-- STEP 2 — Kolom amount_paid (nullable tanpa default: tidak menulis ulang tabel)
-- =============================================================
ALTER TABLE public.event_registrations
  ADD COLUMN IF NOT EXISTS amount_paid numeric(12,2)
  CONSTRAINT event_registrations_amount_paid_check CHECK (amount_paid >= 0);

COMMENT ON COLUMN public.event_registrations.amount_paid IS
  'Nominal pembayaran yang dibekukan server saat status menjadi verified '
  '(is_paid ? harga event saat itu : 0). Ditulis hanya oleh trigger '
  'trg_event_registrations_zz_amount_snapshot; role API tidak boleh menulisnya. '
  'Dibaca OwnerFinance.jsx. Lihat scripts/migration-event-amount-snapshot.sql.';


-- =============================================================
-- STEP 3 — Backfill baris verified yang belum punya amount_paid  [ASUMSI-B1]
--   Jumlah baris tampil di baris 'backfill' STEP 8.
-- =============================================================
DO $$
DECLARE
  v_n bigint;
BEGIN
  UPDATE public.event_registrations r
     SET amount_paid = CASE WHEN e.is_paid THEN greatest(coalesce(e.price, 0), 0) ELSE 0 END
    FROM public.events e
   WHERE e.id = r.event_id
     AND r.status = 'verified'
     AND r.amount_paid IS NULL;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  PERFORM set_config('migr.evsnap_backfill', v_n::text, false);
END $$;


-- =============================================================
-- STEP 4 — Fungsi + trigger snapshot nominal
-- =============================================================
CREATE OR REPLACE FUNCTION public.snapshot_event_reg_amount()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path = ''
AS $function$
DECLARE
  v_is_paid boolean;
  v_price   numeric;
BEGIN
  -- 1. amount_paid milik server. Role API (anon/authenticated, termasuk
  --    admin/owner) tidak boleh menulisnya, dan tidak boleh memindahkan
  --    verified_at baris yang tetap verified (= pindah bulan pemasukan).
  --    postgres, service_role, pemilik fungsi SECURITY DEFINER lolos (koreksi).
  IF current_user IN ('anon', 'authenticated') THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.amount_paid IS NOT NULL THEN
        RAISE EXCEPTION 'EVENT_AMOUNT_GUARD: amount_paid diisi server saat verifikasi, tidak boleh dikirim klien'
          USING ERRCODE = '42501';
      END IF;
    ELSE
      IF NEW.amount_paid IS DISTINCT FROM OLD.amount_paid THEN
        RAISE EXCEPTION 'EVENT_AMOUNT_GUARD: amount_paid diisi server saat verifikasi, tidak boleh diubah klien'
          USING ERRCODE = '42501';
      END IF;
      IF OLD.status = 'verified' AND NEW.status = 'verified'
         AND NEW.verified_at IS DISTINCT FROM OLD.verified_at THEN
        RAISE EXCEPTION 'EVENT_AMOUNT_GUARD: verified_at pendaftaran yang sudah verified tidak boleh diubah'
          USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  -- 2. Hanya saat baris MENJADI verified: bekukan nominal + jam server.
  IF NEW.status IS DISTINCT FROM 'verified' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status = 'verified' THEN
      RETURN NEW;
    END IF;
  END IF;

  SELECT e.is_paid, e.price INTO v_is_paid, v_price
    FROM public.events e
   WHERE e.id = NEW.event_id;
  IF NOT FOUND THEN
    -- Gagal tertutup: jangan pernah mencatat 0 karena event tidak terbaca.
    RAISE EXCEPTION 'EVENT_AMOUNT_GUARD: event pendaftaran ini tidak ditemukan / tidak terbaca'
      USING ERRCODE = '42501';
  END IF;

  NEW.amount_paid := CASE WHEN v_is_paid THEN greatest(coalesce(v_price, 0), 0) ELSE 0 END;
  NEW.verified_at := now();
  RETURN NEW;
END;
$function$;

COMMENT ON FUNCTION public.snapshot_event_reg_amount() IS
  'Trigger event_registrations: saat status menjadi verified, amount_paid = harga event '
  'saat itu (0 bila gratis) dan verified_at = now(). Role API tidak boleh menulis amount_paid '
  'atau memindahkan verified_at baris verified. Lihat scripts/migration-event-amount-snapshot.sql.';

REVOKE ALL ON FUNCTION public.snapshot_event_reg_amount() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE TRIGGER trg_event_registrations_zz_amount_snapshot
  BEFORE INSERT OR UPDATE ON public.event_registrations
  FOR EACH ROW EXECUTE FUNCTION public.snapshot_event_reg_amount();


-- =============================================================
-- STEP 5 — Fungsi + trigger penjaga hapus event, hardening grant tabel
-- =============================================================
CREATE OR REPLACE FUNCTION public.guard_events_paid_delete()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = ''
AS $function$
DECLARE
  v_n bigint;
BEGIN
  SELECT count(*) INTO v_n
    FROM public.event_registrations r
   WHERE r.event_id = OLD.id
     AND r.status = 'verified'
     AND r.amount_paid > 0;
  IF v_n > 0 THEN
    RAISE EXCEPTION USING
      ERRCODE = 'P0001',
      MESSAGE = 'EVENT_HAS_PAID_REGISTRATIONS',
      DETAIL  = v_n || ' pendaftar verified dengan amount_paid > 0',
      HINT    = 'Event berbayar dengan pembayaran terverifikasi adalah riwayat pemasukan. Sembunyikan (is_published = false), jangan dihapus.';
  END IF;
  RETURN OLD;
END;
$function$;

COMMENT ON FUNCTION public.guard_events_paid_delete() IS
  'Trigger events: tolak DELETE event yang punya pendaftar verified dengan amount_paid > 0 '
  '(FK CASCADE akan menghapus riwayat pemasukan). Error P0001 EVENT_HAS_PAID_REGISTRATIONS. '
  'Lihat scripts/migration-event-amount-snapshot.sql.';

REVOKE ALL ON FUNCTION public.guard_events_paid_delete() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE TRIGGER trg_events_zz_guard_paid_delete
  BEFORE DELETE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.guard_events_paid_delete();

REVOKE TRUNCATE, TRIGGER, REFERENCES ON public.events FROM anon, authenticated;
REVOKE TRUNCATE, TRIGGER, REFERENCES ON public.event_registrations FROM anon, authenticated;


-- =============================================================
-- STEP 6 — ASSERT katalog + data sebelum COMMIT (gagal = seluruh transaksi batal)
--   a. amount_paid numeric(12,2) NULL + CHECK >= 0
--   b. tidak ada baris verified dengan amount_paid NULL (backfill lengkap)
--   c. snapshot_event_reg_amount: bukan SECURITY DEFINER, RETURNS trigger,
--      search_path kosong, owner bukan role API, tanpa EXECUTE PUBLIC/anon/authenticated
--   d. trigger snapshot: BEFORE ROW INSERT+UPDATE (tgtype 23), aktif ('O'),
--      dan BEFORE INSERT/UPDATE trigger TERAKHIR (urutan nama collation C)
--   e. guard_events_paid_delete: SECURITY DEFINER, RETURNS trigger, search_path
--      kosong, owner bisa membaca semua pendaftar (BYPASSRLS atau pemilik tabel
--      tanpa FORCE RLS), owner bukan role API, tanpa EXECUTE PUBLIC/anon/authenticated
--   f. trigger guard: BEFORE ROW DELETE (tgtype 11), aktif ('O')
--   g. anon/authenticated tanpa TRUNCATE/TRIGGER/REFERENCES di kedua tabel
--   h. policy events + event_registrations sama persis dengan snapshot STEP 1
-- =============================================================
DO $$
DECLARE
  v_fail text[] := ARRAY[]::text[];
  v_snap oid := to_regprocedure('public.snapshot_event_reg_amount()');
  v_grd  oid := to_regprocedure('public.guard_events_paid_delete()');
  v_list text;
  v_n    bigint;
BEGIN
  -- a
  IF NOT EXISTS (SELECT 1 FROM pg_attribute a
                  WHERE a.attrelid = 'public.event_registrations'::regclass AND a.attname = 'amount_paid'
                    AND NOT a.attisdropped AND NOT a.attnotnull
                    AND format_type(a.atttypid, a.atttypmod) = 'numeric(12,2)')
     OR NOT EXISTS (SELECT 1 FROM pg_constraint c
                     WHERE c.conrelid = 'public.event_registrations'::regclass
                       AND c.conname = 'event_registrations_amount_paid_check'
                       AND pg_get_constraintdef(c.oid) ~ 'amount_paid >= ') THEN
    v_fail := v_fail || text 'a. kolom amount_paid / CHECK tidak sesuai';
  END IF;

  -- b
  SELECT count(*) INTO v_n FROM public.event_registrations r
   WHERE r.status = 'verified' AND r.amount_paid IS NULL;
  IF v_n > 0 THEN
    v_fail := v_fail || ('b. ' || v_n || ' baris verified masih tanpa amount_paid');
  END IF;

  -- c
  IF v_snap IS NULL OR NOT EXISTS (
       SELECT 1 FROM pg_proc p
        WHERE p.oid = v_snap AND NOT p.prosecdef
          AND p.prorettype = 'trigger'::regtype
          AND p.proconfig @> ARRAY['search_path=""']
          AND pg_get_userbyid(p.proowner)::text NOT IN ('anon', 'authenticated')) THEN
    v_fail := v_fail || text 'c. fungsi snapshot_event_reg_amount tidak sesuai (secdef/return/search_path/owner)';
  ELSIF has_function_privilege('public', v_snap, 'EXECUTE')
     OR has_function_privilege('anon', v_snap, 'EXECUTE')
     OR has_function_privilege('authenticated', v_snap, 'EXECUTE') THEN
    v_fail := v_fail || text 'c. PUBLIC/anon/authenticated masih punya EXECUTE snapshot_event_reg_amount';
  END IF;

  -- d  (tgtype bit: 1 ROW, 2 BEFORE, 4 INSERT, 8 DELETE, 16 UPDATE)
  IF NOT EXISTS (SELECT 1 FROM pg_trigger t
                  WHERE t.tgrelid = 'public.event_registrations'::regclass
                    AND t.tgname = 'trg_event_registrations_zz_amount_snapshot'
                    AND t.tgfoid = v_snap AND t.tgtype = 23 AND t.tgenabled = 'O') THEN
    v_fail := v_fail || text 'd. trigger trg_event_registrations_zz_amount_snapshot tidak sesuai';
  END IF;
  SELECT max(t.tgname::text COLLATE "C") INTO v_list
    FROM pg_trigger t
   WHERE t.tgrelid = 'public.event_registrations'::regclass AND NOT t.tgisinternal
     AND t.tgenabled <> 'D' AND (t.tgtype & 3) = 3 AND (t.tgtype & 20) <> 0;
  IF v_list IS DISTINCT FROM 'trg_event_registrations_zz_amount_snapshot' THEN
    v_fail := v_fail || ('d. snapshot bukan BEFORE INSERT/UPDATE trigger terakhir (terakhir: ' || coalesce(v_list, '-') || ')');
  END IF;

  -- e
  IF v_grd IS NULL OR NOT EXISTS (
       SELECT 1 FROM pg_proc p
        WHERE p.oid = v_grd AND p.prosecdef
          AND p.prorettype = 'trigger'::regtype
          AND p.proconfig @> ARRAY['search_path=""']
          AND pg_get_userbyid(p.proowner)::text NOT IN ('anon', 'authenticated')) THEN
    v_fail := v_fail || text 'e. fungsi guard_events_paid_delete tidak sesuai (secdef/return/search_path/owner)';
  ELSE
    IF has_function_privilege('public', v_grd, 'EXECUTE')
       OR has_function_privilege('anon', v_grd, 'EXECUTE')
       OR has_function_privilege('authenticated', v_grd, 'EXECUTE') THEN
      v_fail := v_fail || text 'e. PUBLIC/anon/authenticated masih punya EXECUTE guard_events_paid_delete';
    END IF;
    IF NOT (SELECT ro.rolbypassrls
                   OR ((SELECT c.relowner FROM pg_class c WHERE c.oid = 'public.event_registrations'::regclass) = p.proowner
                       AND NOT (SELECT c.relforcerowsecurity FROM pg_class c WHERE c.oid = 'public.event_registrations'::regclass))
              FROM pg_proc p JOIN pg_roles ro ON ro.oid = p.proowner
             WHERE p.oid = v_grd) THEN
      v_fail := v_fail || text 'e. pemilik guard_events_paid_delete tidak bisa membaca semua pendaftar (RLS)';
    END IF;
  END IF;

  -- f
  IF NOT EXISTS (SELECT 1 FROM pg_trigger t
                  WHERE t.tgrelid = 'public.events'::regclass
                    AND t.tgname = 'trg_events_zz_guard_paid_delete'
                    AND t.tgfoid = v_grd AND t.tgtype = 11 AND t.tgenabled = 'O') THEN
    v_fail := v_fail || text 'f. trigger trg_events_zz_guard_paid_delete tidak sesuai';
  END IF;

  -- g
  SELECT string_agg(g.tbl || ' ' || g.rol || ':' || g.priv, ', ') INTO v_list
    FROM (SELECT t.tbl, ro.rol, pr.priv
            FROM unnest(ARRAY['public.events', 'public.event_registrations']) AS t(tbl)
           CROSS JOIN unnest(ARRAY['anon', 'authenticated']) AS ro(rol)
           CROSS JOIN unnest(ARRAY['TRUNCATE', 'TRIGGER', 'REFERENCES']) AS pr(priv)
           WHERE has_table_privilege(ro.rol, t.tbl, pr.priv)) AS g;
  IF v_list IS NOT NULL THEN
    v_fail := v_fail || ('g. grant masih ada setelah REVOKE: ' || v_list);
  END IF;

  -- h
  IF (SELECT md5(coalesce(string_agg(p.tablename || '|' || p.policyname || '|' || p.permissive || '|' || p.cmd || '|'
                                     || p.roles::text || '|' || coalesce(p.qual, '') || '|' || coalesce(p.with_check, ''),
                                     E'\n' ORDER BY p.tablename, p.policyname COLLATE "C"), ''))
        FROM pg_policies p
       WHERE p.schemaname = 'public' AND p.tablename IN ('events', 'event_registrations'))
     IS DISTINCT FROM nullif(current_setting('migr.evsnap_policies', true), '') THEN
    v_fail := v_fail || text 'h. policy events/event_registrations berubah';
  END IF;

  IF cardinality(v_fail) > 0 THEN
    RAISE EXCEPTION 'ASSERT GAGAL, transaksi dibatalkan. %', array_to_string(v_fail, ' | ');
  END IF;
END $$;


-- =============================================================
-- STEP 7 — SELF-TEST fungsional sebagai postgres sebelum COMMIT
--   (gagal = seluruh transaksi batal). Event & pendaftar uji (id ...ea0f1/2,
--   ...eb0f1/2, draft, tahun 2099) dibuat lalu SELALU dibatalkan (sub-transaksi
--   diakhiri SELFTEST_ROLLBACK). Data produksi tidak disentuh.
--   T1 verifikasi event berbayar   -> amount_paid = harga, verified_at = now()
--   T2 harga event diubah          -> amount_paid TIDAK ikut berubah
--   T3 hapus event berbayar itu    -> ditolak EVENT_HAS_PAID_REGISTRATIONS
--   T4 verifikasi event gratis     -> amount_paid = 0, event gratis tetap bisa dihapus
--   Jalur admin/owner (role authenticated + RLS) diuji di
--   scripts/test-event-amount-snapshot.sql fase 'post'.
-- =============================================================
DO $$
DECLARE
  c_ev_paid constant uuid := '00000000-0000-4000-8000-0000000ea0f1';
  c_ev_free constant uuid := '00000000-0000-4000-8000-0000000ea0f2';
  c_rg_paid constant uuid := '00000000-0000-4000-8000-0000000eb0f1';
  c_rg_free constant uuid := '00000000-0000-4000-8000-0000000eb0f2';
  v_amt  numeric;
  v_at   timestamptz;
  v_n    bigint;
  v_res  text[] := ARRAY[]::text[];
  v_fail text[] := ARRAY[]::text[];
BEGIN
  BEGIN  -- sub-transaksi, SELALU dibatalkan di akhir
    INSERT INTO public.events (id, title, is_published, is_paid, price, event_date)
    VALUES (c_ev_paid, '[SELFTEST] event berbayar', false, true,  150000, DATE '2099-01-31'),
           (c_ev_free, '[SELFTEST] event gratis',   false, false, 0,      DATE '2099-01-31');
    INSERT INTO public.event_registrations (id, event_id, full_name, phone, status)
    VALUES (c_rg_paid, c_ev_paid, '[SELFTEST] Peserta', '081300000901', 'pending'),
           (c_rg_free, c_ev_free, '[SELFTEST] Peserta', '081300000902', 'pending');

    -- T1 (verified_at dari "klien" diganti jam server)
    UPDATE public.event_registrations
       SET status = 'verified', verified_at = '2001-02-03T04:05:06Z'
     WHERE id = c_rg_paid AND status = 'pending';
    SELECT r.amount_paid, r.verified_at INTO v_amt, v_at
      FROM public.event_registrations r WHERE r.id = c_rg_paid;
    IF v_amt = 150000 AND v_at = now() THEN
      v_res := v_res || text 'T1 PASS';
    ELSE
      v_fail := v_fail || ('T1 amount_paid=' || coalesce(v_amt::text, 'NULL') || ' verified_at=now? ' || coalesce((v_at = now())::text, 'NULL'));
    END IF;

    -- T2
    UPDATE public.events SET price = 999999 WHERE id = c_ev_paid;
    SELECT r.amount_paid INTO v_amt FROM public.event_registrations r WHERE r.id = c_rg_paid;
    IF v_amt = 150000 THEN
      v_res := v_res || text 'T2 PASS';
    ELSE
      v_fail := v_fail || ('T2 amount_paid ikut berubah: ' || coalesce(v_amt::text, 'NULL'));
    END IF;

    -- T3
    BEGIN
      DELETE FROM public.events WHERE id = c_ev_paid;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      v_fail := v_fail || ('T3 hapus event berbayar TIDAK ditolak (' || v_n || ' baris)');
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM = 'EVENT_HAS_PAID_REGISTRATIONS' THEN
        v_res := v_res || text 'T3 PASS';
      ELSE
        v_fail := v_fail || ('T3 ditolak, tapi bukan oleh guard: ' || SQLERRM);
      END IF;
    END;

    -- T4
    UPDATE public.event_registrations SET status = 'verified' WHERE id = c_rg_free AND status = 'pending';
    SELECT r.amount_paid INTO v_amt FROM public.event_registrations r WHERE r.id = c_rg_free;
    DELETE FROM public.events WHERE id = c_ev_free;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_amt = 0 AND v_n = 1
       AND NOT EXISTS (SELECT 1 FROM public.event_registrations r WHERE r.id = c_rg_free) THEN
      v_res := v_res || text 'T4 PASS';
    ELSE
      v_fail := v_fail || ('T4 amount_paid=' || coalesce(v_amt::text, 'NULL') || ' event_terhapus=' || v_n);
    END IF;

    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'SELFTEST_ROLLBACK';
  EXCEPTION
    WHEN raise_exception THEN
      IF SQLERRM <> 'SELFTEST_ROLLBACK' THEN RAISE; END IF;
    WHEN OTHERS THEN
      RAISE EXCEPTION 'SELF-TEST ERROR (fixture), transaksi dibatalkan: % %', SQLSTATE, SQLERRM;
  END;
  -- Sampai di sini: event & pendaftar uji sudah dibatalkan.

  IF cardinality(v_fail) > 0 THEN
    RAISE EXCEPTION 'SELF-TEST GAGAL, transaksi dibatalkan. %', array_to_string(v_fail, ' | ');
  END IF;
  PERFORM set_config('migr.evsnap_selftest', array_to_string(v_res, ' | '), false);
END $$;

-- PostgREST memuat ulang cache skema saat COMMIT agar kolom amount_paid terbaca klien
NOTIFY pgrst, 'reload schema';

COMMIT;


-- =============================================================
-- STEP 8 — Verifikasi (read-only, setelah COMMIT)
--   Harapan:
--   * 'selftest' : T1 PASS | T2 PASS | T3 PASS | T4 PASS
--   * 'backfill' : jumlah baris verified yang diisi amount_paid (run ulang: 0)
--   * 'kolom'    : event_registrations.amount_paid numeric(12,2) NULL
--   * 'fungsi'   : snapshot_event_reg_amount secdef=false, guard_events_paid_delete
--                  secdef=true owner=postgres; keduanya config=search_path="",
--                  exec_anon=false exec_auth=false
--   * 'trigger'  : trg_event_registrations_updated_at, trg_event_registrations_zz_amount_snapshot
--                  (BEFORE INSERT OR UPDATE), trg_events_zz_guard_paid_delete (BEFORE DELETE), enabled=O
--   * 'grant'    : anon & authenticated tanpa TRUNCATE/REFERENCES/TRIGGER di kedua tabel
--   * 'data'     : verified berbayar/gratis, amount_null harus 0, total nominal
-- =============================================================
SELECT 'selftest' AS jenis, 'hasil' AS nama,
       coalesce(nullif(current_setting('migr.evsnap_selftest', true), ''), '(tidak ada)') AS detail,
       '' AS ekstra
UNION ALL
SELECT 'backfill', 'amount_paid diisi', coalesce(nullif(current_setting('migr.evsnap_backfill', true), ''), '(tidak ada)') || ' baris', ''
UNION ALL
SELECT 'kolom', 'event_registrations.amount_paid', format_type(a.atttypid, a.atttypmod),
       CASE WHEN a.attnotnull THEN 'NOT NULL' ELSE 'NULL' END
FROM pg_attribute a
WHERE a.attrelid = 'public.event_registrations'::regclass AND a.attname = 'amount_paid' AND NOT a.attisdropped
UNION ALL
SELECT 'fungsi', p.oid::regprocedure::text,
       'secdef=' || p.prosecdef::text || ' owner=' || pg_get_userbyid(p.proowner)::text,
       'config=' || coalesce(array_to_string(p.proconfig, ','), '-')
         || ' exec_anon=' || has_function_privilege('anon', p.oid, 'EXECUTE')::text
         || ' exec_auth=' || has_function_privilege('authenticated', p.oid, 'EXECUTE')::text
FROM pg_proc p
WHERE p.oid IN (to_regprocedure('public.snapshot_event_reg_amount()'),
                to_regprocedure('public.guard_events_paid_delete()'))
UNION ALL
SELECT 'trigger', t.tgrelid::regclass::text || ' ' || t.tgname, pg_get_triggerdef(t.oid), 'enabled=' || t.tgenabled::text
FROM pg_trigger t
WHERE t.tgrelid IN ('public.events'::regclass, 'public.event_registrations'::regclass) AND NOT t.tgisinternal
UNION ALL
SELECT 'grant', t.tbl || ' ' || r.rolname,
       coalesce((SELECT string_agg(pr.priv, ',' ORDER BY pr.ord)
                   FROM unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'])
                        WITH ORDINALITY AS pr(priv, ord)
                  WHERE has_table_privilege(r.oid, t.tbl, pr.priv)), '-'),
       ''
FROM pg_roles r
CROSS JOIN unnest(ARRAY['public.events', 'public.event_registrations']) AS t(tbl)
WHERE r.rolname IN ('anon', 'authenticated', 'service_role')
UNION ALL
SELECT 'data', 'verified ' || CASE WHEN e.is_paid THEN 'berbayar' ELSE 'gratis' END,
       count(*)::text || ' baris, total amount_paid ' || coalesce(sum(r.amount_paid), 0)::text,
       'amount_null=' || count(*) FILTER (WHERE r.amount_paid IS NULL)
         || ' amount_0=' || count(*) FILTER (WHERE r.amount_paid = 0)
         || ' verified_at_null=' || count(*) FILTER (WHERE r.verified_at IS NULL)
FROM public.event_registrations r
JOIN public.events e ON e.id = r.event_id
WHERE r.status = 'verified'
GROUP BY e.is_paid
ORDER BY 1, 2;

-- =============================================================
-- Test: snapshot nominal event + kunci hapus event (migration-event-amount-snapshot.sql)
-- >>> ATUR FASE DI BARIS PERTAMA YANG DIJALANKAN (di bawah header ini) <<<
--   'pre'  = SEBELUM migrasi. Membuktikan keadaan sekarang: kolom amount_paid
--            belum ada (skenario yang menulisnya = ERROR_LAIN(42703)), event
--            berbayar dengan pendaftar verified BISA dihapus (CASCADE), admin
--            bisa memindahkan verified_at. Alur sah (verifikasi, tolak,
--            register_event, hapus event tanpa pembayaran) jalan.
--   'post' = SETELAH migrasi. Verifikasi membekukan amount_paid = harga event
--            dan verified_at = jam server; perubahan harga tidak mengubah
--            amount_paid; role API (termasuk admin/owner) tidak bisa menulis
--            amount_paid / memindahkan verified_at; hapus event dengan
--            pembayaran terverifikasi DITOLAK untuk semua role; alur sah tetap jalan.
--   Kedua fase harus berakhir FAIL=0.
-- PRE-CHECK DATA: baris INFO D01-D04 (read-only, tanpa PII) merangkum pendaftar
--   verified per jenis event, yang tanpa verified_at, dan event berbayar
--   dengan harga NULL/<=0. Catat hasil fase 'pre' sebelum migrasi.
-- CARA KERJA: set fase -> BEGIN; pilih akun + fungsi bantu di pg_temp ->
--   per skenario: event & pendaftar uji di-reset sebagai postgres, role/JWT
--   diganti (seperti request PostgREST), statement dijalankan, hasil + isi
--   baris dicek -> cek katalog -> ERROR ringkasan -> ROLLBACK;
--   * Data uji: event id 00000000-0000-4000-8000-0000000ea001..ea003 (judul
--     [TEST], tanggal WIB hari ini + 7), pendaftar ...eb001/eb002 (nama
--     "Peserta Uji ..."). Tidak ada baris nyata yang diubah.
--   * Blok terakhir SENGAJA melempar ERROR "HASIL UJI ..." berisi daftar
--     PASS/FAIL/SKIP/INFO. Itu memastikan SEMUA data uji di-rollback.
--   * [R5] JALANKAN FILE UTUH. JANGAN highlight sebagian: bila potongan
--     fixture dijalankan tanpa BEGIN di atasnya, baris uji TER-COMMIT ke
--     produksi. Jangan hapus BEGIN, blok ERROR ringkasan, maupun ROLLBACK.
--   * Akun nyata (admin, owner, akun non-admin) dipakai hanya sebagai `sub`
--     JWT di dalam transaksi dan tidak dicetak. Bila akun tidak ada,
--     skenario terkait SKIP. service_role SKIP bila role ini tidak bisa SET ROLE.
--   * R01 memanggil public.register_event sungguhan (event gratis uji) sebagai
--     anon; SKIP bila fungsinya tidak ada.
--   * Jika setelahnya editor melapor "current transaction is aborted",
--     jalankan `ROLLBACK;` sendirian. Tidak ada yang ter-commit selama file
--     dijalankan utuh.
-- LABEL: BOLEH (>= 1 baris berubah) | 0_BARIS (0 baris, disaring RLS) |
--   DITOLAK_GUARD (42501 'EVENT_AMOUNT_GUARD:...' atau P0001
--   'EVENT_HAS_PAID_REGISTRATIONS') | DITOLAK_LAIN (42501 dari RLS/grant) |
--   ERROR_LAIN(<SQLSTATE>; 42703 = kolom amount_paid belum ada)
--   Setiap DITOLAK_* / 0_BARIS juga dicek: event & pendaftar uji tidak berubah.
-- KODE: A admin, O owner, D hapus event, P postgres/service_role, R RPC,
--   X non-admin/anon, C katalog, D0x info data, P00 project ref.
-- Jalankan di Supabase: Dashboard → SQL Editor → New query
-- =============================================================

SELECT set_config('test.phase', 'pre', false);   -- <<< ganti 'pre' menjadi 'post' setelah migrasi
SELECT set_config('test.project_ref', 'grgkfcgvzawoyyztagbz', false);   -- <<< project ref, sama dengan migrasi

BEGIN;
SET LOCAL lock_timeout = '5s';


-- =============================================================
-- STEP 0 — Pilih akun (tanpa output; tidak ada uid yang dicetak)
-- =============================================================
DO $$
BEGIN
  PERFORM set_config('test.log', '', true);
  PERFORM set_config('test.snap', '', true);
  PERFORM set_config('test.admin_uid',
    coalesce((SELECT u.id::text FROM public.users u WHERE u.role = 'admin' ORDER BY u.id LIMIT 1), ''), true);
  PERFORM set_config('test.owner_uid',
    coalesce((SELECT u.id::text FROM public.users u WHERE u.role = 'owner' ORDER BY u.id LIMIT 1), ''), true);
  PERFORM set_config('test.user_uid',
    coalesce((SELECT u.id::text FROM public.users u
               WHERE u.role IS NOT NULL AND u.role NOT IN ('admin', 'owner')
               ORDER BY (u.role = 'user') DESC, u.id LIMIT 1), ''), true);
  PERFORM set_config('test.verifier_uid',
    coalesce((SELECT u.id::text FROM public.users u WHERE u.role IN ('admin', 'owner') ORDER BY u.id LIMIT 1), ''), true);
END $$;


-- =============================================================
-- STEP 1 — Fungsi bantu di pg_temp (ikut di-rollback, hilang saat sesi selesai)
-- =============================================================
CREATE FUNCTION pg_temp.ev_add(p_status text, p_line text)
 RETURNS void
 LANGUAGE sql
AS $f$
  SELECT set_config('test.log', coalesce(current_setting('test.log', true), '')
                                || E'\n' || p_status || ' ' || p_line, true);
$f$;

-- PASS bila p_got sama dengan p_exp (NULL = NULL dianggap sama)
CREATE FUNCTION pg_temp.ev_expect(p_id text, p_label text, p_exp text, p_got text)
 RETURNS void
 LANGUAGE sql
AS $f$
  SELECT pg_temp.ev_add(CASE WHEN p_got IS NOT DISTINCT FROM p_exp THEN 'PASS' ELSE 'FAIL' END,
                        p_id || ' ' || p_label || ' [fase ' || coalesce(current_setting('test.phase', true), '?')
                        || ': harap ' || coalesce(p_exp, 'NULL') || ', dapat ' || coalesce(p_got, 'NULL') || ']');
$f$;

-- id fixture: event n = ...ea00n, pendaftar n = ...eb00n
CREATE FUNCTION pg_temp.eid(p int) RETURNS uuid LANGUAGE sql IMMUTABLE
AS $f$ SELECT ('00000000-0000-4000-8000-0000000ea00' || p)::uuid $f$;
CREATE FUNCTION pg_temp.rid(p int) RETURNS uuid LANGUAGE sql IMMUTABLE
AS $f$ SELECT ('00000000-0000-4000-8000-0000000eb00' || p)::uuid $f$;

-- Isi pendaftar uji sebagai jsonb (aman di fase pre: kunci amount_paid tidak ada = NULL)
CREATE FUNCTION pg_temp.reg(p int) RETURNS jsonb LANGUAGE sql
AS $f$ SELECT to_jsonb(r) FROM public.event_registrations r WHERE r.id = pg_temp.rid(p) $f$;
CREATE FUNCTION pg_temp.amt(p int) RETURNS numeric LANGUAGE sql
AS $f$ SELECT (pg_temp.reg(p) ->> 'amount_paid')::numeric $f$;
CREATE FUNCTION pg_temp.vat(p int) RETURNS timestamptz LANGUAGE sql
AS $f$ SELECT (pg_temp.reg(p) ->> 'verified_at')::timestamptz $f$;
CREATE FUNCTION pg_temp.st(p int) RETURNS text LANGUAGE sql
AS $f$ SELECT pg_temp.reg(p) ->> 'status' $f$;
CREATE FUNCTION pg_temp.has_reg(p int) RETURNS boolean LANGUAGE sql
AS $f$ SELECT EXISTS (SELECT 1 FROM public.event_registrations r WHERE r.id = pg_temp.rid(p)) $f$;
CREATE FUNCTION pg_temp.has_ev(p int) RETURNS boolean LANGUAGE sql
AS $f$ SELECT EXISTS (SELECT 1 FROM public.events e WHERE e.id = pg_temp.eid(p)) $f$;

-- Sidik seluruh event uji + semua pendaftar pada event uji
CREATE FUNCTION pg_temp.fx_print() RETURNS text LANGUAGE sql
AS $f$
  SELECT md5(coalesce((SELECT string_agg(to_jsonb(e)::text, ',' ORDER BY e.id)
                         FROM public.events e
                        WHERE e.id IN (pg_temp.eid(1), pg_temp.eid(2), pg_temp.eid(3))), '')
             || '|' ||
             coalesce((SELECT string_agg(to_jsonb(r)::text, ',' ORDER BY r.id)
                         FROM public.event_registrations r
                        WHERE r.event_id IN (pg_temp.eid(1), pg_temp.eid(2), pg_temp.eid(3))), ''))
$f$;

-- Satu skenario: reset data uji (postgres) -> ganti role/JWT -> jalankan -> label
--   p_ev: 1 = berbayar 150000, 2 = gratis, 3 = berbayar harga NULL
--   p_state: none | pending | verified | rejected (pendaftar uji ...eb001)
CREATE FUNCTION pg_temp.ev_case(p_who text, p_ev int, p_state text, p_kind text, p_sql text)
 RETURNS text
 LANGUAGE plpgsql
AS $f$
DECLARE
  v_ver uuid := nullif(current_setting('test.verifier_uid', true), '')::uuid;
  v_day date := (now() AT TIME ZONE 'Asia/Jakarta')::date + 7;
  v_sub text;
  n bigint;
  v text;
BEGIN
  -- 1. Reset sebagai postgres. Pendaftar dihapus dulu (guard hapus event).
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claims', '', true);
  DELETE FROM public.event_registrations
   WHERE event_id IN (pg_temp.eid(1), pg_temp.eid(2), pg_temp.eid(3))
      OR id IN (pg_temp.rid(1), pg_temp.rid(2));
  DELETE FROM public.events WHERE id IN (pg_temp.eid(1), pg_temp.eid(2), pg_temp.eid(3));
  INSERT INTO public.events (id, title, is_published, is_paid, price, event_date)
  VALUES (pg_temp.eid(1), '[TEST] event berbayar',           true, true,  150000, v_day),
         (pg_temp.eid(2), '[TEST] event gratis',             true, false, 0,      v_day),
         (pg_temp.eid(3), '[TEST] event berbayar tanpa harga', true, true, NULL,   v_day);
  IF p_state <> 'none' THEN
    INSERT INTO public.event_registrations (id, event_id, full_name, phone, status)
    VALUES (pg_temp.rid(1), pg_temp.eid(p_ev), 'Peserta Uji Satu', '081399990001', 'pending');
    IF p_state IN ('verified', 'rejected') THEN
      UPDATE public.event_registrations
         SET status = p_state, verified_by = v_ver
       WHERE id = pg_temp.rid(1);
      -- verified_at tetap (postgres boleh mengoreksi): deteksi perubahan oleh skenario
      UPDATE public.event_registrations
         SET verified_at = TIMESTAMPTZ '2001-01-02 00:00:00+00'
       WHERE id = pg_temp.rid(1);
    END IF;
  END IF;
  PERFORM set_config('test.snap', pg_temp.fx_print(), true);

  -- 2. Ganti role + JWT
  IF p_who = 'postgres' THEN
    NULL;
  ELSIF p_who = 'service_role' THEN
    IF NOT pg_has_role('service_role', 'MEMBER') THEN
      RETURN 'SKIP';
    END IF;
    PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
    EXECUTE 'SET LOCAL ROLE service_role';
  ELSIF p_who = 'anon' THEN
    PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
    EXECUTE 'SET LOCAL ROLE anon';
  ELSE  -- admin | owner | user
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
    v := CASE WHEN (SQLSTATE = '42501' AND SQLERRM LIKE 'EVENT_AMOUNT_GUARD:%')
                OR (SQLSTATE = 'P0001' AND SQLERRM = 'EVENT_HAS_PAID_REGISTRATIONS') THEN 'DITOLAK_GUARD'
              WHEN SQLSTATE = '42501' THEN 'DITOLAK_LAIN'
              ELSE 'ERROR_LAIN(' || SQLSTATE || ')' END;
  END;
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN v;
END $f$;


-- =============================================================
-- STEP 2 — Skenario. Placeholder format(): %1$L pendaftar uji (...eb001),
--   %2$L event skenario, %3$L id pendaftar baru (...eb002).
--   chk_* = ekspresi boolean tambahan (dijalankan sebagai postgres setelah
--   skenario) bila label sesuai harapan. Fixture verified/rejected:
--   verified_at = 2001-01-02 00:00 UTC; di fase post amount_paid fixture =
--   harga event (dibekukan saat fixture dibuat).
-- =============================================================
DO $$
DECLARE
  v_phase text := coalesce(current_setting('test.phase', true), '');
  v_rpc   boolean := to_regprocedure('public.register_event(uuid,text,text,text,text,text)') IS NOT NULL;
  -- verifikasi / tolak persis AdminEventRegistrations.jsx:137-146 (verified_at dari browser)
  k_verify constant text := $q$UPDATE public.event_registrations SET status = 'verified', verified_by = auth.uid(), verified_at = '2001-02-03T04:05:06Z' WHERE id = %1$L AND status = 'pending'$q$;
  k_reject constant text := $q$UPDATE public.event_registrations SET status = 'rejected', verified_by = auth.uid(), verified_at = '2001-02-03T04:05:06Z' WHERE id = %1$L AND status = 'pending'$q$;
  k_del_ev constant text := $q$DELETE FROM public.events WHERE id = %2$L$q$;
  k_snap   constant text := 'pg_temp.amt(1) = 150000 AND pg_temp.vat(1) = now() AND pg_temp.st(1) = ''verified''';
  k_gone   constant text := 'NOT pg_temp.has_ev(1) AND NOT pg_temp.has_reg(1)';
  k_kept   constant text := 'pg_temp.has_ev(1) AND pg_temp.has_reg(1) AND pg_temp.amt(1) = 150000';
  r record;
  v text;
  v_exp text;
  v_chk text;
  v_ok boolean;
  v_note text;
BEGIN
  IF v_phase NOT IN ('pre', 'post') THEN
    PERFORM pg_temp.ev_add('FAIL', 'test.phase harus ''pre'' atau ''post'' [dapat ' || v_phase || ']');
    RETURN;
  END IF;

  FOR r IN
    SELECT * FROM (VALUES
      -- ---------- admin: alur klien (harus BOLEH di kedua fase) ----------
      ('A01', 'admin', 1, 'pending', 'exec', 'admin: verifikasi persis AdminEventRegistrations.jsx:137-146, event berbayar',
       k_verify, 'BOLEH', 'BOLEH',
       'pg_temp.st(1) = ''verified'' AND pg_temp.vat(1) = ''2001-02-03T04:05:06Z''::timestamptz',
       k_snap || ' AND (pg_temp.reg(1) ->> ''verified_by'') = current_setting(''test.admin_uid'')'),
      ('A02', 'admin', 1, 'pending', 'exec', 'admin: tolak persis AdminEventRegistrations.jsx (amount_paid tetap NULL, verified_at dari klien)',
       k_reject, 'BOLEH', 'BOLEH',
       'pg_temp.st(1) = ''rejected''',
       'pg_temp.st(1) = ''rejected'' AND pg_temp.amt(1) IS NULL AND pg_temp.vat(1) = ''2001-02-03T04:05:06Z''::timestamptz'),
      ('A03', 'admin', 2, 'pending', 'exec', 'admin: verifikasi event gratis -> amount_paid 0',
       k_verify, 'BOLEH', 'BOLEH', NULL::text,
       'pg_temp.amt(1) = 0 AND pg_temp.vat(1) = now()'),
      ('A04', 'admin', 3, 'pending', 'exec', 'admin: verifikasi event berbayar harga NULL -> amount_paid 0',
       k_verify, 'BOLEH', 'BOLEH', NULL,
       'pg_temp.amt(1) = 0 AND pg_temp.vat(1) = now()'),
      ('A09', 'admin', 1, 'verified', 'exec', 'admin: ubah notes pendaftar verified (amount_paid & verified_at tetap)',
       $q$UPDATE public.event_registrations SET notes = 'catatan admin' WHERE id = %1$L$q$, 'BOLEH', 'BOLEH', NULL,
       'pg_temp.amt(1) = 150000 AND pg_temp.vat(1) = ''2001-01-02 00:00:00+00''::timestamptz'),
      ('A10', 'admin', 1, 'verified', 'exec', 'admin: ubah harga event setelah verifikasi -> amount_paid TIDAK ikut berubah',
       $q$UPDATE public.events SET price = 999999 WHERE id = %2$L$q$, 'BOLEH', 'BOLEH', NULL,
       'pg_temp.amt(1) = 150000'),
      ('A11', 'admin', 1, 'verified', 'exec', 'admin: verified -> rejected (console; tidak lagi dihitung, amount_paid disimpan)',
       $q$UPDATE public.event_registrations SET status = 'rejected' WHERE id = %1$L$q$, 'BOLEH', 'BOLEH', NULL,
       'pg_temp.st(1) = ''rejected'' AND pg_temp.amt(1) = 150000'),
      ('A12', 'admin', 1, 'rejected', 'exec', 'admin: rejected -> verified (verifikasi ulang = snapshot baru)',
       $q$UPDATE public.event_registrations SET status = 'verified' WHERE id = %1$L$q$, 'BOLEH', 'BOLEH', NULL,
       k_snap),
      ('A13', 'admin', 1, 'none', 'exec', 'admin: INSERT pendaftar langsung verified tanpa amount_paid (catat manual)',
       $q$INSERT INTO public.event_registrations (id, event_id, full_name, phone, status) VALUES (%3$L, %2$L, 'Peserta Uji Manual', '081399990002', 'verified')$q$,
       'BOLEH', 'BOLEH', 'pg_temp.has_reg(2)',
       'pg_temp.amt(2) = 150000 AND pg_temp.vat(2) = now()'),

      -- ---------- admin/owner: serangan (pre = kolom belum ada / celah terbuka, post = ditolak guard) ----------
      ('A05', 'admin', 1, 'pending', 'exec', 'admin: verifikasi + amount_paid 1 sekaligus',
       $q$UPDATE public.event_registrations SET status = 'verified', amount_paid = 1 WHERE id = %1$L$q$,
       'ERROR_LAIN\(42703\)', 'DITOLAK_GUARD', NULL, NULL),
      ('A06', 'admin', 1, 'verified', 'exec', 'admin: ubah amount_paid pendaftar verified',
       $q$UPDATE public.event_registrations SET amount_paid = 1 WHERE id = %1$L$q$,
       'ERROR_LAIN\(42703\)', 'DITOLAK_GUARD', NULL, NULL),
      ('A07', 'admin', 1, 'verified', 'exec', 'admin: kosongkan amount_paid pendaftar verified',
       $q$UPDATE public.event_registrations SET amount_paid = NULL WHERE id = %1$L$q$,
       'ERROR_LAIN\(42703\)', 'DITOLAK_GUARD', NULL, NULL),
      ('A08', 'admin', 1, 'verified', 'exec', 'admin: pindahkan verified_at pendaftar verified ke bulan lain',
       $q$UPDATE public.event_registrations SET verified_at = '2000-01-15T03:00:00Z' WHERE id = %1$L$q$,
       'BOLEH', 'DITOLAK_GUARD', 'pg_temp.vat(1) = ''2000-01-15T03:00:00Z''::timestamptz', NULL),
      ('A14', 'admin', 1, 'none', 'exec', 'admin: INSERT pendaftar verified dengan amount_paid 1',
       $q$INSERT INTO public.event_registrations (id, event_id, full_name, phone, status, amount_paid) VALUES (%3$L, %2$L, 'Peserta Uji Manual', '081399990002', 'verified', 1)$q$,
       'ERROR_LAIN\(42703\)', 'DITOLAK_GUARD', 'NOT pg_temp.has_reg(2)', 'NOT pg_temp.has_reg(2)'),
      ('A15', 'admin', 1, 'none', 'exec', 'admin: INSERT pendaftar pending dengan amount_paid 5',
       $q$INSERT INTO public.event_registrations (id, event_id, full_name, phone, status, amount_paid) VALUES (%3$L, %2$L, 'Peserta Uji Manual', '081399990002', 'pending', 5)$q$,
       'ERROR_LAIN\(42703\)', 'DITOLAK_GUARD', 'NOT pg_temp.has_reg(2)', 'NOT pg_temp.has_reg(2)'),
      ('O01', 'owner', 1, 'pending', 'exec', 'owner: verifikasi persis AdminEventRegistrations.jsx (tab Registrations owner)',
       k_verify, 'BOLEH', 'BOLEH', 'pg_temp.st(1) = ''verified''', k_snap),
      ('O02', 'owner', 1, 'verified', 'exec', 'owner: ubah amount_paid pendaftar verified',
       $q$UPDATE public.event_registrations SET amount_paid = 1 WHERE id = %1$L$q$,
       'ERROR_LAIN\(42703\)', 'DITOLAK_GUARD', NULL, NULL),

      -- ---------- hapus event ----------
      ('D01', 'admin', 1, 'verified', 'exec', 'admin: hapus event berbayar yang punya pendaftar verified (persis AdminEvents.jsx deleteEvent)',
       k_del_ev, 'BOLEH', 'DITOLAK_GUARD', k_gone, k_kept),
      ('D02', 'admin', 1, 'pending', 'exec', 'admin: hapus event berbayar dengan pendaftar pending saja',
       k_del_ev, 'BOLEH', 'BOLEH', k_gone, k_gone),
      ('D03', 'admin', 1, 'rejected', 'exec', 'admin: hapus event berbayar dengan pendaftar rejected saja',
       k_del_ev, 'BOLEH', 'BOLEH', k_gone, k_gone),
      ('D04', 'admin', 2, 'verified', 'exec', 'admin: hapus event gratis dengan pendaftar verified (amount_paid 0)',
       $q$DELETE FROM public.events WHERE id = %2$L$q$, 'BOLEH', 'BOLEH',
       'NOT pg_temp.has_ev(2) AND NOT pg_temp.has_reg(1)', 'NOT pg_temp.has_ev(2) AND NOT pg_temp.has_reg(1)'),
      ('D05', 'admin', 3, 'verified', 'exec', 'admin: hapus event berbayar harga NULL dengan pendaftar verified (amount_paid 0)',
       $q$DELETE FROM public.events WHERE id = %2$L$q$, 'BOLEH', 'BOLEH',
       'NOT pg_temp.has_ev(3) AND NOT pg_temp.has_reg(1)', 'NOT pg_temp.has_ev(3) AND NOT pg_temp.has_reg(1)'),
      ('D06', 'admin', 1, 'none', 'exec', 'admin: hapus event berbayar tanpa pendaftar',
       k_del_ev, 'BOLEH', 'BOLEH', 'NOT pg_temp.has_ev(1)', 'NOT pg_temp.has_ev(1)'),
      ('D07', 'owner', 1, 'verified', 'exec', 'owner: hapus event berbayar yang punya pendaftar verified',
       k_del_ev, 'BOLEH', 'DITOLAK_GUARD', k_gone, k_kept),
      ('D08', 'postgres', 1, 'verified', 'exec', 'postgres (SQL Editor): hapus event berbayar yang punya pendaftar verified',
       k_del_ev, 'BOLEH', 'DITOLAK_GUARD', k_gone, k_kept),
      ('D09', 'service_role', 1, 'verified', 'exec', 'service_role: hapus event berbayar yang punya pendaftar verified',
       k_del_ev, 'BOLEH', 'DITOLAK_GUARD', k_gone, k_kept),

      -- ---------- jalur server (BOLEH di kedua fase) ----------
      ('P01', 'postgres', 1, 'pending', 'exec', 'postgres: verifikasi (status saja) -> snapshot',
       $q$UPDATE public.event_registrations SET status = 'verified' WHERE id = %1$L$q$, 'BOLEH', 'BOLEH',
       'pg_temp.st(1) = ''verified''', k_snap),
      ('P02', 'postgres', 1, 'verified', 'exec', 'postgres: koreksi manual amount_paid pendaftar verified',
       $q$UPDATE public.event_registrations SET amount_paid = 125000 WHERE id = %1$L$q$,
       'ERROR_LAIN\(42703\)', 'BOLEH', NULL, 'pg_temp.amt(1) = 125000'),
      ('P03', 'postgres', 1, 'verified', 'exec', 'postgres: koreksi manual verified_at pendaftar verified',
       $q$UPDATE public.event_registrations SET verified_at = '2000-01-15T03:00:00Z' WHERE id = %1$L$q$,
       'BOLEH', 'BOLEH', 'pg_temp.vat(1) = ''2000-01-15T03:00:00Z''::timestamptz',
       'pg_temp.vat(1) = ''2000-01-15T03:00:00Z''::timestamptz AND pg_temp.amt(1) = 150000'),
      ('P04', 'service_role', 1, 'pending', 'exec', 'service_role: verifikasi -> snapshot',
       $q$UPDATE public.event_registrations SET status = 'verified' WHERE id = %1$L$q$, 'BOLEH', 'BOLEH',
       'pg_temp.st(1) = ''verified''', k_snap),
      ('R01', 'anon', 2, 'none', 'call', 'anon: register_event sungguhan (event gratis uji) -> pending, amount_paid NULL',
       $q$SELECT (public.register_event(%2$L::uuid, 'Peserta Uji RPC', '081399990003') IS NOT NULL)::int$q$,
       'BOLEH', 'BOLEH',
       '(SELECT count(*) FROM public.event_registrations r WHERE r.event_id = pg_temp.eid(2) AND r.status = ''pending'') = 1',
       '(SELECT count(*) FROM public.event_registrations r WHERE r.event_id = pg_temp.eid(2) AND r.status = ''pending'' AND to_jsonb(r) ->> ''amount_paid'' IS NULL AND r.verified_at IS NULL) = 1'),

      -- ---------- non-admin & anon (tidak bergantung pada migrasi) ----------
      ('X01', 'user', 1, 'pending', 'exec', 'akun non-admin: verifikasi pendaftar',
       k_verify, '0_BARIS', '0_BARIS', NULL, NULL),
      ('X02', 'user', 1, 'verified', 'exec', 'akun non-admin: hapus event berbayar',
       k_del_ev, '0_BARIS', '0_BARIS', NULL, NULL),
      ('X03', 'anon', 1, 'pending', 'exec', 'anon: verifikasi pendaftar',
       k_verify, '0_BARIS|DITOLAK_LAIN', '0_BARIS|DITOLAK_LAIN', NULL, NULL),
      ('X04', 'user', 1, 'none', 'exec', 'akun non-admin: INSERT pendaftar verified',
       $q$INSERT INTO public.event_registrations (id, event_id, full_name, phone, status) VALUES (%3$L, %2$L, 'Peserta Uji Manual', '081399990002', 'verified')$q$,
       'DITOLAK_LAIN', 'DITOLAK_LAIN|DITOLAK_GUARD', 'NOT pg_temp.has_reg(2)', 'NOT pg_temp.has_reg(2)')
    ) AS t(id, who, ev, state, kind, label, sql, exp_pre, exp_post, chk_pre, chk_post)
    ORDER BY id
  LOOP
    v_exp  := CASE WHEN v_phase = 'post' THEN r.exp_post ELSE r.exp_pre END;
    v_note := '';

    IF r.id = 'R01' AND NOT v_rpc THEN
      PERFORM pg_temp.ev_add('SKIP', r.id || ' ' || r.label || ' (public.register_event tidak ada)');
      CONTINUE;
    END IF;

    v := pg_temp.ev_case(r.who, r.ev, r.state, r.kind,
                         format(r.sql, pg_temp.rid(1), pg_temp.eid(r.ev), pg_temp.rid(2)));
    IF v = 'SKIP' THEN
      PERFORM pg_temp.ev_add('SKIP', r.id || ' ' || r.label || ' (akun/role ' || r.who || ' tidak tersedia)');
      CONTINUE;
    END IF;

    v_ok := v ~ ('^(' || v_exp || ')$');
    v_chk := CASE WHEN v_phase = 'post' THEN r.chk_post ELSE r.chk_pre END;
    IF v_ok AND v_chk IS NOT NULL THEN
      EXECUTE 'SELECT coalesce((' || v_chk || '), false)' INTO v_ok;
      IF NOT v_ok THEN v_note := ' <- ISI BARIS SALAH'; END IF;
    END IF;
    IF v_ok AND (v LIKE 'DITOLAK%' OR v = '0_BARIS' OR v LIKE 'ERROR_LAIN%') THEN
      v_ok := pg_temp.fx_print() = current_setting('test.snap', true);
      IF NOT v_ok THEN v_note := ' <- DATA BERUBAH WALAU DITOLAK'; END IF;
    END IF;

    PERFORM pg_temp.ev_add(CASE WHEN v_ok THEN 'PASS' ELSE 'FAIL' END,
                           r.id || ' ' || r.label || ' [fase ' || v_phase || ': harap '
                           || replace(v_exp, '\', '') || ', dapat ' || v || ']' || v_note);
  END LOOP;
END $$;


-- =============================================================
-- STEP 3 — Katalog + data (sebagai postgres)
--   P00 project ref   C01 kolom   C02/C03 fungsi + trigger snapshot
--   C04/C05 fungsi + trigger penjaga hapus   C06 grant TRUNCATE/TRIGGER/REFERENCES
--   C07 baris verified tanpa amount_paid (post)   C08/C09 info policy & FK
--   D01-D04 info data (read-only, tanpa PII)
-- =============================================================
RESET ROLE;

DO $$
DECLARE
  v_phase text := coalesce(current_setting('test.phase', true), '');
  v_post  boolean := v_phase = 'post';
  v_guard oid := to_regprocedure('public.guard_invoices_non_admin()');
  v_snap  oid := to_regprocedure('public.snapshot_event_reg_amount()');
  v_grd   oid := to_regprocedure('public.guard_events_paid_delete()');
  v_ref   text := coalesce(current_setting('test.project_ref', true), '');
  v_has_amt boolean;
  v_list  text;
  v_got   text;
BEGIN
  IF v_phase NOT IN ('pre', 'post') THEN
    RETURN;   -- sudah dicatat FAIL di STEP 2
  END IF;

  -- P00
  IF v_ref !~ '^[a-z0-9]{20}$' THEN
    PERFORM pg_temp.ev_add('FAIL', 'P00 test.project_ref belum diisi / format salah');
  ELSIF v_guard IS NULL THEN
    PERFORM pg_temp.ev_add('SKIP', 'P00 project ref (guard_invoices_non_admin tidak ada, tidak bisa dicocokkan)');
  ELSE
    PERFORM pg_temp.ev_expect('P00', 'test.project_ref sama dengan c_ref di guard invoice yang live', 'true',
      coalesce((SELECT p.prosrc ~ ('c_ref[[:space:]]+constant[[:space:]]+text[[:space:]]*:=[[:space:]]*'''
                                   || v_ref || '''' || '[[:space:]]*;')
                  FROM pg_proc p WHERE p.oid = v_guard), false)::text);
  END IF;

  -- C01
  SELECT format_type(a.atttypid, a.atttypmod) || CASE WHEN a.attnotnull THEN ' NOT NULL' ELSE ' NULL' END
         || ' check=' || EXISTS (SELECT 1 FROM pg_constraint c
                                  WHERE c.conrelid = 'public.event_registrations'::regclass
                                    AND c.conname = 'event_registrations_amount_paid_check')::text
    INTO v_got
    FROM pg_attribute a
   WHERE a.attrelid = 'public.event_registrations'::regclass AND a.attname = 'amount_paid' AND NOT a.attisdropped;
  v_has_amt := v_got IS NOT NULL;
  PERFORM pg_temp.ev_expect('C01', 'kolom event_registrations.amount_paid',
    CASE WHEN v_post THEN 'numeric(12,2) NULL check=true' ELSE 'tidak ada' END, coalesce(v_got, 'tidak ada'));

  -- C02
  SELECT 'secdef=' || p.prosecdef::text || ' config=' || coalesce(array_to_string(p.proconfig, ','), '-')
         || ' exec=' || has_function_privilege('public', p.oid, 'EXECUTE')::text
         || '/' || has_function_privilege('anon', p.oid, 'EXECUTE')::text
         || '/' || has_function_privilege('authenticated', p.oid, 'EXECUTE')::text
    INTO v_got FROM pg_proc p WHERE p.oid = v_snap;
  PERFORM pg_temp.ev_expect('C02', 'fungsi snapshot_event_reg_amount (exec = PUBLIC/anon/authenticated)',
    CASE WHEN v_post THEN 'secdef=false config=search_path="" exec=false/false/false' ELSE 'tidak ada' END,
    coalesce(v_got, 'tidak ada'));

  -- C03 (tgtype 23 = ROW|BEFORE|INSERT|UPDATE)
  SELECT 'tgtype=' || t.tgtype || ' enabled=' || t.tgenabled::text || ' terakhir='
         || ((SELECT max(t2.tgname::text COLLATE "C") FROM pg_trigger t2
               WHERE t2.tgrelid = t.tgrelid AND NOT t2.tgisinternal AND t2.tgenabled <> 'D'
                 AND (t2.tgtype & 3) = 3 AND (t2.tgtype & 20) <> 0) = t.tgname::text)::text
    INTO v_got
    FROM pg_trigger t
   WHERE t.tgrelid = 'public.event_registrations'::regclass
     AND t.tgname = 'trg_event_registrations_zz_amount_snapshot';
  PERFORM pg_temp.ev_expect('C03', 'trigger trg_event_registrations_zz_amount_snapshot (BEFORE INSERT/UPDATE terakhir)',
    CASE WHEN v_post THEN 'tgtype=23 enabled=O terakhir=true' ELSE 'tidak ada' END, coalesce(v_got, 'tidak ada'));

  -- C04
  SELECT 'secdef=' || p.prosecdef::text || ' config=' || coalesce(array_to_string(p.proconfig, ','), '-')
         || ' exec=' || has_function_privilege('public', p.oid, 'EXECUTE')::text
         || '/' || has_function_privilege('anon', p.oid, 'EXECUTE')::text
         || '/' || has_function_privilege('authenticated', p.oid, 'EXECUTE')::text
         || ' baca_semua=' || (ro.rolbypassrls
                               OR (c.relowner = p.proowner AND NOT c.relforcerowsecurity))::text
    INTO v_got
    FROM pg_proc p
    JOIN pg_roles ro ON ro.oid = p.proowner
    CROSS JOIN pg_class c
   WHERE p.oid = v_grd AND c.oid = 'public.event_registrations'::regclass;
  PERFORM pg_temp.ev_expect('C04', 'fungsi guard_events_paid_delete (exec = PUBLIC/anon/authenticated)',
    CASE WHEN v_post THEN 'secdef=true config=search_path="" exec=false/false/false baca_semua=true' ELSE 'tidak ada' END,
    coalesce(v_got, 'tidak ada'));

  -- C05 (tgtype 11 = ROW|BEFORE|DELETE)
  SELECT 'tgtype=' || t.tgtype || ' enabled=' || t.tgenabled::text INTO v_got
    FROM pg_trigger t
   WHERE t.tgrelid = 'public.events'::regclass AND t.tgname = 'trg_events_zz_guard_paid_delete';
  PERFORM pg_temp.ev_expect('C05', 'trigger trg_events_zz_guard_paid_delete (BEFORE DELETE)',
    CASE WHEN v_post THEN 'tgtype=11 enabled=O' ELSE 'tidak ada' END, coalesce(v_got, 'tidak ada'));

  -- C06
  SELECT string_agg(g.tbl || ' ' || g.rol || ':' || g.priv, ', ' ORDER BY g.tbl, g.rol, g.priv) INTO v_list
    FROM (SELECT t.tbl, ro.rol, pr.priv
            FROM unnest(ARRAY['events', 'event_registrations']) AS t(tbl)
           CROSS JOIN unnest(ARRAY['anon', 'authenticated']) AS ro(rol)
           CROSS JOIN unnest(ARRAY['TRUNCATE', 'TRIGGER', 'REFERENCES']) AS pr(priv)
           WHERE has_table_privilege(ro.rol, 'public.' || t.tbl, pr.priv)) AS g;
  IF v_post THEN
    PERFORM pg_temp.ev_expect('C06', 'anon/authenticated tanpa TRUNCATE/TRIGGER/REFERENCES di events & event_registrations',
      '-', coalesce(v_list, '-'));
  ELSE
    PERFORM pg_temp.ev_add('INFO', 'C06 grant TRUNCATE/TRIGGER/REFERENCES sebelum migrasi: ' || coalesce(v_list, '(tidak ada)'));
  END IF;

  -- C07
  IF v_post THEN
    IF v_has_amt THEN
      EXECUTE $q$SELECT count(*)::text FROM public.event_registrations r
                  WHERE r.status = 'verified' AND r.amount_paid IS NULL$q$ INTO v_got;
    ELSE
      v_got := 'kolom tidak ada';
    END IF;
    PERFORM pg_temp.ev_expect('C07', 'baris verified tanpa amount_paid (backfill lengkap)', '0', v_got);
  END IF;

  -- C08 / C09 info
  SELECT string_agg(p.tablename || ' "' || p.policyname || '" ' || p.cmd || ' ' || p.roles::text, '; '
                    ORDER BY p.tablename, p.policyname COLLATE "C") INTO v_list
    FROM pg_policies p
   WHERE p.schemaname = 'public' AND p.tablename IN ('events', 'event_registrations');
  PERFORM pg_temp.ev_add('INFO', 'C08 policy (harus sama pre dan post): ' || coalesce(v_list, '-'));
  SELECT string_agg(c.conname || ' on_delete=' || c.confdeltype::text, ', ') INTO v_list
    FROM pg_constraint c
   WHERE c.conrelid = 'public.event_registrations'::regclass AND c.contype = 'f'
     AND c.confrelid = 'public.events'::regclass;
  PERFORM pg_temp.ev_add('INFO', 'C09 FK pendaftar -> event (c = CASCADE): ' || coalesce(v_list, '-'));

  -- D01-D04 info data (read-only, tanpa PII)
  SELECT 'berbayar=' || count(*) FILTER (WHERE e.is_paid)
         || ' gratis=' || count(*) FILTER (WHERE NOT e.is_paid)
    INTO v_got
    FROM public.event_registrations r JOIN public.events e ON e.id = r.event_id
   WHERE r.status = 'verified';
  PERFORM pg_temp.ev_add('INFO', 'D01 pendaftar verified: ' || v_got);

  SELECT 'berbayar=' || count(*) FILTER (WHERE e.is_paid)
         || ' gratis=' || count(*) FILTER (WHERE NOT e.is_paid)
    INTO v_got
    FROM public.event_registrations r JOIN public.events e ON e.id = r.event_id
   WHERE r.status = 'verified' AND r.verified_at IS NULL;
  PERFORM pg_temp.ev_add('INFO', 'D02 pendaftar verified TANPA verified_at (tidak masuk laporan bulan mana pun): ' || v_got);

  SELECT count(*) || ' pendaftar di ' || count(DISTINCT e.id) || ' event' INTO v_got
    FROM public.event_registrations r JOIN public.events e ON e.id = r.event_id
   WHERE r.status = 'verified' AND e.is_paid AND coalesce(e.price, 0) <= 0;
  PERFORM pg_temp.ev_add('INFO', 'D03 pendaftar verified di event berbayar dengan harga NULL/<=0 (amount_paid 0, tidak dihitung): ' || v_got);

  IF v_has_amt THEN
    EXECUTE $q$
      SELECT 'total amount_paid=' || coalesce(sum(r.amount_paid), 0)
             || ' amount_null=' || count(*) FILTER (WHERE r.amount_paid IS NULL)
             || ' beda_dari_harga_sekarang=' || count(*) FILTER (WHERE e.is_paid AND r.amount_paid IS DISTINCT FROM greatest(coalesce(e.price, 0), 0))
        FROM public.event_registrations r JOIN public.events e ON e.id = r.event_id
       WHERE r.status = 'verified'$q$ INTO v_got;
    PERFORM pg_temp.ev_add('INFO', 'D04 nominal pendaftar verified: ' || v_got);
  ELSE
    SELECT 'perkiraan backfill (harga sekarang)=' || coalesce(sum(CASE WHEN e.is_paid THEN greatest(coalesce(e.price, 0), 0) ELSE 0 END), 0)
      INTO v_got
      FROM public.event_registrations r JOIN public.events e ON e.id = r.event_id
     WHERE r.status = 'verified';
    PERFORM pg_temp.ev_add('INFO', 'D04 kolom amount_paid belum ada; ' || v_got);
  END IF;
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
    MESSAGE = format('HASIL UJI event amount snapshot fase=%s (sengaja ERROR agar semua data uji di-ROLLBACK): PASS=%s FAIL=%s SKIP=%s%s',
                     coalesce(current_setting('test.phase', true), '?'), v_pass, v_fail, v_skip, v_log);
END $$;

ROLLBACK;

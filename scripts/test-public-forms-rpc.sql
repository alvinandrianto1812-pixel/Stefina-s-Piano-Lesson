-- =============================================================
-- Test: RPC form publik — submit_registration & register_event
-- >>> ATUR FASE DI BARIS PERTAMA YANG DIJALANKAN (di bawah header ini) <<<
--   'pre'  = setelah migration-public-forms-rpc.sql + -storage.sql, SEBELUM revoke
--   'post' = setelah migration-public-forms-revoke.sql
--   Baris akses langsung (I01-I18) dinilai PASS/FAIL otomatis sesuai fase.
--   Sejak tahap 1, akun login non-admin sudah TIDAK bisa membaca pendaftar
--   event orang lain (I10, I18, V16), baik di fase pre maupun post.
--   Uji pertama di SUPABASE BRANCH (keputusan user). Di branch tanpa akun
--   user/student/admin, skenario S31/S37/I12/I13/I18/A1/A2 akan SKIP kecuali
--   scripts/branch-bootstrap-schema.sql bagian seed akun uji dijalankan.
-- TUJUAN: membuktikan validasi server, pengabaian field terlarang, kuota,
--         duplikat nomor, validasi bukti, recompute kolom generated oleh admin,
--         serta status akses langsung lama (terbuka sebelum revoke, tertutup sesudah).
-- CARA KERJA:
--   set fase -> BEGIN; fixture (postgres) -> skenario sebagai anon /
--   authenticated / admin -> RESET ROLE -> verifikasi isi baris -> ERROR
--   ringkasan -> ROLLBACK;
--   * Blok terakhir SENGAJA melempar ERROR "HASIL UJI ..." berisi daftar
--     PASS/FAIL/SKIP. Itu memastikan SEMUA data uji (event [TEST], pendaftar,
--     questionnaire, payments, baris storage.objects palsu) di-rollback.
--   * [R5] JALANKAN FILE UTUH. JANGAN highlight sebagian: bila potongan fixture
--     dijalankan tanpa BEGIN di atasnya, baris uji TER-COMMIT ke produksi.
--     Jangan hapus BEGIN, blok ERROR ringkasan, maupun ROLLBACK.
--   * Fixture memakai UUID tetap 00000000-0000-4000-8000-00000000e0xx/f7xx dan
--     baris storage.objects palsu (tanpa file sungguhan) di bucket proofs.
--   * Akun nyata dipakai hanya sebagai `sub` JWT di dalam transaksi (tidak
--     dicetak): satu role user/student, satu staf (admin/owner/teacher), satu
--     admin/owner. Jika tidak ada, skenario terkait SKIP.
--   * Tidak mencetak data pribadi; hanya label skenario dan kode error/SQLSTATE.
--   * Jika setelahnya editor melapor "current transaction is aborted", jalankan
--     `ROLLBACK;` sendirian. Tidak ada yang ter-commit dalam kondisi apa pun
--     selama file dijalankan utuh.
-- LABEL AKSES [R9]: BOLEH (berhasil) | DITOLAK (SQLSTATE 42501) |
--   TERBACA (SELECT > 0 baris) | 0_BARIS (SELECT 0 baris) | ERROR_LAIN(<SQLSTATE>)
-- Jalankan di Supabase: Dashboard → SQL Editor → New query
-- =============================================================

-- Default 'post': migration-public-forms-revoke.sql SUDAH live di produksi (akses
-- langsung anon/user sudah ditutup), jadi fase 'pre' (yang mengharapkan akses
-- langsung BOLEH) pasti FAIL di produksi. Ganti ke 'pre' hanya di branch/staging
-- sebelum revoke.
SELECT set_config('test.phase', 'post', false);   -- <<< 'pre' hanya untuk database SEBELUM revoke

BEGIN;

-- =============================================================
-- STEP 0 — Fixture (sebagai postgres, bypass RLS; ikut di-rollback)
-- =============================================================
SELECT set_config('test.log', '', true);
SELECT set_config('test.real_uid',
                  coalesce((SELECT u.id::text FROM public.users u WHERE u.role IN ('user', 'student') ORDER BY u.id LIMIT 1), ''),
                  true);
SELECT set_config('test.staff_uid',
                  coalesce((SELECT u.id::text FROM public.users u WHERE u.role IN ('admin', 'owner', 'teacher') ORDER BY u.id LIMIT 1), ''),
                  true);
SELECT set_config('test.admin_uid',
                  coalesce((SELECT u.id::text FROM public.users u WHERE u.role IN ('admin', 'owner') ORDER BY u.id LIMIT 1), ''),
                  true);

INSERT INTO public.events (id, title, is_published, is_paid, price, event_date, max_capacity) VALUES
  ('00000000-0000-4000-8000-00000000e001', '[TEST] buka gratis',          true,  false, 0,     (now() AT TIME ZONE 'Asia/Jakarta')::date + 7, NULL),
  ('00000000-0000-4000-8000-00000000e002', '[TEST] draft',                false, false, 0,     (now() AT TIME ZONE 'Asia/Jakarta')::date + 7, NULL),
  ('00000000-0000-4000-8000-00000000e003', '[TEST] lampau',               true,  false, 0,     (now() AT TIME ZONE 'Asia/Jakarta')::date - 1, NULL),
  ('00000000-0000-4000-8000-00000000e004', '[TEST] penuh kuota 1',        true,  false, 0,     (now() AT TIME ZONE 'Asia/Jakarta')::date + 7, 1),
  ('00000000-0000-4000-8000-00000000e005', '[TEST] berbayar',             true,  true,  50000, (now() AT TIME ZONE 'Asia/Jakarta')::date + 7, NULL),
  ('00000000-0000-4000-8000-00000000e006', '[TEST] tanpa tanggal',        true,  false, 0,     NULL,                                         NULL),
  ('00000000-0000-4000-8000-00000000e007', '[TEST] kuota 2 + rejected',   true,  false, 0,     (now() AT TIME ZONE 'Asia/Jakarta')::date + 7, 2),
  ('00000000-0000-4000-8000-00000000e008', '[TEST] hari ini',             true,  false, 0,     (now() AT TIME ZONE 'Asia/Jakarta')::date,     NULL),
  ('00000000-0000-4000-8000-00000000e009', '[TEST] berbayar lampau',      true,  true,  50000, (now() AT TIME ZONE 'Asia/Jakarta')::date - 1, NULL),
  ('00000000-0000-4000-8000-00000000e010', '[TEST] kuota 1 terisi verified', true, false, 0,   (now() AT TIME ZONE 'Asia/Jakarta')::date + 7, 1);

INSERT INTO public.event_registrations (id, event_id, full_name, phone, status) VALUES
  ('00000000-0000-4000-8000-00000000f701', '00000000-0000-4000-8000-00000000e007', 'Peserta Uji Ditolak',     '081300000001', 'rejected'),
  ('00000000-0000-4000-8000-00000000f702', '00000000-0000-4000-8000-00000000e007', 'Peserta Uji Ditolak Dua', '081300000002', 'rejected'),
  ('00000000-0000-4000-8000-00000000f703', '00000000-0000-4000-8000-00000000e004', 'Peserta Uji Penuh',       '081111111111', 'pending'),
  ('00000000-0000-4000-8000-00000000f704', '00000000-0000-4000-8000-00000000e010', 'Peserta Uji Verified',    '081222222222', 'verified');

-- Baris objek palsu untuk event berbayar e005 (metadata meniru storage API)
INSERT INTO storage.objects (bucket_id, name, metadata, created_at) VALUES
  ('proofs',         'event/00000000-0000-4000-8000-00000000e005/11111111-1111-4111-8111-111111111111.png',  '{"mimetype":"image/png","size":12345}',          now()),
  ('proofs',         'event/00000000-0000-4000-8000-00000000e005/22222222-2222-4222-8222-222222222222.png',  '{"mimetype":"image/png","size":12345}',          now() - interval '2 hours'),
  ('proofs',         'event/00000000-0000-4000-8000-00000000e005/33333333-3333-4333-8333-333333333333.png',  '{"mimetype":"image/gif","size":12345}',          now()),
  ('proofs',         'event/00000000-0000-4000-8000-00000000e005/44444444-4444-4444-8444-444444444444.pdf',  '{"mimetype":"application/pdf","size":9999999}', now()),
  ('payment-proofs', 'event/00000000-0000-4000-8000-00000000e005/55555555-5555-4555-8555-555555555555.png',  '{"mimetype":"image/png","size":12345}',          now()),
  ('proofs',         'event/00000000-0000-4000-8000-00000000e005/99999999-9999-4999-8999-999999999999.jpg',  '{"mimetype":"image/jpeg","size":2048}',          now()),
  ('proofs',         'event/00000000-0000-4000-8000-00000000e005/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.webp', '{"mimetype":"image/webp","size":4096}',          now()),
  ('proofs',         'event/00000000-0000-4000-8000-00000000e005/cccccccc-cccc-4ccc-8ccc-cccccccccccc.pdf',  '{"mimetype":"application/pdf","size":8192}',    now()),
  ('proofs',         'event/00000000-0000-4000-8000-00000000e005/dddddddd-dddd-4ddd-8ddd-dddddddddddd.png',  '{"mimetype":"image/png","size":0}',             now()),
  ('proofs',         'event/00000000-0000-4000-8000-00000000e005/eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee.png',  '{"mimetype":"image/png"}',                      now());


-- =============================================================
-- STEP 1 — submit_registration sebagai anon
-- =============================================================
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub', '', true);
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);

DO $$
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Jakarta')::date;
  base jsonb := jsonb_build_object(
    'student_full_name', 'Anak Uji',
    'student_gender',    'female',
    'student_dob',       '2015-05-20',
    'student_phone',     '0812-3456-7890',
    'instrument',        'Piano',
    'preferred_day',     'monday',
    'preferred_time',    '13:00',
    'learned_before',    false,
    'took_exam_before',  false,
    'learned_duration',  '-',
    'exam_type',         '-',
    'exam_grade',        '-');
  exp_on jsonb := jsonb_build_object('learned_before', true, 'learned_duration', '> 3 years',
                                     'took_exam_before', true, 'exam_type', 'ABRSM', 'exam_grade', '5');
  r record;
  v_id uuid;
  v_got text;
  v_det text;
  v_log text := '';
BEGIN
  FOR r IN
    SELECT * FROM (VALUES
      (1,  'S01 valid minimal (anon)', base, 'OK'),
      (2,  'S02 valid lengkap: Sabtu 09:00, durasi 1-3 years (en dash), ujian ABRSM 5, ortu',
           base || jsonb_build_object(
             'preferred_day', 'saturday', 'preferred_time', '09:00',
             'learned_before', true, 'learned_duration', '1' || chr(8211) || '3 years',
             'took_exam_before', true, 'exam_type', 'ABRSM', 'exam_grade', '5',
             'student_email', 'Anak.Uji@Example.COM', 'student_address', 'Jakarta Selatan',
             'student_instagram', '@anak.uji', 'father_name', 'Bapak Uji', 'father_phone', '+62 812 1111 2222',
             'mother_name', 'Ibu Uji', 'mother_phone', '081211113333',
             'parents_email', 'ortu@example.com', 'parents_instagram', '@ortu.uji'), 'OK'),
      (3,  'S03 payload user_id/status/amount/teacher_type/extra/reviewed_*/id diabaikan',
           base || jsonb_build_object(
             'user_id', gen_random_uuid(), 'status', 'approved', 'amount', 1,
             'teacher_type', 'senior', 'extra', jsonb_build_object('hack', true),
             'reviewed_by', gen_random_uuid(), 'reviewed_at', '2020-01-01T00:00:00Z',
             'id', '00000000-0000-4000-8000-0000000000aa', 'student_age', '99'), 'OK'),
      (4,  'S04 DOB besok (masa depan)',  base || jsonb_build_object('student_dob', to_char(v_today + 1, 'YYYY-MM-DD')), 'INVALID_DOB'),
      (5,  'S05 DOB > 100 tahun',         base || jsonb_build_object('student_dob', to_char(v_today - interval '101 years', 'YYYY-MM-DD')), 'INVALID_DOB'),
      (6,  'S06 DOB "today" (bukan ISO)', base || '{"student_dob":"today"}', 'INVALID_DOB'),
      (7,  'S07 DOB 2015-02-30',          base || '{"student_dob":"2015-02-30"}', 'INVALID_DOB'),
      (8,  'S08 telepon 12345',           base || '{"student_phone":"12345"}', 'INVALID_PHONE'),
      (9,  'S09 telepon berisi huruf',    base || '{"student_phone":"0812abc4567"}', 'INVALID_PHONE'),
      (10, 'S10 instrument Violin',       base || '{"instrument":"Violin"}', 'INVALID_FIELD'),
      (11, 'S11 tanpa nama',              base - 'student_full_name', 'MISSING_FIELD'),
      (12, 'S12 nama berisi < >',         base || '{"student_full_name":"<b>Anak</b>"}', 'INVALID_NAME'),
      (13, 'S13 nama 1 huruf',            base || '{"student_full_name":"A"}', 'INVALID_NAME'),
      (14, 'S14 Senin 19:00',             base || '{"preferred_time":"19:00"}', 'INVALID_FIELD'),
      (15, 'S15 Sabtu 15:00',             base || '{"preferred_day":"saturday","preferred_time":"15:00"}', 'INVALID_FIELD'),
      (16, 'S16 durasi pakai hyphen biasa', base || exp_on || '{"learned_duration":"1-3 years"}', 'INVALID_FIELD'),
      (17, 'S17 email tidak valid',       base || '{"student_email":"foo@"}', 'INVALID_EMAIL'),
      (18, 'S18 gender lain',             base || '{"student_gender":"x"}', 'INVALID_FIELD'),
      (19, 'S19 payload array',           '[]'::jsonb, 'INVALID_FIELD'),
      (20, 'S20 nama bertipe angka',      base || '{"student_full_name":123}', 'INVALID_FIELD'),
      (21, 'S21 learned_before=false + exam ABRSM -> disimpan "-"',
           base || '{"exam_type":"ABRSM","exam_grade":"5","learned_duration":"> 3 years","took_exam_before":true}', 'OK'),
      (22, 'S22 learned_before string "yes"', base || '{"learned_before":"yes"}', 'INVALID_FIELD'),
      (23, 'S23 tanpa instrument',        base - 'instrument', 'MISSING_FIELD'),
      (24, 'S24 hari Minggu',             base || '{"preferred_day":"sunday"}', 'INVALID_FIELD'),
      (25, 'S25 exam_type tidak dikenal', base || exp_on || '{"exam_type":"XYZ"}', 'INVALID_FIELD'),
      (26, 'S26 learned yes tapi durasi "-"', base || exp_on || '{"learned_duration":"-"}', 'INVALID_FIELD'),
      (27, 'S27 telepon ayah salah',      base || '{"father_phone":"0812"}', 'INVALID_PHONE'),
      (28, 'S28 learned yes + exam yes valid (> 3 years, ABRSM 5)', base || exp_on, 'OK'),
      (29, 'S29 nilai "-" dari klien saat No diterima', base, 'OK'),
      (32, 'S32 telepon "+62 0812-3456-7890" diterima', base || '{"student_phone":"+62 0812-3456-7890"}', 'OK'),
      (33, 'S33 nama berisi zero-width space U+200B',
           base || jsonb_build_object('student_full_name', 'Anak' || chr(8203) || 'Uji'), 'INVALID_NAME'),
      (34, 'S34 alamat berisi RLO U+202E',
           base || jsonb_build_object('student_address', 'Jl. ' || chr(8238) || 'Uji'), 'INVALID_FIELD'),
      (35, 'S35 telepon "0062 812 3456 7890" diterima', base || '{"student_phone":"0062 812 3456 7890"}', 'OK'),
      (36, 'S36 email berisi BOM U+FEFF',
           base || jsonb_build_object('student_email', chr(65279) || 'a@example.com'), 'INVALID_EMAIL'),
      (38, 'S38 nama 101 karakter',       base || jsonb_build_object('student_full_name', 'A' || repeat('b', 100)), 'INVALID_NAME'),
      (39, 'S39 alamat 501 karakter',     base || jsonb_build_object('student_address', repeat('x', 501)), 'INVALID_FIELD'),
      (40, 'S40 instagram 101 karakter',  base || jsonb_build_object('student_instagram', '@' || repeat('a', 100)), 'INVALID_FIELD'),
      (41, 'S41 email 255 karakter',
           base || jsonb_build_object('student_email', repeat('a', 64) || '@' || repeat('b', 186) || '.com'), 'INVALID_EMAIL'),
      (42, 'S42 nama hanya spasi',        base || '{"student_full_name":"    "}', 'MISSING_FIELD'),
      (43, 'S43 telepon hanya spasi',     base || '{"student_phone":"   "}', 'MISSING_FIELD'),
      (44, 'S44 DOB tepat 100 tahun',     base || jsonb_build_object('student_dob', to_char(v_today - interval '100 years', 'YYYY-MM-DD')), 'OK'),
      (45, 'S45 took_exam_before string', base || exp_on || '{"took_exam_before":"yes"}', 'INVALID_FIELD'),
      (46, 'S46 exam_grade tidak valid (detail exam_grade)',  base || exp_on || '{"exam_grade":"9"}', 'INVALID_FIELD/exam_grade'),
      (47, 'S47 mother_phone tidak valid', base || '{"mother_phone":"0812"}', 'INVALID_PHONE'),
      (48, 'S48 parents_email tidak valid', base || '{"parents_email":"x@y"}', 'INVALID_EMAIL'),
      (49, 'S49 exam_grade Diploma diterima (FAIL bila migration-diploma-option.sql belum dijalankan; PASS pada DB hasil migrasi atau dibangun dari migration-public-forms-rpc.sql terbaru)',
           base || exp_on || '{"exam_grade":"Diploma"}', 'OK'),
      (50, 'S50 exam_grade "diploma" huruf kecil ditolak (INVALID_FIELD, detail exam_grade)',
           base || exp_on || '{"exam_grade":"diploma"}', 'INVALID_FIELD/exam_grade')
    ) AS t(n, label, payload, expected)
    ORDER BY n
  LOOP
    v_id := NULL;
    BEGIN
      v_id := public.submit_registration(r.payload);
      v_got := 'OK';
    EXCEPTION WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS v_det = PG_EXCEPTION_DETAIL;
      v_got := CASE WHEN SQLSTATE = 'P0001' THEN SQLERRM ELSE SQLSTATE || ':' || SQLERRM END;
      -- S46/S50: detail (nama field) ikut diperiksa
      IF r.n IN (46, 50) AND SQLSTATE = 'P0001' THEN
        v_got := v_got || '/' || coalesce(v_det, '-');
      END IF;
    END;
    IF v_id IS NOT NULL THEN
      PERFORM set_config('test.sid_' || r.n, v_id::text, true);
    END IF;
    v_log := v_log || E'\n' || CASE WHEN v_got = r.expected THEN 'PASS ' ELSE 'FAIL ' END
             || r.label || ' [harap ' || r.expected || ', dapat ' || v_got || ']';
  END LOOP;
  PERFORM set_config('test.log', coalesce(current_setting('test.log', true), '') || v_log, true);
END $$;


-- =============================================================
-- STEP 2 — submit_registration sebagai authenticated
--   S30: sub acak tanpa baris public.users -> sukses, user_id NULL   [ASUMSI-8]
--   S31: sub = akun nyata role user/student -> user_id = auth.uid()   (SKIP bila tidak ada)
--   S37: sub = akun staf admin/owner/teacher -> user_id NULL          (SKIP bila tidak ada)
--   Payload membawa user_id palsu; harus diabaikan.
-- =============================================================
SET LOCAL ROLE authenticated;

DO $$
DECLARE
  base jsonb := jsonb_build_object(
    'student_full_name', 'Anak Uji Login', 'student_gender', 'male',
    'student_dob', '2016-01-10', 'student_phone', '081298765432',
    'instrument', 'Piano', 'preferred_day', 'friday', 'preferred_time', '18:00',
    'learned_before', false, 'took_exam_before', false,
    'learned_duration', '-', 'exam_type', '-', 'exam_grade', '-',
    'user_id', '00000000-0000-4000-8000-0000000000cc');
  r record;
  v_id uuid;
  v_got text;
  v_log text := '';
BEGIN
  FOR r IN
    SELECT * FROM (VALUES
      (30, 'S30 authenticated tanpa baris users',          '00000000-0000-4000-8000-0000000000b1'),
      (31, 'S31 authenticated user/student nyata',         coalesce(current_setting('test.real_uid', true), '')),
      (37, 'S37 authenticated staf (admin/owner/teacher)', coalesce(current_setting('test.staff_uid', true), ''))
    ) AS t(n, label, sub)
    ORDER BY n
  LOOP
    IF r.sub = '' THEN
      v_log := v_log || E'\nSKIP ' || r.label || ' (tidak ada akun yang cocok)';
      CONTINUE;
    END IF;
    PERFORM set_config('request.jwt.claims',
      json_build_object('role', 'authenticated', 'sub', r.sub)::text, true);
    v_id := NULL;
    BEGIN
      v_id := public.submit_registration(base);
      v_got := 'OK';
    EXCEPTION WHEN OTHERS THEN
      v_got := CASE WHEN SQLSTATE = 'P0001' THEN SQLERRM ELSE SQLSTATE || ':' || SQLERRM END;
    END;
    IF v_id IS NOT NULL THEN
      PERFORM set_config('test.sid_' || r.n, v_id::text, true);
    END IF;
    v_log := v_log || E'\n' || CASE WHEN v_got = 'OK' THEN 'PASS ' ELSE 'FAIL ' END
             || r.label || ' [harap OK, dapat ' || v_got || ']';
  END LOOP;
  PERFORM set_config('test.log', coalesce(current_setting('test.log', true), '') || v_log, true);
END $$;


-- =============================================================
-- STEP 3 — register_event sebagai anon
--   Urutan cek di RPC: NOT_FOUND -> CLOSED -> isian -> FULL -> bukti -> DUPLICATE.
-- =============================================================
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);

DO $$
DECLARE
  e_open  constant uuid := '00000000-0000-4000-8000-00000000e001';
  e_draft constant uuid := '00000000-0000-4000-8000-00000000e002';
  e_past  constant uuid := '00000000-0000-4000-8000-00000000e003';
  e_full  constant uuid := '00000000-0000-4000-8000-00000000e004';
  e_paid  constant uuid := '00000000-0000-4000-8000-00000000e005';
  e_nodt  constant uuid := '00000000-0000-4000-8000-00000000e006';
  e_cap2  constant uuid := '00000000-0000-4000-8000-00000000e007';
  e_today constant uuid := '00000000-0000-4000-8000-00000000e008';
  e_ppast constant uuid := '00000000-0000-4000-8000-00000000e009';
  e_ver   constant uuid := '00000000-0000-4000-8000-00000000e010';
  pfx     constant text := 'event/00000000-0000-4000-8000-00000000e005/';
  p_ok    constant text := pfx || '11111111-1111-4111-8111-111111111111.png';
  p_old   constant text := pfx || '22222222-2222-4222-8222-222222222222.png';
  p_mime  constant text := pfx || '33333333-3333-4333-8333-333333333333.png';
  p_big   constant text := pfx || '44444444-4444-4444-8444-444444444444.pdf';
  p_othb  constant text := pfx || '55555555-5555-4555-8555-555555555555.png';
  p_none  constant text := pfx || '66666666-6666-4666-8666-666666666666.png';
  p_webp  constant text := pfx || 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.webp';
  p_pdf   constant text := pfx || 'cccccccc-cccc-4ccc-8ccc-cccccccccccc.pdf';
  p_zero  constant text := pfx || 'dddddddd-dddd-4ddd-8ddd-dddddddddddd.png';
  p_nosz  constant text := pfx || 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee.png';
  p_othe  constant text := 'event/00000000-0000-4000-8000-00000000e001/11111111-1111-4111-8111-111111111111.png';
  r record;
  v_id uuid;
  v_got text;
  v_log text := '';
BEGIN
  FOR r IN
    SELECT * FROM (VALUES
      (1,  'R01 event draft',                        e_draft, 'Budi Uji'::text, '081234560001'::text, NULL::text, NULL::text, NULL::text, 'EVENT_NOT_FOUND'::text),
      (2,  'R02 event tidak ada',                    '00000000-0000-4000-8000-00000000efff'::uuid, 'Budi Uji', '081234560002', NULL, NULL, NULL, 'EVENT_NOT_FOUND'),
      (3,  'R03 event_id NULL',                      NULL::uuid, 'Budi Uji', '081234560003', NULL, NULL, NULL, 'EVENT_NOT_FOUND'),
      (4,  'R04 event lampau',                       e_past,  'Budi Uji', '081234560004', NULL, NULL, NULL, 'EVENT_CLOSED'),
      (5,  'R05 valid "0812 3456 7890"',             e_open,  'Budi Uji', '0812 3456 7890', 'Budi@Example.com', '@budi', NULL, 'OK'),
      (6,  'R06 duplikat "+62-812-3456-7890"',       e_open,  'Budi Lain', '+62-812-3456-7890', NULL, NULL, NULL, 'DUPLICATE_PHONE'),
      (7,  'R07 duplikat "812 3456 7890"',           e_open,  'Budi Lain', '812 3456 7890', NULL, NULL, NULL, 'DUPLICATE_PHONE'),
      (8,  'R08 nomor 12345',                        e_open,  'Budi Uji', '12345', NULL, NULL, NULL, 'INVALID_PHONE'),
      (9,  'R09 nomor luar negeri +1',               e_open,  'Budi Uji', '+1 415 555 0100', NULL, NULL, NULL, 'INVALID_PHONE'),
      (10, 'R10 nomor berisi huruf',                 e_open,  'Budi Uji', '0812-ABC-999', NULL, NULL, NULL, 'INVALID_PHONE'),
      (11, 'R11 nama <script>',                      e_open,  '<script>x</script>', '081234560011', NULL, NULL, NULL, 'INVALID_NAME'),
      (12, 'R12 nama 1 huruf',                       e_open,  'A', '081234560012', NULL, NULL, NULL, 'INVALID_NAME'),
      (13, 'R13 nama kosong',                        e_open,  '   ', '081234560013', NULL, NULL, NULL, 'INVALID_NAME'),
      (14, 'R14 email salah',                        e_open,  'Budi Uji', '081234560014', 'foo@bar', NULL, NULL, 'INVALID_EMAIL'),
      (15, 'R15 sosmed berisi < >',                  e_open,  'Budi Uji', '081234560015', NULL, '<img src=x>', NULL, 'INVALID_FIELD'),
      (16, 'R16 event penuh (kuota 1, 1 pending)',   e_full,  'Budi Uji', '081234560016', NULL, NULL, NULL, 'EVENT_FULL'),
      (17, 'R17 event tanpa tanggal = buka',         e_nodt,  'Budi Uji', '081234560017', NULL, NULL, NULL, 'OK'),
      (18, 'R18 event hari ini = buka',              e_today, 'Budi Uji', '081234560018', NULL, NULL, NULL, 'OK'),
      (19, 'R19 nomor yang dulu rejected daftar ulang', e_cap2, 'Peserta Uji Ditolak', '081300000001', NULL, NULL, NULL, 'OK'),
      (20, 'R20 kuota 2: pendaftar aktif ke-2',      e_cap2,  'Budi Uji', '081300000003', NULL, NULL, NULL, 'OK'),
      (21, 'R21 kuota 2: pendaftar aktif ke-3',      e_cap2,  'Budi Uji', '081300000004', NULL, NULL, NULL, 'EVENT_FULL'),
      (22, 'R22 berbayar tanpa bukti',               e_paid,  'Budi Uji', '081234560022', NULL, NULL, NULL, 'PROOF_REQUIRED'),
      (23, 'R23 path anonymous/',                    e_paid,  'Budi Uji', '081234560023', NULL, NULL, 'anonymous/123.png', 'INVALID_PROOF'),
      (24, 'R24 path event lain',                    e_paid,  'Budi Uji', '081234560024', NULL, NULL, p_othe, 'INVALID_PROOF'),
      (25, 'R25 path traversal ../',                 e_paid,  'Budi Uji', '081234560025', NULL, NULL, pfx || '../x.png', 'INVALID_PROOF'),
      (26, 'R26 URL http',                           e_paid,  'Budi Uji', '081234560026', NULL, NULL, 'https://evil.example/x.png', 'INVALID_PROOF'),
      (27, 'R27 path benar, objek tidak ada',        e_paid,  'Budi Uji', '081234560027', NULL, NULL, p_none, 'INVALID_PROOF'),
      (28, 'R28 objek > 1 jam',                      e_paid,  'Budi Uji', '081234560028', NULL, NULL, p_old, 'INVALID_PROOF'),
      (29, 'R29 mimetype tidak cocok ekstensi',      e_paid,  'Budi Uji', '081234560029', NULL, NULL, p_mime, 'INVALID_PROOF'),
      (30, 'R30 ukuran > 5 MB',                      e_paid,  'Budi Uji', '081234560030', NULL, NULL, p_big, 'INVALID_PROOF'),
      (31, 'R31 objek di bucket payment-proofs',     e_paid,  'Budi Uji', '081234560031', NULL, NULL, p_othb, 'INVALID_PROOF'),
      (32, 'R32 berbayar + bukti png valid',         e_paid,  'Budi Uji', '081234560032', NULL, NULL, p_ok, 'OK'),
      (33, 'R33 bukti yang sama dipakai ulang',      e_paid,  'Budi Lain', '081234560033', NULL, NULL, p_ok, 'INVALID_PROOF'),
      (34, 'R34 event gratis + proof dikirim -> diabaikan', e_open, 'Budi Uji', '081234560034', NULL, NULL, p_ok, 'OK'),
      (35, 'R35 duplikat "+62 0812 3456 7890"',      e_open,  'Budi Lain', '+62 0812 3456 7890', NULL, NULL, NULL, 'DUPLICATE_PHONE'),
      (36, 'R36 duplikat "62 0812 3456 7890"',       e_open,  'Budi Lain', '62 0812 3456 7890', NULL, NULL, NULL, 'DUPLICATE_PHONE'),
      (37, 'R37 duplikat "0062812 3456 7890"',       e_open,  'Budi Lain', '0062812 3456 7890', NULL, NULL, NULL, 'DUPLICATE_PHONE'),
      (38, 'R38 nama berisi zero-width space',       e_open,  'Budi' || chr(8203) || 'Uji', '081234560038', NULL, NULL, NULL, 'INVALID_NAME'),
      (39, 'R39 sosmed berisi RLO U+202E',           e_open,  'Budi Uji', '081234560039', NULL, '@budi' || chr(8238), NULL, 'INVALID_FIELD'),
      (40, 'R40 nomor duplikat di event penuh -> EVENT_FULL (dup dicek terakhir)', e_full, 'Peserta Uji Penuh', '081111111111', NULL, NULL, NULL, 'EVENT_FULL'),
      (42, 'R42 sosmed 101 karakter',                e_open,  'Budi Uji', '081234560042', NULL, '@' || repeat('a', 100), NULL, 'INVALID_FIELD'),
      (43, 'R43 nama 101 karakter',                  e_open,  'B' || repeat('u', 100), '081234560043', NULL, NULL, NULL, 'INVALID_NAME'),
      (44, 'R44 bukti webp valid',                   e_paid,  'Budi Uji', '081234560044', NULL, NULL, p_webp, 'OK'),
      (45, 'R45 bukti pdf valid',                    e_paid,  'Budi Uji', '081234560045', NULL, NULL, p_pdf, 'OK'),
      (46, 'R46 bukti ukuran 0',                     e_paid,  'Budi Uji', '081234560046', NULL, NULL, p_zero, 'INVALID_PROOF'),
      (47, 'R47 bukti tanpa metadata size',          e_paid,  'Budi Uji', '081234560047', NULL, NULL, p_nosz, 'INVALID_PROOF'),
      (48, 'R48 event BERBAYAR lampau',              e_ppast, 'Budi Uji', '081234560048', NULL, NULL, NULL, 'EVENT_CLOSED'),
      (49, 'R49 kuota 1 sudah terisi baris verified', e_ver,  'Budi Uji', '081234560049', NULL, NULL, NULL, 'EVENT_FULL')
    ) AS t(n, label, ev, full_name, phone, email, social, proof, expected)
    ORDER BY n
  LOOP
    v_id := NULL;
    BEGIN
      v_id := public.register_event(r.ev, r.full_name, r.phone, r.email, r.social, r.proof);
      v_got := 'OK';
    EXCEPTION WHEN OTHERS THEN
      v_got := CASE WHEN SQLSTATE = 'P0001' THEN SQLERRM ELSE SQLSTATE || ':' || SQLERRM END;
    END;
    IF v_id IS NOT NULL THEN
      PERFORM set_config('test.rid_' || r.n, v_id::text, true);
    END IF;
    v_log := v_log || E'\n' || CASE WHEN v_got = r.expected THEN 'PASS ' ELSE 'FAIL ' END
             || r.label || ' [harap ' || r.expected || ', dapat ' || v_got || ']';
  END LOOP;
  PERFORM set_config('test.log', coalesce(current_setting('test.log', true), '') || v_log, true);
END $$;


-- =============================================================
-- STEP 3b — register_event sebagai authenticated (akun login biasa)
-- =============================================================
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims',
                  '{"role":"authenticated","sub":"00000000-0000-4000-8000-0000000000b2"}', true);

DO $$
DECLARE
  v_id uuid;
  v_got text;
BEGIN
  BEGIN
    v_id := public.register_event(
      '00000000-0000-4000-8000-00000000e005', 'Budi Login', '081234560041', NULL, NULL,
      'event/00000000-0000-4000-8000-00000000e005/99999999-9999-4999-8999-999999999999.jpg');
    v_got := 'OK';
    PERFORM set_config('test.rid_41', v_id::text, true);
  EXCEPTION WHEN OTHERS THEN
    v_got := CASE WHEN SQLSTATE = 'P0001' THEN SQLERRM ELSE SQLSTATE || ':' || SQLERRM END;
  END;
  PERFORM set_config('test.log', coalesce(current_setting('test.log', true), '')
    || E'\n' || CASE WHEN v_got = 'OK' THEN 'PASS ' ELSE 'FAIL ' END
    || 'R41 authenticated: event berbayar + bukti jpg valid [harap OK, dapat ' || v_got || ']', true);
END $$;


-- =============================================================
-- STEP 3c — UPDATE oleh admin/owner (authenticated) atas event_registrations
--   A1: ubah phone -> phone_normalized dihitung ulang (butuh EXECUTE
--       normalize_phone_id untuk authenticated).
--   A2: kembalikan baris rejected (nomor sudah daftar ulang di R19) ke
--       pending -> harus 23505 dari uq_event_reg_event_phone_active [R11].
--   SKIP bila tidak ada akun admin/owner.
-- =============================================================
DO $$
DECLARE
  v_admin text := coalesce(current_setting('test.admin_uid', true), '');
  v_pn text;
  v_got text;
  v_log text := '';
BEGIN
  IF v_admin = '' THEN
    v_log := E'\nSKIP A1/A2 (tidak ada akun admin/owner)';
  ELSE
    PERFORM set_config('request.jwt.claims',
      json_build_object('role', 'authenticated', 'sub', v_admin)::text, true);

    BEGIN
      UPDATE public.event_registrations
         SET phone = '0813 7777 0000'
       WHERE id = nullif(current_setting('test.rid_20', true), '')::uuid
      RETURNING phone_normalized INTO v_pn;
      v_got := coalesce(v_pn, '(tidak ada baris)');
    EXCEPTION WHEN OTHERS THEN
      v_got := SQLSTATE;
    END;
    v_log := v_log || E'\n' || CASE WHEN v_got = '6281377770000' THEN 'PASS ' ELSE 'FAIL ' END
             || 'A1 admin UPDATE phone -> phone_normalized dihitung ulang [harap 6281377770000, dapat ' || v_got || ']';

    BEGIN
      UPDATE public.event_registrations
         SET status = 'pending'
       WHERE id = '00000000-0000-4000-8000-00000000f701';
      v_got := 'BERHASIL';
    EXCEPTION WHEN OTHERS THEN
      v_got := SQLSTATE;
    END;
    v_log := v_log || E'\n' || CASE WHEN v_got = '23505' THEN 'PASS ' ELSE 'FAIL ' END
             || 'A2 admin kembalikan rejected -> pending padahal nomor sudah daftar ulang [harap 23505, dapat ' || v_got || ']';
  END IF;
  PERFORM set_config('test.log', coalesce(current_setting('test.log', true), '') || v_log, true);
END $$;


-- =============================================================
-- STEP 4 — Akses langsung lama, dinilai PASS/FAIL sesuai test.phase [S4]
--   Satu loop; role & JWT diganti per baris (SET LOCAL ROLE di luar blok
--   EXCEPTION agar tidak ikut di-rollback).
--   Baris I12/I13 memakai akun nyata role user/student (SKIP bila tidak ada).
--   Baris insert diisi lengkap & valid sehingga hasil 'pre' benar-benar BOLEH.
-- =============================================================
DO $$
DECLARE
  v_phase text := coalesce(current_setting('test.phase', true), '');
  v_real  text := coalesce(current_setting('test.real_uid', true), '');
  r record;
  n bigint;
  v text;
  v_exp text;
  v_log text := '';
BEGIN
  IF v_phase NOT IN ('pre', 'post') THEN
    PERFORM set_config('test.log', coalesce(current_setting('test.log', true), '')
      || E'\nFAIL test.phase harus ''pre'' atau ''post'' [dapat ' || v_phase || ']', true);
    RETURN;
  END IF;

  FOR r IN
    SELECT * FROM (VALUES
      ('I01', 'anon', 'anon INSERT questionnaire lengkap status=approved', 'exec',
       $q$INSERT INTO public.questionnaire (student_full_name, student_gender, student_dob, student_phone, instrument, preferred_day, preferred_time, learned_before, took_exam_before, learned_duration, exam_type, exam_grade, status)
          VALUES ('Direct Uji', 'female', '2015-05-20', '6281234567890', 'Piano', 'monday', '13:00', false, false, '-', '-', '-', 'approved')$q$,
       'BOLEH', 'DITOLAK'),
      ('I02', 'anon', 'anon SELECT questionnaire', 'count',
       $q$SELECT count(*) FROM public.questionnaire$q$, 'TERBACA', 'DITOLAK'),
      ('I03', 'anon', 'anon INSERT payments status=verified', 'exec',
       $q$INSERT INTO public.payments (amount, proof_url, status) VALUES (999, 'x', 'verified')$q$, 'BOLEH', 'DITOLAK'),
      ('I04', 'anon', 'anon INSERT event_registrations status=verified', 'exec',
       $q$INSERT INTO public.event_registrations (event_id, full_name, phone, status) VALUES ('00000000-0000-4000-8000-00000000e001', 'Direct Uji', '089900000001', 'verified')$q$,
       'BOLEH', 'DITOLAK'),
      ('I05', 'anon', 'anon SELECT event_registrations (tanpa policy SELECT anon)', 'count',
       $q$SELECT count(*) FROM public.event_registrations$q$, '0_BARIS', 'DITOLAK'),
      ('I06', 'anon', 'anon upload proofs/anonymous/', 'exec',
       $q$INSERT INTO storage.objects (bucket_id, name) VALUES ('proofs', 'anonymous/test-uji-direct.png')$q$, 'BOLEH', 'DITOLAK'),
      ('I07', 'anon', 'anon upload bukti event GRATIS', 'exec',
       $q$INSERT INTO storage.objects (bucket_id, name) VALUES ('proofs', 'event/00000000-0000-4000-8000-00000000e001/77777777-7777-4777-8777-777777777777.png')$q$,
       'BOLEH', 'DITOLAK'),
      ('I08', 'anon', 'anon upload bukti event BERBAYAR path benar', 'exec',
       $q$INSERT INTO storage.objects (bucket_id, name) VALUES ('proofs', 'event/00000000-0000-4000-8000-00000000e005/88888888-8888-4888-8888-888888888888.png')$q$,
       'BOLEH', 'BOLEH'),
      ('I09', 'anon', 'anon upload payment-proofs', 'exec',
       $q$INSERT INTO storage.objects (bucket_id, name) VALUES ('payment-proofs', 'event_test_uji_direct.png')$q$, 'BOLEH', 'DITOLAK'),
      -- [A] sejak tahap 1 (rpc STEP 7) akun login non-admin tidak membaca pendaftar orang lain
      ('I10', 'authenticated', 'akun login acak SELECT semua event_registrations', 'count',
       $q$SELECT count(*) FROM public.event_registrations$q$, '0_BARIS', '0_BARIS'),
      ('I11', 'authenticated', 'akun login biasa INSERT payments user_id NULL status=verified', 'exec',
       $q$INSERT INTO public.payments (amount, proof_url, status) VALUES (999, 'x', 'verified')$q$, 'BOLEH', 'DITOLAK'),
      ('I12', 'real', 'user nyata INSERT payments miliknya status=verified', 'exec',
       format($q$INSERT INTO public.payments (user_id, amount, proof_url, status) VALUES (%L::uuid, 999, 'x', 'verified')$q$, v_real),
       'BOLEH', 'DITOLAK'),
      ('I13', 'real', 'user nyata INSERT questionnaire lengkap miliknya status=approved', 'exec',
       format($q$INSERT INTO public.questionnaire (user_id, student_full_name, student_gender, student_dob, student_phone, instrument, preferred_day, preferred_time, learned_before, took_exam_before, learned_duration, exam_type, exam_grade, status)
                 VALUES (%L::uuid, 'Direct Uji', 'male', '2016-01-10', '6281298765432', 'Piano', 'friday', '18:00', false, false, '-', '-', '-', 'approved')$q$, v_real),
       'BOLEH', 'DITOLAK'),
      ('I14', 'authenticated', 'akun login upload proofs/<uid sendiri>/', 'exec',
       $q$INSERT INTO storage.objects (bucket_id, name) VALUES ('proofs', '00000000-0000-4000-8000-0000000000b2/test-uji-own.png')$q$,
       'BOLEH', 'DITOLAK'),
      ('I15', 'authenticated', 'akun login upload bukti event BERBAYAR', 'exec',
       $q$INSERT INTO storage.objects (bucket_id, name) VALUES ('proofs', 'event/00000000-0000-4000-8000-00000000e005/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.pdf')$q$,
       'BOLEH', 'BOLEH'),
      ('I16', 'authenticated', 'akun login upload payment-proofs (SPP murid)', 'exec',
       $q$INSERT INTO storage.objects (bucket_id, name) VALUES ('payment-proofs', 'invoice_test_uji_direct.png')$q$, 'BOLEH', 'BOLEH'),
      ('I17', 'anon', 'anon memanggil normalize_phone_id langsung [R3]', 'exec',
       $q$SELECT public.normalize_phone_id('0812')$q$, 'BOLEH', 'DITOLAK'),
      ('I18', 'real', 'user/student nyata SELECT event_registrations (milik orang lain, termasuk fixture) [A]', 'count',
       $q$SELECT count(*) FROM public.event_registrations$q$, '0_BARIS', '0_BARIS')
    ) AS t(id, who, label, kind, sql, exp_pre, exp_post)
    ORDER BY id
  LOOP
    v_exp := CASE WHEN v_phase = 'post' THEN r.exp_post ELSE r.exp_pre END;

    IF r.who = 'real' AND v_real = '' THEN
      v_log := v_log || E'\nSKIP ' || r.id || ' ' || r.label || ' (tidak ada akun role user/student)';
      CONTINUE;
    END IF;

    -- Ganti role & JWT di luar blok EXCEPTION
    IF r.who = 'anon' THEN
      EXECUTE 'SET LOCAL ROLE anon';
      PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
    ELSIF r.who = 'real' THEN
      EXECUTE 'SET LOCAL ROLE authenticated';
      PERFORM set_config('request.jwt.claims',
        json_build_object('role', 'authenticated', 'sub', v_real)::text, true);
    ELSE
      EXECUTE 'SET LOCAL ROLE authenticated';
      PERFORM set_config('request.jwt.claims',
        '{"role":"authenticated","sub":"00000000-0000-4000-8000-0000000000b2"}', true);
    END IF;

    BEGIN
      IF r.kind = 'count' THEN
        EXECUTE r.sql INTO n;
        v := CASE WHEN n > 0 THEN 'TERBACA' ELSE '0_BARIS' END;
      ELSE
        EXECUTE r.sql;
        v := 'BOLEH';
      END IF;
    EXCEPTION WHEN OTHERS THEN
      v := CASE WHEN SQLSTATE = '42501' THEN 'DITOLAK' ELSE 'ERROR_LAIN(' || SQLSTATE || ')' END;
    END;

    v_log := v_log || E'\n' || CASE WHEN v = v_exp THEN 'PASS ' ELSE 'FAIL ' END
             || r.id || ' ' || r.label || ' [fase ' || v_phase || ': harap ' || v_exp || ', dapat ' || v || ']';
  END LOOP;

  EXECUTE 'RESET ROLE';
  PERFORM set_config('test.log', coalesce(current_setting('test.log', true), '') || v_log, true);
END $$;


-- =============================================================
-- STEP 5 — Verifikasi isi baris & hak akses (sebagai postgres)
-- =============================================================
RESET ROLE;

DO $$
DECLARE
  q public.questionnaire%ROWTYPE;
  e public.event_registrations%ROWTYPE;
  v_ids uuid[];
  v_n bigint;
  ok boolean;
  v_phase text := coalesce(current_setting('test.phase', true), '');
  v_real  text := coalesce(current_setting('test.real_uid', true), '');
  v_staff text := coalesce(current_setting('test.staff_uid', true), '');
  v_log text := '';
BEGIN
  -- V01 S03: field terlarang diabaikan, server mengisi nilai sendiri
  SELECT * INTO q FROM public.questionnaire WHERE id = nullif(current_setting('test.sid_3', true), '')::uuid;
  ok := FOUND AND q.status = 'pending' AND q.user_id IS NULL AND q.amount IS NULL
        AND q.teacher_type = 'junior' AND q.reviewed_by IS NULL AND q.reviewed_at IS NULL
        AND q.extra = '{"preferred":{"day":"monday","time":"13:00"}}'::jsonb
        AND q.id <> '00000000-0000-4000-8000-0000000000aa'::uuid;
  v_log := v_log || E'\n' || CASE WHEN coalesce(ok, false) THEN 'PASS ' ELSE 'FAIL ' END
           || 'V01 S03 status pending, user_id NULL, amount NULL, teacher_type junior, extra dari server';

  -- V02 S01: telepon dinormalisasi, pengalaman '-'
  SELECT * INTO q FROM public.questionnaire WHERE id = nullif(current_setting('test.sid_1', true), '')::uuid;
  ok := FOUND AND q.student_phone = '6281234567890' AND q.learned_before = false
        AND q.learned_duration = '-' AND q.exam_type = '-' AND q.exam_grade = '-' AND q.instrument = 'Piano';
  v_log := v_log || E'\n' || CASE WHEN coalesce(ok, false) THEN 'PASS ' ELSE 'FAIL ' END
           || 'V02 S01 student_phone 6281234567890, pengalaman "-"';

  -- V03 S02: en dash tersimpan, email lowercase, telepon ayah dinormalisasi
  SELECT * INTO q FROM public.questionnaire WHERE id = nullif(current_setting('test.sid_2', true), '')::uuid;
  ok := FOUND AND q.learned_duration = '1' || chr(8211) || '3 years'
        AND q.exam_type = 'ABRSM' AND q.exam_grade = '5' AND q.took_exam_before = true
        AND q.student_email = 'anak.uji@example.com' AND q.father_phone = '6281211112222'
        AND q.preferred_day = 'saturday' AND q.preferred_time = '09:00';
  v_log := v_log || E'\n' || CASE WHEN coalesce(ok, false) THEN 'PASS ' ELSE 'FAIL ' END
           || 'V03 S02 durasi en dash, email lowercase, father_phone ternormalisasi';

  -- V04 S21: learned_before=false memaksa '-' walau klien kirim nilai
  SELECT * INTO q FROM public.questionnaire WHERE id = nullif(current_setting('test.sid_21', true), '')::uuid;
  ok := FOUND AND q.learned_duration = '-' AND q.exam_type = '-' AND q.exam_grade = '-' AND q.took_exam_before = false;
  v_log := v_log || E'\n' || CASE WHEN coalesce(ok, false) THEN 'PASS ' ELSE 'FAIL ' END
           || 'V04 S21 learned_before=false -> durasi/ujian "-"';

  -- V05 tidak ada payments yang dibuat oleh submit_registration
  SELECT array_agg(nullif(current_setting(k, true), '')::uuid) INTO v_ids
    FROM unnest(ARRAY['test.sid_1', 'test.sid_2', 'test.sid_3', 'test.sid_21', 'test.sid_28',
                      'test.sid_29', 'test.sid_30', 'test.sid_31', 'test.sid_32', 'test.sid_35',
                      'test.sid_37', 'test.sid_44', 'test.sid_49']) AS k;
  SELECT count(*) INTO v_n FROM public.payments WHERE questionnaire_id = ANY (v_ids);
  v_log := v_log || E'\n' || CASE WHEN v_n = 0 THEN 'PASS ' ELSE 'FAIL ' END
           || 'V05 tidak ada baris payments untuk questionnaire uji [' || v_n || ']';

  -- V17 S49: Diploma tersimpan apa adanya (SKIP bila S49 gagal; S49 sudah melaporkan FAIL)
  IF coalesce(current_setting('test.sid_49', true), '') = '' THEN
    v_log := v_log || E'\nSKIP V17 S49 tidak membuat baris (lihat hasil S49)';
  ELSE
    SELECT * INTO q FROM public.questionnaire WHERE id = nullif(current_setting('test.sid_49', true), '')::uuid;
    ok := FOUND AND q.exam_grade = 'Diploma' AND q.exam_type = 'ABRSM' AND q.took_exam_before = true;
    v_log := v_log || E'\n' || CASE WHEN coalesce(ok, false) THEN 'PASS ' ELSE 'FAIL ' END
             || 'V17 S49 exam_grade Diploma, exam_type ABRSM, took_exam_before true tersimpan';
  END IF;

  -- V06 S30: authenticated tanpa baris users -> user_id NULL
  SELECT * INTO q FROM public.questionnaire WHERE id = nullif(current_setting('test.sid_30', true), '')::uuid;
  ok := FOUND AND q.user_id IS NULL AND q.status = 'pending';
  v_log := v_log || E'\n' || CASE WHEN coalesce(ok, false) THEN 'PASS ' ELSE 'FAIL ' END
           || 'V06 S30 user_id NULL (payload user_id diabaikan)';

  -- V07 S31: akun user/student -> user_id = auth.uid()
  IF v_real = '' THEN
    v_log := v_log || E'\nSKIP V07 S31';
  ELSE
    SELECT * INTO q FROM public.questionnaire WHERE id = nullif(current_setting('test.sid_31', true), '')::uuid;
    ok := FOUND AND q.user_id = v_real::uuid;
    v_log := v_log || E'\n' || CASE WHEN coalesce(ok, false) THEN 'PASS ' ELSE 'FAIL ' END
             || 'V07 S31 user_id = auth.uid() untuk role user/student';
  END IF;

  -- V08 S37: akun staf -> user_id NULL
  IF v_staff = '' THEN
    v_log := v_log || E'\nSKIP V08 S37';
  ELSE
    SELECT * INTO q FROM public.questionnaire WHERE id = nullif(current_setting('test.sid_37', true), '')::uuid;
    ok := FOUND AND q.user_id IS NULL;
    v_log := v_log || E'\n' || CASE WHEN coalesce(ok, false) THEN 'PASS ' ELSE 'FAIL ' END
             || 'V08 S37 akun staf -> user_id NULL';
  END IF;

  -- V09 S32 & S35: "+62 0..." dan "0062..." tersimpan 6281234567890
  SELECT count(*) INTO v_n FROM public.questionnaire
   WHERE id IN (nullif(current_setting('test.sid_32', true), '')::uuid,
                nullif(current_setting('test.sid_35', true), '')::uuid)
     AND student_phone = '6281234567890';
  v_log := v_log || E'\n' || CASE WHEN v_n = 2 THEN 'PASS ' ELSE 'FAIL ' END
           || 'V09 S32/S35 "+62 0..." & "0062..." -> 6281234567890 [' || v_n || '/2]';

  -- V10 R05: baris event ditulis server
  SELECT * INTO e FROM public.event_registrations WHERE id = nullif(current_setting('test.rid_5', true), '')::uuid;
  ok := FOUND AND e.status = 'pending' AND e.phone_normalized = '6281234567890'
        AND e.payment_proof_path IS NULL AND e.payment_proof_url IS NULL
        AND e.verified_by IS NULL AND e.verified_at IS NULL AND e.notes IS NULL
        AND e.email = 'budi@example.com' AND e.phone = '0812 3456 7890';
  v_log := v_log || E'\n' || CASE WHEN coalesce(ok, false) THEN 'PASS ' ELSE 'FAIL ' END
           || 'V10 R05 status pending, phone_normalized, tanpa bukti, email lowercase';

  -- V11 R32/R41/R44/R45: path bukti tersimpan (png/jpg/webp/pdf, anon & authenticated)
  SELECT count(*) INTO v_n FROM public.event_registrations
   WHERE (id = nullif(current_setting('test.rid_32', true), '')::uuid
          AND payment_proof_path = 'event/00000000-0000-4000-8000-00000000e005/11111111-1111-4111-8111-111111111111.png')
      OR (id = nullif(current_setting('test.rid_41', true), '')::uuid
          AND payment_proof_path = 'event/00000000-0000-4000-8000-00000000e005/99999999-9999-4999-8999-999999999999.jpg')
      OR (id = nullif(current_setting('test.rid_44', true), '')::uuid
          AND payment_proof_path = 'event/00000000-0000-4000-8000-00000000e005/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.webp')
      OR (id = nullif(current_setting('test.rid_45', true), '')::uuid
          AND payment_proof_path = 'event/00000000-0000-4000-8000-00000000e005/cccccccc-cccc-4ccc-8ccc-cccccccccccc.pdf');
  v_log := v_log || E'\n' || CASE WHEN v_n = 4 THEN 'PASS ' ELSE 'FAIL ' END
           || 'V11 R32/R41/R44/R45 payment_proof_path tersimpan [' || v_n || '/4]';

  -- V12 R34: event gratis mengabaikan proof dari klien
  SELECT * INTO e FROM public.event_registrations WHERE id = nullif(current_setting('test.rid_34', true), '')::uuid;
  ok := FOUND AND e.payment_proof_path IS NULL;
  v_log := v_log || E'\n' || CASE WHEN coalesce(ok, false) THEN 'PASS ' ELSE 'FAIL ' END
           || 'V12 R34 event gratis: payment_proof_path NULL';

  -- V13 index pengganti terpasang
  ok := EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'uq_event_reg_event_phone_active')
        AND NOT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_event_reg_unique_phone');
  v_log := v_log || E'\n' || CASE WHEN ok THEN 'PASS ' ELSE 'FAIL ' END
           || 'V13 uq_event_reg_event_phone_active ada, idx_event_reg_unique_phone sudah di-drop';

  -- V14 ACL fungsi: tanpa PUBLIC, owner postgres, EXECUTE RPC untuk anon+authenticated,
  --     normalize_phone_id: authenticated selalu; anon hanya fase 'pre' (dicabut di revoke, R3)
  SELECT count(*) INTO v_n
    FROM pg_proc p, LATERAL aclexplode(p.proacl) a
   WHERE p.oid IN (to_regprocedure('public.normalize_phone_id(text)'),
                   to_regprocedure('public.submit_registration(jsonb)'),
                   to_regprocedure('public.register_event(uuid,text,text,text,text,text)'))
     AND a.grantee = 0;
  ok := v_n = 0
        AND (SELECT count(*) FROM pg_proc p
              WHERE p.oid IN (to_regprocedure('public.normalize_phone_id(text)'),
                              to_regprocedure('public.submit_registration(jsonb)'),
                              to_regprocedure('public.register_event(uuid,text,text,text,text,text)'))
                AND p.proacl IS NOT NULL
                AND pg_get_userbyid(p.proowner) = 'postgres') = 3
        AND has_function_privilege('anon', 'public.submit_registration(jsonb)', 'EXECUTE')
        AND has_function_privilege('authenticated', 'public.submit_registration(jsonb)', 'EXECUTE')
        AND has_function_privilege('anon', 'public.register_event(uuid,text,text,text,text,text)', 'EXECUTE')
        AND has_function_privilege('authenticated', 'public.register_event(uuid,text,text,text,text,text)', 'EXECUTE')
        AND has_function_privilege('authenticated', 'public.normalize_phone_id(text)', 'EXECUTE')
        AND has_function_privilege('anon', 'public.normalize_phone_id(text)', 'EXECUTE') = (v_phase = 'pre');
  v_log := v_log || E'\n' || CASE WHEN coalesce(ok, false) THEN 'PASS ' ELSE 'FAIL ' END
           || 'V14 ACL fungsi: tanpa PUBLIC, owner postgres, EXECUTE RPC anon+authenticated, normalize authenticated=ya anon='
           || CASE WHEN v_phase = 'pre' THEN 'ya' ELSE 'tidak' END;

  -- V15 normalize_phone_id langsung
  ok := public.normalize_phone_id('+62 0812 3456 7890') = '6281234567890'
        AND public.normalize_phone_id('62 0812 3456 7890') = '6281234567890'
        AND public.normalize_phone_id('0062812 3456 7890') = '6281234567890'
        AND public.normalize_phone_id('0812-3456-7890') = '6281234567890'
        AND public.normalize_phone_id('812 3456 7890') = '6281234567890'
        AND public.normalize_phone_id('   ') IS NULL;
  v_log := v_log || E'\n' || CASE WHEN coalesce(ok, false) THEN 'PASS ' ELSE 'FAIL ' END
           || 'V15 normalize_phone_id: +62 0 / 62 0 / 0062 / 0 / 8 / kosong';

  -- V16 [A] policy tahap 1 sudah tidak ada (fase pre maupun post)
  ok := NOT EXISTS (SELECT 1 FROM pg_policies p
                     WHERE p.schemaname = 'public' AND p.tablename = 'event_registrations'
                       AND p.policyname = 'Authenticated can view registrations');
  v_log := v_log || E'\n' || CASE WHEN ok THEN 'PASS ' ELSE 'FAIL ' END
           || 'V16 policy "Authenticated can view registrations" sudah di-drop sejak tahap 1';

  PERFORM set_config('test.log', coalesce(current_setting('test.log', true), '') || v_log, true);
END $$;


-- =============================================================
-- STEP 6 — Ringkasan. SENGAJA ERROR agar seluruh transaksi di-ROLLBACK.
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
    MESSAGE = format('HASIL UJI fase=%s (sengaja ERROR agar semua data uji di-ROLLBACK): PASS=%s FAIL=%s SKIP=%s%s',
                     coalesce(current_setting('test.phase', true), '?'), v_pass, v_fail, v_skip, v_log);
END $$;

ROLLBACK;

-- =============================================================
-- Migration: Form publik (Questionnaire / waiting list & Event RSVP) lewat
--            RPC SECURITY DEFINER transaksional
-- MASALAH: AUDIT-publik #2, #3, #5, #9, #10, #16, #36 + RLS-CHECK.md.
--   Klien tanpa login menulis langsung ke questionnaire / payments /
--   event_registrations lewat policy WITH CHECK true, sehingga status,
--   amount, user_id, URL bukti, kuota, dan cek duplikat ditentukan browser.
-- KONTEKS PRODUK (keputusan user): trial sudah tidak ada. Form Questionnaire
--   kini hanya WAITING LIST tanpa pembayaran; tagihan nanti per sesi lewat
--   invoice (di luar cakupan file ini). Tidak ada insert ke payments.
-- FIX (file ini aman dijalankan SEBELUM klien baru di-deploy; hampir seluruhnya
--      ADITIF. Satu-satunya policy lama yang disentuh adalah STEP 7 — keputusan
--      user; sisanya di migration-public-forms-revoke.sql):
--   STEP 1  public.normalize_phone_id(text)
--   STEP 2  event_registrations: kolom payment_proof_path + phone_normalized
--   STEP 3  unique index parsial (event_id, phone_normalized) WHERE status <> 'rejected'
--           menggantikan idx_event_reg_unique_phone (event_id, phone)
--   STEP 4  public.submit_registration(jsonb)  -> questionnaire.id (uuid)
--   STEP 5  public.register_event(...)         -> event_registrations.id (uuid)
--   STEP 6  OWNER + REVOKE/GRANT EXECUTE eksplisit
--   STEP 7  DROP policy "Authenticated can view registrations" (USING true) [A]
--   STEP 8  SELECT verifikasi (setelah COMMIT)
-- Seluruh perubahan dalam satu transaksi eksplisit BEGIN ... COMMIT:
--   jika satu statement gagal, tidak ada yang tersimpan.
--   lock_timeout 5 detik: jika gagal karena lock, jalankan ulang saat sepi.
-- [R4] Jika editor melapor "current transaction is aborted", jalankan
--   `ROLLBACK;` sendirian. Jangan mengandalkan WARNING/NOTICE (SQL Editor bisa
--   tidak menampilkannya); andalkan baris SELECT verifikasi di akhir file.
-- Jalankan file UTUH (jangan highlight sebagian, kecuali blok yang memang
--   ditandai "highlight & run sendiri").
-- !!! PERINGATAN: JANGAN dijalankan ulang di produksi setelah
--   migration-public-forms-revoke.sql. STEP 6 di file ini memberi EXECUTE ke anon
--   untuk normalize_phone_id (yang sudah dicabut revoke, R3), dan CREATE OR REPLACE
--   di sini akan menimpa perubahan produksi berikutnya (mis. daftar 'Diploma' dari
--   migration-diploma-option.sql sudah tercermin di file ini, tetapi perubahan
--   lain tidak). Untuk mengubah RPC di produksi pakai file migrasi kecil baru.
-- Jalankan di Supabase: Dashboard → SQL Editor → New query
--
-- URUTAN EKSEKUSI KESELURUHAN:
--   1. migration-public-forms-rpc.sql      (file ini)
--   2. migration-public-forms-storage.sql
--   3. test-public-forms-rpc.sql           (selalu ROLLBACK)
--   4. deploy klien baru (Questionnaire.jsx / EventRSVP.jsx pakai RPC)
--   5. migration-public-forms-revoke.sql   (rollback: rollback-public-forms-revoke.sql)
--   6. test-public-forms-rpc.sql lagi      (fase 'post')
--   Uji pertama di SUPABASE BRANCH (keputusan user), bukan produksi; lihat
--   scripts/branch-bootstrap-schema.sql bila branch tidak memuat skema produksi.
--
-- RISIKO YANG SENGAJA BELUM DITANGANI DI SINI (didokumentasikan saja):
--   [S1] Kuota event bisa dihabiskan anon: siapa pun bisa mendaftar berulang
--        dengan nomor berbeda sampai max_capacity tercapai (pending ikut
--        dihitung). Admin harus me-reject baris palsu agar kursi kembali.
--   [S6] Jendela paparan: antara file ini dan migration-public-forms-revoke.sql,
--        policy lama (insert WITH CHECK true, baca questionnaire anonim) MASIH
--        TERBUKA. Pembacaan semua pendaftar event oleh akun login sudah
--        DITUTUP di STEP 7 file ini. Pendekkan jarak langkah 4 → 5.
--   [CAPTCHA] Tidak ada CAPTCHA / rate limit (ASUMSI-6).
--   [R6] Upload bukti event bergantung pada policy events
--        "public read published events" (TO public); lihat file storage.
--   [R8] "user upload own proofs" baru di-drop di file revoke.
--   [R3] EXECUTE anon pada normalize_phone_id masih diperlukan selama transisi
--        (klien lama insert langsung ke event_registrations -> kolom generated);
--        dicabut di file revoke.
--
-- FAKTA PRODUKSI (cek katalog read-only 2026-11-29):
--   * questionnaire.id / events.id / event_registrations.id bertipe uuid.
--     Tidak ada tipe enum di schema public; preferred_day, preferred_time,
--     student_gender = text; student_dob = date; extra = jsonb.
--   * questionnaire TIDAK punya kolom student_age -> nilai dari klien diabaikan.
--   * questionnaire.amount numeric NULL tanpa default -> diisi NULL.
--     teacher_type nullable tanpa default.
--   * questionnaire.status NOT NULL default 'pending',
--     CHECK questionnaire_status_check (pending|approved|rejected).
--   * event_registrations: phone NOT NULL, status NOT NULL default 'pending',
--     CHECK event_registrations_status_check (pending|verified|rejected) SUDAH ADA.
--   * idx_event_reg_unique_phone = UNIQUE INDEX biasa (event_id, phone mentah),
--     TIDAK dimiliki constraint mana pun (pg_constraint.conindid kosong), jadi
--     DROP INDEX tepat. Index ini berlaku juga untuk baris rejected -> bentrok
--     dengan aturan "rejected boleh daftar ulang", jadi diganti (STEP 3).
--     Data saat ini: 0 grup duplikat setelah normalisasi baru (di luar rejected).
--   * Trigger non-internal: event_registrations hanya BEFORE UPDATE
--     (updated_at); questionnaire & events tidak punya trigger.
--   * Default privileges schema public memberi EXECUTE fungsi baru ke
--     PUBLIC/anon/authenticated -> STEP 6 mencabut lalu memberi ulang eksplisit.
--   * Fungsi dimiliki `postgres`: BYPASSRLS = true, punya SELECT di
--     storage.objects. SECURITY DEFINER bergantung pada ini (STEP 6 memaksa owner).
--
-- ASUMSI (default dipilih tim, MUDAH DIUBAH — cari tanda [ASUMSI]):
--   [ASUMSI-1] Hanya nomor Indonesia: setelah normalisasi harus ^628[0-9]{7,11}$.
--   [ASUMSI-2] Event dengan event_date NULL dianggap masih buka.
--   [ASUMSI-3] Umur murid 0-100 tahun (tanggal Asia/Jakarta).
--   [ASUMSI-4] Bukti event di bucket `proofs`, path event/<event_id>/<uuid>.<ext>.
--   [ASUMSI-5] DUPLICATE_PHONE tetap spesifik (memberi tahu nomor sudah terdaftar);
--              dicek tepat sebelum INSERT agar tidak menjadi oracle murah.
--   [ASUMSI-6] Tanpa CAPTCHA / rate limit untuk saat ini.
--   [ASUMSI-7] Batas panjang: nama 2-100, alamat <=500, instagram/sosmed <=100,
--              email <=254, nomor mentah <=30, semua field teks <=500.
--              Karakter kontrol dan karakter tak terlihat/format Unicode
--              (C1 U+0080-009F, U+00AD, U+061C, U+180E, U+200B-200F,
--              U+2028-202E, U+2060-2069, U+3164, U+FEFF, U+E0000-E007F) ditolak.
--   [ASUMSI-8] user_id hanya diisi untuk akun ber-role 'user' / 'student'.
--              Akun admin/owner/teacher, atau login tanpa baris public.users,
--              -> user_id NULL (mencegah approve mengubah role guru jadi
--              student, AUDIT-publik #3).
--   [ASUMSI-9] student_phone disimpan dalam bentuk ternormalisasi 628xxx;
--              event_registrations.phone disimpan mentah (trim), dedup memakai
--              phone_normalized.
--   [ASUMSI-10] Email disimpan lowercase.
--
-- KONTRAK ERROR: RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = '<KODE>'.
--   MESSAGE selalu PERSIS kode; nama field (tanpa nilai/PII) ada di DETAIL.
--   Kode: MISSING_FIELD, INVALID_FIELD, INVALID_DOB, INVALID_PHONE,
--   INVALID_EMAIL, INVALID_NAME, INVALID_PROOF, PROOF_REQUIRED,
--   EVENT_NOT_FOUND, EVENT_CLOSED, EVENT_FULL, DUPLICATE_PHONE.
-- =============================================================

BEGIN;
SET LOCAL lock_timeout = '5s';   -- [S1] gagal cepat bila tabel sedang terkunci; coba lagi nanti

-- =============================================================
-- STEP 1 — normalize_phone_id(text)
--   non-digit dibuang, lalu (urutan penting):
--     0062xx -> 62xx      (awalan internasional 00)
--     620xx  -> 62xx      (salah ketik umum "+62 0812...")
--     0xx    -> 62xx
--     62xx   -> tetap
--     8xx    -> 628xx
--     kosong -> NULL; awalan lain dibiarkan (digit saja) lalu ditolak validasi.
--   PERINGATAN: fungsi ini dipakai kolom GENERATED. Jika logikanya diubah
--   dengan CREATE OR REPLACE setelah ada data, nilai phone_normalized lama TIDAK
--   dihitung ulang (jalankan UPDATE event_registrations SET phone = phone).
-- =============================================================
CREATE OR REPLACE FUNCTION public.normalize_phone_id(p_phone text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $fn$
  SELECT CASE
           WHEN s.d = ''          THEN NULL
           WHEN s.d LIKE '0062%'  THEN substr(s.d, 3)
           WHEN s.d LIKE '620%'   THEN '62' || substr(s.d, 4)
           WHEN s.d LIKE '0%'     THEN '62' || substr(s.d, 2)
           WHEN s.d LIKE '62%'    THEN s.d
           WHEN s.d LIKE '8%'     THEN '62' || s.d
           ELSE s.d
         END
  FROM (SELECT regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g') AS d) AS s
$fn$;

COMMENT ON FUNCTION public.normalize_phone_id(text) IS
  'Normalisasi nomor Indonesia ke 62xxx (0062/620/0/62/8). Dipakai event_registrations.phone_normalized (GENERATED) dan RPC form publik.';


-- =============================================================
-- STEP 2 — Kolom baru di event_registrations
--   payment_proof_path : path objek di bucket `proofs` (BUKAN URL), ditulis
--                        hanya oleh register_event. Kolom lama
--                        payment_proof_url dibiarkan untuk data lama.
--   phone_normalized   : GENERATED STORED dari phone, dipakai dedup.
-- =============================================================
ALTER TABLE public.event_registrations
  ADD COLUMN IF NOT EXISTS payment_proof_path text;

ALTER TABLE public.event_registrations
  ADD COLUMN IF NOT EXISTS phone_normalized text
  GENERATED ALWAYS AS (public.normalize_phone_id(phone)) STORED;

-- Pertahanan berlapis: path bukti harus berbentuk event/<event_id baris ini>/<uuid>.<ext>,
-- sehingga tidak ada URL eksternal yang bisa masuk ke kolom ini (temuan #5).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.event_registrations'::regclass
      AND conname = 'event_registrations_payment_proof_path_check'
  ) THEN
    ALTER TABLE public.event_registrations
      ADD CONSTRAINT event_registrations_payment_proof_path_check
      CHECK (
        payment_proof_path IS NULL
        OR payment_proof_path ~ (
             '^event/' || event_id::text
             || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|pdf)$'
           )
      );
  END IF;
END $$;

-- Satu file bukti hanya boleh dipakai satu pendaftaran (kolom baru, belum ada data).
CREATE UNIQUE INDEX IF NOT EXISTS uq_event_reg_payment_proof_path
  ON public.event_registrations (payment_proof_path)
  WHERE payment_proof_path IS NOT NULL;


-- =============================================================
-- STEP 3 — Unique index parsial (event_id, phone_normalized), status <> 'rejected'
-- -------------------------------------------------------------
-- STEP 3a — Pemeriksaan duplikat lama (read-only, tanpa nama/nomor).
--   SQL Editor hanya menampilkan hasil statement TERAKHIR, jadi blok ini
--   tampil kalau di-highlight lalu di-Run sendiri. Ringkasannya juga ada di
--   SELECT verifikasi STEP 7 (baris 'dup_groups').
--   Hasil produksi 2026-11-29 (dengan normalisasi baru): 0 grup.
-- =============================================================
SELECT r.event_id,
       count(*)                                  AS jumlah_baris,
       array_agg(r.id ORDER BY r.created_at)     AS registration_ids,
       array_agg(r.status ORDER BY r.created_at) AS statuses
FROM public.event_registrations r
WHERE r.status <> 'rejected'
  AND r.phone_normalized IS NOT NULL
GROUP BY r.event_id, r.phone_normalized
HAVING count(*) > 1;

-- STEP 3b — Buat index baru HANYA jika tidak ada duplikat; baru setelah itu
--   index lama idx_event_reg_unique_phone (event_id, phone mentah, semua status;
--   index biasa, bukan milik constraint) di-drop. Fungsinya sudah dicakup index
--   baru (lebih ketat karena dinormalisasi). Jika ada duplikat: TIDAK ada yang
--   dibuat/di-drop, TIDAK ada data yang dihapus; WARNING muncul dan STEP 7
--   menunjukkan index belum ada.
DO $$
DECLARE
  v_dup int;
BEGIN
  SELECT count(*) INTO v_dup
  FROM (
    SELECT 1
    FROM public.event_registrations r
    WHERE r.status <> 'rejected'
      AND r.phone_normalized IS NOT NULL
    GROUP BY r.event_id, r.phone_normalized
    HAVING count(*) > 1
  ) AS d;

  IF v_dup > 0 THEN
    RAISE WARNING 'STEP 3b DILEWATI: % grup duplikat (event_id, phone_normalized). Index baru TIDAK dibuat, idx_event_reg_unique_phone DIPERTAHANKAN. Putuskan baris mana yang di-reject, lalu jalankan STEP 3c.', v_dup;
    RETURN;
  END IF;

  CREATE UNIQUE INDEX IF NOT EXISTS uq_event_reg_event_phone_active
    ON public.event_registrations (event_id, phone_normalized)
    WHERE status <> 'rejected';

  -- [R11] Penjelasan untuk admin bila UPDATE status gagal 23505 dengan nama index ini.
  COMMENT ON INDEX public.uq_event_reg_event_phone_active IS
    'Satu nomor aktif (pending/verified) per event. Jika admin mengembalikan baris rejected ke pending/verified padahal nomor yang sama sudah mendaftar ulang, UPDATE gagal 23505: reject salah satu baris dulu.';

  DROP INDEX IF EXISTS public.idx_event_reg_unique_phone;
END $$;

-- STEP 3c — MANUAL, hanya jika STEP 3b dilewati karena duplikat.
--   Setelah user memutuskan (mis. UPDATE status = 'rejected' pada baris ganda
--   lewat panel admin — JANGAN DELETE otomatis), jalankan:
-- CREATE UNIQUE INDEX IF NOT EXISTS uq_event_reg_event_phone_active
--   ON public.event_registrations (event_id, phone_normalized)
--   WHERE status <> 'rejected';
-- DROP INDEX IF EXISTS public.idx_event_reg_unique_phone;


-- =============================================================
-- STEP 4 — submit_registration(p_payload jsonb) RETURNS uuid
--   Form waiting list (tanpa pembayaran).
--   * Hanya key whitelist yang dibaca; key lain (user_id, status, amount,
--     teacher_type, extra, reviewed_*, id, student_age, ...) DIABAIKAN.
--   * Server mengisi: user_id dari JWT (hanya role user/student, [ASUMSI-8]),
--     status 'pending', teacher_type 'junior', amount NULL,
--     extra {preferred:{day,time}}.
--   * TIDAK ada parameter bukti dan TIDAK ada insert ke payments.
--   * Mengembalikan hanya id (tidak ada SELECT balik ke klien).
-- =============================================================
CREATE OR REPLACE FUNCTION public.submit_registration(p_payload jsonb)
RETURNS uuid
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  c_text_keys   constant text[] := ARRAY[
    'student_full_name', 'student_gender', 'student_dob', 'student_address',
    'student_phone', 'student_email', 'student_instagram',
    'father_name', 'father_phone', 'mother_name', 'mother_phone',
    'parents_email', 'parents_instagram',
    'instrument', 'preferred_day', 'preferred_time',
    'learned_duration', 'exam_type', 'exam_grade'];
  c_bool_keys   constant text[] := ARRAY['learned_before', 'took_exam_before'];
  c_required    constant text[] := ARRAY[
    'student_full_name', 'student_gender', 'student_dob', 'student_phone',
    'instrument', 'preferred_day', 'preferred_time'];
  c_days        constant text[] := ARRAY['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  -- Nilai persis dari Questionnaire.jsx. "1-3 years" memakai EN DASH U+2013 = chr(8211).
  c_durations   constant text[] := ARRAY['< 6 months', '1' || chr(8211) || '3 years', '> 3 years'];
  c_exam_types  constant text[] := ARRAY['ABRSM', 'LCM', 'Trinity', 'Other'];
  -- Daftar ini mengikuti scripts/migration-diploma-option.sql ('Diploma' ditambah
  -- 2026-12-13); ubah keduanya bersamaan. Produksi diubah lewat file itu, bukan file ini.
  c_exam_grades constant text[] := ARRAY['Preparatory', '1', '2', '3', '4', '5', '6', '7', '8', 'Diploma'];
  c_email_re    constant text := '^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$';
  c_phone_raw_re constant text := '^[0-9 +().-]{1,30}$';                 -- [ASUMSI-7]
  c_phone_re    constant text := '^628[0-9]{7,11}$';                     -- [ASUMSI-1]
  -- Karakter tak terlihat / format Unicode [ASUMSI-7], lewat chr() eksplisit
  -- (tidak bergantung locale): C1 U+0080-009F, U+00AD, U+061C, U+180E,
  -- U+200B-200F, U+2028-202E, U+2060-2069, U+3164, U+FEFF, U+E0000-E007F.
  c_fmt_re      constant text := '[' || chr(128) || '-' || chr(159) || chr(173) || chr(1564) || chr(6158)
                                     || chr(8203) || '-' || chr(8207) || chr(8232) || '-' || chr(8238)
                                     || chr(8288) || '-' || chr(8297) || chr(12644) || chr(65279)
                                     || chr(917504) || '-' || chr(917631) || ']';
  c_ws          constant text := E' \t\r\n';
  v_today       constant date := (now() AT TIME ZONE 'Asia/Jakarta')::date;

  v_key   text;
  v_raw   text;
  v_code  text;
  v_user_id uuid;
  v_name text; v_gender text; v_dob_raw text; v_dob date; v_address text;
  v_phone_raw text; v_phone text; v_email text; v_ig text;
  v_father text; v_father_phone_raw text; v_father_phone text;
  v_mother text; v_mother_phone_raw text; v_mother_phone text;
  v_parents_email text; v_parents_ig text;
  v_instrument text; v_day text; v_time text;
  v_learned boolean; v_exam boolean;
  v_duration text; v_exam_type text; v_exam_grade text;
  v_id uuid;
BEGIN
  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_FIELD', DETAIL = 'payload';
  END IF;

  -- 4.1 Tipe & isi mentah: field teks harus string/null, maksimal 500
  --     karakter, tanpa karakter kontrol / format Unicode. Kode error
  --     mengikuti jenis field. Boolean harus boolean/null.
  FOREACH v_key IN ARRAY c_text_keys LOOP
    IF jsonb_typeof(p_payload -> v_key) NOT IN ('string', 'null') THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_FIELD', DETAIL = v_key;
    END IF;
    v_raw := p_payload ->> v_key;
    IF v_raw IS NOT NULL
       AND (char_length(v_raw) > 500 OR v_raw ~ '[[:cntrl:]]' OR v_raw ~ c_fmt_re) THEN
      -- [T1] kode dihitung ke variabel dulu (tanpa CASE di dalam RAISE/IF)
      v_code := CASE
                  WHEN v_key IN ('student_full_name', 'father_name', 'mother_name') THEN 'INVALID_NAME'
                  WHEN v_key IN ('student_phone', 'father_phone', 'mother_phone')   THEN 'INVALID_PHONE'
                  WHEN v_key IN ('student_email', 'parents_email')                  THEN 'INVALID_EMAIL'
                  WHEN v_key = 'student_dob'                                        THEN 'INVALID_DOB'
                  ELSE 'INVALID_FIELD'
                END;
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = v_code, DETAIL = v_key;
    END IF;
  END LOOP;

  FOREACH v_key IN ARRAY c_bool_keys LOOP
    IF jsonb_typeof(p_payload -> v_key) NOT IN ('boolean', 'null') THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_FIELD', DETAIL = v_key;
    END IF;
  END LOOP;

  -- 4.2 Field wajib
  FOREACH v_key IN ARRAY c_required LOOP
    IF nullif(btrim(p_payload ->> v_key, c_ws), '') IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'MISSING_FIELD', DETAIL = v_key;
    END IF;
  END LOOP;

  -- 4.3 Ambil nilai (trim; string kosong = NULL)
  v_name             := nullif(btrim(p_payload ->> 'student_full_name', c_ws), '');
  v_gender           := nullif(btrim(p_payload ->> 'student_gender', c_ws), '');
  v_dob_raw          := nullif(btrim(p_payload ->> 'student_dob', c_ws), '');
  v_address          := nullif(btrim(p_payload ->> 'student_address', c_ws), '');
  v_phone_raw        := nullif(btrim(p_payload ->> 'student_phone', c_ws), '');
  v_email            := lower(nullif(btrim(p_payload ->> 'student_email', c_ws), ''));   -- [ASUMSI-10]
  v_ig               := nullif(btrim(p_payload ->> 'student_instagram', c_ws), '');
  v_father           := nullif(btrim(p_payload ->> 'father_name', c_ws), '');
  v_father_phone_raw := nullif(btrim(p_payload ->> 'father_phone', c_ws), '');
  v_mother           := nullif(btrim(p_payload ->> 'mother_name', c_ws), '');
  v_mother_phone_raw := nullif(btrim(p_payload ->> 'mother_phone', c_ws), '');
  v_parents_email    := lower(nullif(btrim(p_payload ->> 'parents_email', c_ws), ''));
  v_parents_ig       := nullif(btrim(p_payload ->> 'parents_instagram', c_ws), '');
  v_instrument       := nullif(btrim(p_payload ->> 'instrument', c_ws), '');
  v_day              := nullif(btrim(p_payload ->> 'preferred_day', c_ws), '');
  v_time             := nullif(btrim(p_payload ->> 'preferred_time', c_ws), '');
  v_learned          := coalesce((p_payload ->> 'learned_before')::boolean, false);
  v_exam             := coalesce((p_payload ->> 'took_exam_before')::boolean, false);
  v_duration         := nullif(btrim(p_payload ->> 'learned_duration', c_ws), '');
  v_exam_type        := nullif(btrim(p_payload ->> 'exam_type', c_ws), '');
  v_exam_grade       := nullif(btrim(p_payload ->> 'exam_grade', c_ws), '');

  -- 4.4 Nama: 2-100 karakter, tanpa < >   [ASUMSI-7]
  IF char_length(v_name) NOT BETWEEN 2 AND 100 OR v_name ~ '[<>]' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_NAME', DETAIL = 'student_full_name';
  END IF;
  IF v_father IS NOT NULL AND (char_length(v_father) NOT BETWEEN 2 AND 100 OR v_father ~ '[<>]') THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_NAME', DETAIL = 'father_name';
  END IF;
  IF v_mother IS NOT NULL AND (char_length(v_mother) NOT BETWEEN 2 AND 100 OR v_mother ~ '[<>]') THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_NAME', DETAIL = 'mother_name';
  END IF;

  -- 4.5 Gender
  IF v_gender NOT IN ('male', 'female') THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_FIELD', DETAIL = 'student_gender';
  END IF;

  -- 4.6 Tanggal lahir: format ISO YYYY-MM-DD saja (menolak 'today', 'infinity',
  --     'epoch', dst.), bukan masa depan, umur <= 100 tahun (WIB).  [ASUMSI-3]
  IF v_dob_raw !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_DOB', DETAIL = 'student_dob';
  END IF;
  BEGIN
    v_dob := v_dob_raw::date;
  EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_DOB', DETAIL = 'student_dob';
  END;
  IF v_dob > v_today
     OR date_part('year', age(v_today::timestamp, v_dob::timestamp)) > 100 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_DOB', DETAIL = 'student_dob';
  END IF;

  -- 4.7 Telepon: karakter mentah dibatasi, lalu dinormalisasi ke 628xxx  [ASUMSI-1, -9]
  IF v_phone_raw !~ c_phone_raw_re THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_PHONE', DETAIL = 'student_phone';
  END IF;
  v_phone := public.normalize_phone_id(v_phone_raw);
  IF v_phone IS NULL OR v_phone !~ c_phone_re THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_PHONE', DETAIL = 'student_phone';
  END IF;

  IF v_father_phone_raw IS NOT NULL THEN
    v_father_phone := public.normalize_phone_id(v_father_phone_raw);
    IF v_father_phone_raw !~ c_phone_raw_re OR v_father_phone IS NULL OR v_father_phone !~ c_phone_re THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_PHONE', DETAIL = 'father_phone';
    END IF;
  END IF;
  IF v_mother_phone_raw IS NOT NULL THEN
    v_mother_phone := public.normalize_phone_id(v_mother_phone_raw);
    IF v_mother_phone_raw !~ c_phone_raw_re OR v_mother_phone IS NULL OR v_mother_phone !~ c_phone_re THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_PHONE', DETAIL = 'mother_phone';
    END IF;
  END IF;

  -- 4.8 Email (opsional)
  IF v_email IS NOT NULL AND (char_length(v_email) > 254 OR v_email !~ c_email_re) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_EMAIL', DETAIL = 'student_email';
  END IF;
  IF v_parents_email IS NOT NULL AND (char_length(v_parents_email) > 254 OR v_parents_email !~ c_email_re) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_EMAIL', DETAIL = 'parents_email';
  END IF;

  -- 4.9 Teks bebas lain: tanpa < >, instagram <= 100 (alamat <= 500 lewat 4.1)
  IF v_address IS NOT NULL AND v_address ~ '[<>]' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_FIELD', DETAIL = 'student_address';
  END IF;
  IF v_ig IS NOT NULL AND (char_length(v_ig) > 100 OR v_ig ~ '[<>]') THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_FIELD', DETAIL = 'student_instagram';
  END IF;
  IF v_parents_ig IS NOT NULL AND (char_length(v_parents_ig) > 100 OR v_parents_ig ~ '[<>]') THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_FIELD', DETAIL = 'parents_instagram';
  END IF;

  -- 4.10 Instrumen: form hanya Piano (keputusan user)
  IF v_instrument <> 'Piano' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_FIELD', DETAIL = 'instrument';
  END IF;

  -- 4.11 Jadwal: Senin-Jumat 13:00-18:00, Sabtu 09:00-14:00 (timeOptions di Questionnaire.jsx)
  IF NOT (v_day = ANY (c_days)) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_FIELD', DETAIL = 'preferred_day';
  END IF;
  IF (v_day = 'saturday' AND v_time !~ '^(09|1[0-4]):00$')
     OR (v_day <> 'saturday' AND v_time !~ '^(1[3-8]):00$') THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_FIELD', DETAIL = 'preferred_time';
  END IF;

  -- 4.12 Pengalaman. Nilai yang diterima = whitelist + '-' + kosong/NULL.
  --      Jawaban 'No' -> server memaksa '-' (apa pun yang dikirim klien).
  IF v_duration IS NOT NULL AND v_duration <> '-' AND NOT (v_duration = ANY (c_durations)) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_FIELD', DETAIL = 'learned_duration';
  END IF;
  IF v_exam_type IS NOT NULL AND v_exam_type <> '-' AND NOT (v_exam_type = ANY (c_exam_types)) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_FIELD', DETAIL = 'exam_type';
  END IF;
  IF v_exam_grade IS NOT NULL AND v_exam_grade <> '-' AND NOT (v_exam_grade = ANY (c_exam_grades)) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_FIELD', DETAIL = 'exam_grade';
  END IF;

  IF v_learned THEN
    IF v_duration IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'MISSING_FIELD', DETAIL = 'learned_duration';
    ELSIF v_duration = '-' THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_FIELD', DETAIL = 'learned_duration';
    END IF;
    IF v_exam THEN
      IF v_exam_type IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'MISSING_FIELD', DETAIL = 'exam_type';
      ELSIF v_exam_type = '-' THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_FIELD', DETAIL = 'exam_type';
      END IF;
      IF v_exam_grade IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'MISSING_FIELD', DETAIL = 'exam_grade';
      ELSIF v_exam_grade = '-' THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_FIELD', DETAIL = 'exam_grade';
      END IF;
    ELSE
      v_exam_type  := '-';
      v_exam_grade := '-';
    END IF;
  ELSE
    v_duration   := '-';
    v_exam       := false;
    v_exam_type  := '-';
    v_exam_grade := '-';
  END IF;

  -- 4.13 Pemilik: dari JWT, bukan dari payload, dan hanya untuk akun
  --      ber-role 'user' / 'student'. Selain itu (anon, admin, owner, teacher,
  --      login tanpa baris public.users) -> NULL.  [ASUMSI-8]
  SELECT u.id INTO v_user_id
    FROM public.users u
   WHERE u.id = auth.uid()
     AND u.role IN ('user', 'student');

  INSERT INTO public.questionnaire (
    user_id,
    student_full_name, student_gender, student_dob, student_address,
    student_phone, student_email, student_instagram,
    father_name, father_phone, mother_name, mother_phone,
    parents_email, parents_instagram,
    instrument, preferred_day, preferred_time,
    learned_before, learned_duration, took_exam_before, exam_type, exam_grade,
    teacher_type, amount, extra, status
  ) VALUES (
    v_user_id,
    v_name, v_gender, v_dob, v_address,
    v_phone, v_email, v_ig,
    v_father, v_father_phone, v_mother, v_mother_phone,
    v_parents_email, v_parents_ig,
    v_instrument, v_day, v_time,
    v_learned, v_duration, v_exam, v_exam_type, v_exam_grade,
    'junior', NULL,
    jsonb_build_object('preferred', jsonb_build_object('day', v_day, 'time', v_time)),
    'pending'
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$fn$;

COMMENT ON FUNCTION public.submit_registration(jsonb) IS
  'Form waiting list publik (anon/authenticated). Validasi server, status pending, user_id dari JWT (role user/student). Error: P0001 dengan MESSAGE = kode.';


-- =============================================================
-- STEP 5 — register_event(...) RETURNS uuid
--   Urutan: kunci event (FOR NO KEY UPDATE) -> EVENT_NOT_FOUND -> EVENT_CLOSED ->
--   INVALID_NAME / INVALID_PHONE / INVALID_EMAIL (/ INVALID_FIELD sosmed) ->
--   EVENT_FULL -> bukti (PROOF_REQUIRED / INVALID_PROOF) -> DUPLICATE_PHONE ->
--   INSERT status 'pending'. unique_violation -> DUPLICATE_PHONE.
--   * Kunci baris events menyerialkan pendaftar bersamaan untuk event yang
--     sama (NO KEY UPDATE bentrok dengan dirinya sendiri), tetapi tidak
--     memblokir FK check (KEY SHARE) dari insert lain.
--   * DUPLICATE_PHONE sengaja dicek PALING AKHIR [ASUMSI-5]: untuk event
--     berbayar, menanyakan "nomor X sudah terdaftar?" butuh bukti valid;
--     untuk event gratis, nomor yang belum terdaftar langsung membuat baris.
--     Akibatnya nomor duplikat di event penuh mendapat EVENT_FULL.
--   * Nama/nomor kosong dilaporkan sebagai INVALID_NAME / INVALID_PHONE
--     (kontrak register_event tidak memakai MISSING_FIELD).
-- =============================================================
CREATE OR REPLACE FUNCTION public.register_event(
  p_event_id     uuid,
  p_full_name    text,
  p_phone        text,
  p_email        text DEFAULT NULL,
  p_social_media text DEFAULT NULL,
  p_proof_path   text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  c_bucket       constant text   := 'proofs';                 -- [ASUMSI-4]
  c_max_bytes    constant bigint := 5242880;                  -- 5 MB (keputusan user)
  c_max_age      constant interval := interval '1 hour';
  c_email_re     constant text := '^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$';
  c_phone_raw_re constant text := '^[0-9 +().-]{1,30}$';      -- [ASUMSI-7]
  c_phone_re     constant text := '^628[0-9]{7,11}$';         -- [ASUMSI-1]
  -- sama dengan submit_registration [ASUMSI-7]
  c_fmt_re       constant text := '[' || chr(128) || '-' || chr(159) || chr(173) || chr(1564) || chr(6158)
                                      || chr(8203) || '-' || chr(8207) || chr(8232) || '-' || chr(8238)
                                      || chr(8288) || '-' || chr(8297) || chr(12644) || chr(65279)
                                      || chr(917504) || '-' || chr(917631) || ']';
  c_ws           constant text := E' \t\r\n';
  v_today        constant date := (now() AT TIME ZONE 'Asia/Jakarta')::date;

  v_event       record;
  v_name        text;
  v_phone_raw   text;
  v_phone_norm  text;
  v_email       text;
  v_social      text;
  v_path        text;
  v_ext         text;
  v_expected_mime text;
  v_meta        jsonb;
  v_obj_created timestamptz;
  v_size_txt    text;
  v_count       bigint;
  v_constraint  text;
  v_id          uuid;
BEGIN
  -- 5.1 Kunci baris event (serialisasi race kuota/duplikat)
  SELECT e.id, e.is_published, e.is_paid, e.event_date, e.max_capacity
    INTO v_event
    FROM public.events e
   WHERE e.id = p_event_id
   FOR NO KEY UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'EVENT_NOT_FOUND';
  END IF;
  IF NOT coalesce(v_event.is_published, false) THEN   -- draft = tidak ditemukan
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'EVENT_NOT_FOUND';
  END IF;

  -- 5.2 Event lampau (WIB). event_date NULL = buka.  [ASUMSI-2]
  IF v_event.event_date IS NOT NULL AND v_event.event_date < v_today THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'EVENT_CLOSED';
  END IF;

  -- 5.3 Validasi isian
  v_name := btrim(p_full_name, c_ws);
  IF v_name IS NULL
     OR char_length(v_name) NOT BETWEEN 2 AND 100
     OR v_name ~ '[<>]'
     OR v_name ~ '[[:cntrl:]]'
     OR v_name ~ c_fmt_re THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_NAME', DETAIL = 'full_name';
  END IF;

  v_phone_raw := btrim(p_phone, c_ws);
  IF v_phone_raw IS NULL OR v_phone_raw !~ c_phone_raw_re THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_PHONE', DETAIL = 'phone';
  END IF;
  v_phone_norm := public.normalize_phone_id(v_phone_raw);
  IF v_phone_norm IS NULL OR v_phone_norm !~ c_phone_re THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_PHONE', DETAIL = 'phone';
  END IF;

  v_email := lower(nullif(btrim(p_email, c_ws), ''));          -- [ASUMSI-10]
  IF v_email IS NOT NULL
     AND (char_length(v_email) > 254 OR v_email !~ c_email_re) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_EMAIL', DETAIL = 'email';
  END IF;

  v_social := nullif(btrim(p_social_media, c_ws), '');
  IF v_social IS NOT NULL
     AND (char_length(v_social) > 100 OR v_social ~ '[<>[:cntrl:]]' OR v_social ~ c_fmt_re) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_FIELD', DETAIL = 'social_media';
  END IF;

  -- 5.4 Kuota: pending + verified dihitung (rejected tidak)   [S1: lihat header]
  IF v_event.max_capacity IS NOT NULL THEN
    SELECT count(*) INTO v_count
      FROM public.event_registrations r
     WHERE r.event_id = v_event.id
       AND r.status IN ('pending', 'verified');
    IF v_count >= v_event.max_capacity THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'EVENT_FULL';
    END IF;
  END IF;

  -- 5.5 Bukti pembayaran
  IF v_event.is_paid THEN
    v_path := p_proof_path;   -- tidak di-trim: harus sama persis dengan nama objek
    IF v_path IS NULL OR v_path = '' THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'PROOF_REQUIRED';
    END IF;

    -- event/<p_event_id>/<uuid>.<jpg|png|webp|pdf>  [ASUMSI-4]
    IF v_path !~ (
         '^event/' || v_event.id::text
         || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|pdf)$'
       ) THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_PROOF', DETAIL = 'format';
    END IF;
    v_ext := substring(v_path FROM '\.([a-z]+)$');

    -- Objek harus benar-benar ada di bucket proofs
    SELECT o.metadata, o.created_at
      INTO v_meta, v_obj_created
      FROM storage.objects o
     WHERE o.bucket_id = c_bucket
       AND o.name = v_path;
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_PROOF', DETAIL = 'not_found';
    END IF;

    -- MIME (dari metadata storage) harus diizinkan DAN cocok dengan ekstensi.
    -- [T1] CASE dihitung ke variabel dulu: CASE...THEN di dalam kondisi IF
    -- memotong kondisi pada THEN pertama (syntax error plpgsql).
    v_expected_mime := CASE v_ext
                         WHEN 'jpg'  THEN 'image/jpeg'
                         WHEN 'png'  THEN 'image/png'
                         WHEN 'webp' THEN 'image/webp'
                         WHEN 'pdf'  THEN 'application/pdf'
                       END;
    IF v_expected_mime IS NULL
       OR lower(v_meta ->> 'mimetype') IS DISTINCT FROM v_expected_mime THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_PROOF', DETAIL = 'mimetype';
    END IF;

    v_size_txt := v_meta ->> 'size';
    IF v_size_txt IS NULL OR v_size_txt !~ '^[0-9]{1,12}$' THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_PROOF', DETAIL = 'size';
    END IF;
    IF v_size_txt::bigint <= 0 OR v_size_txt::bigint > c_max_bytes THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_PROOF', DETAIL = 'size';
    END IF;

    -- Umur objek < 1 jam (mencegah memakai file lama)
    IF v_obj_created IS NULL OR v_obj_created < now() - c_max_age THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_PROOF', DETAIL = 'expired';
    END IF;

    -- Belum dipakai pendaftaran lain (juga dijaga uq_event_reg_payment_proof_path)
    IF EXISTS (SELECT 1 FROM public.event_registrations r WHERE r.payment_proof_path = v_path) THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_PROOF', DETAIL = 'used';
    END IF;
  ELSE
    v_path := NULL;   -- event gratis: bukti dari klien diabaikan
  END IF;

  -- 5.6 Duplikat (paling akhir): nomor ternormalisasi sama, status selain rejected
  IF EXISTS (
    SELECT 1 FROM public.event_registrations r
     WHERE r.event_id = v_event.id
       AND r.phone_normalized = v_phone_norm
       AND r.status <> 'rejected'
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'DUPLICATE_PHONE';
  END IF;

  -- 5.7 Insert (server yang menulis status). payment_proof_url lama tidak diisi.
  BEGIN
    INSERT INTO public.event_registrations (
      event_id, full_name, phone, email, social_media, payment_proof_path, status
    ) VALUES (
      v_event.id, v_name, v_phone_raw, v_email, v_social, v_path, 'pending'
    )
    RETURNING id INTO v_id;
  EXCEPTION WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
    IF v_constraint = 'uq_event_reg_payment_proof_path' THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_PROOF', DETAIL = 'used';
    END IF;
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'DUPLICATE_PHONE';
  END;

  RETURN v_id;
END;
$fn$;

COMMENT ON FUNCTION public.register_event(uuid, text, text, text, text, text) IS
  'Pendaftaran event publik (anon/authenticated). Kunci event FOR NO KEY UPDATE, cek tanggal/kuota/bukti/duplikat di server, status pending. Error: P0001 dengan MESSAGE = kode.';


-- =============================================================
-- STEP 6 — Owner + hak EXECUTE eksplisit
--   * OWNER TO postgres: SECURITY DEFINER bergantung pada BYPASSRLS dan
--     SELECT storage.objects milik postgres (no-op bila dijalankan sebagai postgres).
--   * Default privileges schema public memberi EXECUTE ke PUBLIC, anon,
--     authenticated untuk setiap fungsi baru. Dicabut dulu, lalu diberi ulang
--     hanya yang perlu. normalize_phone_id juga diberikan ke anon/authenticated
--     karena kolom GENERATED dievaluasi dengan hak role yang melakukan
--     INSERT/UPDATE (klien lama selama transisi, admin meng-update status).
-- =============================================================
ALTER FUNCTION public.normalize_phone_id(text) OWNER TO postgres;
ALTER FUNCTION public.submit_registration(jsonb) OWNER TO postgres;
ALTER FUNCTION public.register_event(uuid, text, text, text, text, text) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.normalize_phone_id(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.normalize_phone_id(text) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.submit_registration(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_registration(jsonb) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.register_event(uuid, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_event(uuid, text, text, text, text, text) TO anon, authenticated, service_role;

-- =============================================================
-- STEP 7 — [A] Tutup kebocoran PII sejak tahap 1 (keputusan user)
--   Policy "Authenticated can view registrations" (event_registrations,
--   PERMISSIVE SELECT TO authenticated USING true) memberi SETIAP akun login
--   (pendaftaran akun terbuka) akses baca nama, nomor WhatsApp, email, sosmed,
--   dan URL bukti semua pendaftar event (AUDIT-publik #2, RLS-CHECK).
--   Admin/owner tetap membaca lewat "Admin and owner can manage registrations".
--   Dampak ke klien LAMA (sampai klien baru live): bagi pengunjung yang login,
--   cek kapasitas & cek duplikat sisi klien di EventRSVP.jsx lama melihat 0
--   baris (sama seperti pengunjung anonim sekarang). Duplikat tetap ditolak
--   oleh unique index (STEP 3); kapasitas hanya ditegakkan penuh oleh
--   register_event. Klien baru tidak membaca tabel ini.
--   Kebalikannya: blok ROLLBACK A di akhir file ini.
-- =============================================================
DROP POLICY IF EXISTS "Authenticated can view registrations" ON public.event_registrations;

-- PostgREST memuat ulang cache skema saat COMMIT agar /rest/v1/rpc/* tersedia
NOTIFY pgrst, 'reload schema';

COMMIT;


-- =============================================================
-- STEP 8 — Verifikasi (read-only, setelah COMMIT)
--   Harapan:
--   * policy_dropped: "Authenticated can view registrations" = TIDAK ADA
--   * function: secdef=true (kecuali normalize: false), owner=postgres,
--     config=search_path="", acl TANPA entri '=X/' (PUBLIC), ada anon & authenticated.
--   * owner_bypassrls = true
--   * column: payment_proof_path & phone_normalized (generated=ALWAYS)
--   * index: uq_event_reg_event_phone_active ADA, idx_event_reg_unique_phone TIDAK ADA
--     (kalau masih ada -> STEP 3b dilewati karena duplikat; lihat 'dup_groups')
-- =============================================================
SELECT 'function' AS jenis,
       p.oid::regprocedure::text AS objek,
       'secdef=' || p.prosecdef::text
         || ' owner=' || pg_get_userbyid(p.proowner)::text
         || ' config=' || coalesce(array_to_string(p.proconfig, ','), '-') AS detail,
       coalesce(p.proacl::text, '(default: PUBLIC execute)') AS info
FROM pg_proc p
WHERE p.oid IN (
  to_regprocedure('public.normalize_phone_id(text)'),
  to_regprocedure('public.submit_registration(jsonb)'),
  to_regprocedure('public.register_event(uuid,text,text,text,text,text)')
)
UNION ALL
SELECT 'owner_bypassrls', r.rolname::text, r.rolbypassrls::text, ''
FROM pg_roles r
WHERE r.oid IN (SELECT p.proowner FROM pg_proc p WHERE p.oid = to_regprocedure('public.register_event(uuid,text,text,text,text,text)'))
UNION ALL
SELECT 'column', c.table_name::text || '.' || c.column_name::text,
       c.data_type::text || ' generated=' || c.is_generated::text,
       coalesce(c.generation_expression::text, '')
FROM information_schema.columns c
WHERE c.table_schema = 'public' AND c.table_name = 'event_registrations'
  AND c.column_name IN ('payment_proof_path', 'phone_normalized')
UNION ALL
SELECT 'index', i.indexname::text, 'ADA', i.indexdef::text
FROM pg_indexes i
WHERE i.schemaname = 'public' AND i.tablename = 'event_registrations'
  AND i.indexname IN ('uq_event_reg_event_phone_active', 'idx_event_reg_unique_phone', 'uq_event_reg_payment_proof_path')
UNION ALL
SELECT 'constraint', con.conname::text, 'ADA', pg_get_constraintdef(con.oid)
FROM pg_constraint con
WHERE con.conrelid = 'public.event_registrations'::regclass
  AND con.conname IN ('event_registrations_payment_proof_path_check', 'event_registrations_status_check')
UNION ALL
SELECT 'dup_groups', 'event_id+phone_normalized (status<>rejected)', count(*)::text, 'harus 0'
FROM (
  SELECT 1 FROM public.event_registrations r
  WHERE r.status <> 'rejected' AND r.phone_normalized IS NOT NULL
  GROUP BY r.event_id, r.phone_normalized HAVING count(*) > 1
) AS d
UNION ALL
SELECT 'policy_dropped', 'event_registrations "Authenticated can view registrations"',
       CASE WHEN EXISTS (SELECT 1 FROM pg_policies p
                          WHERE p.schemaname = 'public' AND p.tablename = 'event_registrations'
                            AND p.policyname = 'Authenticated can view registrations')
            THEN 'MASIH ADA' ELSE 'TIDAK ADA' END,
       'harus TIDAK ADA'
ORDER BY 1, 2;


-- =============================================================
-- ROLLBACK A (MANUAL) — HANYA policy STEP 7, tanpa menyentuh RPC/kolom/index.
--   Kebalikan persis (teks deparse pg_policies produksi 2026-11-29:
--   PERMISSIVE SELECT {authenticated} USING true). MEMBUKA KEMBALI kebocoran
--   PII ke semua akun login; pakai hanya bila ada fitur non-admin yang
--   ternyata bergantung padanya. Tempatnya di file ini (bukan di
--   rollback-public-forms-revoke.sql) karena policy ini di-drop di tahap 1;
--   rollback revoke TIDAK membuatnya kembali.
-- =============================================================
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DROP POLICY IF EXISTS "Authenticated can view registrations" ON public.event_registrations;
-- CREATE POLICY "Authenticated can view registrations"
--   ON public.event_registrations
--   AS PERMISSIVE
--   FOR SELECT
--   TO authenticated
--   USING (true);
-- COMMIT;


-- =============================================================
-- ROLLBACK B (MANUAL) — seluruh tahap 1, hanya SEBELUM migration-public-forms-revoke.sql.
--   Jika revoke sudah dijalankan, jalankan rollback-public-forms-revoke.sql dulu.
--   Menghapus kolom payment_proof_path MENGHAPUS path bukti pendaftar baru.
--   Sertakan blok ROLLBACK A bila policy STEP 7 juga ingin dikembalikan.
-- =============================================================
-- BEGIN;
-- DROP FUNCTION IF EXISTS public.register_event(uuid, text, text, text, text, text);
-- DROP FUNCTION IF EXISTS public.submit_registration(jsonb);
-- CREATE UNIQUE INDEX IF NOT EXISTS idx_event_reg_unique_phone
--   ON public.event_registrations (event_id, phone);   -- gagal bila sudah ada daftar-ulang nomor rejected
-- DROP INDEX IF EXISTS public.uq_event_reg_event_phone_active;
-- DROP INDEX IF EXISTS public.uq_event_reg_payment_proof_path;
-- ALTER TABLE public.event_registrations DROP CONSTRAINT IF EXISTS event_registrations_payment_proof_path_check;
-- ALTER TABLE public.event_registrations DROP COLUMN IF EXISTS phone_normalized;
-- ALTER TABLE public.event_registrations DROP COLUMN IF EXISTS payment_proof_path;
-- DROP FUNCTION IF EXISTS public.normalize_phone_id(text);
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;

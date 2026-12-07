-- =============================================================
-- ROLLBACK untuk: migration-public-forms-revoke.sql
-- TUJUAN: mengembalikan PERSIS grant + policy yang dihapus oleh file
--         revoke, bila klien baru bermasalah dan alur lama harus hidup
--         lagi. File ini DITULIS SEBELUM file revoke.
-- PERINGATAN: menjalankan file ini MEMBUKA KEMBALI celah AUDIT-publik
--   #2/#3/#5/#10 (insert anon WITH CHECK true, baca questionnaire anonim).
--   Pakai hanya darurat, lalu perbaiki klien dan jalankan revoke lagi.
-- Sumber definisi: pg_policies + pg_class.relacl produksi
--   (proyek grgkfcgvzawoyyztagbz, dicek read-only 2026-11-29). Ekspresi
--   ditulis dalam bentuk deparse pg_policies, mis. ( SELECT auth.uid() AS uid)
--   dan 'proofs'::text, agar hasil pg_policies setelah rollback identik.
-- Yang dikembalikan: 6 policy tabel + 4 policy storage (= 10 target revoke),
--   grant tabel anon, dan EXECUTE anon normalize_phone_id.
-- SENGAJA TIDAK dikembalikan:
--   * "Authenticated can view registrations" (event_registrations, USING true):
--     di-drop di tahap 1, bukan oleh revoke [A]. Bila perlu, pakai blok
--     ROLLBACK A di migration-public-forms-rpc.sql.
--   * payments_status_check (ditambah oleh file revoke). Klien lama selalu
--     menulis status 'pending' dan admin menulis 'verified'/'rejected', jadi
--     constraint ini tidak menghalangi alur lama. Constraint ini SENGAJA
--     TIDAK DI-DROP. Bila benar-benar perlu kondisi 100% awal:
--       ALTER TABLE public.payments DROP CONSTRAINT IF EXISTS payments_status_check;
--   * event_registrations_status_check -> SUDAH ADA sebelum migrasi, jangan di-drop.
--   * bucket `proofs` privat / MIME / limit -> bagian ROLLBACK di
--     migration-public-forms-storage.sql
--   * RPC, kolom, index -> bagian ROLLBACK di migration-public-forms-rpc.sql
-- Seluruh rollback dalam satu transaksi BEGIN ... COMMIT.
-- [R4] Jalankan file UTUH. Jika editor melapor "current transaction is
--   aborted", jalankan `ROLLBACK;` sendirian. Andalkan SELECT verifikasi di akhir.
-- Jalankan di Supabase: Dashboard → SQL Editor → New query
-- =============================================================

BEGIN;
SET LOCAL lock_timeout = '5s';   -- [S1]

-- STEP 1 — Grant tabel untuk anon (relacl asli: anon=arwdDxtm/postgres,
--          = ALL PRIVILEGES di PostgreSQL 17, termasuk MAINTAIN).
--          Tidak ada grant per kolom sebelumnya (pg_attribute.attacl kosong),
--          dan tidak ada entri PUBLIC di relacl.
GRANT ALL ON TABLE public.questionnaire       TO anon;
GRANT ALL ON TABLE public.payments            TO anon;
GRANT ALL ON TABLE public.event_registrations TO anon;

-- [R3] EXECUTE anon pada normalize_phone_id dicabut oleh file revoke; klien
--      lama yang insert langsung ke event_registrations membutuhkannya
--      (kolom generated phone_normalized).
GRANT EXECUTE ON FUNCTION public.normalize_phone_id(text) TO anon;

-- STEP 2 — questionnaire (definisi asli)
DROP POLICY IF EXISTS "Allow anonymous insert on questionnaire" ON public.questionnaire;
CREATE POLICY "Allow anonymous insert on questionnaire"
  ON public.questionnaire
  AS PERMISSIVE
  FOR INSERT
  TO anon
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow anonymous select own submission on questionnaire" ON public.questionnaire;
CREATE POLICY "Allow anonymous select own submission on questionnaire"
  ON public.questionnaire
  AS PERMISSIVE
  FOR SELECT
  TO anon
  USING ((user_id IS NULL));

DROP POLICY IF EXISTS "insert own questionnaire" ON public.questionnaire;
CREATE POLICY "insert own questionnaire"
  ON public.questionnaire
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));

-- STEP 3 — payments (definisi asli)
DROP POLICY IF EXISTS "Allow anonymous insert on payments" ON public.payments;
CREATE POLICY "Allow anonymous insert on payments"
  ON public.payments
  AS PERMISSIVE
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "insert own payment" ON public.payments;
CREATE POLICY "insert own payment"
  ON public.payments
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));

-- STEP 4 — event_registrations (definisi asli)
DROP POLICY IF EXISTS "Public can register for events" ON public.event_registrations;
CREATE POLICY "Public can register for events"
  ON public.event_registrations
  AS PERMISSIVE
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

-- [A] "Authenticated can view registrations" SENGAJA TIDAK dibuat ulang di sini:
--     policy itu di-drop di tahap 1 (migration-public-forms-rpc.sql STEP 7),
--     bukan oleh file revoke. Kebalikannya ada di ROLLBACK A file rpc.

-- STEP 5 — storage.objects (definisi asli). supautils.policy_grants produksi
--   mengizinkan postgres membuat policy di storage.objects; jika ditolak
--   "must be owner of table objects", buat lewat Dashboard → Storage → Policies.
DROP POLICY IF EXISTS "Allow anonymous upload to proofs" ON storage.objects;
CREATE POLICY "Allow anonymous upload to proofs"
  ON storage.objects
  AS PERMISSIVE
  FOR INSERT
  TO anon, authenticated
  WITH CHECK ((bucket_id = 'proofs'::text));

DROP POLICY IF EXISTS "Anyone can upload proof" ON storage.objects;
CREATE POLICY "Anyone can upload proof"
  ON storage.objects
  AS PERMISSIVE
  FOR INSERT
  TO public
  WITH CHECK ((bucket_id = 'proofs'::text));

DROP POLICY IF EXISTS "Anyone can upload payment proof" ON storage.objects;
CREATE POLICY "Anyone can upload payment proof"
  ON storage.objects
  AS PERMISSIVE
  FOR INSERT
  TO anon, authenticated
  WITH CHECK ((bucket_id = 'payment-proofs'::text));

DROP POLICY IF EXISTS "user upload own proofs" ON storage.objects;
CREATE POLICY "user upload own proofs"
  ON storage.objects
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((bucket_id = 'proofs'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));

NOTIFY pgrst, 'reload schema';

COMMIT;

-- STEP 6 — Verifikasi (read-only, setelah COMMIT): bandingkan dengan teks
--   pg_policies sebelum revoke (dicatat di header file revoke).
SELECT 'policy' AS jenis, schemaname || '.' || tablename AS objek, policyname::text AS nama,
       permissive || ' ' || cmd || ' ' || roles::text AS detail,
       'USING ' || coalesce(qual, '-') || ' | CHECK ' || coalesce(with_check, '-') AS ekspresi
FROM pg_policies
WHERE (schemaname = 'public' AND tablename IN ('questionnaire', 'payments', 'event_registrations'))
   OR (schemaname = 'storage' AND tablename = 'objects'
       AND policyname IN ('Allow anonymous upload to proofs', 'Anyone can upload proof',
                          'Anyone can upload payment proof', 'user upload own proofs',
                          'Public upload event proofs'))
UNION ALL
SELECT 'grant_anon', c.oid::regclass::text, '', coalesce(c.relacl::text, ''), ''
FROM pg_class c
WHERE c.oid IN ('public.questionnaire'::regclass, 'public.payments'::regclass, 'public.event_registrations'::regclass)
ORDER BY 1, 2, 3;

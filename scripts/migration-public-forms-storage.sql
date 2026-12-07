-- =============================================================
-- Migration: Storage untuk bukti pembayaran event (bucket `proofs`)
-- MASALAH: AUDIT-publik #5, #6 + RLS-CHECK.md.
--   * Bucket `proofs` PUBLIC: file terbaca lewat /object/public/... tanpa policy.
--   * Upload anon ke `proofs` boleh path bebas ("Allow anonymous upload to
--     proofs", "Anyone can upload proof"), MIME tanpa PDF.
--   * Klien event lama upload ke bucket `payment-proofs` (public) dan
--     menyimpan URL publik.
-- FIX (file ini ADITIF: aman dijalankan SEBELUM klien baru di-deploy):
--   STEP 1  `proofs` -> privat, file_size_limit 5 MB, MIME jpeg/png/webp/pdf
--   STEP 2  policy INSERT baru khusus path event/<event_id>/<uuid>.<ext>
--           untuk event yang is_published DAN is_paid
--   STEP 3  pastikan policy SELECT admin/owner ada di `proofs` & `payment-proofs`
--           (dibutuhkan createSignedUrl di panel admin)
--   STEP 4  SELECT verifikasi (setelah COMMIT)
--   Semua perubahan dalam satu transaksi BEGIN ... COMMIT.
--   TIDAK diubah di sini:
--   * flag public bucket `payment-proofs` (dipakai SPP murid lewat
--     getPublicUrl — cakupan AUDIT-portal #5).
--   * policy lama "Allow anonymous upload to proofs", "Anyone can upload proof"
--     (path bebas) dan "user upload own proofs" (<uid>/) TETAP dulu agar klien
--     lama tidak rusak. Selama policy path-bebas itu masih ada, policy STEP 2
--     belum membatasi apa pun (policy PERMISSIVE di-OR). Pembatasan baru
--     efektif setelah migration-public-forms-revoke.sql men-drop policy lama.
-- Jalankan di Supabase: Dashboard → SQL Editor → New query
-- Urutan: setelah migration-public-forms-rpc.sql, sebelum deploy klien baru.
--
-- RISIKO YANG SENGAJA BELUM DITANGANI (didokumentasikan saja):
--   [S1] Tanpa CAPTCHA / rate limit, anon bisa mengunggah banyak file 5 MB ke
--        event berbayar yang dipublikasikan, dan mengisi kuota event.
--   [S6] Sampai file revoke dijalankan, upload path bebas ke `proofs` dan
--        upload anon ke `payment-proofs` masih terbuka.
--   [CAPTCHA] belum ada (ASUMSI-6).
--
-- FAKTA PRODUKSI (cek read-only 2026-11-29):
--   proofs         : public=true, 5 MB, MIME [image/jpeg, image/jpg, image/png, image/webp]
--   payment-proofs : public=true, 5 MB, MIME [application/pdf, image/jpeg, image/png, image/webp]
--   Policy non-INSERT untuk anon/public di storage.objects hanya
--   "Public read learning-materials" dan "public read media gallery" (bukan
--   bucket bukti). Tidak ada UPDATE/DELETE untuk anon.
--   Admin melihat bukti lewat createSignedUrl (src/lib/proofs.js
--   resolveAdminProof); 7 dari 8 payments.proof_url berupa URL
--   /object/public/proofs/... dan 1 berupa path anonymous/... — semuanya
--   dikonversi ke signed URL oleh klien admin, jadi bucket privat tidak
--   memutus tampilan bukti lama.
--   [R6] Policy STEP 2 membaca public.events dengan hak pemanggil. Policy
--   produksi "public read published events" berlaku TO public (= anon DAN
--   authenticated), USING (is_published = true), jadi helper SECURITY DEFINER
--   tidak diperlukan. Jika policy events itu kelak dipersempit (mis. hanya
--   anon), upload bukti oleh user login akan ditolak — cek baris 'events_policy'
--   di STEP 4.
--
-- [ASUMSI-4] bukti event di bucket `proofs`, prefiks event/<event_id>/<uuid>.<ext>.
-- CATATAN IZIN: storage.objects dimiliki supabase_storage_admin, tetapi
--   supautils.policy_grants produksi memuat postgres -> storage.objects
--   (dicek 2026-11-29), jadi CREATE/DROP POLICY dari SQL Editor diizinkan.
--   Jika tetap ditolak "must be owner of table objects", buat policy yang sama
--   lewat Dashboard → Storage → Policies (ekspresi identik).
-- LANGKAH MANUAL (tidak bisa dicek via SQL): pastikan schema `storage` TIDAK
--   ada di Dashboard → Project Settings → API → Exposed schemas (default
--   Supabase hanya public/graphql_public). pgrst.db_schemas tidak terbaca dari SQL.
-- [R4] Jalankan file UTUH. Jika editor melapor "current transaction is
--   aborted", jalankan `ROLLBACK;` sendirian. Jangan mengandalkan NOTICE/WARNING
--   (bisa tidak tampil); andalkan baris SELECT verifikasi di akhir file.
-- =============================================================

BEGIN;
SET LOCAL lock_timeout = '5s';   -- [S1] gagal cepat bila storage.objects/buckets terkunci

-- =============================================================
-- STEP 1 — Bucket `proofs` privat + batas server
--   'image/jpg' (bukan MIME resmi) dikeluarkan sesuai keputusan
--   JPG/PNG/WEBP/PDF. Browser utama mengirim 'image/jpeg' untuk file .jpg.
-- =============================================================
UPDATE storage.buckets
   SET public             = false,
       file_size_limit    = 5242880,
       allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
 WHERE id = 'proofs';


-- =============================================================
-- STEP 2 — INSERT bukti event (anon + authenticated)
--   * path persis event/<uuid event>/<uuid>.<jpg|png|webp|pdf>
--   * event tersebut is_published = true DAN is_paid = true
--     (subquery berjalan dengan hak pemanggil; lihat [R6] di header)
--   * Perbandingan e.id::text dengan segmen path (bukan cast ke uuid) supaya
--     path aneh tidak memicu error cast.
--   * Tidak ada policy SELECT/UPDATE/DELETE untuk anon: anon tidak bisa
--     me-list, membaca, menimpa (upsert), atau menghapus file.
--   Validasi akhir (objek ada, MIME, ukuran, umur < 1 jam, belum dipakai)
--   tetap dilakukan register_event di server.
-- =============================================================
DROP POLICY IF EXISTS "Public upload event proofs" ON storage.objects;
CREATE POLICY "Public upload event proofs"
  ON storage.objects
  AS PERMISSIVE
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    bucket_id = 'proofs'
    AND name ~ '^event/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|pdf)$'
    AND EXISTS (
      SELECT 1
        FROM public.events e
       WHERE e.id::text = (storage.foldername(objects.name))[2]
         AND e.is_published = true
         AND e.is_paid = true
    )
  );


-- =============================================================
-- STEP 3 — Pastikan admin/owner bisa SELECT (signed URL) di kedua bucket.
--   Produksi sudah punya "admin read all proofs" (proofs) dan
--   "Admin and owner can view proofs" (payment-proofs). Blok ini hanya
--   membuat ulang jika hilang, dengan definisi identik produksi.
-- =============================================================
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'storage' AND tablename = 'objects'
       AND policyname = 'admin read all proofs'
  ) THEN
    EXECUTE $p$
      CREATE POLICY "admin read all proofs"
        ON storage.objects
        AS PERMISSIVE
        FOR SELECT
        TO authenticated
        USING (
          (bucket_id = 'proofs'::text)
          AND (EXISTS ( SELECT 1
                          FROM public.users
                         WHERE ((users.id = ( SELECT auth.uid() AS uid))
                                AND (users.role = ANY (ARRAY['admin'::text, 'owner'::text])))))
        )
    $p$;
    RAISE NOTICE 'Policy "admin read all proofs" dibuat (sebelumnya tidak ada).';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'storage' AND tablename = 'objects'
       AND policyname = 'Admin and owner can view proofs'
  ) THEN
    EXECUTE $p$
      CREATE POLICY "Admin and owner can view proofs"
        ON storage.objects
        AS PERMISSIVE
        FOR SELECT
        TO authenticated
        USING ((bucket_id = 'payment-proofs'::text) AND public.is_admin_or_owner())
    $p$;
    RAISE NOTICE 'Policy "Admin and owner can view proofs" dibuat (sebelumnya tidak ada).';
  END IF;
END $$;

COMMIT;


-- =============================================================
-- STEP 4 — Verifikasi (read-only, setelah COMMIT)
--   Harapan:
--   * bucket proofs: public=false, 5242880, MIME 4 jenis.
--     payment-proofs TIDAK berubah (public=true).
--   * policy "Public upload event proofs" ada (INSERT, {anon,authenticated}).
--   * policy SELECT admin ada untuk kedua bucket.
--   * 'anon_non_insert' [R7]: SEMUA policy non-INSERT untuk anon/public di
--     storage.objects (bucket apa pun). Harapan saat ini hanya
--     "Public read learning-materials" dan "public read media gallery";
--     tidak boleh ada yang menyebut proofs / payment-proofs.
--   * 'events_policy' [R6]: "public read published events" TO {public}.
-- =============================================================
SELECT 'bucket' AS jenis, b.id::text AS objek,
       'public=' || b.public::text || ' limit=' || coalesce(b.file_size_limit::text, '-') AS detail,
       coalesce(b.allowed_mime_types::text, '-') AS info
FROM storage.buckets b
WHERE b.id IN ('proofs', 'payment-proofs')
UNION ALL
SELECT 'policy_bukti', p.policyname::text, p.cmd || ' ' || p.roles::text,
       coalesce(p.qual, '') || ' | ' || coalesce(p.with_check, '')
FROM pg_policies p
WHERE p.schemaname = 'storage' AND p.tablename = 'objects'
  AND (coalesce(p.qual, '') || coalesce(p.with_check, '')) ~ '(proofs|payment-proofs)'
UNION ALL
SELECT 'anon_non_insert', p.policyname::text, p.cmd || ' ' || p.roles::text,
       coalesce(p.qual, '') || ' | ' || coalesce(p.with_check, '')
FROM pg_policies p
WHERE p.schemaname = 'storage' AND p.tablename = 'objects'
  AND p.cmd <> 'INSERT'
  AND (p.roles && ARRAY['anon', 'public']::name[])
UNION ALL
SELECT 'events_policy', p.policyname::text, p.cmd || ' ' || p.roles::text, coalesce(p.qual, '')
FROM pg_policies p
WHERE p.schemaname = 'public' AND p.tablename = 'events' AND p.cmd IN ('SELECT', 'ALL')
ORDER BY 1, 2;


-- =============================================================
-- ROLLBACK (MANUAL) — kembalikan kondisi bucket & policy sebelum file ini
-- =============================================================
-- BEGIN;
-- UPDATE storage.buckets
--    SET public = true,
--        file_size_limit = 5242880,
--        allowed_mime_types = ARRAY['image/jpeg', 'image/jpg', 'image/png', 'image/webp']
--  WHERE id = 'proofs';
-- DROP POLICY IF EXISTS "Public upload event proofs" ON storage.objects;
-- -- (Policy STEP 3 sudah ada sebelumnya di produksi; jangan di-drop.)
-- COMMIT;

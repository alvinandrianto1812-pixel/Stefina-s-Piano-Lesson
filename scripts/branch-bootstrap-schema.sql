-- =============================================================
-- Bootstrap: replika skema produksi yang RELEVAN untuk uji form publik
--            di Supabase branch / proyek staging KOSONG.
-- !!! JANGAN JALANKAN DI PRODUKSI (grgkfcgvzawoyyztagbz). !!!
--   STEP 0 membatalkan seluruh transaksi bila tabel form sudah ada.
-- ALASAN: riwayat migrasi produksi (17 migrasi, 2026-03-25 .. 2026-11-16)
--   TIDAK memuat CREATE TABLE maupun bucket; skema awal dibuat manual lewat
--   SQL Editor. Branch yang dibangun dari riwayat migrasi akan kosong, dan
--   migrasi pertama (fix_rls_and_policies) hampir pasti gagal karena tabelnya
--   tidak ada.
-- ISI (direkonstruksi dari katalog produksi, read-only, 2026-11-29):
--   * extension uuid-ossp (schema extensions)
--   * tabel public.users, questionnaire, payments, events, event_registrations
--     (kolom, tipe, default, constraint, index, RLS) — TANPA DATA PRODUKSI
--   * fungsi is_admin_or_owner, get_current_user_role, update_updated_at_column,
--     enforce_payment_amount (definisi persis produksi, termasuk kelemahannya)
--   * trigger trg_event_registrations_updated_at, trg_enforce_payment_amount
--   * policy RLS ke-5 tabel PERSIS seperti produksi (termasuk policy permisif
--     yang akan ditutup oleh migration-public-forms-*.sql)
--   * bucket proofs & payment-proofs (setelan produksi) + 9 policy storage
--     yang menyebut kedua bucket
--   * STEP 9: seed akun uji SINTETIS (email example.invalid, tanpa PII)
-- TIDAK DISALIN: data apa pun, tabel lain (students, invoices, teachers, ...),
--   cron, edge function, bucket lain. Tidak dibutuhkan oleh skrip form publik.
-- URUTAN DI BRANCH: file ini -> migration-public-forms-rpc.sql ->
--   migration-public-forms-storage.sql -> test-public-forms-rpc.sql (fase pre)
--   -> smoke test klien baru -> migration-public-forms-revoke.sql ->
--   test-public-forms-rpc.sql (fase post).
-- [R4] Jalankan UTUH. Jika "current transaction is aborted", jalankan
--   `ROLLBACK;` sendirian. Andalkan SELECT verifikasi di akhir.
-- BELUM TERUJI: belum pernah dijalankan di mana pun.
-- =============================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

-- =============================================================
-- STEP 0 — Penjaga: hanya untuk database tanpa tabel form
-- =============================================================
DO $$
BEGIN
  IF to_regclass('public.questionnaire') IS NOT NULL
     OR to_regclass('public.event_registrations') IS NOT NULL
     OR to_regclass('public.payments') IS NOT NULL
     OR to_regclass('public.users') IS NOT NULL THEN
    RAISE EXCEPTION 'BATAL: tabel form/users sudah ada. File ini HANYA untuk branch/staging KOSONG — jangan jalankan di produksi.';
  END IF;
END $$;

-- =============================================================
-- STEP 1 — Extension
-- =============================================================
CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;

-- =============================================================
-- STEP 2 — Tabel (urutan kolom mengikuti produksi; kolom yang di-drop di
--   produksi tidak direplikasi)
-- =============================================================
CREATE TABLE public.users (
  id         uuid NOT NULL DEFAULT extensions.uuid_generate_v4(),
  name       text,
  email      text,
  created_at timestamp without time zone DEFAULT now(),
  role       text DEFAULT 'user'::text,
  CONSTRAINT users_pkey PRIMARY KEY (id),
  CONSTRAINT users_email_key UNIQUE (email),
  CONSTRAINT users_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT users_role_check CHECK ((role = ANY (ARRAY['user'::text, 'admin'::text, 'owner'::text, 'teacher'::text, 'student'::text])))
);

CREATE TABLE public.questionnaire (
  id                uuid NOT NULL DEFAULT extensions.uuid_generate_v4(),
  user_id           uuid,
  created_at        timestamp with time zone DEFAULT now(),
  student_full_name text,
  student_gender    text,
  student_dob       date,
  student_address   text,
  student_phone     text,
  student_email     text,
  student_instagram text,
  father_name       text,
  father_phone      text,
  mother_name       text,
  mother_phone      text,
  parents_email     text,
  parents_instagram text,
  instrument        text,
  preferred_day     text,
  preferred_time    text,
  learned_before    boolean,
  learned_duration  text,
  took_exam_before  boolean,
  exam_type         text,
  exam_grade        text,
  teacher_type      text,
  amount            numeric,
  extra             jsonb DEFAULT '{}'::jsonb,
  status            text NOT NULL DEFAULT 'pending'::text,
  reviewed_at       timestamp with time zone,
  reviewed_by       uuid,
  CONSTRAINT questionnaire_pkey PRIMARY KEY (id),
  CONSTRAINT questionnaire_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE,
  CONSTRAINT questionnaire_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.users(id),
  CONSTRAINT questionnaire_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text])))
);

CREATE TABLE public.payments (
  id               uuid NOT NULL DEFAULT extensions.uuid_generate_v4(),
  user_id          uuid,
  questionnaire_id uuid,
  amount           numeric(12,2) NOT NULL,
  proof_url        text NOT NULL,
  status           text DEFAULT 'pending'::text,
  created_at       timestamp without time zone DEFAULT now(),
  CONSTRAINT payments_pkey PRIMARY KEY (id),
  CONSTRAINT payments_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE,
  CONSTRAINT payments_questionnaire_id_fkey FOREIGN KEY (questionnaire_id) REFERENCES public.questionnaire(id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT payments_amount_positive CHECK ((amount > (0)::numeric))
);

CREATE TABLE public.events (
  id              uuid NOT NULL DEFAULT gen_random_uuid(),
  title           text NOT NULL,
  description     text,
  event_date      date,
  location        text,
  poster_url      text,
  is_published    boolean DEFAULT false,
  created_at      timestamp with time zone DEFAULT now(),
  subtitle        text,
  time_start      text,
  time_end        text,
  location_detail text,
  city            text DEFAULT 'Jakarta, Indonesia'::text,
  tags            text[] DEFAULT '{}'::text[],
  highlight       boolean DEFAULT false,
  is_paid         boolean NOT NULL DEFAULT false,
  price           numeric(12,2) DEFAULT 0,
  max_capacity    integer,
  CONSTRAINT events_pkey PRIMARY KEY (id)
);

CREATE TABLE public.event_registrations (
  id                uuid NOT NULL DEFAULT gen_random_uuid(),
  event_id          uuid NOT NULL,
  full_name         text NOT NULL,
  phone             text NOT NULL,
  email             text,
  social_media      text,
  payment_proof_url text,
  status            text NOT NULL DEFAULT 'pending'::text,
  verified_by       uuid,
  verified_at       timestamp with time zone,
  notes             text,
  created_at        timestamp with time zone DEFAULT now(),
  updated_at        timestamp with time zone DEFAULT now(),
  CONSTRAINT event_registrations_pkey PRIMARY KEY (id),
  CONSTRAINT event_registrations_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE CASCADE,
  CONSTRAINT event_registrations_verified_by_fkey FOREIGN KEY (verified_by) REFERENCES auth.users(id) ON DELETE SET NULL,
  CONSTRAINT event_registrations_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'verified'::text, 'rejected'::text])))
);

-- Index non-PK (persis produksi)
CREATE UNIQUE INDEX idx_event_reg_unique_phone ON public.event_registrations USING btree (event_id, phone);
CREATE INDEX idx_event_registrations_event_id ON public.event_registrations USING btree (event_id);
CREATE INDEX idx_events_published_date ON public.events USING btree (is_published, event_date DESC);
CREATE INDEX idx_payments_questionnaire_id ON public.payments USING btree (questionnaire_id);
CREATE INDEX idx_payments_status ON public.payments USING btree (status);
CREATE INDEX idx_payments_user_id ON public.payments USING btree (user_id);
CREATE INDEX idx_questionnaire_user_id ON public.questionnaire USING btree (user_id);

-- Grant tabel seperti produksi (arwdDxtm untuk anon/authenticated/service_role)
GRANT ALL ON TABLE public.users, public.questionnaire, public.payments, public.events, public.event_registrations
  TO anon, authenticated, service_role;

-- =============================================================
-- STEP 3 — Fungsi (definisi persis produksi; kelemahan search_path ikut
--   direplikasi agar perilaku sama — bukan diperbaiki di sini)
-- =============================================================
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_payment_amount()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  -- Jika payment ini terkait questionnaire, paksa amount = 500000
  IF NEW.questionnaire_id IS NOT NULL THEN
    NEW.amount := 500000;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_current_user_role()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT role FROM public.users WHERE id = auth.uid(); $function$;

CREATE OR REPLACE FUNCTION public.is_admin_or_owner()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = auth.uid()
    AND role IN ('admin', 'owner')
  )
$function$;

-- ACL produksi: get_current_user_role tanpa PUBLIC; lainnya default (PUBLIC + role Supabase)
REVOKE ALL ON FUNCTION public.get_current_user_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_current_user_role() TO anon, authenticated, service_role;

-- =============================================================
-- STEP 4 — Trigger
-- =============================================================
CREATE TRIGGER trg_event_registrations_updated_at BEFORE UPDATE ON public.event_registrations
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_enforce_payment_amount BEFORE INSERT OR UPDATE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.enforce_payment_amount();

-- =============================================================
-- STEP 5 — RLS + policy (persis produksi 2026-11-29)
-- =============================================================
ALTER TABLE public.users               ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questionnaire       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_registrations ENABLE ROW LEVEL SECURITY;

-- users
CREATE POLICY "admin_select_users" ON public.users AS PERMISSIVE FOR SELECT TO authenticated
  USING (((public.get_current_user_role() = ANY (ARRAY['admin'::text, 'owner'::text])) OR (id = auth.uid())));
CREATE POLICY "admin_update_users" ON public.users AS PERMISSIVE FOR UPDATE TO authenticated
  USING (((public.get_current_user_role() = 'owner'::text) OR ((public.get_current_user_role() = 'admin'::text) AND (role = ANY (ARRAY['user'::text, 'student'::text, 'teacher'::text])))))
  WITH CHECK (((public.get_current_user_role() = 'owner'::text) OR ((public.get_current_user_role() = 'admin'::text) AND (role = ANY (ARRAY['user'::text, 'student'::text, 'teacher'::text])))));
CREATE POLICY "insert self row" ON public.users AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (((id = ( SELECT auth.uid() AS uid)) AND (role = 'user'::text)));
CREATE POLICY "select_self" ON public.users AS PERMISSIVE FOR SELECT TO authenticated
  USING ((id = ( SELECT auth.uid() AS uid)));
CREATE POLICY "update_self" ON public.users AS PERMISSIVE FOR UPDATE TO public
  USING ((id = ( SELECT auth.uid() AS uid)))
  WITH CHECK (((id = ( SELECT auth.uid() AS uid)) AND (role = public.get_current_user_role())));

-- questionnaire
CREATE POLICY "Allow anonymous insert on questionnaire" ON public.questionnaire AS PERMISSIVE FOR INSERT TO anon
  WITH CHECK (true);
CREATE POLICY "Allow anonymous select own submission on questionnaire" ON public.questionnaire AS PERMISSIVE FOR SELECT TO anon
  USING ((user_id IS NULL));
CREATE POLICY "admin select questionnaire" ON public.questionnaire AS PERMISSIVE FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1 FROM public.users WHERE ((users.id = ( SELECT auth.uid() AS uid)) AND (users.role = 'admin'::text)))));
CREATE POLICY "admin update questionnaire" ON public.questionnaire AS PERMISSIVE FOR UPDATE TO public
  USING ((EXISTS ( SELECT 1 FROM public.users WHERE ((users.id = ( SELECT auth.uid() AS uid)) AND (users.role = 'admin'::text)))));
CREATE POLICY "insert own questionnaire" ON public.questionnaire AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));
CREATE POLICY "owner_all_questionnaire" ON public.questionnaire AS PERMISSIVE FOR ALL TO authenticated
  USING ((EXISTS ( SELECT 1 FROM public.users WHERE ((users.id = ( SELECT auth.uid() AS uid)) AND (users.role = 'owner'::text)))))
  WITH CHECK ((EXISTS ( SELECT 1 FROM public.users WHERE ((users.id = ( SELECT auth.uid() AS uid)) AND (users.role = 'owner'::text)))));
CREATE POLICY "select own questionnaire" ON public.questionnaire AS PERMISSIVE FOR SELECT TO authenticated
  USING ((user_id = ( SELECT auth.uid() AS uid)));

-- payments
CREATE POLICY "Allow anonymous insert on payments" ON public.payments AS PERMISSIVE FOR INSERT TO anon, authenticated
  WITH CHECK (true);
CREATE POLICY "admin_owner_payments" ON public.payments AS PERMISSIVE FOR ALL TO authenticated
  USING ((EXISTS ( SELECT 1 FROM public.users WHERE ((users.id = ( SELECT auth.uid() AS uid)) AND (users.role = ANY (ARRAY['admin'::text, 'owner'::text]))))));
CREATE POLICY "insert own payment" ON public.payments AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));
CREATE POLICY "select own payment" ON public.payments AS PERMISSIVE FOR SELECT TO authenticated
  USING ((user_id = ( SELECT auth.uid() AS uid)));

-- events
CREATE POLICY "admin_owner_events" ON public.events AS PERMISSIVE FOR ALL TO authenticated
  USING (public.is_admin_or_owner()) WITH CHECK (public.is_admin_or_owner());
CREATE POLICY "public read published events" ON public.events AS PERMISSIVE FOR SELECT TO public
  USING ((is_published = true));

-- event_registrations
CREATE POLICY "Admin and owner can manage registrations" ON public.event_registrations AS PERMISSIVE FOR ALL TO authenticated
  USING (public.is_admin_or_owner()) WITH CHECK (public.is_admin_or_owner());
CREATE POLICY "Authenticated can view registrations" ON public.event_registrations AS PERMISSIVE FOR SELECT TO authenticated
  USING (true);
CREATE POLICY "Public can register for events" ON public.event_registrations AS PERMISSIVE FOR INSERT TO anon, authenticated
  WITH CHECK (true);

-- =============================================================
-- STEP 6 — Bucket (setelan produksi). Bila INSERT ke storage.buckets ditolak
--   trigger storage, buat kedua bucket lewat Dashboard → Storage dengan
--   setelan yang sama, lalu jalankan ulang file ini mulai STEP 7.
-- =============================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES
  ('proofs',         'proofs',         true, 5242880, ARRAY['image/jpeg', 'image/jpg', 'image/png', 'image/webp']),
  ('payment-proofs', 'payment-proofs', true, 5242880, ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

-- =============================================================
-- STEP 7 — Policy storage yang menyebut proofs / payment-proofs (persis produksi)
-- =============================================================
DROP POLICY IF EXISTS "Admin and owner can view proofs" ON storage.objects;
CREATE POLICY "Admin and owner can view proofs" ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated
  USING (((bucket_id = 'payment-proofs'::text) AND public.is_admin_or_owner()));
DROP POLICY IF EXISTS "Allow anonymous upload to proofs" ON storage.objects;
CREATE POLICY "Allow anonymous upload to proofs" ON storage.objects AS PERMISSIVE FOR INSERT TO anon, authenticated
  WITH CHECK ((bucket_id = 'proofs'::text));
DROP POLICY IF EXISTS "Anyone can upload payment proof" ON storage.objects;
CREATE POLICY "Anyone can upload payment proof" ON storage.objects AS PERMISSIVE FOR INSERT TO anon, authenticated
  WITH CHECK ((bucket_id = 'payment-proofs'::text));
DROP POLICY IF EXISTS "Anyone can upload proof" ON storage.objects;
CREATE POLICY "Anyone can upload proof" ON storage.objects AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((bucket_id = 'proofs'::text));
DROP POLICY IF EXISTS "Authenticated insert payment-proofs" ON storage.objects;
CREATE POLICY "Authenticated insert payment-proofs" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((bucket_id = 'payment-proofs'::text));
DROP POLICY IF EXISTS "Authenticated read payment-proofs" ON storage.objects;
CREATE POLICY "Authenticated read payment-proofs" ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated
  USING ((bucket_id = 'payment-proofs'::text));
DROP POLICY IF EXISTS "admin read all proofs" ON storage.objects;
CREATE POLICY "admin read all proofs" ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated
  USING (((bucket_id = 'proofs'::text) AND (EXISTS ( SELECT 1 FROM public.users WHERE ((users.id = ( SELECT auth.uid() AS uid)) AND (users.role = ANY (ARRAY['admin'::text, 'owner'::text])))))));
DROP POLICY IF EXISTS "user read own proofs" ON storage.objects;
CREATE POLICY "user read own proofs" ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated
  USING (((bucket_id = 'proofs'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));
DROP POLICY IF EXISTS "user upload own proofs" ON storage.objects;
CREATE POLICY "user upload own proofs" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (((bucket_id = 'proofs'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));

-- =============================================================
-- STEP 8 — (cadangan)
-- =============================================================

-- =============================================================
-- STEP 9 — Seed akun uji SINTETIS (tanpa PII; domain .invalid tidak pernah
--   bisa menerima email). Dipakai test-public-forms-rpc.sql untuk skenario
--   user/student (S31, I12, I13, I18), staf (S37), dan admin (A1, A2).
--   Akun ini TIDAK bisa login (tanpa password). Hapus baris di bawah bila
--   tidak ingin ada akun uji.
-- =============================================================
INSERT INTO auth.users (id, aud, role, email, created_at, updated_at) VALUES
  ('00000000-0000-4000-8000-00000000a001', 'authenticated', 'authenticated', 'uji-user@example.invalid',    now(), now()),
  ('00000000-0000-4000-8000-00000000a002', 'authenticated', 'authenticated', 'uji-student@example.invalid', now(), now()),
  ('00000000-0000-4000-8000-00000000a003', 'authenticated', 'authenticated', 'uji-teacher@example.invalid', now(), now()),
  ('00000000-0000-4000-8000-00000000a004', 'authenticated', 'authenticated', 'uji-admin@example.invalid',   now(), now()),
  ('00000000-0000-4000-8000-00000000a005', 'authenticated', 'authenticated', 'uji-owner@example.invalid',   now(), now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.users (id, name, email, role) VALUES
  ('00000000-0000-4000-8000-00000000a001', 'Uji User',    'uji-user@example.invalid',    'user'),
  ('00000000-0000-4000-8000-00000000a002', 'Uji Student', 'uji-student@example.invalid', 'student'),
  ('00000000-0000-4000-8000-00000000a003', 'Uji Teacher', 'uji-teacher@example.invalid', 'teacher'),
  ('00000000-0000-4000-8000-00000000a004', 'Uji Admin',   'uji-admin@example.invalid',   'admin'),
  ('00000000-0000-4000-8000-00000000a005', 'Uji Owner',   'uji-owner@example.invalid',   'owner')
ON CONFLICT (id) DO NOTHING;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- =============================================================
-- STEP 10 — Verifikasi (read-only, setelah COMMIT)
--   Harapan: 5 tabel, 21 policy public (users 5, questionnaire 7, payments 4,
--   events 2, event_registrations 3), 2 bucket, 9 policy storage bukti,
--   5 akun uji.
-- =============================================================
SELECT 'tabel' AS jenis, c.relname::text AS objek, 'rls=' || c.relrowsecurity::text AS detail
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relname IN ('users', 'questionnaire', 'payments', 'events', 'event_registrations') AND c.relkind = 'r'
UNION ALL
SELECT 'policy_public', p.tablename::text, count(*)::text
FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename IN ('users', 'questionnaire', 'payments', 'events', 'event_registrations')
GROUP BY p.tablename
UNION ALL
SELECT 'bucket', b.id::text, 'public=' || b.public::text || ' limit=' || coalesce(b.file_size_limit::text, '-')
FROM storage.buckets b WHERE b.id IN ('proofs', 'payment-proofs')
UNION ALL
SELECT 'policy_storage_bukti', 'storage.objects', count(*)::text
FROM pg_policies p WHERE p.schemaname = 'storage' AND p.tablename = 'objects'
  AND (coalesce(p.qual, '') || coalesce(p.with_check, '')) ~ '(proofs|payment-proofs)'
UNION ALL
SELECT 'akun_uji', u.role::text, count(*)::text
FROM public.users u WHERE u.email LIKE 'uji-%@example.invalid' GROUP BY u.role
ORDER BY 1, 2;

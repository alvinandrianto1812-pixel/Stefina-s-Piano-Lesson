CREATE TABLE IF NOT EXISTS public.teacher_attendance (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id  uuid        NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  tanggal     date        NOT NULL,
  hadir       boolean     NOT NULL DEFAULT true,
  keterangan  text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_teacher_attendance_teacher ON public.teacher_attendance(teacher_id);
CREATE INDEX IF NOT EXISTS idx_teacher_attendance_tanggal ON public.teacher_attendance(tanggal DESC);

ALTER TABLE public.teacher_attendance ENABLE ROW LEVEL SECURITY;

CREATE POLICY "admin_owner_teacher_attendance"
  ON public.teacher_attendance
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.users
      WHERE users.id = auth.uid()
        AND users.role IN ('admin', 'owner')
    )
  );

SELECT table_name FROM information_schema.tables
WHERE table_schema = 'public' AND table_name = 'teacher_attendance';

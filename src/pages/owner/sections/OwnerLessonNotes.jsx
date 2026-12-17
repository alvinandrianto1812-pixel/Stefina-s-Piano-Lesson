import { useEffect, useState } from "react";
import { supabase } from "../../../lib/supabaseClient";
import toast from "react-hot-toast";

const fmtDate = (d) =>
  new Date(d).toLocaleDateString("id-ID", {
    day: "numeric", month: "short", year: "numeric",
  });

const MOOD_CONFIG = {
  semangat:  { label: "Semangat",  color: "var(--success)", bg: "var(--success-bg)" },
  normal:    { label: "Normal",    color: "var(--muted)", bg: "rgba(100,116,139,0.08)" },
  lesu:      { label: "Lesu",      color: "var(--warning)", bg: "var(--warning-bg)" },
  frustrasi: { label: "Frustrasi", color: "var(--danger)", bg: "var(--danger-bg)" },
};

export default function OwnerLessonNotes() {
  const [filterBulan, setFilterBulan] = useState(
    () => new Date().toISOString().slice(0, 7),
  );
  const [notes, setNotes] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [selectedTeacher, setSelectedTeacher] = useState("all");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetchNotes();
  }, [filterBulan]); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchNotes = async () => {
    if (!/^\d{4}-\d{2}$/.test(filterBulan)) return;
    setLoading(true);
    try {
      const [year, month] = filterBulan.split("-");
      const dateFrom = `${year}-${month}-01`;
      const dateTo = new Date(+year, +month, 0).toISOString().slice(0, 10);

      const { data, error } = await supabase
        .from("lesson_notes")
        .select(`
          id, lesson_date, duration_minutes, instrument,
          material_covered, homework, notes, mood,
          students(id, full_name),
          teachers(id, name)
        `)
        .gte("lesson_date", dateFrom)
        .lte("lesson_date", dateTo)
        .order("lesson_date", { ascending: false });

      if (error) throw error;

      setNotes(data || []);

      // Extract unique teachers dari hasil fetch — tidak perlu query tambahan
      const teacherMap = {};
      for (const n of data || []) {
        if (n.teachers?.id) teacherMap[n.teachers.id] = n.teachers.name;
      }
      setTeachers(Object.entries(teacherMap).map(([id, name]) => ({ id, name })));
      setSelectedTeacher("all");
    } catch (err) {
      console.error("fetchNotes error:", err);
      toast.error("Gagal memuat lesson notes: " + err.message);
    } finally {
      setLoading(false);
    }
  };

  const filtered =
    selectedTeacher === "all"
      ? notes
      : notes.filter((n) => n.teachers?.id === selectedTeacher);

  return (
    <div className="space-y-5">
      {/* Filter row */}
      <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", alignItems: "center" }}>
        {/* Filter bulan */}
        <div className="flex items-center gap-3 bg-white border border-slate-200 rounded-xl px-4 py-2 shadow-sm">
          <span className="text-sm font-medium text-slate-600">Bulan:</span>
          <input
            type="month"
            value={filterBulan}
            onChange={(e) => setFilterBulan(e.target.value)}
            className="px-2 py-1 border-none focus:ring-0 text-sm font-semibold text-[#272925] bg-transparent cursor-pointer"
          />
        </div>

        {/* Filter teacher — muncul kalau ada 2+ guru */}
        {teachers.length > 1 && (
          <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
            <button
              onClick={() => setSelectedTeacher("all")}
              style={{
                padding: "0.4rem 0.9rem", borderRadius: 999,
                fontSize: "var(--fs-xs)", fontWeight: 700, border: "none", cursor: "pointer",
                background: selectedTeacher === "all" ? "#272925" : "var(--surface-soft)",
                color: selectedTeacher === "all" ? "#F8F6ED" : "var(--muted)",
              }}
            >
              Semua Guru
            </button>
            {teachers.map((t) => (
              <button
                key={t.id}
                onClick={() => setSelectedTeacher(t.id)}
                style={{
                  padding: "0.4rem 0.9rem", borderRadius: 999,
                  fontSize: "var(--fs-xs)", fontWeight: 700, border: "none", cursor: "pointer",
                  background: selectedTeacher === t.id ? "#272925" : "var(--surface-soft)",
                  color: selectedTeacher === t.id ? "#F8F6ED" : "var(--muted)",
                }}
              >
                {t.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Count */}
      {!loading && (
        <p style={{ fontSize: "var(--fs-sm)", color: "var(--muted)", margin: 0 }}>
          {filtered.length} catatan ditemukan
          {selectedTeacher !== "all" &&
            ` - ${teachers.find((t) => t.id === selectedTeacher)?.name}`}
        </p>
      )}

      {/* Content */}
      {loading ? (
        <div className="p-12 text-center text-slate-500">Memuat lesson notes…</div>
      ) : filtered.length === 0 ? (
        <div
          style={{
            padding: "3rem", textAlign: "center",
            background: "#fff", borderRadius: 16,
            border: "1px solid rgba(39,41,37,0.07)",
          }}
        >
          <p style={{ color: "var(--muted)", margin: 0 }}>Belum ada lesson notes di bulan ini.</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          {filtered.map((note) => {
            const mood = MOOD_CONFIG[note.mood] || null;
            return (
              <div
                key={note.id}
                style={{
                  background: "#fff", borderRadius: 16,
                  border: "1px solid rgba(39,41,37,0.07)",
                  boxShadow: "0 2px 8px rgba(39,41,37,0.05)",
                  overflow: "hidden",
                }}
              >
                {/* Card header */}
                <div
                  style={{
                    padding: "1rem 1.25rem",
                    display: "flex", alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap", gap: "0.5rem",
                    borderBottom: "1px solid var(--surface-soft)",
                  }}
                >
                  <div>
                    <p style={{ margin: 0, fontWeight: 700, fontSize: "var(--fs-base)", color: "#272925" }}>
                      {note.students?.full_name || "-"}
                    </p>
                    <p style={{ margin: "0.1rem 0 0", fontSize: "var(--fs-xs)", color: "var(--muted)" }}>
                      Guru: {note.teachers?.name || "-"}
                      {note.instrument && ` · ${note.instrument}`}
                      {note.duration_minutes && ` · ${note.duration_minutes} menit`}
                    </p>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    {mood && (
                      <span
                        style={{
                          padding: "3px 10px", borderRadius: 999,
                          fontSize: "var(--fs-2xs)", fontWeight: 700,
                          background: mood.bg, color: mood.color,
                        }}
                      >
                        {mood.label}
                      </span>
                    )}
                    <span style={{ fontSize: "var(--fs-xs)", color: "var(--muted)" }}>
                      {fmtDate(note.lesson_date)}
                    </span>
                  </div>
                </div>

                {/* Card body */}
                <div
                  style={{
                    padding: "0.9rem 1.25rem",
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                    gap: "0.75rem",
                  }}
                >
                  {note.material_covered && (
                    <div>
                      <p style={{ margin: "0 0 0.2rem", fontSize: "var(--fs-2xs)", fontWeight: 700, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.08em" }}>
                        Materi
                      </p>
                      <p style={{ margin: 0, fontSize: "var(--fs-sm)", color: "#272925" }}>
                        {note.material_covered}
                      </p>
                    </div>
                  )}
                  {note.homework && (
                    <div>
                      <p style={{ margin: "0 0 0.2rem", fontSize: "var(--fs-2xs)", fontWeight: 700, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.08em" }}>
                        PR / Latihan
                      </p>
                      <p style={{ margin: 0, fontSize: "var(--fs-sm)", color: "#272925" }}>
                        {note.homework}
                      </p>
                    </div>
                  )}
                  {note.notes && (
                    <div>
                      <p style={{ margin: "0 0 0.2rem", fontSize: "var(--fs-2xs)", fontWeight: 700, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.08em" }}>
                        Catatan
                      </p>
                      <p style={{ margin: 0, fontSize: "var(--fs-sm)", color: "#272925" }}>
                        {note.notes}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

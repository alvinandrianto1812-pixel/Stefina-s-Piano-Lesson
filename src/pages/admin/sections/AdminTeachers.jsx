import { useEffect, useRef, useState } from "react";
import { supabase } from "../../../lib/supabaseClient";
import Modal from "../../../components/Modal";
import toast from "react-hot-toast";
import { FiUsers, FiCamera, FiMusic } from "react-icons/fi";

const BUCKET = "media-gallery";
const TEACHERS_FOLDER = "teachers";

const EMPTY_TEACHER = {
  name: "",
  title: "",
  instrument: "",
  credentials: "",
  quote: "",
  tags: "",
  notes: "",
  sort_order: 99,
  is_published: true,
};

export default function AdminTeachers() {
  const [teachersData, setTeachersData] = useState([]);
  const [teachersLoading, setTeachersLoading] = useState(false);
  const [teacherModal, setTeacherModal] = useState(false);
  const [teacherEditing, setTeacherEditing] = useState(null);
  const [teacherForm, setTeacherForm] = useState(EMPTY_TEACHER);
  const [teacherPhotoFile, setTeacherPhotoFile] = useState(null);
  const [teacherPhotoPreview, setTeacherPhotoPreview] = useState(null);
  const [teacherUploading, setTeacherUploading] = useState(false);
  const teacherPhotoRef = useRef(null);

  useEffect(() => {
    fetchTeachers();
  }, []);

  const fetchTeachers = async () => {
    setTeachersLoading(true);
    const { data, error } = await supabase
      .from("teachers")
      .select("*")
      .order("sort_order", { ascending: true });
    if (error) console.error("teachers fetch error:", error);
    setTeachersData(data || []);
    setTeachersLoading(false);
  };

  const openAddTeacher = () => {
    const nextOrder =
      teachersData.length > 0
        ? Math.max(...teachersData.map((t) => t.sort_order ?? 0)) + 1
        : 1;
    setTeacherEditing(null);
    setTeacherForm({ ...EMPTY_TEACHER, sort_order: nextOrder });
    setTeacherPhotoFile(null);
    setTeacherPhotoPreview(null);
    setTeacherModal(true);
  };

  const openEditTeacher = (t) => {
    setTeacherEditing(t);
    setTeacherForm({
      name: t.name || "",
      title: t.title || "",
      instrument: t.instrument || "",
      credentials: (t.credentials || []).join("\n"),
      quote: t.quote || "",
      tags: (t.tags || []).join(", "),
      notes: (t.notes || []).join("\n"),
      sort_order: t.sort_order ?? 99,
      is_published: t.is_published !== false,
    });
    setTeacherPhotoFile(null);
    setTeacherPhotoPreview(t.photo_url || null);
    setTeacherModal(true);
  };

  const saveTeacher = async (e) => {
    e.preventDefault();
    setTeacherUploading(true);
    try {
      let photoUrl = teacherEditing?.photo_url || null;

      if (teacherPhotoFile) {
        const ext = teacherPhotoFile.name.split(".").pop();
        const filename = `${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`;
        const storagePath = `${TEACHERS_FOLDER}/${filename}`;
        const { error: upErr } = await supabase.storage
          .from(BUCKET)
          .upload(storagePath, teacherPhotoFile, {
            contentType: teacherPhotoFile.type,
            upsert: false,
          });
        if (upErr) throw upErr;
        const { data: pub } = supabase.storage
          .from(BUCKET)
          .getPublicUrl(storagePath);
        photoUrl = pub.publicUrl;
      }

      const payload = {
        name: teacherForm.name.trim(),
        title: teacherForm.title.trim() || null,
        instrument: teacherForm.instrument.trim() || null,
        credentials: teacherForm.credentials
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean),
        quote: teacherForm.quote.trim() || null,
        photo_url: photoUrl,
        tags: teacherForm.tags
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        notes: teacherForm.notes
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean),
        sort_order: Number(teacherForm.sort_order) || 99,
        is_published: teacherForm.is_published,
      };

      let error;
      if (teacherEditing) {
        ({ error } = await supabase
          .from("teachers")
          .update(payload)
          .eq("id", teacherEditing.id));
      } else {
        ({ error } = await supabase.from("teachers").insert([payload]));
      }
      if (error) throw error;

      setTeacherModal(false);
      setTeacherPhotoFile(null);
      setTeacherPhotoPreview(null);
      if (teacherPhotoRef.current) teacherPhotoRef.current.value = "";
      await fetchTeachers();
      toast.success(
        teacherEditing
          ? "Teacher updated successfully."
          : "Teacher added successfully.",
      );
    } catch (err) {
      console.error(err);
      toast.error("Failed to save: " + err.message);
    } finally {
      setTeacherUploading(false);
    }
  };

  const deleteTeacher = async (t) => {
    if (
      !window.confirm(
        `Delete teacher "${t.name}"? This action cannot be undone.`,
      )
    )
      return;
    try {
      if (t.photo_url) {
        const urlParts = t.photo_url.split(`/${BUCKET}/`);
        if (urlParts.length > 1) {
          await supabase.storage.from(BUCKET).remove([urlParts[1]]);
        }
      }
      const { error } = await supabase.from("teachers").delete().eq("id", t.id);
      if (error) throw error;
      await fetchTeachers();
      toast.success("Teacher deleted successfully.");
    } catch (err) {
      toast.error("Failed to delete: " + err.message);
    }
  };

  const toggleTeacherPublish = async (t) => {
    const actionDesc = t.is_published ? "hide" : "publish";
    if (
      !window.confirm(
        `Are you sure you want to ${actionDesc} teacher "${t.name}"?`,
      )
    )
      return;

    setTeachersData((prev) =>
      prev.map((item) =>
        item.id === t.id ? { ...item, is_published: !t.is_published } : item,
      ),
    );

    const { error } = await supabase
      .from("teachers")
      .update({ is_published: !t.is_published })
      .eq("id", t.id);

    if (error) {
      toast.error("Failed to update status: " + error.message);
      setTeachersData((prev) =>
        prev.map((item) =>
          item.id === t.id ? { ...item, is_published: t.is_published } : item,
        ),
      );
    }
  };

  return (
    <section className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-slate-800">Teachers</h2>
        <div className="flex gap-2">
          <button
            onClick={fetchTeachers}
            className="px-3 py-1.5 rounded border bg-slate-50 hover:bg-slate-100 text-xs font-medium transition"
          >
            Refresh
          </button>
          <button
            onClick={openAddTeacher}
            className="px-4 py-1.5 rounded-full bg-[#272925] text-[#F8F6ED] text-xs font-semibold hover:bg-[#50553C] transition"
          >
            + Add Teacher
          </button>
        </div>
      </div>

      {teachersLoading ? (
        <div className="p-12 text-center text-slate-500">Loading teachers…</div>
      ) : teachersData.length === 0 ? (
        <div className="p-12 text-center text-slate-400">
          <div className="text-4xl mb-3 flex justify-center">
            <FiUsers />
          </div>
          <p>No teachers yet. Add the first one!</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {teachersData.map((t) => (
            <div
              key={t.id}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm flex flex-col"
            >
              {/* Photo */}
              <div className="relative w-full aspect-square bg-slate-100 overflow-hidden">
                {t.photo_url ? (
                  <img
                    src={t.photo_url}
                    alt={t.name}
                    className="w-full h-full object-cover object-top"
                  />
                ) : (
                  <div
                    className="w-full h-full flex items-center justify-center text-5xl font-bold"
                    style={{
                      background: "linear-gradient(135deg, #50553C, #272925)",
                      color: "#F8F6ED",
                    }}
                  >
                    {t.name.charAt(0)}
                  </div>
                )}
                <div className="absolute top-2 left-2 w-6 h-6 rounded-full bg-black/60 text-white text-[10px] font-bold flex items-center justify-center">
                  {t.sort_order}
                </div>
                <div
                  className={`absolute top-2 right-2 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                    t.is_published
                      ? "bg-green-100 text-green-700"
                      : "bg-slate-200 text-slate-600"
                  }`}
                >
                  {t.is_published ? "Public" : "Draft"}
                </div>
              </div>

              {/* Info */}
              <div className="p-4 flex flex-col gap-2 flex-1">
                <div>
                  <p className="font-semibold text-slate-800 text-sm">
                    {t.name}
                  </p>
                  <p className="text-[11px] text-[#50553C] font-medium uppercase tracking-wider mt-0.5">
                    {t.title}
                  </p>
                  {t.instrument && (
                    <p className="text-xs text-slate-500 mt-0.5">
                      <FiMusic
                        className="inline mr-1"
                        style={{ fontSize: "0.85em" }}
                      />
                      {t.instrument}
                    </p>
                  )}
                </div>
                {(t.tags || []).length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {t.tags.map((tag) => (
                      <span
                        key={tag}
                        className="px-2 py-0.5 rounded text-[10px] bg-slate-100 text-slate-600"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
                <div className="flex gap-2 mt-auto pt-3 border-t border-slate-100">
                  <button
                    onClick={() => toggleTeacherPublish(t)}
                    className={`flex-1 py-1.5 rounded text-xs font-medium transition ${
                      t.is_published
                        ? "bg-yellow-50 text-yellow-700 hover:bg-yellow-100"
                        : "bg-green-50 text-green-700 hover:bg-green-100"
                    }`}
                  >
                    {t.is_published ? "Hide" : "Publish"}
                  </button>
                  <button
                    onClick={() => openEditTeacher(t)}
                    className="px-3 py-1.5 rounded text-xs font-medium bg-blue-50 text-blue-700 hover:bg-blue-100 transition"
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => deleteTeacher(t)}
                    className="px-3 py-1.5 rounded text-xs font-medium bg-red-50 text-red-600 hover:bg-red-100 transition"
                  >
                    Delete
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal Add/Edit Teacher */}
      {teacherModal && (
        <Modal maxWidth={720} onClose={() => setTeacherModal(false)}>
          <div style={{ marginBottom: "1.25rem" }}>
            <h3
              style={{
                margin: 0,
                fontWeight: 700,
                fontSize: "1rem",
                color: "#272925",
              }}
            >
              {teacherEditing ? "Edit Teacher" : "Add New Teacher"}
            </h3>
          </div>
          <form
            onSubmit={saveTeacher}
            className="grid grid-cols-1 md:grid-cols-2 gap-4"
          >
            {/* Photo */}
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Teacher Photo
              </label>
              <div className="flex gap-4 items-start">
                <div className="w-24 h-24 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 flex-shrink-0 flex items-center justify-center">
                  {teacherPhotoPreview ? (
                    <img
                      src={teacherPhotoPreview}
                      alt="preview"
                      className="w-full h-full object-cover object-top"
                    />
                  ) : (
                    <FiCamera className="text-slate-400 text-2xl" />
                  )}
                </div>
                <div className="flex-1">
                  <input
                    ref={teacherPhotoRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0] || null;
                      setTeacherPhotoFile(file);
                      if (file)
                        setTeacherPhotoPreview(URL.createObjectURL(file));
                    }}
                    className="w-full text-sm text-slate-600 file:mr-3 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-medium file:bg-[#272925] file:text-[#F8F6ED] hover:file:bg-[#50553C] cursor-pointer"
                  />
                  <p className="text-xs text-slate-400 mt-1.5">
                    JPG, PNG, WebP. Saved to the{" "}
                    <code className="bg-slate-100 px-1 rounded">teachers/</code>{" "}
                    folder in Storage.
                  </p>
                  {teacherEditing?.photo_url && !teacherPhotoFile && (
                    <p className="text-xs text-slate-400 mt-1">
                      Leave empty to keep the current photo.
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Name */}
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Name *
              </label>
              <input
                required
                value={teacherForm.name}
                onChange={(e) =>
                  setTeacherForm((s) => ({ ...s, name: e.target.value }))
                }
                className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#272925] transition"
                placeholder="e.g. Stefina Wibisono"
              />
            </div>

            {/* Title */}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Title / Position
              </label>
              <input
                value={teacherForm.title}
                onChange={(e) =>
                  setTeacherForm((s) => ({ ...s, title: e.target.value }))
                }
                className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#272925] transition"
                placeholder="Principal Teacher"
              />
            </div>

            {/* Instrument */}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Instrument
              </label>
              <input
                value={teacherForm.instrument}
                onChange={(e) =>
                  setTeacherForm((s) => ({
                    ...s,
                    instrument: e.target.value,
                  }))
                }
                className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#272925] transition"
                placeholder="Piano, Violin & Cello"
              />
            </div>

            {/* Credentials */}
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Credentials{" "}
                <span className="text-slate-400 font-normal">
                  (1 line = 1 credential)
                </span>
              </label>
              <textarea
                rows={3}
                value={teacherForm.credentials}
                onChange={(e) =>
                  setTeacherForm((s) => ({
                    ...s,
                    credentials: e.target.value,
                  }))
                }
                className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#272925] transition resize-none"
                placeholder={
                  "Master's in Classical Piano Performance\nCarnegie Mellon University"
                }
              />
            </div>

            {/* Quote */}
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Quote / Philosophy
              </label>
              <textarea
                rows={3}
                value={teacherForm.quote}
                onChange={(e) =>
                  setTeacherForm((s) => ({ ...s, quote: e.target.value }))
                }
                className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#272925] transition resize-none"
                placeholder="Inspirational words from the teacher..."
              />
            </div>

            {/* Tags */}
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Tags{" "}
                <span className="text-slate-400 font-normal">
                  (comma-separated)
                </span>
              </label>
              <input
                value={teacherForm.tags}
                onChange={(e) =>
                  setTeacherForm((s) => ({ ...s, tags: e.target.value }))
                }
                className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#272925] transition"
                placeholder="Piano, Classical, Young Learners"
              />
            </div>

            {/* Notes */}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Notes{" "}
                <span className="text-slate-400 font-normal">
                  (1 line = 1 note)
                </span>
              </label>
              <textarea
                rows={2}
                value={teacherForm.notes}
                onChange={(e) =>
                  setTeacherForm((s) => ({ ...s, notes: e.target.value }))
                }
                className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#272925] transition resize-none"
                placeholder={"Limited slots only\nUnavailable for home visit"}
              />
            </div>

            {/* Sort Order + Published */}
            <div className="flex flex-col gap-3">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Display Order
                  {!teacherEditing && (
                    <span className="ml-1 text-xs text-green-600 font-normal">
                      (automatic)
                    </span>
                  )}
                </label>
                <input
                  type="number"
                  min={1}
                  value={teacherForm.sort_order}
                  readOnly={!teacherEditing}
                  onChange={(e) =>
                    setTeacherForm((s) => ({
                      ...s,
                      sort_order: e.target.value,
                    }))
                  }
                  className={`w-full px-3 py-2 border-2 rounded-xl text-sm transition ${
                    teacherEditing
                      ? "border-slate-200 focus:outline-none focus:border-[#272925]"
                      : "border-slate-100 bg-slate-50 text-slate-500 cursor-not-allowed"
                  }`}
                />
                <p className="text-xs text-slate-400 mt-1">
                  {teacherEditing
                    ? "Change the number to set display order. Lower numbers appear first."
                    : "Automatically continues from the last teacher. Edit after saving if needed."}
                </p>
              </div>
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={teacherForm.is_published}
                  onChange={(e) =>
                    setTeacherForm((s) => ({
                      ...s,
                      is_published: e.target.checked,
                    }))
                  }
                  className="rounded"
                />
                Published (visible on the website)
              </label>
            </div>

            {/* Buttons */}
            <div className="md:col-span-2 flex justify-end gap-3 pt-2 border-t">
              <button
                type="button"
                onClick={() => setTeacherModal(false)}
                className="px-5 py-2 rounded-full border text-sm font-medium text-slate-600 hover:bg-slate-50 transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={teacherUploading}
                className="px-6 py-2 rounded-full bg-[#272925] text-[#F8F6ED] text-sm font-semibold hover:bg-[#50553C] transition disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {teacherUploading
                  ? "Saving…"
                  : teacherEditing
                    ? "Save Changes"
                    : "Add Teacher"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}

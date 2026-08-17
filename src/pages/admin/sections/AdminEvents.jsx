import { useEffect, useState } from "react";
import { supabase } from "../../../lib/supabaseClient";
import Modal from "../../../components/Modal";
import toast from "react-hot-toast";
import { FiCalendar, FiCreditCard, FiStar } from "react-icons/fi";

const EMPTY_EV = {
  title: "",
  subtitle: "",
  event_date: "",
  time_start: "",
  time_end: "",
  location: "",
  location_detail: "",
  city: "Jakarta, Indonesia",
  description: "",
  tags: "",
  highlight: false,
  is_published: true,
  is_paid: false,
  price: "",
  max_capacity: "",
};

export default function AdminEvents({ onCountUpdate }) {
  const [eventsData, setEventsData] = useState([]);
  const [evLoading, setEvLoading] = useState(false);
  const [evModal, setEvModal] = useState(false);
  const [evEditing, setEvEditing] = useState(null);
  const [evForm, setEvForm] = useState(EMPTY_EV);

  useEffect(() => {
    fetchEvents();
  }, []);

  const fetchEvents = async () => {
    setEvLoading(true);
    const { data, error } = await supabase
      .from("events")
      .select("*")
      .order("event_date", { ascending: false });
    if (error) console.error("events fetch error:", error);
    setEventsData(data || []);
    if (onCountUpdate) onCountUpdate(data?.length || 0);
    setEvLoading(false);
  };

  const openAddEvent = () => {
    setEvEditing(null);
    setEvForm(EMPTY_EV);
    setEvModal(true);
  };

  const openEditEvent = (ev) => {
    setEvEditing(ev);
    setEvForm({
      title: ev.title || "",
      subtitle: ev.subtitle || "",
      event_date: ev.event_date || "",
      time_start: ev.time_start || "",
      time_end: ev.time_end || "",
      location: ev.location || "",
      location_detail: ev.location_detail || "",
      city: ev.city || "Jakarta, Indonesia",
      description: ev.description || "",
      tags: (ev.tags || []).join(", "),
      highlight: ev.highlight || false,
      is_published: ev.is_published !== false,
      is_paid: ev.is_paid || false,
      price: ev.price ? Number(ev.price) : null,
      max_capacity: ev.max_capacity ? Number(ev.max_capacity) : null,
    });
    setEvModal(true);
  };

  const saveEvent = async (e) => {
    e.preventDefault();

    console.log("evForm on save:", evForm);

    const payload = {
      title: evForm.title.trim(),
      subtitle: evForm.subtitle?.trim() || null,
      event_date: evForm.event_date || null,
      time_start: evForm.time_start?.trim() || null,
      time_end: evForm.time_end?.trim() || null,
      location: evForm.location?.trim() || null,
      location_detail: evForm.location_detail?.trim() || null,
      city: evForm.city?.trim() || null,
      description: evForm.description?.trim() || null,
      tags:
        typeof evForm.tags === "string" && evForm.tags.trim()
          ? evForm.tags
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean)
          : [],
      highlight: evForm.highlight,
      is_published: evForm.is_published,
      is_paid: evForm.is_paid,
      price:
        evForm.is_paid && evForm.price !== "" && evForm.price !== null
          ? parseFloat(evForm.price)
          : 0,
      max_capacity:
        evForm.max_capacity !== "" && evForm.max_capacity !== null
          ? parseInt(evForm.max_capacity)
          : null,
    };

    console.log("payload being sent:", payload);

    let error;
    if (evEditing) {
      ({ error } = await supabase
        .from("events")
        .update(payload)
        .eq("id", evEditing.id));
    } else {
      ({ error } = await supabase.from("events").insert([payload]));
    }

    if (error) {
      console.error("Supabase error detail:", error);
      toast.error("Failed to save: " + error.message);
      return;
    }

    setEvModal(false);
    await fetchEvents();
  };

  const deleteEvent = async (ev) => {
    if (!window.confirm(`Delete event "${ev.title}"? This cannot be undone.`))
      return;
    const { error } = await supabase.from("events").delete().eq("id", ev.id);
    if (error) toast.error("Failed to delete: " + error.message);
    else await fetchEvents();
  };

  const toggleEventPublish = async (ev) => {
    const actionDesc = ev.is_published ? "hide" : "publish";
    if (
      !window.confirm(
        `Are you sure you want to ${actionDesc} event "${ev.title}"?`,
      )
    )
      return;
    setEventsData((prev) =>
      prev.map((item) =>
        item.id === ev.id ? { ...item, is_published: !ev.is_published } : item,
      ),
    );
    const { error } = await supabase
      .from("events")
      .update({ is_published: !ev.is_published })
      .eq("id", ev.id);
    if (error) {
      toast.error("Failed to update status: " + error.message);
      setEventsData((prev) =>
        prev.map((item) =>
          item.id === ev.id ? { ...item, is_published: ev.is_published } : item,
        ),
      );
    }
  };

  return (
    <section className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-slate-800">Events</h2>
        <div className="flex gap-2">
          <button
            onClick={fetchEvents}
            className="px-3 py-1.5 rounded border bg-slate-50 hover:bg-slate-100 text-xs font-medium transition"
          >
            Refresh
          </button>
          <button
            onClick={openAddEvent}
            className="px-4 py-1.5 rounded-full bg-[#272925] text-[#F8F6ED] text-xs font-semibold hover:bg-[#50553C] transition"
          >
            + Add Event
          </button>
        </div>
      </div>

      {evLoading ? (
        <div className="p-12 text-center text-slate-500">Loading events…</div>
      ) : eventsData.length === 0 ? (
        <div className="p-12 text-center text-slate-400">
          <div className="text-4xl mb-3 flex justify-center">
            <FiCalendar />
          </div>
          <p>No events yet. Add the first one!</p>
        </div>
      ) : (
        <div className="border rounded-xl overflow-hidden bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table
              className="w-full text-sm text-left"
              style={{ minWidth: "580px" }}
            >
              <thead className="bg-slate-50 border-b">
                <tr>
                  <th className="p-3 font-semibold text-slate-700">Date</th>
                  <th className="p-3 font-semibold text-slate-700">Title</th>
                  <th className="p-3 font-semibold text-slate-700">Location</th>
                  <th className="p-3 font-semibold text-slate-700">Status</th>
                  <th className="p-3 font-semibold text-slate-700 text-center">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {eventsData.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-50/50">
                    <td className="p-3 align-top whitespace-nowrap text-slate-600 text-xs">
                      {ev.event_date || "-"}
                    </td>
                    <td className="p-3 align-top">
                      <p className="font-semibold text-slate-800">{ev.title}</p>
                      {ev.subtitle && (
                        <p className="text-xs text-slate-400 italic">
                          {ev.subtitle}
                        </p>
                      )}
                      {(ev.tags || []).length > 0 && (
                        <div className="flex gap-1 flex-wrap mt-1">
                          {ev.tags.map((t) => (
                            <span
                              key={t}
                              className="px-1.5 py-0.5 rounded text-[10px] bg-slate-100 text-slate-500"
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="p-3 align-top text-xs text-slate-600">
                      {ev.location || "-"}
                      {ev.city && (
                        <span className="text-slate-400"> · {ev.city}</span>
                      )}
                    </td>
                    <td className="p-3 align-top">
                      <button
                        onClick={() => toggleEventPublish(ev)}
                        className={`px-2.5 py-1 rounded-full text-xs font-medium transition ${ev.is_published ? "bg-green-100 text-green-700 hover:bg-green-200" : "bg-slate-100 text-slate-500 hover:bg-slate-200"}`}
                      >
                        {ev.is_published ? "Published" : "Draft"}
                      </button>
                      {ev.highlight && (
                        <span className="ml-1 px-2 py-0.5 rounded-full text-[10px] bg-yellow-100 text-yellow-700">
                          <FiStar
                            style={{
                              display: "inline",
                              fontSize: "0.7em",
                              marginRight: "2px",
                            }}
                          />
                          Featured
                        </span>
                      )}
                      {ev.is_paid && (
                        <span className="ml-1 px-2 py-0.5 rounded-full text-[10px] bg-blue-100 text-blue-700">
                          <FiCreditCard
                            style={{
                              display: "inline",
                              fontSize: "0.7em",
                              marginRight: "2px",
                            }}
                          />
                          Paid{" "}
                          {ev.price
                            ? `· Rp ${Number(ev.price).toLocaleString("en-GB")}`
                            : ""}
                        </span>
                      )}
                    </td>
                    <td className="p-3 align-top text-center">
                      <div className="flex justify-center gap-2">
                        <button
                          onClick={() => openEditEvent(ev)}
                          className="px-3 py-1.5 rounded text-xs font-medium bg-blue-50 text-blue-700 hover:bg-blue-100 transition"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => deleteEvent(ev)}
                          className="px-3 py-1.5 rounded text-xs font-medium bg-red-50 text-red-600 hover:bg-red-100 transition"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {evModal && (
        <Modal maxWidth={720} onClose={() => setEvModal(false)}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: "1.25rem",
            }}
          >
            <h3
              style={{
                margin: 0,
                fontWeight: 700,
                fontSize: "1rem",
                color: "#272925",
              }}
            >
              {evEditing ? "Edit Event" : "Add New Event"}
            </h3>
          </div>
          <form
            onSubmit={saveEvent}
            className="grid grid-cols-1 md:grid-cols-2 gap-4"
          >
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Title *
              </label>
              <input
                required
                value={evForm.title}
                onChange={(e) =>
                  setEvForm((s) => ({ ...s, title: e.target.value }))
                }
                className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#272925] transition"
                placeholder="Event name"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Subtitle
              </label>
              <input
                value={evForm.subtitle}
                onChange={(e) =>
                  setEvForm((s) => ({ ...s, subtitle: e.target.value }))
                }
                className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#272925] transition"
                placeholder="An Evening of Young Pianists"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Date
              </label>
              <input
                type="date"
                value={evForm.event_date}
                onChange={(e) =>
                  setEvForm((s) => ({ ...s, event_date: e.target.value }))
                }
                className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#272925] transition"
              />
            </div>
            <div className="flex gap-2">
              <div className="flex-1">
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Start
                </label>
                <input
                  value={evForm.time_start}
                  onChange={(e) =>
                    setEvForm((s) => ({ ...s, time_start: e.target.value }))
                  }
                  placeholder="7:00 PM"
                  className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#272925] transition"
                />
              </div>
              <div className="flex-1">
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  End
                </label>
                <input
                  value={evForm.time_end}
                  onChange={(e) =>
                    setEvForm((s) => ({ ...s, time_end: e.target.value }))
                  }
                  placeholder="9:30 PM"
                  className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#272925] transition"
                />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Location
              </label>
              <input
                value={evForm.location}
                onChange={(e) =>
                  setEvForm((s) => ({ ...s, location: e.target.value }))
                }
                placeholder="Jakarta Music Hall"
                className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#272925] transition"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Location Detail
              </label>
              <input
                value={evForm.location_detail}
                onChange={(e) =>
                  setEvForm((s) => ({
                    ...s,
                    location_detail: e.target.value,
                  }))
                }
                placeholder="Ballroom A, 3rd Floor"
                className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#272925] transition"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">
                City
              </label>
              <input
                value={evForm.city}
                onChange={(e) =>
                  setEvForm((s) => ({ ...s, city: e.target.value }))
                }
                className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#272925] transition"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Description
              </label>
              <textarea
                rows={3}
                value={evForm.description}
                onChange={(e) =>
                  setEvForm((s) => ({ ...s, description: e.target.value }))
                }
                className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#272925] transition resize-none"
                placeholder="Brief event description"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Tags{" "}
                <span className="text-slate-400 font-normal">
                  (comma-separated)
                </span>
              </label>
              <input
                value={evForm.tags}
                onChange={(e) =>
                  setEvForm((s) => ({ ...s, tags: e.target.value }))
                }
                placeholder="Recital, All Levels, Free Entry"
                className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#272925] transition"
              />
            </div>
            {/* Paid event toggle + price + capacity */}
            <div className="md:col-span-2 p-4 rounded-xl border-2 border-slate-100 bg-slate-50 space-y-3">
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={evForm.is_paid}
                  onChange={(e) =>
                    setEvForm((s) => ({
                      ...s,
                      is_paid: e.target.checked,
                      price: e.target.checked ? s.price : "",
                    }))
                  }
                  className="rounded"
                />
                Paid Event
              </label>

              {evForm.is_paid && (
                <div className="flex gap-3 pt-1">
                  <div className="flex-1">
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Price (Rp)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={evForm.price}
                      onChange={(e) =>
                        setEvForm((s) => ({ ...s, price: e.target.value }))
                      }
                      placeholder="150000"
                      className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#272925] transition"
                    />
                  </div>
                  <div className="flex-1">
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Max Capacity
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={evForm.max_capacity}
                      onChange={(e) =>
                        setEvForm((s) => ({
                          ...s,
                          max_capacity: e.target.value,
                        }))
                      }
                      placeholder="50"
                      className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#272925] transition"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Published & Featured checkboxes */}
            <div className="flex items-center gap-6">
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={evForm.is_published}
                  onChange={(e) =>
                    setEvForm((s) => ({
                      ...s,
                      is_published: e.target.checked,
                    }))
                  }
                  className="rounded"
                />
                Published
              </label>
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={evForm.highlight}
                  onChange={(e) =>
                    setEvForm((s) => ({ ...s, highlight: e.target.checked }))
                  }
                  className="rounded"
                />
                <FiStar
                  style={{
                    display: "inline",
                    fontSize: "0.85em",
                    marginRight: "2px",
                  }}
                />
                Featured
              </label>
            </div>
            <div className="md:col-span-2 flex justify-end gap-3 pt-2 border-t">
              <button
                type="button"
                onClick={() => setEvModal(false)}
                className="px-5 py-2 rounded-full border text-sm font-medium text-slate-600 hover:bg-slate-50 transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-6 py-2 rounded-full bg-[#272925] text-[#F8F6ED] text-sm font-semibold hover:bg-[#50553C] transition"
              >
                {evEditing ? "Save Changes" : "Add Event"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}

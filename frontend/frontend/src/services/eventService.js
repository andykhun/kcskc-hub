import api from "./api";

// sort: "asc" | "desc" (by date) | "name_asc" | "name_desc"
export async function getEvents(page = 1, limit = 50, search = "", status = "All", audience = "Any", service = "All", startDate = "", endDate = "", sort = "asc") {
  try {
    let url = `/events?page=${page}&limit=${limit}&search=${encodeURIComponent(search)}&status=${status}&audience=${audience}&service=${encodeURIComponent(service)}&sort=${encodeURIComponent(sort)}`;
    if (startDate) url += `&startDate=${startDate}`;
    if (endDate) url += `&endDate=${endDate}`;

    const response = await api.get(url);

    localStorage.setItem("offline_events_paginated", JSON.stringify(response.data));

    return response.data;
  } catch (error) {
    console.warn("Network unreachable. Loading events from offline cache.");
    const cachedData = localStorage.getItem("offline_events_paginated");

    return cachedData ? JSON.parse(cachedData) : { data: [], total: 0, page: 1, totalPages: 1 };
  }
}

// Small event search for pickers (e.g. checking a person in from the People page).
// Unlike getEvents it does NOT write to the offline cache, so it can't clobber the
// Events page's cached list. Returns a plain array of events.
export async function searchEventsForCheckIn(search = "", { startDate = "", endDate = "", limit = 20, sort = "desc" } = {}) {
  let url = `/events?page=1&limit=${limit}&search=${encodeURIComponent(search)}&status=All&audience=Any&service=All&sort=${encodeURIComponent(sort)}`;
  if (startDate) url += `&startDate=${startDate}`;
  if (endDate) url += `&endDate=${endDate}`;
  const response = await api.get(url);
  return Array.isArray(response.data?.data) ? response.data.data : [];
}

// Every event one person checked in to, newest first. Each item is the full event
// plus that person's attendance_id, check_in_time and additional_services.
export async function getEventsAttendedBy(personId) {
  const response = await api.get(`/events/attended-by/${personId}`);
  return Array.isArray(response.data) ? response.data : [];
}

export async function createEvent(event) {
  const response = await api.post("/events", event);
  return response.data;
}

// Create a repeating event. Returns { series_id, eventsCreated, firstDate, lastDate }.
export async function createEventSeries(eventWithRecurrence) {
  const response = await api.post("/events/series", eventWithRecurrence);
  return response.data;
}

export async function deleteEvent(id) {
  const response = await api.delete(`/events/${id}`);
  return response.data;
}

export async function updateEvent(id, event) {
  const response = await api.put(`/events/${id}`, event);
  return response.data;
}

export async function bulkDeleteEvents(ids) {
  const response = await api.post("/events/bulk-delete", { ids });
  return response.data;
}

export const getDeletedEvents = async () => {
    const response = await api.get("/events/trash");
    return response.data;
};

export const restoreEvent = async (id) => {
    const response = await api.put(`/events/restore/${id}`);
    return response.data;
};

export const hardDeleteEvent = async (id) => {
    const response = await api.delete(`/events/trash/${id}`);
    return response.data;
};

export async function getFrequentEventNames() {
  const response = await api.get("/events/frequent-names");
  return response.data;
}

export async function getFrequentEventLocations() {
  const response = await api.get("/events/frequent-locations");
  return response.data;
}

export async function updateEventsByName(originalName, event) {
  const response = await api.put(`/events/update-by-name/${encodeURIComponent(originalName)}`, event);
  return response.data;
}

export async function getEventsByName(name) {
  const response = await api.get(`/events/by-name/${encodeURIComponent(name)}`);
  return response.data;
}

export async function bulkUpdateEvents(eventIds, event) {
  const response = await api.put("/events/bulk-update", { eventIds, ...event });
  return response.data;
}

export const bulkRestoreEvents = async (eventIds) => {
  const response = await api.post("/events/bulk-restore", { eventIds });
  return response.data;
};

export const bulkHardDeleteEvents = async (eventIds) => {
  const response = await api.post("/events/bulk-hard-delete", { eventIds });
  return response.data;
};
import api from "./api";

export async function getEvents() {
  // 1. If offline, grab the latest saved copy from the phone's storage
  if (!navigator.onLine) {
    const cachedData = localStorage.getItem("offline_events");
    return cachedData ? JSON.parse(cachedData) : [];
  }

  // 2. If online, fetch from the real database
  const response = await api.get("/events");
  
  // 3. Save a fresh copy to the phone for the next time the Wi-Fi drops
  localStorage.setItem("offline_events", JSON.stringify(response.data));
  
  return response.data;
}

export async function createEvent(event) {
  const response = await api.post("/events", event);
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
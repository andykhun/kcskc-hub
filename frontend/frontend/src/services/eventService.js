import api from "./api";

export async function getEvents() {
  try {
    // 1. Always try to fetch fresh data from the server first
    const response = await api.get("/events");
    
    // 2. If successful, update the offline backup
    localStorage.setItem("offline_events", JSON.stringify(response.data));
    return response.data;
    
  } catch (error) {
    // 3. If the network fails (Airplane mode, bad cell service), use the backup
    console.warn("Network unreachable. Loading events from offline cache.");
    const cachedData = localStorage.getItem("offline_events");
    
    return cachedData ? JSON.parse(cachedData) : [];
  }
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
import api from "./api";

export const getEvents = async () => {
    const response = await api.get("/events");
    return response.data;
};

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
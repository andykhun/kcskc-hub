import api from "./api";

export async function getUpcomingEvents() {
  const response = await api.get("/events/upcoming");
  return response.data;
}

export async function getAttendanceToday() {
  const response = await api.get("/attendance/today");
  return response.data.count ?? 0;
}

export async function getRecentActivity() {
  const response = await api.get("/activity/recent");
  return response.data;
}
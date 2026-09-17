import api from "./api";

export async function createAttendance(qr_token, event_id) {
  const response = await api.post("/attendance", {
    qr_token,
    event_id,
  });

  return response.data;
}

export async function getAttendance() {
  const response = await api.get("/attendance");
  return response.data;
}

export async function getAttendanceByEvent(eventId) {
  const response = await api.get(`/attendance/event/${eventId}`);
  return response.data;
}

export const updateAttendance = async (attendanceId, additionalServices) => {
    const response = await api.put(`/attendance/${attendanceId}`, {
        additional_services: additionalServices
    });
    return response.data;
};

export const deleteAttendance = async (attendanceId) => {
  const response = await api.delete(`/attendance/${attendanceId}`);
  return response.data;
};
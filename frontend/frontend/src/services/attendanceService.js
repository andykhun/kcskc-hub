import api from "./api";

export async function createAttendance(qr_token, event_id) {
  const response = await api.post("/attendance", {
    qr_token,
    event_id,
  });

  return response.data;
}

// Check several people in to one or more events in a single request.
// Anyone already checked in is skipped. Cancelled events are skipped unless
// skipCancelled is false. Returns the server's per-event summary:
// { checkedInCount, alreadyInCount, events: [{ event_id, checked_in, already_in }], skipped_events, missing_people }
export async function bulkCheckIn(eventIds, personIds, { additionalServices = [], skipCancelled = true } = {}) {
  const response = await api.post("/attendance/bulk", {
    event_ids: eventIds,
    person_ids: personIds,
    additional_services: additionalServices,
    skip_cancelled: skipCancelled,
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
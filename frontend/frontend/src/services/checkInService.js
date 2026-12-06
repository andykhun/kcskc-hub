import { createAttendance } from "./attendanceService";

const fullName = (p) => `${p?.first_name || ""} ${p?.last_name || ""}`.trim() || "This person";

// Check one or more people in to an event.
// Returns { checkedIn, alreadyIn, failed }, each an array of the people objects.
// A 409 from the server means "already checked in" and isn't treated as a failure.
export async function checkInPeople(people, eventId) {
  const results = await Promise.allSettled(
    people.map((p) =>
      p.qr_token
        ? createAttendance(p.qr_token, eventId)
        : Promise.reject(new Error("Person has no QR token"))
    )
  );

  const summary = { checkedIn: [], alreadyIn: [], failed: [] };
  results.forEach((r, i) => {
    const person = people[i];
    if (r.status === "fulfilled") summary.checkedIn.push(person);
    else if (r.reason?.response?.status === 409) summary.alreadyIn.push(person);
    else {
      console.error(`Check-in failed for ${fullName(person)}:`, r.reason);
      summary.failed.push(person);
    }
  });
  return summary;
}

// Turn a checkInPeople() result into a snackbar { message, severity }
export function describeCheckIn({ checkedIn, alreadyIn, failed }, eventName) {
  const total = checkedIn.length + alreadyIn.length + failed.length;
  const where = eventName ? ` to ${eventName}` : "";

  if (total === 1) {
    const name = fullName(checkedIn[0] || alreadyIn[0] || failed[0]);
    if (checkedIn.length) return { message: `${name} checked in${where}.`, severity: "success" };
    if (alreadyIn.length) return { message: `${name} is already checked in${where}.`, severity: "info" };
    return { message: `Couldn't check in ${name}.`, severity: "error" };
  }

  const parts = [];
  if (checkedIn.length) parts.push(`${checkedIn.length} checked in`);
  if (alreadyIn.length) parts.push(`${alreadyIn.length} already checked in`);
  if (failed.length) parts.push(`${failed.length} failed`);
  const severity = failed.length === 0 ? "success" : checkedIn.length > 0 ? "warning" : "error";
  return { message: `${parts.join(", ")}${where}.`, severity };
}
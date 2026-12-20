import { bulkCheckIn } from "./attendanceService";

const fullName = (p) => `${p?.first_name || ""} ${p?.last_name || ""}`.trim() || "This person";
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Check one or more people in to ONE event (People page, Create Event form).
// Returns { checkedIn, alreadyIn, failed }, each an array of the people objects.
// Uses the bulk endpoint, so it's one request however many people there are.
// Cancelled events still accept check-ins here, as they always have.
export async function checkInPeople(people, eventId, additionalServices = []) {
  const summary = { checkedIn: [], alreadyIn: [], failed: [] };
  const withId = people.filter((p) => p?.person_id != null);
  people.filter((p) => p?.person_id == null).forEach((p) => summary.failed.push(p));
  if (withId.length === 0) return summary;

  try {
    const result = await bulkCheckIn([Number(eventId)], withId.map((p) => p.person_id), { additionalServices, skipCancelled: false });
    const ev = (result.events || []).find((e) => e.event_id === Number(eventId));
    const inSet = new Set(ev?.checked_in || []);
    const alreadySet = new Set(ev?.already_in || []);
    withId.forEach((p) => {
      if (inSet.has(p.person_id)) summary.checkedIn.push(p);
      else if (alreadySet.has(p.person_id)) summary.alreadyIn.push(p);
      else summary.failed.push(p);
    });
  } catch (error) {
    console.error("Check-in failed:", error);
    withId.forEach((p) => summary.failed.push(p));
  }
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

// Check several people in to SEVERAL events (Events page, Select mode).
// Cancelled events are skipped. Throws if the request itself fails (nothing is saved then).
export async function checkInPeopleToEvents(people, events, additionalServices = []) {
  return bulkCheckIn(
    events.map((e) => e.event_id),
    people.map((p) => p.person_id),
    { additionalServices, skipCancelled: true }
  );
}

// Turn a checkInPeopleToEvents() result into a snackbar { message, severity }
export function describeBulkCheckIn(result) {
  const { checkedInCount = 0, alreadyInCount = 0, events = [], skipped_events = [], missing_people = [] } = result || {};
  const parts = [];
  if (checkedInCount) parts.push(`${plural(checkedInCount, "check-in", "check-ins")} added across ${plural(events.length, "event", "events")}`);
  else parts.push("No new check-ins");
  if (alreadyInCount) parts.push(`${alreadyInCount} already checked in`);
  const cancelled = skipped_events.filter((e) => e.reason === "cancelled").length;
  const other = skipped_events.length - cancelled;
  if (cancelled) parts.push(`skipped ${plural(cancelled, "cancelled event", "cancelled events")}`);
  if (other) parts.push(`skipped ${plural(other, "event", "events")} in the trash`);
  if (missing_people.length) parts.push(`${plural(missing_people.length, "person", "people")} not found`);
  const severity = missing_people.length || (checkedInCount === 0 && alreadyInCount === 0) ? "warning" : "success";
  return { message: `${parts.join(", ")}.`, severity };
}
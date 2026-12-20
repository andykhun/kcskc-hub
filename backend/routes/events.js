const express = require("express");
const router = express.Router();
const pool = require("../db");
const crypto = require("crypto");

// Compare against wall-clock time in the org's own timezone, not the DB session's
// timezone (which is typically UTC on hosted Postgres) — otherwise events flip to
// "Completed" hours early or late depending on the gap between UTC and local time.
const ORG_TIMEZONE = 'America/Los_Angeles'; // set to your organization's actual timezone

// A stored status of 'Cancelled' or 'Completed' is always respected (a human set it
// deliberately). Only 'Scheduled' gets auto-promoted once the event's end has passed.
const EFFECTIVE_STATUS_SQL = `
  CASE
    WHEN COALESCE(event_status, 'Scheduled') <> 'Scheduled' THEN event_status
    WHEN (event_date::date + COALESCE(end_time, '23:59:59'::time)) < (NOW() AT TIME ZONE '${ORG_TIMEZONE}') THEN 'Completed'
    ELSE 'Scheduled'
  END`;

// Overwrites the stored status with the computed one before sending to the client.
function withEffectiveStatus(rows) {
  return rows.map(({ computed_status, ...row }) => ({
    ...row,
    event_status: computed_status ?? row.event_status,
  }));
}

// target_audience is a text[] column, e.g. ['Youth', 'Elders'].
// Accepts an array or a single string (older clients / cached data) and always
// returns a clean array. "All" can't be combined with specific groups, and an
// empty selection falls back to ['All'].
function normalizeAudience(value) {
  let list = Array.isArray(value) ? value : (typeof value === "string" && value.trim() ? value.split(",") : []);
  list = [...new Set(list.map((a) => String(a).trim()).filter(Boolean))];
  if (list.length > 1) list = list.filter((a) => a !== "All");
  return list.length > 0 ? list : ["All"];
}

// ==========================================
// Repeating event series: date generation
// ==========================================
// Dates are handled as UTC midnight so timezones can't shift a day.
const MAX_OCCURRENCES = 200;   // most dates one series can create
const MAX_SERIES_DAYS = 731;   // a series can run at most ~2 years
const DAY_MS = 86400000;

class SeriesError extends Error {} // bad repeat settings -> 400 response

function parseYMD(s) {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCMonth() === m - 1 ? dt : null; // rejects 2026-02-31
}
const toYMD = (dt) => dt.toISOString().slice(0, 10);
const addDays = (dt, n) => new Date(dt.getTime() + n * DAY_MS);

// n = 1..4 for "1st..4th", or -1 for "last"
function nthWeekdayOfMonth(year, month, weekday, n) {
  if (n === -1) {
    const last = new Date(Date.UTC(year, month + 1, 0));
    return addDays(last, -((last.getUTCDay() - weekday + 7) % 7));
  }
  const first = new Date(Date.UTC(year, month, 1));
  return addDays(first, ((weekday - first.getUTCDay() + 7) % 7) + (n - 1) * 7);
}

// Returns the list of YYYY-MM-DD dates for a series, or throws SeriesError.
//  frequency:   "weekly" | "biweekly" | "monthly"
//  daysOfWeek:  [0-6] for weekly/biweekly
//  monthlyRule: "day_of_month" (e.g. the 15th; months without that day are skipped)
//               "nth_weekday"  (e.g. 2nd Tuesday; a 5th weekday means "last")
//  Ends either on endDate, or after `count` dates.
function generateSeriesDates({ startDate, frequency, daysOfWeek, monthlyRule, endDate, count }) {
  const start = parseYMD(startDate);
  if (!start) throw new SeriesError("Pick a valid event date.");
  const hardEnd = addDays(start, MAX_SERIES_DAYS);

  let end = hardEnd;
  let limit = MAX_OCCURRENCES + 1; // one extra so "too many" can be detected
  if (count != null) {
    if (!Number.isInteger(count) || count < 1 || count > MAX_OCCURRENCES) {
      throw new SeriesError(`Number of times must be between 1 and ${MAX_OCCURRENCES}.`);
    }
    limit = count;
  } else {
    end = parseYMD(endDate);
    if (!end) throw new SeriesError("Pick an end date for the repeat.");
    if (end < start) throw new SeriesError("The repeat end date is before the event date.");
    if (end > hardEnd) throw new SeriesError("A repeating event can run for at most 2 years.");
  }

  const dates = [];
  if (frequency === "weekly" || frequency === "biweekly") {
    const days = [...new Set((daysOfWeek || []).map(Number))].filter((d) => d >= 0 && d <= 6);
    if (days.length === 0) throw new SeriesError("Pick at least one day to repeat on.");
    const firstWeekStart = addDays(start, -start.getUTCDay()); // Sunday of the first week
    for (let d = start; d <= end && dates.length < limit; d = addDays(d, 1)) {
      const weekIndex = Math.floor((d - firstWeekStart) / (7 * DAY_MS));
      if (frequency === "biweekly" && weekIndex % 2 !== 0) continue;
      if (days.includes(d.getUTCDay())) dates.push(toYMD(d));
    }
  } else if (frequency === "monthly") {
    if (monthlyRule !== "day_of_month" && monthlyRule !== "nth_weekday") {
      throw new SeriesError("Pick how the event repeats each month.");
    }
    const dayOfMonth = start.getUTCDate();
    const weekday = start.getUTCDay();
    const nth = Math.ceil(dayOfMonth / 7);
    for (let i = 0; dates.length < limit; i++) {
      const monthStart = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1));
      if (monthStart > end) break;
      const y = monthStart.getUTCFullYear();
      const m = monthStart.getUTCMonth();
      let d;
      if (monthlyRule === "day_of_month") {
        d = new Date(Date.UTC(y, m, dayOfMonth));
        if (d.getUTCMonth() !== m) continue; // e.g. no 31st this month
      } else {
        d = nthWeekdayOfMonth(y, m, weekday, nth >= 5 ? -1 : nth);
      }
      if (d < start) continue;
      if (d > end) break;
      dates.push(toYMD(d));
    }
  } else {
    throw new SeriesError("Pick how often the event repeats.");
  }

  if (dates.length > MAX_OCCURRENCES) {
    throw new SeriesError(`That would create more than ${MAX_OCCURRENCES} events. Pick an earlier end date.`);
  }
  if (dates.length === 0) throw new SeriesError("No dates match these repeat settings.");
  return dates;
}

// Report tags (text[]): which reports an event counts toward, e.g. ['MIDD', 'Senior Villages'].
// "Exclude" (= left out of reports) can't be combined with other tags.
// Every Senior Villages event also counts for MIDD (not the other way around).
// Default: MIDD + Senior Villages if the audience includes Elders, otherwise MIDD.
const REPORT_TAGS = ["MIDD", "Senior Villages", "Caregiver", "Exclude"];
function normalizeReportTags(value) {
  const list = Array.isArray(value) ? value : (typeof value === "string" && value.trim() ? value.split(",") : []);
  const picked = list.map((v) => String(v).trim());
  if (picked.includes("Senior Villages")) picked.push("MIDD");
  const valid = REPORT_TAGS.filter((t) => picked.includes(t)); // dedupes + fixed order
  return valid.length > 1 ? valid.filter((t) => t !== "Exclude") : valid;
}
function defaultReportTags(audience) {
  return normalizeAudience(audience).includes("Elders") ? ["MIDD", "Senior Villages"] : ["MIDD"];
}
// For new events: the valid tags sent, or the default for this audience
function reportTagsOrDefault(value, audience) {
  const tags = normalizeReportTags(value);
  return tags.length > 0 ? tags : defaultReportTags(audience);
}
// For updates: the valid tags sent, or null (= keep the event's current tags)
function reportTagsOrNull(value) {
  const tags = normalizeReportTags(value);
  return tags.length > 0 ? tags : null;
}

async function getNextAvailableMemberId() {
    while (true) {
        const seqResult = await pool.query("SELECT nextval('people_member_id_seq') AS id");
        const candidate = seqResult.rows[0].id;
        const existing = await pool.query("SELECT 1 FROM people WHERE member_id = $1", [candidate]);
        if (existing.rows.length === 0) {
            return candidate;
        }
    }
}

// ==========================================
// 🗑️ SETTINGS ROUTES (TRASH & RESTORE) - MUST BE ABOVE /:id
// ==========================================

// GET all soft-deleted events
router.get("/trash", async (req, res) => {
    try {
        const result = await pool.query(`SELECT *, ${EFFECTIVE_STATUS_SQL} AS computed_status FROM events WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC`);
        res.json(withEffectiveStatus(result.rows));
    } catch (error) {
        console.error(error);
        res.status(500).send("Database error"); 
    }
});

// RESTORE a soft-deleted event
router.put("/restore/:id", async (req, res) => {
    try {
        const result = await pool.query("UPDATE events SET deleted_at = NULL WHERE event_id = $1 RETURNING *", [req.params.id]);
        res.json({ message: "Event restored", event: result.rows[0] });
    } catch (error) {
        console.error(error);
        res.status(500).send("Database error"); 
    }
});

// HARD DELETE an event (Permanently)
router.delete("/trash/:id", async (req, res) => {
    try {
        const { id } = req.params;
        await pool.query("DELETE FROM attendance WHERE event_id = $1", [id]); 
        await pool.query("DELETE FROM permission_slips WHERE event_id = $1", [id]);
        await pool.query("DELETE FROM events WHERE event_id = $1", [id]);
        res.json({ message: "Event permanently deleted" });
    } catch (error) {
        console.error(error);
        res.status(500).send("Database error"); 
    }
});

// Every event one person checked in to (newest first), plus their own check-in
// details. Used by the person details dialog on the People page.
// The status is worked out inside the subquery so its column names can't clash
// with columns of the attendance table.
router.get("/attended-by/:personId", async (req, res) => {
  const personId = parseInt(req.params.personId, 10);
  if (!Number.isInteger(personId)) return res.status(400).json({ message: "Invalid person ID." });
  try {
    const result = await pool.query(
      `SELECT e.*, a.attendance_id, a.check_in_time, a.additional_services
       FROM attendance a
       JOIN (
         SELECT *, ${EFFECTIVE_STATUS_SQL} AS computed_status
         FROM events
         WHERE deleted_at IS NULL
       ) e ON e.event_id = a.event_id
       WHERE a.person_id = $1
       ORDER BY e.event_date DESC, e.start_time DESC NULLS LAST, e.event_id DESC;`,
      [personId]
    );
    res.json(withEffectiveStatus(result.rows));
  } catch (error) {
    console.error("Error fetching events attended by person:", error);
    res.status(500).send("Database error");
  }
});

router.get("/upcoming", async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT *, ${EFFECTIVE_STATUS_SQL} AS computed_status
      FROM events
      WHERE event_date >= CURRENT_DATE AND deleted_at IS NULL
      ORDER BY event_date ASC;
    `);
    res.json(withEffectiveStatus(result.rows));
  } catch (error) {
    console.error(error);
    res.status(500).send("Database error");
  }
});

router.get("/export/csv-data", async (req, res) => {
    try {
        const result = await pool.query(
            `
            SELECT e.*,
                   CASE
                     WHEN COALESCE(e.event_status, 'Scheduled') <> 'Scheduled' THEN e.event_status
                     WHEN (e.event_date::date + COALESCE(e.end_time, '23:59:59'::time)) < (NOW() AT TIME ZONE '${ORG_TIMEZONE}') THEN 'Completed'
                     ELSE 'Scheduled'
                   END AS computed_status,
                   COUNT(a.attendance_id)::int AS attendee_count
            FROM events e
            LEFT JOIN attendance a ON e.event_id = a.event_id
            WHERE e.deleted_at IS NULL
            GROUP BY e.event_id
            ORDER BY e.event_id DESC; 
            `
        );

        const csvReadyData = result.rows.map(event => ({
            "Event ID": event.event_id,
            "Event Title": event.event_name || "",
            "Event Start Date": event.event_date ? new Date(event.event_date).toISOString().split("T")[0] : "",
            "Status": event.computed_status || "",
            "Target Audience": Array.isArray(event.target_audience) ? event.target_audience.join(", ") : (event.target_audience || ""),
            "Report": Array.isArray(event.report_tags) ? event.report_tags.map((t) => (t === "Exclude" ? "Not in report" : t)).join(", ") : "",
            "Location": event.location_place || "",
            "Description": event.details || "",
            "Total Attendees": event.attendee_count || 0
        }));

        res.json(csvReadyData);
    } catch (error) {
        console.error("Event export error:", error);
        res.status(500).send("Database error during event export");
    }
});

// BULK IMPORT EVENTS & ATTENDANCE
router.post("/bulk", async (req, res) => {
    try {
        const { eventsList } = req.body;
        let eventsAdded = 0; let eventsSkipped = 0; let attendanceImported = 0; let peopleCreated = 0;

        for (const item of eventsList) {
            const safeItem = {};
            for (const key in item) {
                const cleanKey = key.replace(/^\uFEFF/, "").toLowerCase().trim();
                safeItem[cleanKey] = item[key];
            }

            const eventName = (safeItem["subject"] || safeItem.event_name || "").toString().trim();
            const rawActivityDate = (safeItem["activity date"] || safeItem.event_date || "").toString().trim();
            const locationPlace = (safeItem["location"] || safeItem.location_place || "TBD").toString().trim();
            // Notes: accepts a "Description" column (what Export CSV writes), or "Details" / "Notes"
            const details = (safeItem["description"] || safeItem["details"] || safeItem["notes"] || "").toString().trim() || null;
            
            let serviceTypes = [];
            if (safeItem["service types"]) {
                serviceTypes = safeItem["service types"].split(',').map(s => s.trim()).filter(Boolean);
            }

            let rawStatus = (safeItem["activity status"] || safeItem.event_status || "Scheduled").toString().trim();
            let eventStatus = rawStatus ? rawStatus.charAt(0).toUpperCase() + rawStatus.slice(1).toLowerCase() : "Scheduled";

            let eventDate = null; let startTime = null;
            if (rawActivityDate) {
                const [datePart, timePart] = rawActivityDate.split(/\s+/);
                if (datePart && !isNaN(Date.parse(datePart))) { eventDate = datePart; }
                if (timePart && /^\d{1,2}:\d{2}(:\d{2})?$/.test(timePart)) { startTime = timePart; }
            }

            if (!eventName || !eventDate) { eventsSkipped++; continue; }
            // CiviCRM often marks future activities "Completed"; only trust that if the date has passed
            if (eventStatus === "Completed") {
                const f = await pool.query(
                    `SELECT ($1::date + '23:59:59'::time) > (NOW() AT TIME ZONE '${ORG_TIMEZONE}') AS is_future`,
                    [eventDate]
                );
                if (f.rows[0].is_future) eventStatus = "Scheduled";
            }

            // Audience Category
            const lowerName = eventName.toLowerCase();
            const youthKeywords = ['soccer', 'dance', 'dancing', 'amarak', 'youth'];
            const elderKeywords = ['reatrei romvong', 'sewing', 'elder'];
            let isYouthEvent = youthKeywords.some(kw => lowerName.includes(kw));
            let isElderEvent = elderKeywords.some(kw => lowerName.includes(kw));
            
            const targetNames = safeItem["target name"];
            const attendeeIds = [];

            if (targetNames) {
                const nameList = targetNames.split(';').map(n => n.trim()).filter(Boolean);
                for (const fullName of nameList) {
                    const parts = fullName.split(',');
                    const lastName = parts[0] ? parts[0].trim() : "";
                    const firstName = parts[1] ? parts[1].trim() : "";

                    if (!firstName && !lastName) continue;

                    let personResult = await pool.query(
                        `SELECT person_id, person_type FROM people WHERE first_name ILIKE $1 AND last_name ILIKE $2 AND deleted_at IS NULL`,
                        [firstName, lastName]
                    );

                    let personId;
                    if (personResult.rows.length > 0) {
                        personId = personResult.rows[0].person_id;
                        const pType = personResult.rows[0].person_type;
                        if (pType === 'Youth') isYouthEvent = true;
                        if (pType === 'Elder' || pType === 'Elders') isElderEvent = true;
                    } else {
                        const nextMemberId = await getNextAvailableMemberId();
                        const generatedToken = "QR-" + crypto.randomUUID();
                        const newPerson = await pool.query(
                            `INSERT INTO people (first_name, last_name, person_type, member_id, qr_token) VALUES ($1, $2, 'Attendee', $3, $4) RETURNING person_id`,
                            [firstName, lastName, nextMemberId, generatedToken]
                        );
                        personId = newPerson.rows[0].person_id;
                        peopleCreated++;
                    }
                    attendeeIds.push(personId);
                }
            }

            // Tag every group detected; an event for both youth and elders gets both tags
            const detectedAudiences = [];
            if (isYouthEvent) detectedAudiences.push("Youth");
            if (isElderEvent) detectedAudiences.push("Elders");
            const finalAudience = normalizeAudience(detectedAudiences); // none detected -> ['All']

            // Find or Create Event (Ignoring trash)
            const checkEvent = await pool.query(
                `SELECT event_id FROM events WHERE event_name ILIKE $1 AND event_date = $2 AND deleted_at IS NULL`,
                [eventName, eventDate]
            );

            let eventId;
            if (checkEvent.rows.length > 0) {
                eventId = checkEvent.rows[0].event_id;
                eventsSkipped++; 
            } else {
                const newEvent = await pool.query(
                    `INSERT INTO events (event_name, location_place, event_date, start_time, end_time, event_status, target_audience, service_type, details, report_tags) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING event_id`,
                    [eventName, locationPlace, eventDate, startTime, null, eventStatus, finalAudience, serviceTypes, details, defaultReportTags(finalAudience)]
                );
                eventId = newEvent.rows[0].event_id;
                eventsAdded++;
            }

            // Insert Attendance
            for (const pId of attendeeIds) {
                const checkAttendance = await pool.query(
                    `SELECT attendance_id FROM attendance WHERE event_id = $1 AND person_id = $2`,
                    [eventId, pId]
                );
                if (checkAttendance.rows.length === 0) {
                    await pool.query(`INSERT INTO attendance (event_id, person_id) VALUES ($1, $2)`, [eventId, pId]);
                    attendanceImported++;
                }
            }
        }
        res.status(201).json({ eventsAdded, eventsSkipped, attendanceImported, peopleCreated });
    } catch (error) {
        console.error("Bulk event import error:", error);
        res.status(500).send("Database error during bulk event import");
    }
});

// Update a specific set of events (chosen by the user) that share a name
router.put("/bulk-update", async (req, res) => {
  try {
    const { eventIds, event_name, location_place, start_time, end_time, event_status, target_audience, service_type, details, report_tags, details_event_ids } = req.body;

    if (!Array.isArray(eventIds) || eventIds.length === 0) {
      return res.status(400).json({ message: "No event IDs provided." });
    }

    // Notes are usually specific to one date, so the client can say which of the
    // selected events get the new notes (details_event_ids). The rest keep theirs.
    // If it isn't sent, every selected event gets the notes (the old behaviour).
    const detailsIds = Array.isArray(details_event_ids) ? details_event_ids : null;
    const cleanDetails = typeof details === "string" && details.trim() ? details : null;

    // Note: intentionally does NOT touch event_date, since each selected event
    // keeps its own date — only the shared fields get updated in bulk.
    const result = await pool.query(
      `UPDATE events SET
        event_name = $1, location_place = $2, start_time = $3, end_time = $4,
        event_status = $5, target_audience = $6, service_type = $7,
        details = CASE WHEN $11::int[] IS NULL OR event_id = ANY($11::int[]) THEN $8 ELSE details END,
        report_tags = COALESCE($10::text[], report_tags)
      WHERE event_id = ANY($9::int[]) AND deleted_at IS NULL
      RETURNING *;`,
      [event_name, location_place, start_time, end_time, event_status, normalizeAudience(target_audience), service_type, cleanDetails, eventIds, reportTagsOrNull(report_tags), detailsIds]
    );

    res.json({ message: `${result.rows.length} events updated.`, updatedCount: result.rows.length, events: result.rows });
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ message: "An event with this name already exists on one of these dates." });
    console.error("Error bulk-updating selected events:", error);
    res.status(500).send("Server Error");
  }
});

// BULK SOFT DELETE MULTIPLE EVENTS
router.post("/bulk-delete", async (req, res) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: "No event IDs provided." });
    }

    const result = await pool.query(
      `UPDATE events SET deleted_at = NOW() WHERE event_id = ANY($1::int[]) RETURNING event_id;`,
      [ids]
    );

    res.json({
      message: `${result.rows.length} events moved to trash.`,
      deletedCount: result.rows.length,
      deletedIds: result.rows.map((r) => r.event_id),
    });
  } catch (error) {
    console.error("Bulk delete error:", error);
    res.status(500).send("Database error during bulk event delete");
  }
});

router.get("/", async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const offset = (page - 1) * limit;
    
    const search = req.query.search || "";
    const status = req.query.status || "All";
    const audience = req.query.audience || "Any";
    const service = req.query.service || "All";

    // Optional date range (YYYY-MM-DD, inclusive). Quarter search on the frontend
    // is converted into a start/end date pair, so it also comes through here.
    const isValidDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));
    const startDate = isValidDate(req.query.startDate) ? req.query.startDate : null;
    const endDate = isValidDate(req.query.endDate) ? req.query.endDate : null;

    let baseQuery = "FROM events WHERE deleted_at IS NULL";
    const queryParams = [];
    let paramIndex = 1;

    if (search) {
      baseQuery += ` AND event_name ILIKE $${paramIndex}`;
      queryParams.push(`%${search}%`);
      paramIndex++;
    }
    if (status !== "All") {
      baseQuery += ` AND (${EFFECTIVE_STATUS_SQL}) = $${paramIndex}`;
      queryParams.push(status);
      paramIndex++;
    }
    if (audience !== "Any") {
      // Matches any event whose audience list includes this group
      baseQuery += ` AND $${paramIndex} = ANY(target_audience)`;
      queryParams.push(audience);
      paramIndex++;
    }
    if (service !== "All") {
      
      baseQuery += ` AND service_type::text ILIKE $${paramIndex}`;
      queryParams.push(`%${service}%`);
      paramIndex++;
    }
    if (startDate) {
      baseQuery += ` AND event_date::date >= $${paramIndex}::date`;
      queryParams.push(startDate);
      paramIndex++;
    }
    if (endDate) {
      baseQuery += ` AND event_date::date <= $${paramIndex}::date`;
      queryParams.push(endDate);
      paramIndex++;
    }

    const countResult = await pool.query(`SELECT COUNT(*) ${baseQuery}`, queryParams);
    const totalRecords = parseInt(countResult.rows[0].count);

    // Whitelisted sort options. Only these fixed ORDER BY strings ever reach the SQL.
    const SORTS = {
      asc:       "event_date ASC, start_time ASC NULLS LAST, event_id ASC",     // soonest / oldest first
      desc:      "event_date DESC, start_time DESC NULLS LAST, event_id DESC",  // most recent first
      name_asc:  "LOWER(event_name) ASC, event_date ASC, start_time ASC NULLS LAST, event_id ASC",
      name_desc: "LOWER(event_name) DESC, event_date ASC, start_time ASC NULLS LAST, event_id ASC",
    };
    const orderBy = SORTS[req.query.sort] || SORTS.asc;
    const dataQuery = `SELECT *, ${EFFECTIVE_STATUS_SQL} AS computed_status ${baseQuery} ORDER BY ${orderBy} LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    queryParams.push(limit, offset);
    const dataResult = await pool.query(dataQuery, queryParams);

    res.json({
      data: withEffectiveStatus(dataResult.rows),
      total: totalRecords,
      page: page,
      totalPages: Math.ceil(totalRecords / limit)
    });
  } catch (error) {
    console.error("Error fetching events:", error);
    res.status(500).send("Database error");
  }
});

// Get most frequently used event names, for autocomplete suggestions when creating a new event
router.get("/frequent-names", async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT event_name, COUNT(*)::int AS usage_count
      FROM events
      WHERE deleted_at IS NULL
      GROUP BY event_name
      ORDER BY usage_count DESC, event_name ASC
      LIMIT 25;
    `);
    res.json(result.rows.map(r => r.event_name));
  } catch (error) {
    console.error("Error fetching frequent event names:", error);
    res.status(500).send("Database error");
  }
});

// Get most frequently used event locations, for autocomplete suggestions when creating a new event
router.get("/frequent-locations", async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT location_place, COUNT(*)::int AS usage_count
      FROM events
      WHERE deleted_at IS NULL AND location_place IS NOT NULL AND location_place != ''
      GROUP BY location_place
      ORDER BY usage_count DESC, location_place ASC
      LIMIT 25;
    `);
    res.json(result.rows.map(r => r.location_place));
  } catch (error) {
    console.error("Error fetching frequent event locations:", error);
    res.status(500).send("Database error");
  }
});

router.get("/by-name/:name", async (req, res) => {
  try {
    const { name } = req.params;
    const result = await pool.query(
      `SELECT event_id, event_name, event_date, start_time, location_place, ${EFFECTIVE_STATUS_SQL} AS computed_status
       FROM events
       WHERE event_name = $1 AND deleted_at IS NULL
       ORDER BY event_date ASC;`,
      [name]
    );
    res.json(withEffectiveStatus(result.rows));
  } catch (error) {
    console.error("Error fetching events by name:", error);
    res.status(500).send("Database error");
  }
});

router.get("/:id", async (req, res) => {
    try {
        const result = await pool.query(`SELECT *, ${EFFECTIVE_STATUS_SQL} AS computed_status FROM events WHERE event_id = $1 AND deleted_at IS NULL;`, [req.params.id]);
        if (result.rows.length === 0) return res.status(404).json({ message: "Event not found." });
        res.json(withEffectiveStatus(result.rows)[0]);
    } catch (error) {
        console.error(error);
        res.status(500).send("Database error");
    }
});

// Create one event
router.post("/", async (req, res) => {
    try {
        const { location_place, event_name, event_date, start_time, end_time, event_status, target_audience, service_type, details, report_tags } = req.body;
        const newEvent = await pool.query(
            `INSERT INTO events (location_place, event_name, event_date, start_time, end_time, event_status, target_audience, service_type, details, report_tags) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
            [location_place, event_name, event_date, start_time, end_time, event_status, normalizeAudience(target_audience), service_type || [], details || null, reportTagsOrDefault(report_tags, target_audience)]
        );
        res.json(newEvent.rows[0]);
    } catch (error) {
        if (error.code === '23505') { return res.status(409).json({ message: "An event with this name already exists on this date." }); }
        console.error("Error creating event:", error);
        res.status(500).json({ error: "Server error" });
    }
});

// Create a repeating event: one series row + one event row per date, all-or-nothing.
// Body: the usual event fields, plus
//   recurrence: { frequency, days_of_week, monthly_rule, ends: "on" | "after", end_date, count }
router.post("/series", async (req, res) => {
  const { recurrence = {}, ...fields } = req.body;
  const { location_place, event_name, event_date, start_time, end_time, event_status, target_audience, service_type, details, report_tags } = fields;

  if (!event_name || !String(event_name).trim()) {
    return res.status(400).json({ message: "Event name is required." });
  }

  let dates;
  try {
    const endsAfter = recurrence.ends === "after";
    dates = generateSeriesDates({
      startDate: event_date,
      frequency: recurrence.frequency,
      daysOfWeek: recurrence.days_of_week,
      monthlyRule: recurrence.monthly_rule,
      endDate: endsAfter ? null : recurrence.end_date,
      count: endsAfter ? Number(recurrence.count) : null,
    });
  } catch (error) {
    if (error instanceof SeriesError) return res.status(400).json({ message: error.message });
    console.error("Series date error:", error);
    return res.status(500).json({ message: "Server error" });
  }

  const isMonthly = recurrence.frequency === "monthly";
  // Past dates show as Completed automatically (see EFFECTIVE_STATUS_SQL).
  const status = event_status === "Cancelled" ? "Cancelled" : "Scheduled";

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const series = await client.query(
      `INSERT INTO event_series (frequency, days_of_week, monthly_rule, start_date, end_date)
       VALUES ($1, $2, $3, $4, $5) RETURNING series_id`,
      [
        recurrence.frequency,
        isMonthly ? null : [...new Set(recurrence.days_of_week.map(Number))].sort(),
        isMonthly ? recurrence.monthly_rule : null,
        dates[0],
        dates[dates.length - 1],
      ]
    );
    const seriesId = series.rows[0].series_id;

    const eventIds = [];
    for (const date of dates) {
      const inserted = await client.query(
        `INSERT INTO events (location_place, event_name, event_date, start_time, end_time, event_status, target_audience, service_type, details, series_id, report_tags)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         RETURNING event_id`,
        [location_place, event_name, date, start_time, end_time, status, normalizeAudience(target_audience), service_type || [], details || null, seriesId, reportTagsOrDefault(report_tags, target_audience)]
      );
      eventIds.push(inserted.rows[0].event_id);
    }

    await client.query("COMMIT");
    res.status(201).json({
      series_id: seriesId,
      eventsCreated: dates.length,
      firstDate: dates[0],
      lastDate: dates[dates.length - 1],
      firstEventId: eventIds[0], // lets the client check people in to the first occurrence
    });
  } catch (error) {
    await client.query("ROLLBACK");
    if (error.code === "23505") {
      return res.status(409).json({ message: "An event with this name already exists on one of these dates. Nothing was created." });
    }
    console.error("Error creating event series:", error);
    res.status(500).json({ message: "Server error" });
  } finally {
    client.release();
  }
});

// Update an existing event
router.put("/:id", async (req, res) => {
  try {
    const { event_name, location_place, event_date, start_time, end_time, event_status, target_audience, service_type, details, report_tags } = req.body;
    const updatedEvent = await pool.query(
      `UPDATE events SET event_name = $1, location_place = $2, event_date = $3, start_time = $4, end_time = $5, event_status = $6, target_audience = $7, service_type = $8, details = $9, report_tags = COALESCE($11::text[], report_tags) WHERE event_id = $10 AND deleted_at IS NULL RETURNING *;`,
      [event_name, location_place, event_date, start_time, end_time, event_status, normalizeAudience(target_audience), service_type, (typeof details === "string" && details.trim()) ? details : null, req.params.id, reportTagsOrNull(report_tags)]
    );
    res.json(updatedEvent.rows[0]);
  } catch (error) {
        if (error.code === '23505') return res.status(409).json({ message: "An event with this name already exists on this date." });
        console.error("Error updating event:", error);
        res.status(500).send("Server Error");
    }
});

// Soft delete an event
router.delete("/:id", async (req, res) => {
  try {
    const result = await pool.query(`UPDATE events SET deleted_at = NOW() WHERE event_id = $1 RETURNING *;`, [req.params.id]);
    if (result.rows.length === 0) return res.status(404).json({ message: "Event not found." });
    res.json({ message: "Event moved to trash.", event: result.rows[0] });
  } catch (error) {
    console.error(error);
    res.status(500).send("Database error");
  }
});

// POST: Bulk Restore Events
router.post("/bulk-restore", async (req, res) => {
  const { eventIds } = req.body;

  if (!eventIds || !Array.isArray(eventIds) || eventIds.length === 0) {
    return res.status(400).json({ message: "No event IDs provided for restoration." });
  }

  try {
    // FIXED: Must be NULL for a timestamp column, not false
    const query = `
      UPDATE events 
      SET deleted_at = NULL 
      WHERE event_id = ANY($1::int[])
    `;
    await pool.query(query, [eventIds]);
    
    res.status(200).json({ message: `Successfully restored ${eventIds.length} events.` });
  } catch (error) {
    console.error("Bulk restore error:", error);
    res.status(500).json({ message: "Failed to restore events." });
  }
});

// POST: Bulk Hard Delete Events
router.post("/bulk-hard-delete", async (req, res) => {
  const { eventIds } = req.body;

  if (!eventIds || !Array.isArray(eventIds) || eventIds.length === 0) {
    return res.status(400).json({ message: "No event IDs provided for deletion." });
  }

  try {
    // FIXED: Must delete dependent records first to satisfy Foreign Key constraints
    await pool.query("DELETE FROM attendance WHERE event_id = ANY($1::int[])", [eventIds]); 
    await pool.query("DELETE FROM permission_slips WHERE event_id = ANY($1::int[])", [eventIds]);

    // Now it is safe to delete the events
    const query = `
      DELETE FROM events 
      WHERE event_id = ANY($1::int[])
    `;
    await pool.query(query, [eventIds]);

    res.status(200).json({ message: `Successfully permanently deleted ${eventIds.length} events.` });
  } catch (error) {
    console.error("Bulk hard delete error:", error);
    res.status(500).json({ message: "Failed to permanently delete events." });
  }
});

module.exports = router;
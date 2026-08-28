const express = require("express");
const router = express.Router();
const pool = require("../db");

// Get all events
router.get("/", async (req, res) => {
    try {
        // 1. THE LAZY UPDATE: Automatically mark past 'Scheduled' events as 'Completed'
        // We only target 'Scheduled' events so we don't accidentally overwrite 'Canceled' events.
        await pool.query(
            `
            UPDATE events 
            SET event_status = 'Completed' 
            WHERE event_status = 'Scheduled'
            AND (
                event_date < CURRENT_DATE 
                OR (
                    event_date = CURRENT_DATE 
                    AND COALESCE(end_time, start_time) < LOCALTIME
                )
            );
            `
        );

        // 2. YOUR EXISTING FETCH: Now grab the cleanly updated list
        const allEvents = await pool.query(
            `
            SELECT * FROM events 
            ORDER BY event_date DESC, start_time DESC;
            `
        );

        res.json(allEvents.rows);
    } catch (err) {
        console.error("Error fetching/updating events:", err.message);
        res.status(500).send("Server Error");
    }
});

router.get("/upcoming", async (req, res) => {

  try {

    const result = await pool.query(`
      SELECT *
      FROM events
      WHERE event_date >= CURRENT_DATE
      ORDER BY event_date ASC;
    `);

    res.json(result.rows);

  } catch (error) {

    console.error(error);
    res.status(500).send("Database error");

  }

});

// Get one event
router.get("/:id", async (req, res) => {
    try {
        const { id } = req.params;

        const result = await pool.query(
            `
            SELECT *
            FROM events
            WHERE event_id = $1;
            `
            ,
            [id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: "Event not found."
            });
        }


        res.json(result.rows[0]);

    } catch (error) {
        console.error(error);
        res.status(500).send("Database error");
    }
});

// CREATE AN EVENT
router.post("/", async (req, res) => {
    try {
        const {
            location_place, event_name, event_date, start_time, end_time, 
            event_status, target_audience, service_type, details
        } = req.body;

        const newEvent = await pool.query(
            `INSERT INTO events 
            (location_place, event_name, event_date, start_time, end_time, event_status, target_audience, service_type, details) 
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) 
            RETURNING *`,
            [
                location_place, event_name, event_date, start_time, end_time, 
                event_status, target_audience, service_type || [], details || null
            ]
        );

        res.json(newEvent.rows[0]);

    } catch (error) {
        // 1. Intercept the exact duplicate key error FIRST
        if (error.code === '23505') {
            return res.status(409).json({ 
                message: "An event with this name already exists on this date." 
            });
        }
        
        // 2. Only log and send 500 if it's a completely different error
        console.error("Error creating event:", error);
        res.status(500).json({ error: "Server error" });
    }
});

// ==========================================
// BULK IMPORT EVENTS & ATTENDANCE
// ==========================================
// Expects `eventsList`: an array of row objects, keyed by whatever headers
// were in the source CSV. Handles (case-insensitively):
//   Activity Type      -> event_name
//   Activity Date       -> split into event_date + start_time
//                          (format: "2026-01-07 15:00")
//   Activity Status     -> event_status
//   Location            -> location_place
//   Activity Details    -> details
//   attendees (optional, array of emails) -> attendance rows
router.post("/bulk", async (req, res) => {
    try {
        const { eventsList } = req.body;
        let eventsAdded = 0;
        let eventsSkipped = 0;
        let attendanceImported = 0;

        for (const item of eventsList) {
            // Normalize headers to lowercase/trimmed, same approach as the
            // people.js bulk import, so column casing in the CSV doesn't matter.
            // Also strips a possible UTF-8 BOM off the first header (common
            // when a CSV is exported from Excel), which would otherwise make
            // that one column's lookup silently fail.
            const safeItem = {};
            for (const key in item) {
                const cleanKey = key.replace(/^\uFEFF/, "").toLowerCase().trim();
                safeItem[cleanKey] = item[key];
            }

            const eventName = (safeItem["activity type"] || safeItem.event_name || "").toString().trim();
            const rawActivityDate = (safeItem["activity date"] || safeItem.event_date || "").toString().trim();
            const locationPlace = (safeItem["location"] || safeItem.location_place || null) || null;
            const details = (safeItem["activity details"] || safeItem.details || null) || null;

            let rawStatus = (safeItem["activity status"] || safeItem.event_status || "Scheduled").toString().trim();
            const eventStatus = rawStatus
                ? rawStatus.charAt(0).toUpperCase() + rawStatus.slice(1).toLowerCase()
                : "Scheduled";

            // Split "2026-01-07 15:00" into a date part and a time part.
            let eventDate = null;
            let startTime = null;
            if (rawActivityDate) {
                const [datePart, timePart] = rawActivityDate.split(/\s+/);
                if (datePart && !isNaN(Date.parse(datePart))) {
                    eventDate = datePart;
                }
                if (timePart && /^\d{1,2}:\d{2}(:\d{2})?$/.test(timePart)) {
                    startTime = timePart;
                }
            }

            // Can't create an event without at least a name and a valid date.
            if (!eventName || !eventDate) {
                eventsSkipped++;
                continue;
            }

            // 1. Check if this event already exists (matches the unique
            //    constraint your single-create route relies on: same name + date)
            const checkEvent = await pool.query(
                `SELECT event_id FROM events WHERE event_name ILIKE $1 AND event_date = $2`,
                [eventName, eventDate]
            );

            let eventId;

            if (checkEvent.rows.length > 0) {
                eventId = checkEvent.rows[0].event_id;
                eventsSkipped++;
            } else {
                const newEvent = await pool.query(
                    `INSERT INTO events (
                        event_name, location_place, event_date, start_time, end_time,
                        event_status, target_audience, service_type, details
                    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
                    RETURNING event_id`,
                    [
                        eventName,
                        locationPlace,
                        eventDate,
                        startTime,
                        null,           // end_time — not present in this CSV
                        eventStatus,
                        null,           // target_audience — not present in this CSV
                        [],             // service_type — not present in this CSV
                        details
                    ]
                );
                eventId = newEvent.rows[0].event_id;
                eventsAdded++;
            }

            // 2. Import attendees / attendance records, if this row has them
            const attendees = item.attendees || safeItem.attendees;
            if (attendees && Array.isArray(attendees)) {
                for (const email of attendees) {
                    const personResult = await pool.query(
                        `SELECT person_id FROM people WHERE email ILIKE $1`,
                        [email]
                    );

                    if (personResult.rows.length > 0) {
                        const personId = personResult.rows[0].person_id;

                        const checkAttendance = await pool.query(
                            `SELECT attendance_id FROM attendance WHERE event_id = $1 AND person_id = $2`,
                            [eventId, personId]
                        );

                        if (checkAttendance.rows.length === 0) {
                            await pool.query(
                                `INSERT INTO attendance (event_id, person_id) VALUES ($1, $2)`,
                                [eventId, personId]
                            );
                            attendanceImported++;
                        }
                    }
                }
            }
        }

        res.status(201).json({
            eventsAdded,
            eventsSkipped,
            attendanceImported
        });
    } catch (error) {
        console.error("Bulk event & attendance import error:", error);
        res.status(500).send("Database error during bulk event import");
    }
});

// UPDATE AN EXISTING EVENT
router.put("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const {
      event_name,
      location_place,
      event_date,
      start_time,
      end_time,
      event_status,
      target_audience,
      service_type,
      details
    } = req.body;

    const updatedEvent = await pool.query(
      `UPDATE events 
       SET event_name = $1, 
           location_place = $2, 
           event_date = $3, 
           start_time = $4, 
           end_time = $5, 
           event_status = $6, 
           target_audience = $7, 
           service_type = $8,
           details = $9
       WHERE event_id = $10 
       RETURNING *;`,
      [event_name, location_place, event_date, start_time, end_time, event_status, target_audience, service_type, details, id]
    );

    res.json(updatedEvent.rows[0]);
  } catch (error) {
        // 1. Intercept the duplicate key error when editing!
        if (error.code === '23505') {
            return res.status(409).json({ 
                message: "An event with this name already exists on this date." 
            });
        }
        
        console.error("Error updating event:", error);
        res.status(500).send("Server Error");
    }
});

router.delete("/:id", async (req, res) => {
  try {
    const { id } = req.params;

    // Delete attendance records
    await pool.query(
      `
      DELETE FROM attendance
      WHERE event_id = $1;
      `,
      [id]
    );

    // Delete permission slips
    await pool.query(
      `
      DELETE FROM permission_slips
      WHERE event_id = $1;
      `,
      [id]
    );

    // Delete the event
    const result = await pool.query(
      `
      DELETE FROM events
      WHERE event_id = $1
      RETURNING *;
      `,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: "Event not found.",
      });
    }

    res.json({
      message: "Event deleted successfully.",
      event: result.rows[0],
    });

  } catch (error) {
    console.error(error);
    res.status(500).send("Database error");
  }
});

// ==========================================
// EXPORT EVENTS TO CSV FORMAT
// ==========================================
router.get("/export/csv-data", async (req, res) => {
    try {
        const result = await pool.query(
            `
            SELECT 
                e.*, 
                COUNT(a.attendance_id)::int AS attendee_count
            FROM events e
            LEFT JOIN attendance a ON e.event_id = a.event_id
            GROUP BY e.event_id
            ORDER BY e.event_date DESC, e.title ASC;
            `
        );

        const csvReadyData = result.rows.map(event => ({
            "Event ID": event.event_id,
            "Event Title": event.title || event.name || "",
            "Event Start Date": event.event_date ? new Date(event.event_date).toISOString().split("T")[0] : "",
            "Event Type": event.event_type || event.category || "General",
            "Location": event.location || "",
            "Description": event.description || "",
            "Total Attendees": event.attendee_count || 0
        }));

        res.json(csvReadyData);
    } catch (error) {
        console.error("Event export error:", error);
        res.status(500).send("Database error during event export");
    }
});

module.exports = router;
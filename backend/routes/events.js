const express = require("express");
const router = express.Router();
const pool = require("../db");

const crypto = require("crypto");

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
            ORDER BY e.event_id DESC; 
            `
        );

        const csvReadyData = result.rows.map(event => ({
            "Event ID": event.event_id,
            "Event Title": event.event_name || "",
            "Event Start Date": event.event_date ? new Date(event.event_date).toISOString().split("T")[0] : "",
            "Event Type": event.event_type || "",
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
router.post("/bulk", async (req, res) => {
    try {
        const { eventsList } = req.body;
        let eventsAdded = 0;
        let eventsSkipped = 0;
        let attendanceImported = 0;
        let peopleCreated = 0;

        for (const item of eventsList) {
            const safeItem = {};
            for (const key in item) {
                const cleanKey = key.replace(/^\uFEFF/, "").toLowerCase().trim();
                safeItem[cleanKey] = item[key];
            }

            const eventName = (safeItem["subject"] || safeItem.event_name || "").toString().trim();
            const rawActivityDate = (safeItem["activity date"] || safeItem.event_date || "").toString().trim();
            
            // Fixed Location constraint
            const locationPlace = (safeItem["location"] || safeItem.location_place || "TBD").toString().trim();
            const details = null;
            
            let serviceTypes = [];
            if (safeItem["service types"]) {
                serviceTypes = safeItem["service types"]
                    .split(',')
                    .map(s => s.trim())
                    .filter(Boolean);
            }

            let rawStatus = (safeItem["activity status"] || safeItem.event_status || "Scheduled").toString().trim();
            const eventStatus = rawStatus
                ? rawStatus.charAt(0).toUpperCase() + rawStatus.slice(1).toLowerCase()
                : "Scheduled";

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

            if (!eventName || !eventDate) {
                eventsSkipped++;
                continue;
            }

            // ==========================================
            // 1. DETERMINE AUDIENCE CATEGORY
            // ==========================================
            const lowerName = eventName.toLowerCase();
            const youthKeywords = ['soccer', 'dance', 'dancing', 'amarak', 'youth'];
            const elderKeywords = ['reatrei romvong', 'sewing', 'elder'];

            let isYouthEvent = youthKeywords.some(kw => lowerName.includes(kw));
            let isElderEvent = elderKeywords.some(kw => lowerName.includes(kw));
            
            const targetNames = safeItem["target name"];
            const attendeeIds = [];

            // Process Attendees FIRST to check their person_type
            if (targetNames) {
                const nameList = targetNames.split(';').map(n => n.trim()).filter(Boolean);
                
                for (const fullName of nameList) {
                    const parts = fullName.split(',');
                    const lastName = parts[0] ? parts[0].trim() : "";
                    const firstName = parts[1] ? parts[1].trim() : "";

                    if (!firstName && !lastName) continue;

                    let personResult = await pool.query(
                        `SELECT person_id, person_type FROM people WHERE first_name ILIKE $1 AND last_name ILIKE $2`,
                        [firstName, lastName]
                    );

                    let personId;
                    if (personResult.rows.length > 0) {
                        personId = personResult.rows[0].person_id;
                        const pType = personResult.rows[0].person_type;
                        
                        // Check if the attendee flags the event as Youth or Elder
                        if (pType === 'Youth') isYouthEvent = true;
                        if (pType === 'Elder' || pType === 'Elders') isElderEvent = true;

                    } else {
                        const nextMemberId = await getNextAvailableMemberId();
                        const generatedToken = "QR-" + crypto.randomUUID();

                        const newPerson = await pool.query(
                            `INSERT INTO people (first_name, last_name, person_type, member_id, qr_token) 
                             VALUES ($1, $2, 'Attendee', $3, $4) 
                             RETURNING person_id`,
                            [firstName, lastName, nextMemberId, generatedToken]
                        );
                        personId = newPerson.rows[0].person_id;
                        peopleCreated++;
                    }
                    
                    attendeeIds.push(personId);
                }
            }

            // Calculate final target audience
            let finalAudience = "All";
            if (isYouthEvent && !isElderEvent) {
                finalAudience = "Youth";
            } else if (isElderEvent && !isYouthEvent) {
                finalAudience = "Elders";
            } else if (isYouthEvent && isElderEvent) {
                finalAudience = "All"; // If both demographics are present, it's an "All" event
            }

            // ==========================================
            // 2. CREATE OR FIND THE EVENT
            // ==========================================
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
                        eventName, locationPlace, eventDate, startTime, null,
                        eventStatus, finalAudience, serviceTypes, details
                    ]
                );
                eventId = newEvent.rows[0].event_id;
                eventsAdded++;
            }

            // ==========================================
            // 3. INSERT ATTENDANCE
            // ==========================================
            for (const pId of attendeeIds) {
                const checkAttendance = await pool.query(
                    `SELECT attendance_id FROM attendance WHERE event_id = $1 AND person_id = $2`,
                    [eventId, pId]
                );

                if (checkAttendance.rows.length === 0) {
                    await pool.query(
                        `INSERT INTO attendance (event_id, person_id) VALUES ($1, $2)`,
                        [eventId, pId]
                    );
                    attendanceImported++;
                }
            }
        }

        res.status(201).json({
            eventsAdded,
            eventsSkipped,
            attendanceImported,
            peopleCreated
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
// BULK DELETE MULTIPLE EVENTS AT ONCE
// ==========================================
router.post("/bulk-delete", async (req, res) => {
  try {
    const { ids } = req.body;

    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: "No event IDs provided." });
    }

    // 1. Delete dependent records first (attendance and permission slips)
    await pool.query(`DELETE FROM attendance WHERE event_id = ANY($1::int[])`, [ids]);
    await pool.query(`DELETE FROM permission_slips WHERE event_id = ANY($1::int[])`, [ids]);

    // 2. Delete the events themselves
    const result = await pool.query(
      `DELETE FROM events WHERE event_id = ANY($1::int[]) RETURNING event_id;`,
      [ids]
    );

    res.json({
      message: `${result.rows.length} events deleted successfully.`,
      deletedCount: result.rows.length,
      deletedIds: result.rows.map((r) => r.event_id),
    });

  } catch (error) {
    console.error("Bulk delete error:", error);
    res.status(500).send("Database error during bulk event delete");
  }
});

// GET all soft-deleted events
router.get("/trash", async (req, res) => {
    try {
        const result = await pool.query("SELECT * FROM events WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC");
        res.json(result.rows);
    } catch (error) { res.status(500).send("Database error"); }
});

// RESTORE a soft-deleted event
router.put("/restore/:id", async (req, res) => {
    try {
        const result = await pool.query("UPDATE events SET deleted_at = NULL WHERE event_id = $1 RETURNING *", [req.params.id]);
        res.json({ message: "Event restored", event: result.rows[0] });
    } catch (error) { res.status(500).send("Database error"); }
});

// HARD DELETE an event
router.delete("/trash/:id", async (req, res) => {
    try {
        const { id } = req.params;
        await pool.query("DELETE FROM attendance WHERE event_id = $1", [id]); // Clear attendance first
        await pool.query("DELETE FROM events WHERE event_id = $1", [id]);
        res.json({ message: "Event permanently deleted" });
    } catch (error) { res.status(500).send("Database error"); }
});

module.exports = router;
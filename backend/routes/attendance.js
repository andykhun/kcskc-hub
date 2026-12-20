const express = require("express");
const router = express.Router();
const pool = require("../db");

// Get all attendance
router.get("/", async (req, res) => {
    try {
        const result = await pool.query(
        `
        SELECT
        people.first_name,
        people.last_name,
        events.event_name,
        events.location_place,
        attendance.check_in_time AT TIME ZONE 'UTC' AS check_in_time,
        attendance.additional_services
        FROM attendance
        JOIN people
        ON attendance.person_id = people.person_id
        JOIN events
        ON attendance.event_id = events.event_id;
`
        );

        res.json(result.rows);

    } catch (error) {
        console.error(error);
        res.status(500).send("Database error");
    }
});

router.get("/today", async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT COUNT(*) AS total
      FROM attendance
      WHERE DATE(check_in_time) = CURRENT_DATE;
    `);
    res.json({ count: parseInt(result.rows[0].total, 10) });
  } catch (error) {
    console.error(error);
    res.status(500).send("Database error");
  }
});

router.get("/recent", async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        people.first_name,
        people.last_name,
        events.event_name,
        attendance.check_in_time AT TIME ZONE 'UTC' AS check_in_time
      FROM attendance
      JOIN people
        ON attendance.person_id = people.person_id
      JOIN events
        ON attendance.event_id = events.event_id
      ORDER BY attendance.check_in_time DESC
    `);
    res.json(result.rows);
  } catch (error) {
    console.error(error);
    res.status(500).send("Database error");
  }
});

// Get attendance for an event
router.get("/event/:eventId", async (req, res) => {
    try {
        const { eventId } = req.params;

        const result = await pool.query(
            `
            SELECT
                attendance.attendance_id,
                people.person_id,
                people.first_name,
                people.last_name,
                people.date_of_birth,
                people.person_type,
                events.event_name,
                attendance.check_in_time AT TIME ZONE 'UTC' AS check_in_time,
                attendance.additional_services,
                people.permission_slip
            FROM attendance
            JOIN people
                ON attendance.person_id = people.person_id
            JOIN events
                ON attendance.event_id = events.event_id
            WHERE attendance.event_id = $1
            ORDER BY attendance.check_in_time DESC;
            `,
            [eventId]
        );

        res.json(result.rows);

    } catch (error) {
        console.error(error);
        res.status(500).send("Database error");
    }
});

router.get("/:id", async (req, res) => {
    try {
        const { id } = req.params;

        const result = await pool.query(
            `
            SELECT
                attendance.attendance_id,
                people.first_name,
                people.last_name,
                events.event_name,
                events.location_place,
                attendance.check_in_time,
                attendance.additional_services
            FROM attendance
            JOIN people
                ON attendance.person_id = people.person_id
            JOIN events
                ON attendance.event_id = events.event_id
            WHERE attendance.attendance_id = $1;
            `,
            [id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: "Attendance record not found."
            });
        }

        res.json(result.rows[0]);

    } catch (error) {
        console.error(error);
        res.status(500).send("Database error");
    }
});

// ==========================================
// BULK CHECK-IN: several people to one or more events, in one transaction.
// Body: { event_ids: [..], person_ids: [..], additional_services?: [..], skip_cancelled?: bool }
//  - Anyone already checked in to an event is left alone (their services aren't changed).
//  - Events in the trash are always skipped; cancelled events are skipped unless
//    skip_cancelled is false.
// Returns per-event lists of who was checked in and who was already in.
// ==========================================
const BULK_MAX_EVENTS = 50;
const BULK_MAX_PEOPLE = 200;

router.post("/bulk", async (req, res) => {
    const toIdList = (v) => (Array.isArray(v) ? [...new Set(v.map(Number).filter(Number.isInteger))] : []);
    const eventIds = toIdList(req.body.event_ids);
    const personIds = toIdList(req.body.person_ids);
    const services = Array.isArray(req.body.additional_services)
        ? [...new Set(req.body.additional_services.filter((s) => typeof s === "string" && s.trim()))]
        : [];
    const skipCancelled = req.body.skip_cancelled !== false;

    if (eventIds.length === 0 || personIds.length === 0) {
        return res.status(400).json({ message: "Pick at least one event and one person." });
    }
    if (eventIds.length > BULK_MAX_EVENTS || personIds.length > BULK_MAX_PEOPLE) {
        return res.status(400).json({ message: `You can check in up to ${BULK_MAX_PEOPLE} people to ${BULK_MAX_EVENTS} events at a time.` });
    }

    const client = await pool.connect();
    try {
        await client.query("BEGIN");

        // Which events can take check-ins
        const eventRows = (await client.query(
            `SELECT event_id, event_name, event_date, event_status, deleted_at
             FROM events WHERE event_id = ANY($1::int[])`,
            [eventIds]
        )).rows;
        const found = new Map(eventRows.map((e) => [e.event_id, e]));
        const skippedEvents = [];
        const openEvents = [];
        for (const id of eventIds) {
            const ev = found.get(id);
            if (!ev) skippedEvents.push({ event_id: id, reason: "not_found" });
            else if (ev.deleted_at) skippedEvents.push({ event_id: id, event_name: ev.event_name, event_date: ev.event_date, reason: "in_trash" });
            else if (skipCancelled && ev.event_status === "Cancelled") skippedEvents.push({ event_id: id, event_name: ev.event_name, event_date: ev.event_date, reason: "cancelled" });
            else openEvents.push(ev);
        }

        // Which people exist
        const validPeople = (await client.query(
            "SELECT person_id FROM people WHERE person_id = ANY($1::int[])",
            [personIds]
        )).rows.map((r) => r.person_id);
        const validSet = new Set(validPeople);
        const missingPeople = personIds.filter((id) => !validSet.has(id));

        // One insert for every person x event pair; existing check-ins are skipped
        let inserted = [];
        if (openEvents.length > 0 && validPeople.length > 0) {
            inserted = (await client.query(
                `INSERT INTO attendance (person_id, event_id, additional_services)
                 SELECT p.person_id, e.event_id, $3::text[]
                 FROM unnest($1::int[]) AS p(person_id)
                 CROSS JOIN unnest($2::int[]) AS e(event_id)
                 ON CONFLICT (person_id, event_id) DO NOTHING
                 RETURNING person_id, event_id;`,
                [validPeople, openEvents.map((e) => e.event_id), services]
            )).rows;
        }

        await client.query("COMMIT");

        const events = openEvents.map((ev) => {
            const checkedIn = inserted.filter((r) => r.event_id === ev.event_id).map((r) => r.person_id);
            const inSet = new Set(checkedIn);
            return {
                event_id: ev.event_id,
                event_name: ev.event_name,
                event_date: ev.event_date,
                checked_in: checkedIn,
                already_in: validPeople.filter((id) => !inSet.has(id)),
            };
        });

        res.status(201).json({
            checkedInCount: inserted.length,
            alreadyInCount: events.reduce((n, e) => n + e.already_in.length, 0),
            events,
            skipped_events: skippedEvents,
            missing_people: missingPeople,
        });
    } catch (error) {
        await client.query("ROLLBACK");
        console.error("Bulk check-in error:", error);
        res.status(500).json({ message: "Check-in failed. Nothing was saved." });
    } finally {
        client.release();
    }
});

router.post(["/", "/scan"], async (req, res) => {
    try {
        const { qr_token, event_id, additional_services } = req.body;

        // Find person using QR code
        const personResult = await pool.query(
            `
            SELECT person_id
            FROM people
            WHERE qr_token = $1;
            `,
            [qr_token]
        );

        // Check if QR exists
        if (personResult.rows.length === 0) {
            return res.status(404).send("Person not found");
        }

        const person_id = personResult.rows[0].person_id;
        const servicesArray = additional_services || [];

        // Create attendance record
        const attendanceResult = await pool.query(
            `
            INSERT INTO attendance (
                person_id,
                event_id,
                additional_services
            )
            VALUES ($1, $2, $3)
            ON CONFLICT (person_id, event_id) DO NOTHING
            RETURNING *;
            `,
            [
                person_id,
                event_id,
                servicesArray
            ]
        );

        // If person is checked in already
        if (attendanceResult.rows.length === 0) {
            return res.status(409).json({
            message: "Person is already checked in to this event."
            });
        }

        res.status(201).json(attendanceResult.rows[0]);

    } catch (error) {
        console.error(error);
        res.status(500).send("Database error");
    }
});

// Update an existing attendance record 
router.put("/:id", async (req, res) => {
    try {
        const { id } = req.params;
        const { additional_services } = req.body;
        
        const servicesArray = additional_services || [];

        const result = await pool.query(
            `
            UPDATE attendance 
            SET additional_services = $1 
            WHERE attendance_id = $2 
            RETURNING *;
            `,
            [servicesArray, id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ message: "Attendance record not found." });
        }

        res.json(result.rows[0]);
    } catch (error) {
        console.error(error);
        res.status(500).send("Database error");
    }
});

// DELETE /attendance/:id
router.delete("/:id", async (req, res) => {
    try {
        const { id } = req.params;
        
        const result = await pool.query(
            "DELETE FROM attendance WHERE attendance_id = $1 RETURNING *",
            [id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ message: "Attendance record not found." });
        }

        res.json({ message: "Check-in removed successfully." });
    } catch (err) {
        console.error("Error deleting attendance:", err.message);
        res.status(500).json({ error: "Server error" });
    }
});

module.exports = router;
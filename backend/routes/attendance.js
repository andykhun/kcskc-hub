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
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

module.exports = router;
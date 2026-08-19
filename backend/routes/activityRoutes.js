const express = require("express");
const router = express.Router();
const pool = require("../db");

// Combined recent activity: check-ins + event creation, most recent first
router.get("/recent", async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT type, description, occurred_at
      FROM (
        SELECT
          'check-in' AS type,
          CONCAT(people.first_name, ' ', people.last_name, ' checked in to ', events.event_name) AS description,
          attendance.check_in_time AS occurred_at
        FROM attendance
        JOIN people ON attendance.person_id = people.person_id
        JOIN events ON attendance.event_id = events.event_id

        UNION ALL

        SELECT
          'event-created' AS type,
          CONCAT('Event created: ', event_name) AS description,
          created_at AS occurred_at
        FROM events
      ) combined
      ORDER BY occurred_at DESC
      LIMIT 10;
    `);

    res.json(result.rows);
  } catch (error) {
    console.error(error);
    res.status(500).send("Database error");
  }
});

module.exports = router;
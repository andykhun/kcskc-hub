const express = require("express");
const router = express.Router();
const pool = require("../db");

// Get all permission slips
router.get("/", async (req, res) => {
    try {
        const result = await pool.query(
        `
        SELECT
        permission_slips.permission_slip_id,
        people.first_name,
        people.last_name,
        events.event_name,
        permission_slips.file_name,
        permission_slips.permission_status,
        permission_slips.reviewed_at,
        permission_slips.notes
        FROM permission_slips
        JOIN people
        ON permission_slips.person_id = people.person_id
        JOIN events
        ON permission_slips.event_id = events.event_id;
        `
        );

        res.json(result.rows);

    } catch (error) {
        console.error(error);
        res.status(500).send("Database error");
    }
});

// Get one permission slip
router.get("/:id", async (req, res) => {
    try {
        const { id } = req.params;

        const result = await pool.query(
            `
            SELECT *
            FROM permission_slips
            WHERE permission_slip_id = $1;
            `
            ,
            [id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: "Permission slip not found."
            });
        }


        res.json(result.rows[0]);

    } catch (error) {
        console.error(error);
        res.status(500).send("Database error");
    }
});

router.post("/", async (req, res) => {
    try {
        const {
            person_id,
            event_id,
            file_name,
            file_path,
            notes
        } = req.body;

        const result = await pool.query(
            `
            INSERT INTO permission_slips (
                  person_id,
                  event_id,
                  file_name,
                  file_path,
                  notes
             )
            VALUES ($1, $2, $3, $4, $5)
            ON CONFLICT (person_id, event_id) DO NOTHING
            RETURNING *;
            `,
            [
                 person_id,
                 event_id,
                 file_name,
                 file_path,
                 notes
            ]
        );

        if (result.rows.length === 0) {
            return res.status(409).json({
            message: "A permission slip already exists for this person and event"
            });
        }

        res.status(201).json(result.rows[0]);

    } catch (error) {
        console.error(error);
        res.status(500).send("Database error");
    }
});

router.put("/:id", async (req, res) => {
    try {
        const { id } = req.params;

        const {
            permission_status,
            reviewed_by,
            notes
        } = req.body;

        const result = await pool.query(
            `
            UPDATE permission_slips
            SET
                permission_status = $1,
                reviewed_by = $2,
                reviewed_at = CURRENT_TIMESTAMP,
                notes = $3
            WHERE permission_slip_id = $4
            RETURNING *;
            `,
            [
                permission_status,
                reviewed_by,
                notes,
                id
            ]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: "Permission slip not found."
            });
        }

        res.json(result.rows[0]);

    } catch (error) {
        console.error(error);
        res.status(500).send("Database error");
    }
});

module.exports = router;
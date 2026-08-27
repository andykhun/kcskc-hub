const express = require("express");
const router = express.Router();
const pool = require("../db");

const crypto = require("crypto");

// Get all people
router.get("/", async (req, res) => {
    try {
        const result = await pool.query(
            `
            SELECT p.*, COUNT(a.attendance_id)::int AS attendance_count
            FROM people p
            LEFT JOIN attendance a ON p.person_id = a.person_id
            GROUP BY p.person_id
            ORDER BY p.last_name ASC, p.first_name ASC;     
            `
        );

        res.json(result.rows);

    } catch (error) {
        console.error(error);
        res.status(500).send("Database error");
    }
});

// Search people
router.get("/search", async (req, res) => {
    try {
        const { q } = req.query;

        const result = await pool.query(
            `
            SELECT p.*, COUNT(a.attendance_id)::int AS attendance_count
            FROM people p
            LEFT JOIN attendance a ON p.person_id = a.person_id
            WHERE
                LOWER(p.first_name) LIKE LOWER($1)
                OR LOWER(p.last_name) LIKE LOWER($1)
                OR CAST(p.member_id AS TEXT) LIKE $2
            GROUP BY p.person_id
            ORDER BY p.last_name, p.first_name;
            `,
            [`%${q}%`, `%${q}%`]
        );

        res.json(result.rows);

    } catch (err) {
        console.error(err);
        res.status(500).send("Database error");
    }
});

// QR token look up
router.get("/qr/:token", async (req, res) => {
  try {
    const { token } = req.params;

    const result = await pool.query(
      `
      SELECT *
      FROM people
      WHERE qr_token = $1;
      `,
      [token]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: "Person not found."
      });
    }

    res.json(result.rows[0]);

  } catch (error) {
    console.error(error);
    res.status(500).send("Database error");
  }
});

// Get one person
router.get("/:id", async (req, res) => {
    try {
        const { id } = req.params;

        const result = await pool.query(
            `
            SELECT p.*, COUNT(a.attendance_id)::int AS attendance_count
            FROM people p
            LEFT JOIN attendance a ON p.person_id = a.person_id
            WHERE p.person_id = $1
            GROUP BY p.person_id;
            `
            ,
            [id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: "Person not found."
            });
        }

        res.json(result.rows[0]);

    } catch (error) {
        console.error(error);
        res.status(500).send("Database error");
    }
});


// CREATE A PERSON
router.post("/", async (req, res) => {
    try {
        const data = req.body;

        // 1. Find the highest member_id
        const maxIdResult = await pool.query("SELECT MAX(member_id) AS max_id FROM people");
        
        // 2. Start at 100. Add 1 if people exist.
        let nextMemberId = 100;
        if (maxIdResult.rows[0].max_id && maxIdResult.rows[0].max_id >= 100) {
            nextMemberId = maxIdResult.rows[0].max_id + 1;
        }

        // 3. Insert the person into the database
        const newPerson = await pool.query(
            `INSERT INTO people 
            (first_name, last_name, email, phone_number, date_of_birth, person_type, address, gender, emergency_contact_name, emergency_contact_phone, health_concerns, qr_token, permission_slip, member_id, enrollment_date, city, state, zip_code) 
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18) 
            RETURNING *`,
            [
                data.first_name, data.last_name, data.email, data.phone_number, data.date_of_birth, 
                data.person_type, data.address, data.gender, data.emergency_contact_name, 
                data.emergency_contact_phone, data.health_concerns, data.qr_token, data.permission_slip, 
                nextMemberId, 
                data.enrollment_date || null, data.city || null, data.state || null, data.zip_code || null
            ]
        );

        res.json(newPerson.rows[0]);
    } catch (err) {
        console.error("Error creating person:", err.message);
        res.status(500).json({ error: "Server error" });
    }
});

// UPDATE A PERSON
router.put("/:id", async (req, res) => {
    try {
        const { id } = req.params;
        const {
            first_name, last_name, email, phone_number, emergency_contact_name,
            emergency_contact_phone, health_concerns, person_type, date_of_birth,
            member_id, permission_slip, 
            gender, address, city, state, zip_code, enrollment_date // <-- ALL FIELDS ADDED
        } = req.body;

        const updatePerson = await pool.query(
            `UPDATE people SET 
                first_name = $1, last_name = $2, email = $3, phone_number = $4, 
                emergency_contact_name = $5, emergency_contact_phone = $6, 
                health_concerns = $7, person_type = $8, date_of_birth = $9, 
                member_id = $10, permission_slip = $11, gender = $12, 
                address = $13, city = $14, zip_code = $15, state = $16, enrollment_date = $17
            WHERE person_id = $18 
            RETURNING *;`,
            [
                first_name, last_name, email || null, phone_number || null, 
                emergency_contact_name || null, emergency_contact_phone || null, 
                health_concerns || null, person_type, date_of_birth, 
                member_id || null, permission_slip || false,
                gender || null, address || null, city || null, zip_code || null, 
                state || null, enrollment_date || null,
                id
            ]
        );

        res.json(updatePerson.rows[0]);
    } catch (err) {
        console.error(err.message);
        res.status(500).send("Server Error");
    }
});

// ==========================================
// BULK IMPORT CSV
// ==========================================
router.post("/bulk", async (req, res) => {
    try {
        const { peopleList } = req.body;
        let addedCount = 0;
        let skippedCount = 0;

        for (const person of peopleList) {
            // 1. Check if person already exists (matching First and Last Name)
            const checkExist = await pool.query(
                `SELECT person_id FROM people WHERE (first_name ILIKE $1 AND last_name ILIKE $2) OR ($3::text IS NOT NULL AND email = $3)`,
                [person.first_name, person.last_name, person.email || null]
            );

            if (checkExist.rows.length > 0) {
                skippedCount++;
                continue; // Skip this person, they are already in the system
            }

            // 2. Generate required tokens for new person
            const generatedToken = "QR-" + crypto.randomUUID();
            
            // USE THE ID FROM THE CSV, OR GENERATE A RANDOM ONE IF BLANK
            let finalMemberId = parseInt(person.member_id, 10);

            if (isNaN(finalMemberId)) {
                finalMemberId = Math.floor(10000 + Math.random() * 90000); // Generates a safe 5-digit number
            }

            // 3. Insert into database
            await pool.query(
                `INSERT INTO people (
                    first_name, last_name, date_of_birth, person_type, 
                    gender, address, qr_token, member_id
                ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
                [
                    person.first_name, 
                    person.last_name, 
                    person.date_of_birth || null, 
                    person.person_type || 'Attendee',
                    person.gender || 'Unknown',
                    person.address || '',
                    generatedToken, 
                    finalMemberId // <-- Uses the historical ID here!
                ]
            );
            addedCount++;
        }

        res.status(201).json({ added: addedCount, skipped: skippedCount });
    } catch (error) {
        console.error("Bulk import error:", error);
        res.status(500).send("Database error during bulk import");
    }
});

router.delete("/:id", async (req, res) => {
  try {
    const { id } = req.params;

    // 1. NEW: Delete their documents first
    await pool.query(
      `DELETE FROM documents WHERE person_id = $1;`,
      [id]
    );

    // 2. Delete their permission slips
    await pool.query(
      `DELETE FROM permission_slips WHERE person_id = $1;`,
      [id]
    );

    // 3. Delete their attendance history
    await pool.query(
      `DELETE FROM attendance WHERE person_id = $1;`,
      [id]
    );

    // 4. Now it is safe to delete the person!
    const result = await pool.query(
      `DELETE FROM people WHERE person_id = $1 RETURNING *;`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: "Person not found." });
    }

    res.json({
      message: "Person deleted successfully.",
      person: result.rows[0],
    });

  } catch (error) {
    console.error(error);
    res.status(500).send("Database error");
  }
});

// UPGRADE: Save a document URL to a specific person
router.patch("/:id/document", async (req, res) => {
    try {
        const { id } = req.params;
        const { documentUrl } = req.body;

        if (!documentUrl) {
            return res.status(400).json({ message: "No document URL provided" });
        }

        // Update the person's row in PostgreSQL
        const result = await pool.query(
            `UPDATE people 
             SET document_url = $1 
             WHERE person_id = $2 
             RETURNING *;`,
            [documentUrl, id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ message: "Person not found" });
        }

        res.json({ message: "Document linked successfully!", person: result.rows[0] });

    } catch (error) {
        console.error("Database error linking document:", error);
        res.status(500).json({ message: "Failed to link document in database" });
    }
});

module.exports = router;
const express = require("express");
const router = express.Router();
const pool = require("../db");

const crypto = require("crypto");

// Age from a date-of-birth string, or null if it's missing/unparseable.
function calculateAge(dateOfBirth) {
    if (!dateOfBirth) return null;
    const dob = new Date(dateOfBirth);
    if (isNaN(dob.getTime())) return null;
    const today = new Date();
    let age = today.getFullYear() - dob.getFullYear();
    const hadBirthdayThisYear =
        today.getMonth() > dob.getMonth() ||
        (today.getMonth() === dob.getMonth() && today.getDate() >= dob.getDate());
    if (!hadBirthdayThisYear) age -= 1;
    return age;
}

// ==========================================
// Chronological, collision-safe member ID
// ==========================================
async function getNextAvailableMemberId() {
    while (true) {
        const seqResult = await pool.query("SELECT nextval('people_member_id_seq') AS id");
        const candidate = seqResult.rows[0].id;

        const existing = await pool.query(
            "SELECT 1 FROM people WHERE member_id = $1",
            [candidate]
        );

        if (existing.rows.length === 0) {
            return candidate;
        }
    }
}

// ==========================================
// 🗑️ SETTINGS ROUTES (TRASH & RESTORE)
// ==========================================

// Get all soft-deleted people (for the Settings Trash page)
router.get("/trash", async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT p.*, COUNT(a.attendance_id)::int AS attendance_count
            FROM people p
            LEFT JOIN attendance a ON p.person_id = a.person_id
            WHERE p.deleted_at IS NOT NULL
            GROUP BY p.person_id
            ORDER BY p.deleted_at DESC;
        `);
        res.json(result.rows);
    } catch (error) {
        console.error(error);
        res.status(500).send("Database error");
    }
});

// Restore a soft-deleted person
router.put("/restore/:id", async (req, res) => {
    try {
        const { id } = req.params;
        const result = await pool.query(
            `UPDATE people SET deleted_at = NULL WHERE person_id = $1 RETURNING *;`,
            [id]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ message: "Person not found in trash." });
        }
        res.json({ message: "Person restored successfully.", person: result.rows[0] });
    } catch (error) {
        console.error(error);
        res.status(500).send("Database error");
    }
});

// ==========================================
// STANDARD ROUTES
// ==========================================

router.get("/", async (req, res) => {
  try {
    // 1. Grab parameters from the URL (or set defaults)
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const offset = (page - 1) * limit;
    const search = req.query.search || "";
    const typeFilter = req.query.type || "All";

    // 2. Build the dynamic WHERE clause
    let baseQuery = "FROM people WHERE deleted_at IS NULL";
    const queryParams = [];
    let paramIndex = 1;

    if (search) {
      baseQuery += ` AND (first_name ILIKE $${paramIndex} OR last_name ILIKE $${paramIndex})`;
      queryParams.push(`%${search}%`);
      paramIndex++;
    }

    if (typeFilter !== "All") {
      baseQuery += ` AND person_type = $${paramIndex}`;
      queryParams.push(typeFilter);
      paramIndex++;
    }

    // 3. Count the total matching records (so React knows how many pages there are)
    const countResult = await pool.query(`SELECT COUNT(*) ${baseQuery}`, queryParams);
    const totalRecords = parseInt(countResult.rows[0].count);

    // 4. Fetch the actual 50 records for this specific page
    const dataQuery = `SELECT * ${baseQuery} ORDER BY last_name ASC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    queryParams.push(limit, offset);
    const dataResult = await pool.query(dataQuery, queryParams);

    // 5. Send it all back
    res.json({
      data: dataResult.rows,
      total: totalRecords,
      page: page,
      totalPages: Math.ceil(totalRecords / limit)
    });
  } catch (error) {
    console.error("Error fetching people:", error);
    res.status(500).send("Database error");
  }
});

// Search ACTIVE people
router.get("/search", async (req, res) => {
    try {
        const { q } = req.query;
        const result = await pool.query(
            `
            SELECT p.*, COUNT(a.attendance_id)::int AS attendance_count
            FROM people p
            LEFT JOIN attendance a ON p.person_id = a.person_id
            WHERE
                p.deleted_at IS NULL AND
                (LOWER(p.first_name) LIKE LOWER($1)
                OR LOWER(p.last_name) LIKE LOWER($1)
                OR CAST(p.member_id AS TEXT) LIKE $2)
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

// QR token look up (ACTIVE only)
router.get("/qr/:token", async (req, res) => {
  try {
    const { token } = req.params;
    const result = await pool.query(
      `SELECT * FROM people WHERE qr_token = $1 AND deleted_at IS NULL;`,
      [token]
    );

    if (result.rows.length === 0) return res.status(404).json({ message: "Person not found." });
    res.json(result.rows[0]);
  } catch (error) {
    console.error(error);
    res.status(500).send("Database error");
  }
});

// Get one ACTIVE person
router.get("/:id", async (req, res) => {
    try {
        const { id } = req.params;
        const result = await pool.query(
            `
            SELECT p.*, COUNT(a.attendance_id)::int AS attendance_count
            FROM people p
            LEFT JOIN attendance a ON p.person_id = a.person_id
            WHERE p.person_id = $1 AND p.deleted_at IS NULL
            GROUP BY p.person_id;
            `,
            [id]
        );

        if (result.rows.length === 0) return res.status(404).json({ message: "Person not found." });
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
        const nextMemberId = await getNextAvailableMemberId();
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
            member_id, permission_slip, gender, address, city, state, zip_code, enrollment_date 
        } = req.body;

        const updatePerson = await pool.query(
            `UPDATE people SET 
                first_name = $1, last_name = $2, email = $3, phone_number = $4, 
                emergency_contact_name = $5, emergency_contact_phone = $6, 
                health_concerns = $7, person_type = $8, date_of_birth = $9, 
                member_id = $10, permission_slip = $11, gender = $12, 
                address = $13, city = $14, zip_code = $15, state = $16, enrollment_date = $17
            WHERE person_id = $18 AND deleted_at IS NULL
            RETURNING *;`,
            [
                first_name, last_name, email || null, phone_number || null, 
                emergency_contact_name || null, emergency_contact_phone || null, 
                health_concerns || null, person_type, date_of_birth, 
                member_id || null, permission_slip || false,
                gender || null, address || null, city || null, zip_code || null, 
                state || null, enrollment_date || null, id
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
            const safePerson = {};
            for (const key in person) {
                safePerson[key.toLowerCase().trim()] = person[key];
            }

            let firstName = "";
            let lastName = "";

            if (safePerson["participant name"]) {
                const nameParts = safePerson["participant name"].split(",");
                if (nameParts.length === 2) {
                    lastName = nameParts[0].trim();  
                    firstName = nameParts[1].trim(); 
                } else {
                    const spaceSplit = safePerson["participant name"].trim().split(" ");
                    if (spaceSplit.length > 1) {
                        lastName = spaceSplit.pop().trim(); 
                        firstName = spaceSplit.join(" ").trim(); 
                    } else {
                        firstName = safePerson["participant name"].trim();
                    }
                }
            }

            firstName = firstName || safePerson["first name"] || safePerson.first_name || "Unknown";
            lastName = lastName || safePerson["last name"] || safePerson.last_name || "Unknown";
            
            const email = safePerson["email"] || null;
            const phone = safePerson["phone"] || safePerson.phone_number || null;

            let safeDOB = safePerson["birth date"] || safePerson.date_of_birth;
            if (safeDOB && isNaN(Date.parse(safeDOB))) safeDOB = null;

            let safeEnrollment = safePerson["registration date"] || safePerson.enrollment_date;
            if (safeEnrollment && isNaN(Date.parse(safeEnrollment))) safeEnrollment = null;

            const rawRole = (safePerson["role"] || safePerson.person_type || "").trim();
            const normalizedRole = rawRole ? rawRole.charAt(0).toUpperCase() + rawRole.slice(1).toLowerCase() : "";

            let role;
            if (normalizedRole === "Staff" || normalizedRole === "Volunteer") {
                role = normalizedRole;
            } else {
                const age = calculateAge(safeDOB);
                if (age !== null && age >= 60) { role = "Elder"; } 
                else if (age !== null && age <= 18) { role = "Youth"; } 
                else { role = "Attendee"; }
            }

            const gender = safePerson["gender"] || "Unknown";
            const address = safePerson["street address"] || safePerson.address || "";
            const city = safePerson["city"] || null;
            const zipCode = safePerson["postal code"] || safePerson.zip_code || null;

            // Duplicate check now explicitly ignores people in the trash
            const checkExist = await pool.query(
                `SELECT person_id FROM people WHERE ((first_name ILIKE $1 AND last_name ILIKE $2) OR ($3::text IS NOT NULL AND email = $3)) AND deleted_at IS NULL`,
                [firstName, lastName, email]
            );

            if (checkExist.rows.length > 0) {
                skippedCount++;
                continue; 
            }

            const rawCoreId = safePerson["senior village core id"] || safePerson["caregiver core id"] || safePerson.member_id;
            let finalMemberId = parseInt(rawCoreId, 10);

            if (isNaN(finalMemberId)) {
                finalMemberId = await getNextAvailableMemberId();
            } else {
                const idCheck = await pool.query("SELECT person_id FROM people WHERE member_id = $1", [finalMemberId]);
                if (idCheck.rows.length > 0) { finalMemberId = await getNextAvailableMemberId(); }
            }

            const generatedToken = "QR-" + crypto.randomUUID();

            await pool.query(
                `INSERT INTO people (
                    first_name, last_name, email, phone_number, date_of_birth, 
                    person_type, gender, address, city, zip_code, 
                    enrollment_date, qr_token, member_id
                ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
                [firstName, lastName, email, phone, safeDOB, role, gender, address, city, zipCode, safeEnrollment, generatedToken, finalMemberId]
            );
            addedCount++;
        }
        res.status(201).json({ added: addedCount, skipped: skippedCount });
    } catch (error) {
        console.error("Bulk import error:", error);
        res.status(500).send("Database error during bulk import");
    }
});

// ==========================================
// 🗑️ SOFT DELETE A PERSON
// ==========================================
router.delete("/:id", async (req, res) => {
  try {
    const { id } = req.params;

    // We no longer delete documents or attendance here! We preserve them.
    const result = await pool.query(
      `UPDATE people SET deleted_at = NOW() WHERE person_id = $1 RETURNING *;`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: "Person not found." });
    }

    res.json({ message: "Person moved to trash.", person: result.rows[0] });
  } catch (error) {
    console.error(error);
    res.status(500).send("Database error");
  }
});

// ==========================================
// 💥 HARD DELETE A PERSON (From Trash)
// ==========================================
router.delete("/trash/:id", async (req, res) => {
  try {
    const { id } = req.params;
    
    // 2. Permanently delete their permission slips
    await pool.query(`DELETE FROM permission_slips WHERE person_id = $1;`, [id]);
    
    // 3. Permanently delete their attendance
    await pool.query(`DELETE FROM attendance WHERE person_id = $1;`, [id]);
    
    // 4. Permanently delete the person
    const result = await pool.query(
      `DELETE FROM people WHERE person_id = $1 RETURNING *;`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: "Person not found." });
    }

    res.json({ message: "Person permanently deleted." });
  } catch (error) {
    console.error("Hard delete error:", error);
    res.status(500).send("Database error");
  }
});

// ==========================================
// 🗑️ BULK SOFT DELETE MULTIPLE PEOPLE
// ==========================================
router.post("/bulk-delete", async (req, res) => {
  try {
    const { ids } = req.body;

    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: "No person IDs provided." });
    }

    // We no longer delete documents or attendance here! We preserve them.
    const result = await pool.query(
      `UPDATE people SET deleted_at = NOW() WHERE person_id = ANY($1::int[]) RETURNING person_id;`,
      [ids]
    );

    res.json({
      message: `${result.rows.length} people moved to trash.`,
      deletedCount: result.rows.length,
      deletedIds: result.rows.map((r) => r.person_id),
    });

  } catch (error) {
    console.error("Bulk delete error:", error);
    res.status(500).send("Database error during bulk delete");
  }
});

// UPGRADE: Save a document URL to a specific person
router.patch("/:id/document", async (req, res) => {
    try {
        const { id } = req.params;
        const { documentUrl } = req.body;

        if (!documentUrl) return res.status(400).json({ message: "No document URL provided" });

        const result = await pool.query(
            `UPDATE people SET document_url = $1 WHERE person_id = $2 RETURNING *;`,
            [documentUrl, id]
        );

        if (result.rows.length === 0) return res.status(404).json({ message: "Person not found" });
        res.json({ message: "Document linked successfully!", person: result.rows[0] });
    } catch (error) {
        console.error("Database error linking document:", error);
        res.status(500).json({ message: "Failed to link document in database" });
    }
});

// ==========================================
// EXPORT ACTIVE PEOPLE TO CSV FORMAT
// ==========================================
router.get("/export/csv-data", async (req, res) => {
    try {
        const result = await pool.query("SELECT * FROM people WHERE deleted_at IS NULL ORDER BY last_name, first_name");

        const csvReadyData = result.rows.map(person => ({
            "participant name": `${person.last_name}, ${person.first_name}`,
            "first name": person.first_name,
            "last name": person.last_name,
            "gender": person.gender || "",
            "birth date": person.date_of_birth ? new Date(person.date_of_birth).toISOString().split('T')[0] : "",
            "job title": person.person_type || "",
            "email": person.email || "",
            "street address": person.address || "",
            "city": person.city || "",
            "postal code": person.zip_code || "",
            "registration date": person.enrollment_date ? new Date(person.enrollment_date).toISOString().split('T')[0] : "",
            "phone": person.phone_number || "",
            "senior village CORE ID": person.member_id || "" 
        }));

        res.json(csvReadyData);
    } catch (error) {
        console.error("Export error:", error);
        res.status(500).send("Database error during export");
    }
});

module.exports = router;
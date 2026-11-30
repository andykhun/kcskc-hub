const express = require("express");
const router = express.Router();
const pool = require("../db");

const crypto = require("crypto");

// All valid person types. A person can have any combination of these.
const PERSON_TYPES = [
    "Staff", "Volunteer", "Youth", "Elder", "Attendee",
    "Caregiver Support", "Caregiver Pilot",
];
const PERSON_TYPE_LOOKUP = new Map(PERSON_TYPES.map((t) => [t.toLowerCase(), t]));

// Accepts an array, a single string, or a "Staff; Caregiver Pilot" style string.
// Returns a de-duplicated array of valid, correctly-cased types (may be empty).
function parsePersonTypes(input) {
    if (input === undefined || input === null) return [];
    const raw = Array.isArray(input) ? input : String(input).split(/[;,|]/);
    const result = [];
    for (const value of raw) {
        const match = PERSON_TYPE_LOOKUP.get(String(value).trim().toLowerCase());
        if (match && !result.includes(match)) result.push(match);
    }
    return result;
}

// Types for a create/update request body; falls back to the old single
// person_type field, then to "Attendee".
function typesFromBody(body) {
    const types = parsePersonTypes(body.person_types ?? body.person_type);
    return types.length > 0 ? types : ["Attendee"];
}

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

// Chronological next member ID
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

router.get("/", async (req, res) => {
  try {
    
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const offset = (page - 1) * limit;
    const search = req.query.search || "";
    const typeFilter = req.query.type || "All";

   
    let baseQuery = "FROM people WHERE deleted_at IS NULL";
    const queryParams = [];
    let paramIndex = 1;

    if (search) {
        baseQuery += ` AND (first_name ILIKE $${paramIndex} OR last_name ILIKE $${paramIndex} OR (first_name || ' ' || last_name) ILIKE $${paramIndex})`;
        queryParams.push(`%${search}%`);
        paramIndex++;
    }

    if (typeFilter !== "All") {
      baseQuery += ` AND $${paramIndex} = ANY(person_types)`;
      queryParams.push(typeFilter);
      paramIndex++;
    }

    const countResult = await pool.query(`SELECT COUNT(*) ${baseQuery}`, queryParams);
    const totalRecords = parseInt(countResult.rows[0].count);

    const dataQuery = `SELECT * ${baseQuery} ORDER BY last_name ASC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    queryParams.push(limit, offset);
    const dataResult = await pool.query(dataQuery, queryParams);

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
                p.deleted_at IS NULL AND
                (LOWER(p.first_name) LIKE LOWER($1)
                OR LOWER(p.last_name) LIKE LOWER($1)
                OR LOWER(p.first_name || ' ' || p.last_name) LIKE LOWER($1)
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

// QR token look up 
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

router.get("/:id/event-counts", async (req, res) => {
    try {
        const { id } = req.params;
        const result = await pool.query(
            `SELECT e.event_name,
                    COUNT(*)::int AS count,
                    MAX(e.event_date) AS last_attended
             FROM attendance a
             JOIN events e ON e.event_id = a.event_id
             WHERE a.person_id = $1 AND e.deleted_at IS NULL
             GROUP BY e.event_name
             ORDER BY count DESC, e.event_name ASC`,
            [id]
        );
        res.json(result.rows);
    } catch (error) {
        console.error("Event counts error:", error);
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


// Create a person
router.post("/", async (req, res) => {
    try {
        const data = req.body;
        
        // Clean up empty strings and force email to lowercase for consistent data entry
        const safeEmail = data.email && data.email.trim() !== "" ? data.email.trim().toLowerCase() : null;
        const safeDob = data.date_of_birth && data.date_of_birth.trim() !== "" ? data.date_of_birth : null;

        const firstName = data.first_name?.trim() || "Unknown";
        const lastName = data.last_name?.trim() || "Unknown";
        const personTypes = typesFromBody(data);
        const personType = personTypes[0]; // primary type, kept for back-compat

        // 1. Check for existing duplicate by Name AND Email (case-insensitive) AND Date of Birth
        const checkExist = await pool.query(
            `SELECT person_id FROM people 
             WHERE first_name ILIKE $1 
               AND last_name ILIKE $2 
               AND (email ILIKE $3 OR ($3::text IS NULL AND email IS NULL))
               AND (date_of_birth = $4 OR ($4::date IS NULL AND date_of_birth IS NULL))
               AND deleted_at IS NULL`,
            [firstName, lastName, safeEmail, safeDob]
        );

        if (checkExist.rows.length > 0) {
            // 409 Conflict: A record matches perfectly
            return res.status(409).json({ 
                error: "Duplicate found", 
                message: `${firstName} ${lastName} is already registered in the system.`
            });
        }

        // 2. If no duplicate, proceed with creation
        const nextMemberId = await getNextAvailableMemberId();
        const newPerson = await pool.query(
            `INSERT INTO people
            (first_name, last_name, email, phone_number, date_of_birth, person_type, address, gender, emergency_contact_name, emergency_contact_phone, health_concerns, qr_token, permission_slip, member_id, enrollment_date, city, state, zip_code, preferred_language, person_types)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
            RETURNING *`,
            [
                firstName,  
                lastName, 
                safeEmail, // Now explicitly saved as lowercase
                data.phone_number || null, 
                safeDob, 
                personType,            
                data.address || null, 
                data.gender || null, 
                data.emergency_contact_name || null, 
                data.emergency_contact_phone || null, 
                data.health_concerns || null, 
                data.qr_token, 
                data.permission_slip || false, 
                nextMemberId, 
                data.enrollment_date || null, 
                data.city || null, 
                data.state || null, 
                data.zip_code || null,
                data.preferred_language === "Khmer" ? "Khmer" : "English",
                personTypes
            ]
        );
        res.status(201).json(newPerson.rows[0]);
    } catch (err) {
        console.error("Error creating person:", err.message);
        res.status(500).json({ error: "Server error" });
    }
});

// Update a person
router.put("/:id", async (req, res) => {
    try {
        const { id } = req.params;
        const {
            first_name, last_name, email, phone_number, emergency_contact_name,
            emergency_contact_phone, health_concerns, person_type, date_of_birth,
            member_id, permission_slip, gender, address, city, state, zip_code,
            enrollment_date, preferred_language
        } = req.body;

        const safeDob = date_of_birth && String(date_of_birth).trim() !== "" ? date_of_birth : null;
        const safeEmail = email && email.trim() !== "" ? email.trim().toLowerCase() : null;
    
        const safeFirst = first_name?.trim() || "Unknown";
        const safeLast = last_name?.trim() || "Unknown";
        const safeTypes = typesFromBody(req.body);
        const safeType = safeTypes[0]; // primary type, kept for back-compat

        const result = await pool.query(
            `UPDATE people SET
                first_name = $1, last_name = $2, email = $3, phone_number = $4,
                emergency_contact_name = $5, emergency_contact_phone = $6,
                health_concerns = $7, person_type = $8, date_of_birth = $9,
                member_id = $10, permission_slip = $11, gender = $12,
                address = $13, city = $14, zip_code = $15, state = $16,
                enrollment_date = $17, preferred_language = $18,
                person_types = $20
            WHERE person_id = $19 AND deleted_at IS NULL
            RETURNING *;`,
            [
                safeFirst, safeLast, safeEmail, phone_number || null,
                emergency_contact_name || null, emergency_contact_phone || null,
                health_concerns || null, safeType, safeDob,
                member_id || null, permission_slip || false,
                gender || null, address || null, city || null, zip_code || null,
                state || null, enrollment_date || null,
                preferred_language === "Khmer" ? "Khmer" : "English", id,
                safeTypes
            ]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ message: "Person not found." });
        }
        res.json(result.rows[0]);
    } catch (err) {
        console.error("Update person error:", err.message);
        res.status(500).send("Server Error");
    }
});

// Bulk Import CSV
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
            
            const email = safePerson["email"] ? safePerson["email"].trim().toLowerCase() : null;
            const phone = safePerson["phone"] || safePerson.phone_number || null;

            let safeDOB = safePerson["birth date"] || safePerson.date_of_birth || null;
            if (safeDOB && isNaN(Date.parse(safeDOB))) safeDOB = null;

            let safeEnrollment = safePerson["registration date"] || safePerson.enrollment_date || null;
            if (safeEnrollment && isNaN(Date.parse(safeEnrollment))) safeEnrollment = null;

            // Role column may list several types, e.g. "Staff; Caregiver Pilot".
            // "job title" is what the CSV export writes, so re-imports round-trip.
            const rawRole = safePerson["role"] || safePerson["job title"] || safePerson.person_types || safePerson.person_type || "";
            let roles = parsePersonTypes(rawRole);

            // No recognised role in the file: fall back to age-based type
            if (roles.length === 0) {
                const age = calculateAge(safeDOB);
                if (age !== null && age >= 60) { roles = ["Elder"]; }
                else if (age !== null && age <= 18) { roles = ["Youth"]; }
                else { roles = ["Attendee"]; }
            }
            const role = roles[0]; // primary type

            const gender = safePerson["gender"] || "Unknown";
            const address = safePerson["street address"] || safePerson.address || "";
            const city = safePerson["city"] || null;
            const zipCode = safePerson["postal code"] || safePerson.zip_code || null;

            // Check for duplicate by Name AND Email AND Date of Birth
            const checkExist = await pool.query(
                `SELECT person_id FROM people 
                WHERE first_name ILIKE $1 
                AND last_name ILIKE $2 
                AND (email = $3 OR ($3::text IS NULL AND email IS NULL))
                AND (date_of_birth = $4 OR ($4::date IS NULL AND date_of_birth IS NULL))
                AND deleted_at IS NULL`,
                [
                    firstName,
                    lastName,
                    email,
                    safeDOB || null
                ]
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
                    enrollment_date, qr_token, member_id, person_types
                ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
                [firstName, lastName, email, phone, safeDOB, role, gender, address, city, zipCode, safeEnrollment, generatedToken, finalMemberId, roles]
            );
            addedCount++;
        }
        res.status(201).json({ added: addedCount, skipped: skippedCount });
    } catch (error) {
        console.error("Bulk import error:", error);
        res.status(500).send("Database error during bulk import");
    }
});

// Soft delete a person
router.delete("/:id", async (req, res) => {
  try {
    const { id } = req.params;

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

// Hard delete a person from trash
router.delete("/trash/:id", async (req, res) => {
  try {
    const { id } = req.params;
    
    await pool.query(`DELETE FROM permission_slips WHERE person_id = $1;`, [id]);
    
    await pool.query(`DELETE FROM attendance WHERE person_id = $1;`, [id]);
    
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

// Bulk soft delete
router.post("/bulk-delete", async (req, res) => {
  try {
    const { ids } = req.body;

    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: "No person IDs provided." });
    }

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

// Export people to CSV format
router.get("/export/csv-data", async (req, res) => {
    try {
        const result = await pool.query("SELECT * FROM people WHERE deleted_at IS NULL ORDER BY last_name, first_name");

        const csvReadyData = result.rows.map(person => ({
            "participant name": `${person.last_name}, ${person.first_name}`,
            "first name": person.first_name,
            "last name": person.last_name,
            "gender": person.gender || "",
            "birth date": person.date_of_birth ? new Date(person.date_of_birth).toISOString().split('T')[0] : "",
            "job title": (person.person_types && person.person_types.length > 0)
                ? person.person_types.join("; ")
                : (person.person_type || ""),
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

// POST: Bulk Restore People
router.post("/bulk-restore", async (req, res) => {
  const { personIds } = req.body;
  if (!personIds || !Array.isArray(personIds) || personIds.length === 0) return res.status(400).json({ message: "No IDs provided." });

  try {
    await pool.query("UPDATE people SET deleted_at = NULL WHERE person_id = ANY($1::int[])", [personIds]);
    res.status(200).json({ message: `Successfully restored ${personIds.length} people.` });
  } catch (error) {
    console.error("Bulk restore error:", error);
    res.status(500).json({ message: "Failed to restore people." });
  }
});

// POST: Bulk Hard Delete People
router.post("/bulk-hard-delete", async (req, res) => {
  const { personIds } = req.body;
  if (!personIds || !Array.isArray(personIds) || personIds.length === 0) return res.status(400).json({ message: "No IDs provided." });

  try {
    // 1. Delete dependent records first
    await pool.query("DELETE FROM attendance WHERE person_id = ANY($1::int[])", [personIds]); 
    await pool.query("DELETE FROM permission_slips WHERE person_id = ANY($1::int[])", [personIds]);

    // 2. Delete the people
    await pool.query("DELETE FROM people WHERE person_id = ANY($1::int[])", [personIds]);

    res.status(200).json({ message: `Successfully permanently deleted ${personIds.length} people.` });
  } catch (error) {
    console.error("Bulk hard delete error:", error);
    res.status(500).json({ message: "Failed to permanently delete people." });
  }
});

module.exports = router;
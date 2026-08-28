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
// Pulls from the `people_member_id_seq` Postgres sequence (starts at 100,
// see the 001_member_id_sequence.sql migration). Because a sequence only
// ever counts up, IDs handed out this way stay in creation order.
//
// Migrated CORE IDs can be any number, so before handing back a candidate
// we check it isn't already taken by an existing person (e.g. a CORE ID
// that happens to fall in the same numeric range) and keep pulling from
// the sequence until we find one that's free. nextval() is atomic, so
// this is safe even with concurrent requests.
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
        // else: candidate is already taken (likely a migrated CORE ID) —
        // loop again, nextval() has already moved past it.
    }
}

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

        // Chronological, collision-safe member ID (starts at 100, skips
        // over any IDs already taken by migrated CORE IDs).
        const nextMemberId = await getNextAvailableMemberId();

        // Insert the person into the database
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
            // 🌟 Convert all CSV headers to lowercase to ignore case-sensitivity
            const safePerson = {};
            for (const key in person) {
                safePerson[key.toLowerCase().trim()] = person[key];
            }

            // 1. EXTRACT DATA DIRECTLY FROM PARTICIPANT NAME
            let firstName = "";
            let lastName = "";

            if (safePerson["participant name"]) {
                // Splits a name like "Khun, Andy" into an array: ["Khun", "Andy"]
                const nameParts = safePerson["participant name"].split(",");
                
                if (nameParts.length === 2) {
                    lastName = nameParts[0].trim();  // Grabs the first half ("Khun")
                    firstName = nameParts[1].trim(); // Grabs the second half ("Andy")
                } else {
                    // Safety check: if there is no comma (e.g., "Andy Khun"), split by space
                    const spaceSplit = safePerson["participant name"].trim().split(" ");
                    if (spaceSplit.length > 1) {
                        lastName = spaceSplit.pop().trim(); // Takes the last word
                        firstName = spaceSplit.join(" ").trim(); // Takes everything else
                    } else {
                        firstName = safePerson["participant name"].trim();
                    }
                }
            }

            // Absolute final fallbacks in case participant name was entirely blank
            firstName = firstName || safePerson["first name"] || safePerson.first_name || "Unknown";
            lastName = lastName || safePerson["last name"] || safePerson.last_name || "Unknown";
            
            const email = safePerson["email"] || null;
            const phone = safePerson["phone"] || safePerson.phone_number || null;

            // SANITIZE DATES (moved up so DOB is available for age-based
            // role classification below)
            let safeDOB = safePerson["birth date"] || safePerson.date_of_birth;
            if (safeDOB && isNaN(Date.parse(safeDOB))) safeDOB = null;

            let safeEnrollment = safePerson["registration date"] || safePerson.enrollment_date;
            if (safeEnrollment && isNaN(Date.parse(safeEnrollment))) safeEnrollment = null;

            // Determine person type. An explicit "Staff" or "Volunteer" in the
            // CSV always wins (those aren't age brackets). Everyone else gets
            // classified by age: 60+ -> Elder, 18 and under -> Youth,
            // otherwise -> Attendee. Rows with no usable DOB default to Attendee.
            const rawRole = (safePerson["role"] || safePerson.person_type || "").trim();
            const normalizedRole = rawRole
                ? rawRole.charAt(0).toUpperCase() + rawRole.slice(1).toLowerCase()
                : "";

            let role;
            if (normalizedRole === "Staff" || normalizedRole === "Volunteer") {
                role = normalizedRole;
            } else {
                const age = calculateAge(safeDOB);
                if (age !== null && age >= 60) {
                    role = "Elder";
                } else if (age !== null && age <= 18) {
                    role = "Youth";
                } else {
                    role = "Attendee";
                }
            }

            const gender = safePerson["gender"] || "Unknown";
            const address = safePerson["street address"] || safePerson.address || "";
            const city = safePerson["city"] || null;
            const zipCode = safePerson["postal code"] || safePerson.zip_code || null;

            // 2. CHECK DUPLICATES (Restored!)
            const checkExist = await pool.query(
                `SELECT person_id FROM people WHERE (first_name ILIKE $1 AND last_name ILIKE $2) OR ($3::text IS NOT NULL AND email = $3)`,
                [firstName, lastName, email]
            );

            if (checkExist.rows.length > 0) {
                skippedCount++;
                continue; 
            }

            // 3. HANDLE IDs — preserve migrated CORE IDs exactly; assign the
            //    next chronological ID (starting at 100) to anyone without one.
            const rawCoreId = safePerson["senior village core id"] || safePerson["caregiver core id"] || safePerson.member_id;
            let finalMemberId = parseInt(rawCoreId, 10);

            if (isNaN(finalMemberId)) {
                // No CORE ID in this row — pull the next sequential, collision-safe ID.
                finalMemberId = await getNextAvailableMemberId();
            } else {
                // CORE ID present — make sure it isn't already used by someone
                // else (bad/duplicate source data). If it is, don't overwrite
                // that person; fall back to the sequence instead.
                const idCheck = await pool.query(
                    "SELECT person_id FROM people WHERE member_id = $1",
                    [finalMemberId]
                );
                if (idCheck.rows.length > 0) {
                    finalMemberId = await getNextAvailableMemberId();
                }
            }

            // 4. GENERATE TOKEN & INSERT
            const generatedToken = "QR-" + crypto.randomUUID();

            await pool.query(
                `INSERT INTO people (
                    first_name, last_name, email, phone_number, date_of_birth, 
                    person_type, gender, address, city, zip_code, 
                    enrollment_date, qr_token, member_id
                ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
                [
                    firstName,       // $1
                    lastName,        // $2
                    email,           // $3
                    phone,           // $4
                    safeDOB,         // $5
                    role,            // $6
                    gender,          // $7
                    address,         // $8
                    city,            // $9
                    zipCode,         // $10
                    safeEnrollment,  // $11
                    generatedToken,  // $12
                    finalMemberId    // $13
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

// BULK DELETE MULTIPLE PEOPLE AT ONCE
router.post("/bulk-delete", async (req, res) => {
  try {
    const { ids } = req.body;

    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: "No person IDs provided." });
    }

    // 1. Delete related records first (documents, permission slips, attendance)
    //    for ALL selected people in one query each — same cleanup order as
    //    the single-person delete route above.
    await pool.query(`DELETE FROM documents WHERE person_id = ANY($1::int[])`, [ids]);
    await pool.query(`DELETE FROM permission_slips WHERE person_id = ANY($1::int[])`, [ids]);
    await pool.query(`DELETE FROM attendance WHERE person_id = ANY($1::int[])`, [ids]);

    // 2. Now it's safe to delete the people themselves
    const result = await pool.query(
      `DELETE FROM people WHERE person_id = ANY($1::int[]) RETURNING person_id;`,
      [ids]
    );

    res.json({
      message: `${result.rows.length} people deleted successfully.`,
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

// ==========================================
// EXPORT PEOPLE TO CSV FORMAT
// ==========================================
router.get("/export/csv-data", async (req, res) => {
    try {
        const result = await pool.query("SELECT * FROM people ORDER BY last_name, first_name");

        // Map database columns back to CiviCRM headers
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
            // We dump the member_id into one of the CORE ID columns so the import script finds it
            "senior village CORE ID": person.member_id || "" 
        }));

        res.json(csvReadyData);
    } catch (error) {
        console.error("Export error:", error);
        res.status(500).send("Database error during export");
    }
});

module.exports = router;
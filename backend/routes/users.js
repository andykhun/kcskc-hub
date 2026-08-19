const express = require("express");
const router = express.Router();
const pool = require("../db");
const bcrypt = require("bcrypt"); // Required for hashing!

// GET all ACTIVE users
router.get("/", async (req, res) => {
    try {
        // The magic is the "WHERE is_active = TRUE" clause!
        const allUsers = await pool.query(
            "SELECT user_id, username, email, role FROM users WHERE is_active = TRUE ORDER BY username ASC"
        );
        res.json(allUsers.rows);
    } catch (err) {
        console.error(err.message);
        res.status(500).send("Server Error");
    }
});

// Getting one user
router.get("/:id", async (req, res) => {
    try {
        const { id } = req.params;
        const result = await pool.query(
            "SELECT * FROM users WHERE user_id = $1;",
            [id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ message: "User not found." });
        }
        res.json(result.rows[0]);
    } catch (error) {
        console.error(error);
        res.status(500).send("Database error");
    }
});

// CREATE a new user (and automatically add them to the People table!)
router.post("/", async (req, res) => {
    try {
        const { username, email, password, role } = req.body;

        // 1. Hash the password (assuming you use bcrypt!)
        const bcrypt = require("bcrypt"); 
        const salt = await bcrypt.genSalt(10);
        const password_hash = await bcrypt.hash(password, salt);

        // 2. Insert into the USERS table (for logging in)
        const newUser = await pool.query(
            "INSERT INTO users (username, email, password_hash, role) VALUES ($1, $2, $3, $4) RETURNING *",
            [username, email, password_hash, role]
        );

        // =========================================================
        // 3. AUTOMATICALLY CREATE THEIR "PERSON" PROFILE
        // =========================================================
        
        // Split the "Full Name" into First and Last Name
        const nameParts = username.trim().split(" ");
        const firstName = nameParts[0];
        const lastName = nameParts.length > 1 ? nameParts.slice(1).join(" ") : "Staff";
        
        // Generate a QR Token
        const qrToken = "QR-" + Date.now() + Math.floor(Math.random() * 100);

        // Calculate the next member_id 
        const maxIdResult = await pool.query("SELECT MAX(member_id) AS max_id FROM people");
        
        let nextMemberId = 100;
        if (maxIdResult.rows[0].max_id && maxIdResult.rows[0].max_id >= 100) {
            nextMemberId = maxIdResult.rows[0].max_id + 1;
        }

        // Insert them into the people table and assign them the "Staff" tag
        await pool.query(
            `INSERT INTO people 
            (first_name, last_name, email, person_type, qr_token, member_id) 
            VALUES ($1, $2, $3, 'Staff', $4, $5)`,
            [firstName, lastName, email, qrToken, nextMemberId] // <-- Removed the .toString() here
        );

        res.json(newUser.rows[0]);
    } catch (err) {
        console.error("Error creating staff profile:", err.message);
        res.status(500).json({ error: "Server error" });
    }
});

// EDIT a user's details
router.put("/:id", async (req, res) => {
    try {
        const { id } = req.params;
        // 1. Changed to expect 'role' instead of 'password_hash'
        const { username, email, role } = req.body;

        const result = await pool.query(
            `
            UPDATE users
            SET username = $1, email = $2, role = $3
            WHERE user_id = $4
            RETURNING *;
            `,
            [username, email, role, id] // 2. Map the variables correctly
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ message: "User not found." });
        }

        res.json(result.rows[0]);
    } catch (error) {
        if (error.code === "23505") {
            return res.status(409).json({ message: "Username or email already exists." });
        }
        console.error(error.message);
        res.status(500).send("Database error");
    }
});

// Reset a user's password securely
router.patch("/:id/password", async (req, res) => {
    try {
        const { id } = req.params;
        const { newPassword } = req.body;

        if (!newPassword) {
            return res.status(400).json({ message: "Please provide a new password." });
        }

        // Hash the brand new password
        const saltRounds = 10;
        const hashedPassword = await bcrypt.hash(newPassword, saltRounds);

        // Update just the password for this specific user
        const result = await pool.query(
            "UPDATE users SET password_hash = $1 WHERE user_id = $2 RETURNING user_id, username",
            [hashedPassword, id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ message: "User not found." });
        }

        res.json({ message: "Password reset successfully!" });
    } catch (error) {
        console.error(error);
        res.status(500).send("Database error");
    }
});

// SOFT DELETE a user AND archive their matching People profile
router.delete("/:id", async (req, res) => {
    try {
        const { id } = req.params;
        
        // 1. Find the user's email before we scramble it
        const userResult = await pool.query("SELECT email FROM users WHERE user_id = $1", [id]);
        const userEmail = userResult.rows[0]?.email;

        // 2. Archive the User (Scramble username and email)
        await pool.query(
            `UPDATE users 
             SET is_active = FALSE, 
                 username = username || '_archived_' || user_id, 
                 email = email || '_archived_' || user_id 
             WHERE user_id = $1`, 
            [id]
        );

        // 3. If they had an email, go scramble their People profile too!
        if (userEmail) {
            await pool.query(
                `UPDATE people 
                 SET email = email || '_archived_' || person_id 
                 WHERE email = $1 AND person_type = 'Staff'`,
                [userEmail]
            );
        }
        
        res.json({ message: "User successfully deactivated and all names freed." });
    } catch (err) {
        console.error("Error archiving user:", err.message);
        res.status(500).json({ error: "Server error" });
    }
});

module.exports = router;
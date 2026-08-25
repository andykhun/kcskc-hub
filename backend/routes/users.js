const express = require("express");
const router = express.Router();
const pool = require("../db");
const bcrypt = require("bcrypt"); // Required for hashing!

// GET all ACTIVE users (Accessible to any logged-in staff member)
router.get("/", async (req, res) => {
    try {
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
            "SELECT user_id, username, email, role, is_active FROM users WHERE user_id = $1;",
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

// CREATE a new user (ADMIN ONLY)
router.post("/", async (req, res) => {
    try {
        // 👇 SECURITY FIX: ONLY ADMINS CAN CREATE STAFF ACCOUNTS 👇
        if (req.user.role !== "admin") {
            return res.status(403).json({ error: "Access denied. Only administrators can create staff accounts." });
        }
        // 👆 END SECURITY FIX 👆

        const { username, email, password, role } = req.body;

        const salt = await bcrypt.genSalt(10);
        const password_hash = await bcrypt.hash(password, salt);

        const newUser = await pool.query(
            "INSERT INTO users (username, email, password_hash, role) VALUES ($1, $2, $3, $4) RETURNING user_id, username, email, role",
            [username, email, password_hash, role]
        );

        const nameParts = username.trim().split(" ");
        const firstName = nameParts[0];
        const lastName = nameParts.length > 1 ? nameParts.slice(1).join(" ") : "Staff";
        
        const qrToken = "QR-" + Date.now() + Math.floor(Math.random() * 100);

        const maxIdResult = await pool.query("SELECT MAX(member_id) AS max_id FROM people");
        
        let nextMemberId = 100;
        if (maxIdResult.rows[0].max_id && maxIdResult.rows[0].max_id >= 100) {
            nextMemberId = maxIdResult.rows[0].max_id + 1;
        }

        await pool.query(
            `INSERT INTO people 
            (first_name, last_name, email, person_type, qr_token, member_id) 
            VALUES ($1, $2, $3, 'Staff', $4, $5)`,
            [firstName, lastName, email, qrToken, nextMemberId]
        );

        res.json(newUser.rows[0]);
    } catch (err) {
        console.error("Error creating staff profile:", err.message);
        res.status(500).json({ error: "Server error" });
    }
});

// EDIT a user's details (ADMIN ONLY)
router.put("/:id", async (req, res) => {
    try {
        // 👇 SECURITY FIX: ONLY ADMINS CAN EDIT STAFF DETAILS 👇
        if (req.user.role !== "admin") {
            return res.status(403).json({ error: "Access denied. Only administrators can edit staff accounts." });
        }
        // 👆 END SECURITY FIX 👆

        const { id } = req.params;
        const { username, email, role } = req.body;

        const result = await pool.query(
            `
            UPDATE users
            SET username = $1, email = $2, role = $3
            WHERE user_id = $4
            RETURNING user_id, username, email, role;
            `,
            [username, email, role, id]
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

// Reset a user's password securely (ADMIN ONLY)
router.patch("/:id/password", async (req, res) => {
    try {
        // 👇 SECURITY FIX: ONLY ADMINS CAN RESET PASSWORDS 👇
        if (req.user.role !== "admin") {
            return res.status(403).json({ error: "Access denied. Only administrators can reset passwords." });
        }
        // 👆 END SECURITY FIX 👆

        const { id } = req.params;
        const { newPassword } = req.body;

        if (!newPassword) {
            return res.status(400).json({ message: "Please provide a new password." });
        }

        const saltRounds = 10;
        const hashedPassword = await bcrypt.hash(newPassword, saltRounds);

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

// SOFT DELETE a user (ADMIN ONLY)
router.delete("/:id", async (req, res) => {
    try {
        // 👇 SECURITY FIX: ONLY ADMINS CAN DEACTIVATE USERS 👇
        if (req.user.role !== "admin") {
            return res.status(403).json({ error: "Access denied. Only administrators can deactivate accounts." });
        }
        // 👆 END SECURITY FIX 👆

        const { id } = req.params;
        
        const userResult = await pool.query("SELECT email FROM users WHERE user_id = $1", [id]);
        const userEmail = userResult.rows[0]?.email;

        await pool.query(
            `UPDATE users 
             SET is_active = FALSE, 
                 username = username || '_archived_' || user_id, 
                 email = email || '_archived_' || user_id 
             WHERE user_id = $1`, 
            [id]
        );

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
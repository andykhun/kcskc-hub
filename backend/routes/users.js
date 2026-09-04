const express = require("express");
const router = express.Router();
const pool = require("../db");
const bcrypt = require("bcrypt"); // Required for hashing!

// ==========================================
// 🗑️ SETTINGS ROUTES (TRASH & RESTORE) - MUST BE AT TOP
// ==========================================

// GET all soft-deleted users
router.get("/trash", async (req, res) => {
    try {
        const result = await pool.query(
            "SELECT user_id, username, email, role FROM users WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC"
        );
        res.json(result.rows);
    } catch (error) {
        console.error("Error loading trash:", error);
        res.status(500).send("Database error");
    }
});

// RESTORE a soft-deleted user (ADMIN ONLY)
router.put("/restore/:id", async (req, res) => {
    try {
        if (req.user.role !== "admin") {
            return res.status(403).json({ error: "Access denied. Only administrators can restore accounts." });
        }
        const { id } = req.params;
        const result = await pool.query(
            "UPDATE users SET deleted_at = NULL, is_active = TRUE WHERE user_id = $1 RETURNING *",
            [id]
        );
        res.json({ message: "User restored successfully", user: result.rows[0] });
    } catch (error) {
        console.error("Error restoring user:", error);
        res.status(500).send("Database error");
    }
});

// HARD DELETE a user (ADMIN ONLY)
router.delete("/trash/:id", async (req, res) => {
    try {
        if (req.user.role !== "admin") {
            return res.status(403).json({ error: "Access denied. Only administrators can permanently delete accounts." });
        }
        const { id } = req.params;
        await pool.query("DELETE FROM users WHERE user_id = $1", [id]);
        res.json({ message: "User permanently deleted." });
    } catch (error) {
        console.error("Error permanently deleting user:", error);
        res.status(500).send("Database error");
    }
});

// ==========================================
// STANDARD ROUTES
// ==========================================

// GET all ACTIVE users (Accessible to any logged-in staff member)
router.get("/", async (req, res) => {
    try {
        const allUsers = await pool.query(
            "SELECT user_id, username, email, role FROM users WHERE is_active = TRUE AND deleted_at IS NULL ORDER BY username ASC"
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
            "SELECT user_id, username, email, role, is_active FROM users WHERE user_id = $1 AND deleted_at IS NULL;",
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
        if (req.user.role !== "admin") {
            return res.status(403).json({ error: "Access denied. Only administrators can create staff accounts." });
        }

        const { username, email, password, role } = req.body;

        const salt = await bcrypt.genSalt(10);
        const password_hash = await bcrypt.hash(password, salt);

        const newUser = await pool.query(
            "INSERT INTO users (username, email, password_hash, role, is_active) VALUES ($1, $2, $3, $4, TRUE) RETURNING user_id, username, email, role",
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
        if (req.user.role !== "admin") {
            return res.status(403).json({ error: "Access denied. Only administrators can edit staff accounts." });
        }

        const { id } = req.params;
        const { username, email, role } = req.body;

        const result = await pool.query(
            `
            UPDATE users
            SET username = $1, email = $2, role = $3
            WHERE user_id = $4 AND deleted_at IS NULL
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
        if (req.user.role !== "admin") {
            return res.status(403).json({ error: "Access denied. Only administrators can reset passwords." });
        }

        const { id } = req.params;
        const { newPassword } = req.body;

        if (!newPassword) {
            return res.status(400).json({ message: "Please provide a new password." });
        }

        const saltRounds = 10;
        const hashedPassword = await bcrypt.hash(newPassword, saltRounds);

        const result = await pool.query(
            "UPDATE users SET password_hash = $1 WHERE user_id = $2 AND deleted_at IS NULL RETURNING user_id, username",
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
        if (req.user.role !== "admin") {
            return res.status(403).json({ error: "Access denied. Only administrators can deactivate accounts." });
        }

        const { id } = req.params;
        
        const result = await pool.query(
            `UPDATE users 
             SET is_active = FALSE, deleted_at = NOW()
             WHERE user_id = $1 RETURNING *`, 
            [id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ message: "User not found." });
        }
        
        res.json({ message: "User successfully deactivated and moved to trash." });
    } catch (err) {
        console.error("Error archiving user:", err.message);
        res.status(500).json({ error: "Server error" });
    }
});

module.exports = router;
const express = require("express");
const router = express.Router();
const pool = require("../db");
const bcrypt = require("bcrypt");

// Get your own profile
router.get("/me", async (req, res) => {
  try {
    const userId = req.user.userId;
    const result = await pool.query(
      "SELECT user_id, username, email, role, is_2fa_enabled FROM users WHERE user_id = $1 AND deleted_at IS NULL",
      [userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Account not found." });
    }

    res.json(result.rows[0]);
  } catch (err) {
    console.error("Error fetching own account:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// Update your own username/email
router.put("/me", async (req, res) => {
  try {
    const userId = req.user.userId;
    const { username, email } = req.body;

    if (!username || !email) {
      return res.status(400).json({ error: "Name and email are required." });
    }

    const result = await pool.query(
      `UPDATE users SET username = $1, email = $2 WHERE user_id = $3 AND deleted_at IS NULL
       RETURNING user_id, username, email, role, is_2fa_enabled;`,
      [username, email, userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Account not found." });
    }

    res.json(result.rows[0]);
  } catch (err) {
    if (err.code === "23505") {
      return res.status(409).json({ error: "That email is already in use." });
    }
    console.error("Error updating own account:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// Change your own password (requires current password)
router.patch("/me/password", async (req, res) => {
  try {
    const userId = req.user.userId;
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: "Current and new password are required." });
    }

    const result = await pool.query(
      "SELECT password_hash FROM users WHERE user_id = $1 AND deleted_at IS NULL",
      [userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Account not found." });
    }

    const validPassword = await bcrypt.compare(currentPassword, result.rows[0].password_hash);
    if (!validPassword) {
      return res.status(401).json({ error: "Current password is incorrect." });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await pool.query(
      "UPDATE users SET password_hash = $1 WHERE user_id = $2",
      [hashedPassword, userId]
    );

    res.json({ message: "Password updated successfully." });
  } catch (err) {
    console.error("Error changing own password:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// Disable your own 2FA
router.delete("/me/2fa", async (req, res) => {
  try {
    const userId = req.user.userId;
    await pool.query(
      "UPDATE users SET is_2fa_enabled = FALSE, two_factor_secret = NULL WHERE user_id = $1",
      [userId]
    );
    res.json({ message: "2FA disabled." });
  } catch (err) {
    console.error("Error disabling 2FA:", err);
    res.status(500).json({ error: "Server error" });
  }
});

module.exports = router;
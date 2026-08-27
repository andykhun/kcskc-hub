const express = require("express");
const router = express.Router();
const pool = require("../db");
const speakeasy = require("speakeasy");
const qrcode = require("qrcode");

// 1. Generate a secret and QR code for setup
router.post("/generate", async (req, res) => {
  try {
    // req.user comes from your authentication middleware
    const userId = req.user.userId; 

    // Generate a secret key
    const secret = speakeasy.generateSecret({ name: "Staff Archive Portal" });

    // Save the secret temporarily (or permanently, but keep is_2fa_enabled = false until verified)
    await pool.query(
      "UPDATE users SET two_factor_secret = $1 WHERE user_id = $2",
      [secret.base32, userId]
    );

    // Generate a QR code data URL for the authenticator app
    qrcode.toDataURL(secret.otpauth_url, (err, data_url) => {
      if (err) return res.status(500).json({ error: "Error generating QR code" });
      res.json({ qrCodeUrl: data_url, secret: secret.base32 });
    });
  } catch (err) {
    console.error(err);
    res.status(500).send("Server error");
  }
});

// 2. Verify the first code to lock 2FA in
router.post("/verify-setup", async (req, res) => {
  try {
    const { token } = req.body; // The 6-digit code from user's app
    const userId = req.user.userId;

    const result = await pool.query("SELECT two_factor_secret FROM users WHERE user_id = $1", [userId]);
    const secret = result.rows[0]?.two_factor_secret;

    if (!secret) return res.status(400).json({ error: "2FA not initialized." });

    // Verify the token against the secret
    const verified = speakeasy.totp.verify({
      secret: secret,
      encoding: "base32",
      token: token,
      window: 1 // Allow 30 seconds clock drift
    });

    if (!verified) {
      return res.status(400).json({ error: "Invalid verification code." });
    }

    // Enable 2FA permanently for this user
    await pool.query("UPDATE users SET is_2fa_enabled = TRUE WHERE user_id = $1", [userId]);

    res.json({ message: "2FA successfully enabled!" });
  } catch (err) {
    console.error(err);
    res.status(500).send("Server error");
  }
});

// ADMIN ROUTE: Generate a 2FA QR code for ANY specific user
router.post("/generate/:userId", async (req, res) => {
  try {
    // Only admins should be able to do this for other users
    if (req.user.role !== "admin") {
      return res.status(403).json({ error: "Access denied. Administrator privileges required." });
    }

    const targetUserId = req.params.userId;

    const secret = speakeasy.generateSecret({ name: "Staff Archive Portal" });

    // Save secret and temporarily set is_2fa_enabled to false until they verify
    await pool.query(
      "UPDATE users SET two_factor_secret = $1, is_2fa_enabled = FALSE WHERE user_id = $2",
      [secret.base32, targetUserId]
    );

    qrcode.toDataURL(secret.otpauth_url, (err, data_url) => {
      if (err) return res.status(500).json({ error: "Error generating QR code" });
      res.json({ qrCodeUrl: data_url, secret: secret.base32 });
    });
  } catch (err) {
    console.error(err);
    res.status(500).send("Server error");
  }
});

// ADMIN ROUTE: Verify the first code and lock in 2FA for a specific user
router.post("/verify-setup/:userId", async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ error: "Access denied. Administrator privileges required." });
    }

    const targetUserId = req.params.userId;
    const { token } = req.body; // The 6-digit code

    const result = await pool.query("SELECT two_factor_secret FROM users WHERE user_id = $1", [targetUserId]);
    const secret = result.rows[0]?.two_factor_secret;

    if (!secret) return res.status(400).json({ error: "2FA setup not initiated." });

    const verified = speakeasy.totp.verify({
      secret: secret,
      encoding: "base32",
      token: token,
      window: 1 
    });

    if (!verified) {
      return res.status(400).json({ error: "Invalid verification code." });
    }

    // Flip the flag to TRUE now that we proved they scanned it!
    await pool.query("UPDATE users SET is_2fa_enabled = TRUE WHERE user_id = $1", [targetUserId]);

    res.json({ message: "2FA successfully locked in and enabled!" });
  } catch (err) {
    console.error(err);
    res.status(500).send("Server error");
  }
});

module.exports = router;
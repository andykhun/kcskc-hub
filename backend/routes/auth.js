const express = require("express");
const router = express.Router();
const pool = require("../db");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const speakeasy = require("speakeasy"); 

const JWT_SECRET = process.env.JWT_SECRET;
const isProduction = process.env.NODE_ENV === "production";

router.post("/login", async (req, res) => {
  const { email, password } = req.body;
  const normalizedEmail = (email || "").trim().toLowerCase();
  console.log("Attempting login for email:", normalizedEmail);

  try {
    const timeoutPromise = new Promise((_, reject) => 
      setTimeout(() => reject(new Error("Database query timeout")), 4000)
    );
    
    const queryPromise = pool.query("SELECT * FROM users WHERE LOWER(email) = $1", [normalizedEmail]);
    const userResult = await Promise.race([queryPromise, timeoutPromise]);

    if (userResult.rows.length === 0) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    const user = userResult.rows[0];
    const validPassword = await bcrypt.compare(password, user.password_hash);

    if (!validPassword) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    if (user.is_2fa_enabled) {
      return res.json({ 
        require2FA: true, 
        userId: user.user_id,
        message: "Please enter your 2FA code." 
      });
    }

    const token = jwt.sign(
      { userId: user.user_id, username: user.username, email: user.email, role: user.role }, 
      JWT_SECRET, 
      { expiresIn: "8h" } 
    );

    res.cookie("token", token, {
        httpOnly: true,
        secure: isProduction,
        sameSite: "lax",
        domain: isProduction ? ".kcskc.org" : undefined,
        maxAge: 8 * 60 * 60 * 1000 
    });

    res.json({ 
      message: "Logged in successfully", 
      username: user.username, 
      role: user.role 
    });
  } catch (err) {
    console.error("Login route error:", err);
    res.status(500).json({ error: "Server error during login" });
  }
});

router.post("/verify-login-2fa", async (req, res) => {
  try {
    const { userId, token } = req.body;

    if (!userId || !token) {
      return res.status(400).json({ error: "User ID and 2FA token are required." });
    }

    const userResult = await pool.query("SELECT * FROM users WHERE user_id = $1", [userId]);
    if (userResult.rows.length === 0) {
      return res.status(404).json({ error: "User not found." });
    }

    const user = userResult.rows[0];

    // Verify the 6-digit token using speakeasy
    const verified = speakeasy.totp.verify({
      secret: user.two_factor_secret,
      encoding: "base32",
      token: token,
      window: 1 // Allow 30 seconds clock drift
    });

    if (!verified) {
      return res.status(401).json({ error: "Invalid 2FA code." });
    }

    const jwtToken = jwt.sign(
      { userId: user.user_id, username: user.username, email: user.email, role: user.role }, 
      JWT_SECRET, 
      { expiresIn: '8h' }
    );
    
    res.cookie("token", jwtToken, {
        httpOnly: true,
        secure: isProduction,
        sameSite: "lax",
        domain: isProduction ? ".kcskc.org" : undefined,
        maxAge: 8 * 60 * 60 * 1000 
    });

    res.json({ 
      message: "Logged in successfully", 
      username: user.username, 
      role: user.role 
    });

  } catch (err) {
    console.error("2FA verification error:", err);
    res.status(500).json({ error: "Server error during 2FA verification" });
  }
});

router.post("/logout", (req, res) => {
  res.clearCookie("token", {
    httpOnly: true,
    secure: isProduction,
    sameSite: "lax",
    domain: isProduction ? ".kcskc.org" : undefined
    });
  res.json({ message: "Logged out successfully" });
});

module.exports = router;
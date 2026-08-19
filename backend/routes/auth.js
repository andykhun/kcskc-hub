const express = require("express");
const router = express.Router();
const pool = require("../db");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");

const JWT_SECRET = "your_super_secret_key"; // Move to .env later!

router.post("/login", async (req, res) => {
  const { email, password } = req.body;
  console.log("Attempting login for email:", email);

  let client;
  try {
    // Checkout a client from the pool with a 4-second timeout so it never hangs infinitely
    const timeoutPromise = new Promise((_, reject) => 
      setTimeout(() => reject(new Error("Database query timeout")), 4000)
    );
    
    const queryPromise = pool.query("SELECT * FROM users WHERE email = $1", [email]);
    
    const userResult = await Promise.race([queryPromise, timeoutPromise]);
    console.log("Users found in DB:", userResult.rows.length);

    if (userResult.rows.length === 0) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    const user = userResult.rows[0];

    const validPassword = await bcrypt.compare(password, user.password_hash);
    console.log("Password valid:", validPassword);

    if (!validPassword) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    const token = jwt.sign(
      { userId: user.user_id, username: user.username, email: user.email }, 
      JWT_SECRET, 
      { expiresIn: "8h" }
    );

    res.cookie("token", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      maxAge: 8 * 60 * 60 * 1000,
    });

    res.json({ message: "Logged in successfully", username: user.username, role: user.role });
  } catch (err) {
    console.error("Login route error:", err);
    res.status(500).json({ error: "Server error during login" });
  }
});

router.post("/logout", (req, res) => {
  res.clearCookie("token");
  res.json({ message: "Logged out successfully" });
});

module.exports = router;
const jwt = require("jsonwebtoken");
require("dotenv").config();

const JWT_SECRET = process.env.JWT_SECRET || "your_super_secret_key";

function authenticateToken(req, res, next) {
  // 1. Grab the token from the Authorization header (instead of cookies)
  const authHeader = req.headers['authorization'];
  
  // The header looks like "Bearer eyJhbGci...", so we split it by the space and take the second part
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: "Access denied. No token provided." });
  }

  try {
    // 2. Verify the token is real and hasn't expired
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded; // Attach the user info to the request
    next(); // Pass control to the actual route handler
  } catch (err) {
    return res.status(403).json({ error: "Invalid or expired token." });
  }
}

module.exports = authenticateToken;
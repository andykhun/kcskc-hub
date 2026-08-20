const jwt = require("jsonwebtoken");
require("dotenv").config();

const JWT_SECRET = process.env.JWT_SECRET || "your_super_secret_key";

function authenticateToken(req, res, next) {
  // Grab the token from the Authorization header (NOT cookies!)
  const authHeader = req.headers['authorization'];
  
  // The header comes in as "Bearer <token>", so we split it to just get the token
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: "Access denied. No token provided." });
  }

  try {
    // Verify the token is real and hasn't expired
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded; // Attach the user info to the request
    next(); // Pass control to the actual route handler
  } catch (err) {
    return res.status(403).json({ error: "Invalid or expired token." });
  }
}

module.exports = authenticateToken;
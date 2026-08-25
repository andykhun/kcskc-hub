const jwt = require("jsonwebtoken");
require("dotenv").config();

// Keep your secret secure in production!
const JWT_SECRET = process.env.JWT_SECRET || "your_super_secret_key";

function authenticateToken(req, res, next) {
  // 👇 INSTEAD OF THE HEADER, GRAB IT DIRECTLY FROM THE COOKIE 👇
  const token = req.cookies?.token; 
  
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
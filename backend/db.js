const { Pool } = require("pg");

const pool = new Pool({
  user: "postgres",         // Your Mac username
  host: "localhost",
  database: "staff_archive", // Make sure this matches your exact database name
  password: "09/01/2005",              // Explicitly set to an empty string if you don't use a password locally
  port: 5432,
});

pool.connect((err, client, release) => {
  if (err) {
    return console.error("❌ Database connection error:", err.stack);
  }
  console.log("✅ Successfully connected to PostgreSQL database!");
  release();
});

module.exports = pool;
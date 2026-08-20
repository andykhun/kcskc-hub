const { Pool } = require("pg");
require("dotenv").config(); // This tells the file to look inside your .env file

const pool = new Pool({
  connectionString: process.env.DATABASE_URL, // Grabs the Neon link you just added
  ssl: {
    rejectUnauthorized: false // This is strictly required for cloud databases!
  }
});

pool.connect((err, client, release) => {
  if (err) {
    return console.error("❌ Database connection error:", err.stack);
  }
  console.log("✅ Successfully connected to Neon PostgreSQL database!");
  release();
});

module.exports = pool;
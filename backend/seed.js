const pool = require("./db");
const bcrypt = require("bcrypt");

async function createFirstUser() {
  const plainPassword = "yourSecurePassword123";
  const saltRounds = 10;
  const hashedPassword = await bcrypt.hash(plainPassword, saltRounds);

  try {
    // First, let's check what columns your users table actually has
    const tableCheck = await pool.query(`
      SELECT column_name 
      FROM information_schema.columns 
      WHERE table_name = 'users';
    `);
    console.log("📋 Columns in your 'users' table:", tableCheck.rows.map(r => r.column_name));

    // Try inserting the user
    await pool.query(
      `INSERT INTO users (username, email, password_hash) 
       VALUES ($1, $2, $3) 
       ON CONFLICT DO NOTHING`,
      ["admin", "admin@archive.com", hashedPassword]
    );
    console.log("✅ Admin user seed script executed successfully!");

  } catch (err) {
    console.error("❌ Detailed seed error:", err);
  } finally {
    pool.end();
  }
}

createFirstUser();
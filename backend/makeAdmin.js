const bcrypt = require("bcrypt");
const pool = require("./db");

async function resetAdmin() {
    const hash = await bcrypt.hash("admin123", 10);
    await pool.query(
        "UPDATE users SET password_hash = $1 WHERE email = 'admin@test.com'", 
        [hash]
    );
    console.log("✅ Password successfully forced to: admin123");
    process.exit();
}

resetAdmin();
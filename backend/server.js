const express = require("express");
const pool = require("./db");
const cookieParser = require("cookie-parser");
const cors = require("cors");
const path = require("path");

// 1. IMPORT YOUR NEW MIDDLEWARE HERE
const authenticateToken = require("./middleware/auth");

const authRoutes = require("./routes/auth");
const peopleRoutes = require("./routes/people");
const eventRoutes = require("./routes/events");
const attendanceRoutes = require("./routes/attendance");
const permissionRoutes = require("./routes/permissionSlips");
const usersRoutes = require("./routes/users");
const activityRoutes = require("./routes/activityRoutes");
const documentsRoutes = require("./routes/documents");
const uploadRoute = require("./routes/upload");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors({
    origin: [
        "http://localhost:5173", 
         "http://192.168.68.69:5173",
         "https://staff-archive-frontend2.vercel.app",
         "https://staff-archive-frontend2-mw5mra259-andy-60bb.vercel.app"
            ], 
    credentials: true
}));

app.use(express.json());
app.use(cookieParser());

// ---------------------------------------------------------
// PUBLIC ROUTES (No token required)
// ---------------------------------------------------------
// We want people to be able to log in without already being logged in!
app.use("/auth", authRoutes); 

// Static files (like uploaded images/documents) are usually kept public so your frontend can display them easily
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

app.use("/upload", uploadRoute);


// ---------------------------------------------------------
// PROTECTED ROUTES (Token REQUIRED)
// ---------------------------------------------------------
// By dropping 'authenticateToken' in the middle, Express will run 
// the bouncer check BEFORE it ever reaches your route logic.

app.use("/people", authenticateToken, peopleRoutes);
app.use("/events", authenticateToken, eventRoutes);
app.use("/attendance", authenticateToken, attendanceRoutes);
app.use("/permissionSlips", authenticateToken, permissionRoutes);
app.use("/users", authenticateToken, usersRoutes);
app.use("/activity", authenticateToken, activityRoutes);
app.use("/documents", authenticateToken, documentsRoutes);
app.use("/reports", require("./routes/reports"));

app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on port ${PORT}`);
});
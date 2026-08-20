const express = require("express");
const pool = require("./db");
const cookieParser = require("cookie-parser");
const cors = require("cors");
const path = require("path");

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

// NEW DYNAMIC CORS CONFIGURATION
const allowedOrigins = [
    "http://localhost:5173", 
    "http://192.168.68.69:5173",
    "https://staff-archive-frontend2.vercel.app"
];

app.use(cors({
    origin: function (origin, callback) {
        if (!origin) return callback(null, true);
        
        if (allowedOrigins.indexOf(origin) !== -1 || origin.endsWith(".vercel.app")) {
            callback(null, true);
        } else {
            callback(new Error("Not allowed by CORS"));
        }
    },
    credentials: true
}));

app.use(express.json());
app.use(cookieParser());

// ---------------------------------------------------------
// PUBLIC ROUTES
// ---------------------------------------------------------
app.use("/auth", authRoutes); 
app.use("/uploads", express.static(path.join(__dirname, "uploads")));
app.use("/upload", uploadRoute);

// ---------------------------------------------------------
// PROTECTED ROUTES
// ---------------------------------------------------------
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
const express = require("express");
const pool = require("./db");
const cookieParser = require("cookie-parser");
const cors = require("cors");
const path = require("path");
// 👇 1. IMPORT SECURITY PACKAGES 👇
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");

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

// 👇 2. APPLY HELMET FIRST 👇
// This secures your HTTP headers immediately before anything else happens
app.use(helmet());

// YOUR EXISTING CORS CONFIGURATION
const allowedOrigins = [
    "http://localhost:5173", 
    "http://192.168.68.69:5173",
    "https://staff-archive-frontend2.vercel.app"
];

app.use(cors({
    origin: function (origin, callback) {
        if (!origin) return callback(null, true);
        
        // SECURITY NOTE: origin.endsWith(".vercel.app") allows ANY Vercel app to connect.
        // If you want strict security, remove that condition and only rely on your allowedOrigins array!
        if (allowedOrigins.indexOf(origin) !== -1) {
            callback(null, true);
        } else {
            callback(new Error("Not allowed by CORS"));
        }
    },
    credentials: true
}));

app.use(express.json());
app.use(cookieParser());

// 👇 3. APPLY RATE LIMITING 👇
// Limits each IP address to 300 requests per 15 minutes. 
const globalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 300, // Max requests per IP
    message: { error: "Too many requests from this IP, please try again after 15 minutes." }
});
app.use(globalLimiter); 

// ---------------------------------------------------------
// PUBLIC ROUTES
// ---------------------------------------------------------
app.use("/auth", authRoutes); 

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
app.use("/reports", authenticateToken, require("./routes/reports"));
app.use("/upload", authenticateToken, uploadRoute);
app.use("/uploads", authenticateToken, express.static(path.join(__dirname, "uploads")));

app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on port ${PORT}`);
});
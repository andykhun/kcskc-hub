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
const twoFactorRoutes = require("./routes/2fa"); 

const app = express();
const PORT = process.env.PORT || 3000;


app.use(helmet());

// EXISTING CORS CONFIGURATION
const allowedOrigins = [
    "http://localhost:5173", 
    "http://192.168.68.69:5173",
    "https://staff-archive-frontend2.vercel.app"
];

app.use(cors({
    origin: function (origin, callback) {
        if (!origin) return callback(null, true);
        
        if (allowedOrigins.indexOf(origin) !== -1) {
            callback(null, true);
        } else {
            callback(new Error("Not allowed by CORS"));
        }
    },
    credentials: true
}));

// Raised from Express's 100kb default so large bulk-import payloads
// (e.g. ~2000 people or activities as JSON) don't get rejected before
// they even reach the route handlers.
app.use(express.json({ limit: "20mb" }));
app.use(cookieParser());

// 👇 3. APPLY RATE LIMITING 👇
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
// PROTECTED ROUTES (Updated to accept both /route and /api/route)
// ---------------------------------------------------------
app.use(["/people", "/api/people"], authenticateToken, peopleRoutes);
app.use(["/events", "/api/events"], authenticateToken, eventRoutes);
app.use(["/attendance", "/api/attendance"], authenticateToken, attendanceRoutes);
app.use(["/permissionSlips", "/api/permissionSlips"], authenticateToken, permissionRoutes);
app.use(["/users", "/api/users"], authenticateToken, usersRoutes);
app.use(["/activity", "/api/activity"], authenticateToken, activityRoutes);
app.use(["/documents", "/api/documents"], authenticateToken, documentsRoutes);
app.use(["/reports", "/api/reports"], authenticateToken, require("./routes/reports"));
app.use(["/upload", "/api/upload"], authenticateToken, uploadRoute);
app.use(["/2fa", "/api/2fa"], authenticateToken, twoFactorRoutes);
app.use(["/uploads", "/api/uploads"], authenticateToken, express.static(path.join(__dirname, "uploads")));

app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on port ${PORT}`);
});
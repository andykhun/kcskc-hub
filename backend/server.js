const express = require("express");
const pool = require("./db");
const cookieParser = require("cookie-parser");
const cors = require("cors");
const path = require("path");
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
const twoFactorRoutes = require("./routes/2fa"); 
const accountRoutes = require("./routes/account");

const app = express();
app.set("trust proxy", 1);
const PORT = process.env.PORT || 3000;


app.use(helmet());

const allowedOrigins = [
    "http://localhost:5173", 
    "http://192.168.68.69:5173",
    "https://staff-archive-frontend2.vercel.app",
    "https://staff.kcskc.org"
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

app.use(express.json({ limit: "20mb" }));
app.use(cookieParser());

const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 10, // Max 10 login attempts per IP
    message: { error: "Too many login attempts, please try again later." }
});

// Apply the strict limiter just to auth routes
app.use("/auth", authLimiter, authRoutes);

// Public Routes
app.use("/auth", authRoutes); 

// Protected Routes
app.use(["/people", "/api/people"], authenticateToken, peopleRoutes);
app.use(["/events", "/api/events"], authenticateToken, eventRoutes);
app.use(["/attendance", "/api/attendance"], authenticateToken, attendanceRoutes);
app.use(["/permissionSlips", "/api/permissionSlips"], authenticateToken, permissionRoutes);
app.use(["/users", "/api/users"], authenticateToken, usersRoutes);
app.use(["/activity", "/api/activity"], authenticateToken, activityRoutes);
app.use(["/reports", "/api/reports"], authenticateToken, require("./routes/reports"));
app.use(["/2fa", "/api/2fa"], authenticateToken, twoFactorRoutes);
app.use(["/uploads", "/api/uploads"], authenticateToken, express.static(path.join(__dirname, "uploads")));
app.use(["/account", "/api/account"], authenticateToken, accountRoutes);

app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on port ${PORT}`);
});
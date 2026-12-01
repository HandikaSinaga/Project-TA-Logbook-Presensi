import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import dotenv from "dotenv";
import { testConnection } from "./database/db.js";
import router from "./routes/index.js";
import { startAutoCheckoutScheduler } from "./utils/autoCheckoutScheduler.js";
import HolidaySyncService from "./services/HolidaySyncService.js";
import NotificationService from "./services/NotificationService.js";
import DatabaseBackupService from "./services/DatabaseBackupService.js";
import { sanitizeBody } from "./middlewares/inputValidator.js";

dotenv.config();

const app = express();
const PORT = process.env.APP_PORT || 3001;
const isProduction = process.env.NODE_ENV === "production";

app.disable("x-powered-by");

// Basic security headers
app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
});

// CORS configuration
const corsOptions = {
    origin: (origin, callback) => {
        // Allow requests with no origin (like mobile apps, curl, Postman)
        if (!origin) return callback(null, true);

        // Allow localhost on any port ONLY in non-production environments
        if (!isProduction && origin.startsWith("http://localhost:")) {
            return callback(null, true);
        }

        // Check against allowed origins
        const allowedOrigins = [
            !isProduction && "http://localhost:5173",
            !isProduction && "http://localhost:3000",
            process.env.CLIENT_URL,
        ].filter(Boolean);

        if (allowedOrigins.includes(origin)) {
            callback(null, true);
        } else {
            callback(new Error("Not allowed by CORS"));
        }
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true,
};

app.use(cors(corsOptions));
app.use(cookieParser());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Global body sanitization against XSS
app.use(sanitizeBody);

// Centralized routes
app.use("/api", router);

// Public folder for uploads (allow cross-origin image reads for avatar crop editor)
app.use(
    "/uploads",
    (req, res, next) => {
        res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
        next();
    },
    express.static("public/uploads"),
);
app.use(express.static("public"));

// Health check
app.get("/health", (req, res) => {
    res.json({ status: "OK", message: "Attendance API is running" });
});

// Error handling (never expose internal error details in production)
app.use((err, req, res, next) => {
    console.error(err.stack);
    res.status(500).json({
        success: false,
        message: "Internal Server Error",
        ...(isProduction ? {} : { error: err.message }),
    });
});

app.listen(PORT, async () => {
    testConnection();
    await NotificationService.ensureTable();
    await startAutoCheckoutScheduler(); // Initialize auto checkout scheduler
    HolidaySyncService.startCron(); // Initialize auto holiday sync
    await DatabaseBackupService.startScheduler(); // Initialize auto DB backup scheduler
    console.log(`Server running on port ${PORT}`);
});

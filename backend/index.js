import "dotenv/config";
process.env.TZ = "Asia/Jakarta";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { testConnection } from "./database/db.js";
import router from "./routes/index.js";
import { startAutoCheckoutScheduler } from "./utils/autoCheckoutScheduler.js";
import HolidaySyncService from "./services/HolidaySyncService.js";
import NotificationService from "./services/NotificationService.js";
import DatabaseBackupService from "./services/DatabaseBackupService.js";
import { sanitizeBody } from "./middlewares/inputValidator.js";
import { apiRateLimiter } from "./middlewares/rateLimiter.js";

const app = express();
const PORT = process.env.APP_PORT || 3001;
const isProduction = process.env.NODE_ENV === "production";

// Seamless environment-aware logging:
// - Development: full console.log / console.debug output
// - Production: suppress noisy per-request console.log/debug (override with LOG_LEVEL=debug),
//   while keeping console.info (lifecycle), console.warn, and console.error active for PM2/ops
if (isProduction && process.env.LOG_LEVEL !== "debug") {
    console.log = () => {};
    console.debug = () => {};
}

app.disable("x-powered-by");

// Basic security headers
app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(self), geolocation=(self), microphone=()");
    if (isProduction) {
        res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
    next();
});

// Helper: normalize CLIENT_URL (supports comma-separated domains & strips trailing slashes)
const parseAllowedClientOrigins = () =>
    String(process.env.CLIENT_URL || "")
        .split(",")
        .map((u) => u.trim().replace(/\/+$/, ""))
        .filter(Boolean);

// CORS configuration
const corsOptions = {
    origin: (origin, callback) => {
        // Allow requests with no origin (like mobile apps, curl, Postman)
        if (!origin) return callback(null, true);

        const cleanOrigin = origin.replace(/\/+$/, "");

        // Allow localhost on any port ONLY in non-production environments
        if (!isProduction && cleanOrigin.startsWith("http://localhost:")) {
            return callback(null, true);
        }

        // Check against allowed origins
        const allowedOrigins = [
            !isProduction && "http://localhost:5173",
            !isProduction && "http://localhost:3000",
            ...parseAllowedClientOrigins(),
        ].filter(Boolean);

        if (allowedOrigins.includes(cleanOrigin)) {
            callback(null, true);
        } else {
            const err = new Error("Not allowed by CORS");
            err.statusCode = 403;
            callback(err);
        }
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true,
};

app.use(cors(corsOptions));
app.use(cookieParser());
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true, limit: "2mb" }));

// CSRF origin check for cookie-authenticated state-changing requests
app.use((req, res, next) => {
    const isStateChanging = !["GET", "HEAD", "OPTIONS"].includes(req.method);
    const usesCookieOnly = Boolean(req.cookies?.token) && !req.header("Authorization");
    if (isStateChanging && usesCookieOnly) {
        const origin = req.header("Origin");
        const allowed = [
            !isProduction && "http://localhost:5173",
            !isProduction && "http://localhost:3000",
            ...parseAllowedClientOrigins(),
        ].filter(Boolean);
        const cleanOrigin = origin ? origin.replace(/\/+$/, "") : "";
        const isAllowedLocal =
            !isProduction && cleanOrigin.startsWith("http://localhost:");
        if (cleanOrigin && !isAllowedLocal && !allowed.includes(cleanOrigin)) {
            return res.status(403).json({
                success: false,
                message: "Permintaan ditolak (CSRF origin mismatch)",
            });
        }
    }
    next();
});

// Prevent internal error details from leaking in 5xx JSON responses in production
app.use((req, res, next) => {
    if (isProduction) {
        const origJson = res.json.bind(res);
        res.json = (body) => {
            if (res.statusCode >= 500 && body && typeof body === "object") {
                const safeBody = { ...body };
                delete safeBody.error;
                delete safeBody.detail;
                delete safeBody.stack;
                return origJson(safeBody);
            }
            return origJson(body);
        };
    }
    next();
});

// Global body sanitization against XSS
app.use(sanitizeBody);

// Centralized routes with API rate limiting
app.use("/api", apiRateLimiter, router);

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
    const status = err.statusCode || 500;
    if (status >= 500) {
        console.error(err.stack);
    }
    res.status(status).json({
        success: false,
        message: status < 500 ? err.message : "Internal Server Error",
        ...(isProduction || status < 500 ? {} : { error: err.message }),
    });
});

app.listen(PORT, async () => {
    testConnection();
    await NotificationService.ensureTable();
    await startAutoCheckoutScheduler(); // Initialize auto checkout scheduler
    HolidaySyncService.startCron(); // Initialize auto holiday sync
    await DatabaseBackupService.startScheduler(); // Initialize auto DB backup scheduler
    console.info(
        `[Server] Running on port ${PORT} (${isProduction ? "production" : "development"}, TZ=${process.env.TZ})`,
    );
});

/**
 * Lightweight in-memory sliding-window rate limiter (zero external dependencies).
 * Tuned for Web Presensi workloads where many employees share one office Wi-Fi NAT IP.
 */
const getClientIp = (req) =>
    req.ip ||
    req.headers["x-forwarded-for"]?.split(",")[0]?.trim() ||
    req.socket?.remoteAddress ||
    "unknown";

const createRateLimiter = ({
    windowMs = 60 * 1000,
    max = 300,
    message = "Terlalu banyak permintaan. Silakan coba lagi beberapa saat.",
    keyPrefix = "api",
    keyGenerator = null,
} = {}) => {
    const store = new Map();

    // Periodic cleanup of expired entries; unref so it never keeps Node alive
    const timer = setInterval(() => {
        const now = Date.now();
        for (const [key, entry] of store.entries()) {
            if (entry.resetAt <= now) {
                store.delete(key);
            }
        }
    }, Math.max(windowMs, 60 * 1000));
    if (typeof timer.unref === "function") timer.unref();

    return (req, res, next) => {
        const bucket = keyGenerator ? keyGenerator(req) : getClientIp(req);
        const key = `${keyPrefix}:${bucket}`;
        const now = Date.now();

        let entry = store.get(key);
        if (!entry || entry.resetAt <= now) {
            entry = { count: 0, resetAt: now + windowMs };
            store.set(key, entry);
        }

        entry.count += 1;

        const remaining = Math.max(0, max - entry.count);
        res.setHeader("X-RateLimit-Limit", String(max));
        res.setHeader("X-RateLimit-Remaining", String(remaining));
        res.setHeader("X-RateLimit-Reset", String(Math.ceil(entry.resetAt / 1000)));

        if (entry.count > max) {
            const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
            res.setHeader("Retry-After", String(retryAfterSec));
            return res.status(429).json({
                success: false,
                message,
            });
        }

        next();
    };
};

// Auth limiter: keyed by IP + email so brute-force on 1 account is blocked (20/15m)
// without locking out other employees sharing the same office Wi-Fi NAT IP.
export const authRateLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 20,
    keyPrefix: "auth",
    keyGenerator: (req) => {
        const ip = getClientIp(req);
        const email =
            typeof req.body?.email === "string"
                ? req.body.email.trim().toLowerCase()
                : "";
        return email ? `${ip}:${email}` : `${ip}:anon`;
    },
    message: "Terlalu banyak percobaan autentikasi. Silakan coba lagi dalam 15 menit.",
});

// General API limiter: keyed per authenticated session (300/min per user)
// so 50-100 employees on the same office Wi-Fi at 08:00 AM never block each other.
export const apiRateLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 300,
    keyPrefix: "api",
    keyGenerator: (req) => {
        const auth = req.header("Authorization") || req.cookies?.token || "";
        if (auth && auth.length >= 16) {
            return `sess:${auth.slice(-16)}`;
        }
        return `ip:${getClientIp(req)}`;
    },
    message: "Terlalu banyak permintaan API. Silakan coba lagi dalam 1 menit.",
});

export default { authRateLimiter, apiRateLimiter };

// Utility functions untuk tanggal & waktu dalam timezone Asia/Jakarta (WIB/UTC+7)
// Standar tampilan seluruh web: dd-mm-yyyy

const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const NAIVE_DATETIME_RE =
    /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?$/;

/**
 * Parse date/timestamp string safely:
 * - YYYY-MM-DD -> local calendar date without UTC midnight shift
 * - Naive MySQL datetime (YYYY-MM-DD HH:mm:ss without Z/offset) -> explicitly Asia/Jakarta (+07:00)
 * - ISO string with Z or offset -> exact UTC instant (formatted to Asia/Jakarta on display)
 */
export const parseDateSafe = (value) => {
    if (!value) return null;
    if (value instanceof Date) {
        return Number.isNaN(value.getTime()) ? null : value;
    }
    const raw = String(value).trim();
    const match = DATE_ONLY_RE.exec(raw);
    if (match) {
        const [, y, m, d] = match;
        return new Date(Number(y), Number(m) - 1, Number(d));
    }
    const naiveMatch = NAIVE_DATETIME_RE.exec(raw);
    if (naiveMatch) {
        const [, y, m, d, hh, mm, ss = "00", ms] = naiveMatch;
        const frac = ms ? `.${ms.slice(0, 3).padEnd(3, "0")}` : "";
        const parsedNaive = new Date(`${y}-${m}-${d}T${hh}:${mm}:${ss}${frac}+07:00`);
        return Number.isNaN(parsedNaive.getTime()) ? null : parsedNaive;
    }
    const parsed = new Date(raw);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
};

// Mendapatkan YYYY-MM-DD dalam timezone Jakarta (untuk API & input[type="date"])
export const getJakartaDate = (date = new Date()) => {
    const jakartaTime = new Date(
        date.toLocaleString("en-US", { timeZone: "Asia/Jakarta" }),
    );
    const year = jakartaTime.getFullYear();
    const month = String(jakartaTime.getMonth() + 1).padStart(2, "0");
    const day = String(jakartaTime.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
};

// Get first day of current month in Jakarta timezone (YYYY-MM-01)
export const getJakartaFirstDayOfMonth = () => {
    const jakartaTime = new Date(
        new Date().toLocaleString("en-US", { timeZone: "Asia/Jakarta" }),
    );
    jakartaTime.setDate(1);
    const year = jakartaTime.getFullYear();
    const month = String(jakartaTime.getMonth() + 1).padStart(2, "0");
    return `${year}-${month}-01`;
};

// Get current date and time in Jakarta timezone
export const getJakartaDateTime = () => {
    return new Date().toLocaleString("en-US", { timeZone: "Asia/Jakarta" });
};

// Get current time in HH:mm:ss format (Jakarta timezone)
export const getJakartaTime = () => {
    const jakartaTime = new Date(
        new Date().toLocaleString("en-US", { timeZone: "Asia/Jakarta" }),
    );
    const hours = String(jakartaTime.getHours()).padStart(2, "0");
    const minutes = String(jakartaTime.getMinutes()).padStart(2, "0");
    const seconds = String(jakartaTime.getSeconds()).padStart(2, "0");
    return `${hours}:${minutes}:${seconds}`;
};

/**
 * Format tanggal menjadi standar dd-mm-yyyy (contoh: 29-11-2026).
 * Aman dari pergeseran timezone untuk string YYYY-MM-DD maupun ISO timestamp.
 */
export const formatDateDMY = (value) => {
    if (!value) return "-";
    const raw = String(value).trim();
    const dateOnlyMatch = DATE_ONLY_RE.exec(raw);
    if (dateOnlyMatch) {
        const [, y, m, d] = dateOnlyMatch;
        return `${d}-${m}-${y}`;
    }
    const d = parseDateSafe(value);
    if (!d) return "-";
    const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Jakarta",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
    }).formatToParts(d);
    const dd = parts.find((p) => p.type === "day")?.value || "00";
    const mm = parts.find((p) => p.type === "month")?.value || "00";
    const yyyy = parts.find((p) => p.type === "year")?.value || "0000";
    return `${dd}-${mm}-${yyyy}`;
};

/**
 * Mendapatkan nama hari dalam bahasa Indonesia (contoh: "Minggu" atau "Min").
 */
export const getWeekdayLabel = (value, short = false) => {
    const d = parseDateSafe(value);
    if (!d) return "";
    const isDateOnly = typeof value === "string" && DATE_ONLY_RE.test(value.trim());
    return d.toLocaleDateString("id-ID", {
        weekday: short ? "short" : "long",
        ...(isDateOnly ? {} : { timeZone: "Asia/Jakarta" }),
    });
};

/**
 * Format tanggal dengan nama hari: "Minggu, 29-11-2026" atau "Min, 29-11-2026".
 */
export const formatDateDMYWithDay = (value, short = false) => {
    const dmy = formatDateDMY(value);
    if (dmy === "-") return "-";
    const day = getWeekdayLabel(value, short);
    return day ? `${day}, ${dmy}` : dmy;
};

/**
 * Format rentang tanggal dd-mm-yyyy: "29-11-2026" (1 hari) atau "25-11-2026 s/d 29-11-2026".
 */
export const formatDateRangeDMY = (startValue, endValue) => {
    const start = formatDateDMY(startValue);
    const end = formatDateDMY(endValue);
    if (start !== "-" && end !== "-") {
        return start === end ? start : `${start} s/d ${end}`;
    }
    if (start !== "-") return `Mulai ${start}`;
    if (end !== "-") return `Sampai ${end}`;
    return "-";
};

/**
 * Format tanggal & waktu menjadi dd-mm-yyyy, HH:mm WIB (contoh: 29-11-2026, 08:15).
 */
export const formatDateTimeDMY = (value, includeSeconds = false) => {
    if (!value) return "-";
    const d = parseDateSafe(value);
    if (!d) return "-";
    const dmy = formatDateDMY(d);
    const time = d.toLocaleTimeString("id-ID", {
        timeZone: "Asia/Jakarta",
        hour: "2-digit",
        minute: "2-digit",
        ...(includeSeconds ? { second: "2-digit" } : {}),
        hour12: false,
    }).replace(/\./g, ":");
    return `${dmy}, ${time}`;
};

/**
 * Hitung nomor urut baris kontinu lintas halaman pagination.
 */
export const getRowNumber = (page = 1, limit = 20, index = 0) => {
    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.max(1, Number(limit) || 20);
    return (safePage - 1) * safeLimit + index + 1;
};

export default {
    parseDateSafe,
    getJakartaDate,
    getJakartaFirstDayOfMonth,
    getJakartaDateTime,
    getJakartaTime,
    formatDateDMY,
    getWeekdayLabel,
    formatDateDMYWithDay,
    formatDateRangeDMY,
    formatDateTimeDMY,
    getRowNumber,
};

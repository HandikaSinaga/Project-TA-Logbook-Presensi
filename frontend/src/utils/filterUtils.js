import { useState, useEffect } from "react";
import { getJakartaDate, formatDateRangeDMY } from "./dateUtils.js";

/**
 * Shared date presets & filter helpers across Admin, Supervisor, and User views.
 * All date calculations operate in Asia/Jakarta (WIB) to avoid UTC off-by-one bugs.
 */

export const DATE_PRESETS_ADMIN = [
    { id: "all", label: "Semua" },
    { id: "today", label: "Hari Ini" },
    { id: "thisWeek", label: "Minggu Ini" },
    { id: "thisMonth", label: "Bulan Ini" },
    { id: "lastMonth", label: "Bulan Lalu" },
    { id: "thisYear", label: "Tahun Ini" },
];

export const DATE_PRESETS_USER = [
    { id: "all", label: "Semua" },
    { id: "today", label: "Hari Ini" },
    { id: "7d", label: "7 Hari" },
    { id: "thisMonth", label: "Bulan Ini" },
    { id: "lastMonth", label: "Bulan Lalu" },
];

export const SUMBER_MAGANG_OPTIONS = [
    { value: "kampus", label: "Kampus" },
    { value: "pemerintah", label: "Pemerintah" },
    { value: "swasta", label: "Swasta" },
    { value: "internal", label: "Internal" },
    { value: "umum", label: "Umum" },
];

export const SUMBER_MAGANG_LABELS = Object.fromEntries(
    SUMBER_MAGANG_OPTIONS.map((o) => [o.value, o.label]),
);

export const parseYMDLocal = (dateStr) => {
    if (!dateStr) return null;
    const clean = String(dateStr).trim().slice(0, 10);
    const parts = clean.split("-").map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
    return new Date(parts[0], parts[1] - 1, parts[2]);
};

export const getDatePresetRange = (presetId, baseDateStr = null) => {
    const todayStr = baseDateStr || getJakartaDate();
    const today = parseYMDLocal(todayStr) || new Date();

    switch (presetId) {
        case "all":
            return { from: "", to: "" };
        case "today":
            return { from: todayStr, to: todayStr };
        case "yesterday": {
            const y = new Date(today);
            y.setDate(today.getDate() - 1);
            const str = getJakartaDate(y);
            return { from: str, to: str };
        }
        case "7d": {
            const start = new Date(today);
            start.setDate(today.getDate() - 6);
            return { from: getJakartaDate(start), to: todayStr };
        }
        case "thisWeek": {
            const dow = today.getDay();
            const diffToMonday = dow === 0 ? -6 : 1 - dow;
            const monday = new Date(today);
            monday.setDate(today.getDate() + diffToMonday);
            const sunday = new Date(monday);
            sunday.setDate(monday.getDate() + 6);
            return {
                from: getJakartaDate(monday),
                to: getJakartaDate(sunday),
            };
        }
        case "thisMonth":
        case "this_month": {
            const start = new Date(today.getFullYear(), today.getMonth(), 1);
            const end = new Date(today.getFullYear(), today.getMonth() + 1, 0);
            return {
                from: getJakartaDate(start),
                to: getJakartaDate(end),
            };
        }
        case "lastMonth":
        case "last_month": {
            const start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
            const end = new Date(today.getFullYear(), today.getMonth(), 0);
            return {
                from: getJakartaDate(start),
                to: getJakartaDate(end),
            };
        }
        case "thisYear": {
            const start = new Date(today.getFullYear(), 0, 1);
            const end = new Date(today.getFullYear(), 11, 31);
            return {
                from: getJakartaDate(start),
                to: getJakartaDate(end),
            };
        }
        default:
            return { from: "", to: "" };
    }
};

export const detectDatePreset = (
    from,
    to,
    presets = DATE_PRESETS_ADMIN,
    baseDateStr = null,
) => {
    const f = from ? String(from).slice(0, 10) : "";
    const t = to ? String(to).slice(0, 10) : "";

    if (!f && !t) {
        return presets.some((p) => p.id === "all") ? "all" : "custom";
    }

    const todayStr = baseDateStr || getJakartaDate();

    for (const p of presets) {
        if (p.id === "all") continue;
        const range = getDatePresetRange(p.id, todayStr);
        if (range.from === f && range.to === t) {
            return p.id;
        }
        if (
            (p.id === "thisMonth" || p.id === "this_month") &&
            range.from === f &&
            t === todayStr
        ) {
            return p.id;
        }
    }

    return "custom";
};

export const normalizeDateBounds = (
    changedBound,
    nextValue,
    currentFrom = "",
    currentTo = "",
) => {
    const val = nextValue || "";
    if (changedBound === "from") {
        const nextFrom = val;
        const nextTo =
            nextFrom && currentTo && nextFrom > currentTo ? nextFrom : currentTo;
        return { from: nextFrom, to: nextTo };
    }
    const nextTo = val;
    const nextFrom =
        nextTo && currentFrom && nextTo < currentFrom ? nextTo : currentFrom;
    return { from: nextFrom, to: nextTo };
};

/**
 * Human-readable dd-mm-yyyy date range label for active filter chips.
 */
export const formatShortDateRange = (from, to) => {
    if (!from && !to) return "";
    return formatDateRangeDMY(from, to);
};

export const useDebounce = (value, delay = 320) => {
    const [debounced, setDebounced] = useState(value);
    useEffect(() => {
        const timer = setTimeout(() => setDebounced(value), delay);
        return () => clearTimeout(timer);
    }, [value, delay]);
    return debounced;
};

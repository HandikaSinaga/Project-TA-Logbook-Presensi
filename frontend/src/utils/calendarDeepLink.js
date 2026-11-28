const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const isValidDateParam = (val) =>
    typeof val === "string" && DATE_RE.test(val.trim());

/**
 * Build a deep-link URL from Work Calendar to Attendance / Logbook / Leave / Holidays
 * so target pages immediately apply matching filters and optionally open a specific record.
 */
export const buildCalendarModuleLink = (role, module, options = {}) => {
    const baseMap = {
        attendance: `/${role}/attendance`,
        logbook:
            role === "supervisor" ? "/supervisor/logbooks" : `/${role}/logbook`,
        leave: role === "supervisor" ? "/supervisor/leaves" : `/${role}/leave`,
        holidays: `/admin/holidays`,
    };
    const base = baseMap[module] || `/${role}/${module}`;
    const sp = new URLSearchParams();

    if (options.date && isValidDateParam(String(options.date).slice(0, 10))) {
        sp.set("date", String(options.date).slice(0, 10));
    }
    if (
        options.date_from &&
        isValidDateParam(String(options.date_from).slice(0, 10))
    ) {
        sp.set("date_from", String(options.date_from).slice(0, 10));
    }
    if (
        options.date_to &&
        isValidDateParam(String(options.date_to).slice(0, 10))
    ) {
        sp.set("date_to", String(options.date_to).slice(0, 10));
    }
    if (options.status && options.status !== "all") {
        sp.set("status", String(options.status));
    }
    if (options.user_id) {
        sp.set("user_id", String(options.user_id));
    }
    if (options.division_id) {
        sp.set("division_id", String(options.division_id));
    }
    if (options.open) {
        sp.set("open", String(options.open));
    }
    if (
        options.apply_date &&
        isValidDateParam(String(options.apply_date).slice(0, 10))
    ) {
        sp.set("apply_date", String(options.apply_date).slice(0, 10));
    }
    if (
        options.add_date &&
        isValidDateParam(String(options.add_date).slice(0, 10))
    ) {
        sp.set("add_date", String(options.add_date).slice(0, 10));
    }
    if (options.action) {
        sp.set("action", String(options.action));
    }
    if (options.year) {
        sp.set("year", String(options.year));
    }
    if (options.from !== false) {
        sp.set("from", "calendar");
    }

    const qs = sp.toString();
    return qs ? `${base}?${qs}` : base;
};

/**
 * Parse filter & deep-link params from React Router's URLSearchParams.
 */
export const parseModuleDeepLink = (searchParams, allowedStatuses = []) => {
    const rawDate = searchParams.get("date");
    const rawFrom = searchParams.get("date_from") || searchParams.get("start_date");
    const rawTo = searchParams.get("date_to") || searchParams.get("end_date");

    const exactDate = isValidDateParam(rawDate) ? rawDate.trim() : "";
    const dateFrom = exactDate || (isValidDateParam(rawFrom) ? rawFrom.trim() : "");
    const dateTo = exactDate || (isValidDateParam(rawTo) ? rawTo.trim() : "");

    const rawStatus = searchParams.get("status");
    const status =
        rawStatus &&
        (allowedStatuses.length === 0 || allowedStatuses.includes(rawStatus))
            ? rawStatus
            : "";

    const rawUserIds =
        searchParams.get("user_ids") || searchParams.get("user_id") || "";
    const userIds = rawUserIds
        .split(",")
        .map((v) => parseInt(v.trim(), 10))
        .filter((n) => !Number.isNaN(n) && n > 0);

    const rawDivId = searchParams.get("division_id") || "";
    const divisionId = /^\d+$/.test(rawDivId.trim()) ? rawDivId.trim() : "";

    const rawOpen = searchParams.get("open");
    const openId =
        rawOpen && /^\d+$/.test(rawOpen.trim())
            ? parseInt(rawOpen.trim(), 10)
            : null;

    const rawApplyDate = searchParams.get("apply_date");
    const applyDate = isValidDateParam(rawApplyDate) ? rawApplyDate.trim() : "";

    const rawAddDate = searchParams.get("add_date");
    const addDate = isValidDateParam(rawAddDate) ? rawAddDate.trim() : "";

    const action = searchParams.get("action") || "";
    const fromCalendar = searchParams.get("from") === "calendar";

    return {
        exactDate,
        dateFrom,
        dateTo,
        hasDateFilter: Boolean(dateFrom || dateTo),
        status,
        userIds,
        divisionId,
        openId,
        applyDate,
        addDate,
        action,
        fromCalendar,
    };
};

/**
 * Shift a YYYY-MM-DD date string by delta days safely in local calendar space.
 */
export const shiftDateYMD = (dateStr, deltaDays) => {
    if (!isValidDateParam(dateStr)) return dateStr;
    const [y, m, d] = dateStr.split("-").map(Number);
    const dt = new Date(y, m - 1, d + deltaDays);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
};

export const getMonthBoundsYMD = (year, month) => {
    const lastDay = new Date(year, month, 0).getDate();
    const mm = String(month).padStart(2, "0");
    return {
        date_from: `${year}-${mm}-01`,
        date_to: `${year}-${mm}-${String(lastDay).padStart(2, "0")}`,
    };
};

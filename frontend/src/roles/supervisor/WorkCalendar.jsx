import { useState, useEffect, useCallback, useMemo } from "react";
import { Card, Row, Col, Alert, Spinner, Table, ProgressBar } from "react-bootstrap";
import { Link, useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import axiosInstance from "../../utils/axiosInstance";
import { getJakartaDate } from "../../utils/dateUtils";
import {
    buildCalendarModuleLink,
    getMonthBoundsYMD,
    isValidDateParam,
    shiftDateYMD,
} from "../../utils/calendarDeepLink";
import CalendarGrid from "../../components/calendar/CalendarGrid";
import CalendarDateInspector from "../../components/calendar/CalendarDateInspector";
import "../../assets/styles/WorkCalendar.css";

const TEAM_LEGEND = [
    { type: "present", label: "Hadir" },
    { type: "late", label: "Terlambat" },
    { type: "absent", label: "Alpha" },
    { type: "leave", label: "Izin" },
    { type: "holiday", label: "Libur Nasional" },
    { type: "holidayCustom", label: "Libur Kantor" },
];

const USER_LEGEND = [
    ...TEAM_LEGEND,
    { type: "logbook", label: "Logbook Terisi" },
];

const toYMD = (year, month, day) =>
    `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

const parseInitialPeriod = (searchParams) => {
    const todayStr = getJakartaDate();
    const [defY, defM] = todayStr.split("-").map(Number);
    const qDate = searchParams.get("date");
    const qUserId = searchParams.get("user_id") || "";
    if (isValidDateParam(qDate)) {
        const [dy, dm] = qDate.split("-").map(Number);
        return { year: dy, month: dm, date: qDate, userId: qUserId };
    }
    const qYear = parseInt(searchParams.get("year"), 10);
    const qMonth = parseInt(searchParams.get("month"), 10);
    const year = !Number.isNaN(qYear) && qYear >= 2020 && qYear <= 2035 ? qYear : defY;
    const month = !Number.isNaN(qMonth) && qMonth >= 1 && qMonth <= 12 ? qMonth : defM;
    return {
        year,
        month,
        date: year === defY && month === defM ? todayStr : null,
        userId: qUserId,
    };
};

const getLeaveShortLabel = (type, status) => {
    const base =
        type === "izin_sakit" || type === "sakit" || type === "sick"
            ? "Sakit"
            : "Izin";
    return status === "pending" ? `${base} (Pending)` : base;
};

const isMemberActiveOnDate = (member, dateStr) => {
    const joinRaw = member.division_assigned_at || member.created_at;
    if (!joinRaw) return true;
    return dateStr >= String(joinRaw).slice(0, 10);
};

const SupervisorWorkCalendar = () => {
    const [searchParams, setSearchParams] = useSearchParams();
    const todayStr = getJakartaDate();
    const [todayY, todayM] = todayStr.split("-").map(Number);

    const initial = useMemo(() => parseInitialPeriod(searchParams), []);
    const [year, setYear] = useState(initial.year);
    const [month, setMonth] = useState(initial.month);
    const [selectedUserId, setSelectedUserId] = useState(initial.userId);
    const [statusFilter, setStatusFilter] = useState("all");

    const [calendarData, setCalendarData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    const [selectedDate, setSelectedDate] = useState(() => initial.date);
    const [dateDetail, setDateDetail] = useState(null);
    const [loadingDetail, setLoadingDetail] = useState(false);

    const updateUrlState = useCallback(
        (nextYear, nextMonth, nextDate, nextUserId) => {
            const qp = { year: String(nextYear), month: String(nextMonth) };
            if (nextDate) qp.date = nextDate;
            if (nextUserId) qp.user_id = String(nextUserId);
            setSearchParams(qp, { replace: true });
        },
        [setSearchParams],
    );

    const syncPeriod = useCallback(
        (nextYear, nextMonth, autoSelectDate = undefined) => {
            const nextSelected =
                autoSelectDate !== undefined
                    ? autoSelectDate
                    : nextYear === todayY && nextMonth === todayM
                      ? todayStr
                      : null;
            setYear(nextYear);
            setMonth(nextMonth);
            setSelectedDate(nextSelected);
            if (!nextSelected) setDateDetail(null);
            updateUrlState(nextYear, nextMonth, nextSelected, selectedUserId);
        },
        [updateUrlState, selectedUserId, todayY, todayM, todayStr],
    );

    const handleSelectDate = useCallback(
        (dateStr) => {
            setSelectedDate(dateStr);
            updateUrlState(year, month, dateStr, selectedUserId);
        },
        [year, month, selectedUserId, updateUrlState],
    );

    const handleSelectUser = useCallback(
        (uid) => {
            setSelectedUserId(uid);
            setStatusFilter("all");
            updateUrlState(year, month, selectedDate, uid);
        },
        [year, month, selectedDate, updateUrlState],
    );

    const handleStepDate = useCallback(
        (delta) => {
            if (!selectedDate) return;
            const nextStr = shiftDateYMD(selectedDate, delta);
            const [ny, nm] = nextStr.split("-").map(Number);
            if (ny !== year || nm !== month) {
                syncPeriod(ny, nm, nextStr);
            } else {
                handleSelectDate(nextStr);
            }
        },
        [selectedDate, year, month, syncPeriod, handleSelectDate],
    );

    const fetchCalendar = useCallback(async () => {
        try {
            setLoading(true);
            setError(null);
            const params = { year, month };
            if (selectedUserId) params.user_id = selectedUserId;

            const res = await axiosInstance.get("/supervisor/calendar", {
                params,
            });
            if (res.data?.success) {
                setCalendarData(res.data.data);
            } else {
                setError(res.data?.message || "Gagal memuat kalender tim");
            }
        } catch (err) {
            const msg =
                err.response?.data?.message || "Gagal memuat kalender tim";
            setError(msg);
            toast.error(msg);
        } finally {
            setLoading(false);
        }
    }, [year, month, selectedUserId]);

    useEffect(() => {
        fetchCalendar();
    }, [fetchCalendar]);

    useEffect(() => {
        if (!selectedDate) {
            setDateDetail(null);
            return;
        }
        let cancelled = false;
        const loadDetail = async () => {
            try {
                setLoadingDetail(true);
                const params = {};
                if (selectedUserId) params.user_id = selectedUserId;

                const res = await axiosInstance.get(
                    `/supervisor/calendar/date/${selectedDate}`,
                    { params },
                );
                if (!cancelled && res.data?.success) {
                    setDateDetail(res.data.data);
                }
            } catch (err) {
                if (!cancelled) {
                    setDateDetail(null);
                    toast.error(
                        err.response?.data?.message ||
                            "Gagal memuat detail tanggal",
                    );
                }
            } finally {
                if (!cancelled) setLoadingDetail(false);
            }
        };
        loadDetail();
        return () => {
            cancelled = true;
        };
    }, [selectedDate, selectedUserId]);

    const handlePrevMonth = () => {
        const d = new Date(year, month - 2, 1);
        syncPeriod(d.getFullYear(), d.getMonth() + 1);
    };

    const handleNextMonth = () => {
        const d = new Date(year, month, 1);
        syncPeriod(d.getFullYear(), d.getMonth() + 1);
    };

    const handleToday = () => {
        syncPeriod(todayY, todayM, todayStr);
    };

    const workingDays = calendarData?.workingDays || [1, 2, 3, 4, 5];
    const teamMembers = calendarData?.teamMembers || [];
    const isSingleUser = Boolean(selectedUserId);

    const dayMap = useMemo(() => {
        if (!calendarData) return {};
        const map = {};
        const daysInMonth = new Date(year, month, 0).getDate();

        const holidayByDate = new Map();
        (calendarData.holidays || []).forEach((h) => {
            holidayByDate.set(String(h.date).slice(0, 10), h);
        });

        // SINGLE USER MODE
        if (isSingleUser) {
            const attByDate = new Map();
            (calendarData.attendances || []).forEach((a) => {
                attByDate.set(String(a.date).slice(0, 10), a);
            });
            const lbByDate = new Map();
            (calendarData.logbooks || []).forEach((l) => {
                if (l.status !== "not_filled") {
                    lbByDate.set(String(l.date).slice(0, 10), l);
                }
            });
            const leaveByDate = new Map();
            (calendarData.leaves || []).forEach((lv) => {
                if (lv.status !== "approved" && lv.status !== "pending") return;
                const [sy, sm, sd] = String(lv.start_date)
                    .slice(0, 10)
                    .split("-")
                    .map(Number);
                const [ey, em, ed] = String(lv.end_date)
                    .slice(0, 10)
                    .split("-")
                    .map(Number);
                const cur = new Date(sy, sm - 1, sd);
                const end = new Date(ey, em - 1, ed);
                while (cur <= end) {
                    const key = toYMD(
                        cur.getFullYear(),
                        cur.getMonth() + 1,
                        cur.getDate(),
                    );
                    if (!leaveByDate.has(key) || lv.status === "approved") {
                        leaveByDate.set(key, lv);
                    }
                    cur.setDate(cur.getDate() + 1);
                }
            });

            const joinRaw =
                calendarData.user?.division_assigned_at ||
                calendarData.user?.created_at;
            const joinDateStr = joinRaw ? String(joinRaw).slice(0, 10) : null;

            for (let d = 1; d <= daysInMonth; d++) {
                const dateStr = toYMD(year, month, d);
                const dow = new Date(year, month - 1, d).getDay();
                const isWorkingDay = workingDays.includes(dow);
                const holiday = holidayByDate.get(dateStr) || null;
                const att = attByDate.get(dateStr) || null;
                const lb = lbByDate.get(dateStr) || null;
                const lv = leaveByDate.get(dateStr) || null;

                const pills = [];
                const dots = [];

                if (holiday) {
                    const hType = holiday.is_national ? "holiday" : "holidayCustom";
                    pills.push({
                        type: hType,
                        icon: "bi-calendar-heart",
                        label: holiday.name,
                    });
                    dots.push(hType);
                }

                if (att && att.status !== "absent" && att.status !== "holiday") {
                    const isLate = att.status === "late";
                    const time = att.check_in_time
                        ? att.check_in_time.slice(0, 5)
                        : "";
                    pills.push({
                        type: isLate ? "late" : "present",
                        icon: isLate ? "bi-clock" : "bi-check-circle",
                        label: time
                            ? `${isLate ? "Telat" : "Hadir"} ${time}`
                            : isLate
                              ? "Terlambat"
                              : "Hadir",
                    });
                    dots.push(isLate ? "late" : "present");
                } else if (!holiday && lv) {
                    pills.push({
                        type: lv.status === "pending" ? "late" : "leave",
                        icon: "bi-calendar-x",
                        label: getLeaveShortLabel(lv.type, lv.status),
                    });
                    dots.push("leave");
                } else if (
                    !holiday &&
                    isWorkingDay &&
                    (!joinDateStr || dateStr >= joinDateStr) &&
                    (dateStr < todayStr || att?.status === "absent")
                ) {
                    pills.push({
                        type: "absent",
                        icon: "bi-x-circle",
                        label: "Alpha",
                    });
                    dots.push("absent");
                }

                const logbookBadge = lb ? lb.status : null;
                if (logbookBadge) dots.push("logbook");

                map[dateStr] = {
                    holiday,
                    pills,
                    dots,
                    logbookBadge,
                    dimmed: Boolean(
                        joinDateStr && dateStr < joinDateStr && !holiday,
                    ),
                };
            }
            return map;
        }

        // TEAM AGGREGATE MODE
        const attByDate = new Map();
        (calendarData.attendances || []).forEach((a) => {
            const key = String(a.date).slice(0, 10);
            if (!attByDate.has(key)) attByDate.set(key, []);
            attByDate.get(key).push(a);
        });

        const approvedLeavesByDate = new Map();
        (calendarData.leaves || []).forEach((lv) => {
            if (lv.status !== "approved") return;
            const [sy, sm, sd] = String(lv.start_date)
                .slice(0, 10)
                .split("-")
                .map(Number);
            const [ey, em, ed] = String(lv.end_date)
                .slice(0, 10)
                .split("-")
                .map(Number);
            const cur = new Date(sy, sm - 1, sd);
            const end = new Date(ey, em - 1, ed);
            while (cur <= end) {
                const key = toYMD(
                    cur.getFullYear(),
                    cur.getMonth() + 1,
                    cur.getDate(),
                );
                if (!approvedLeavesByDate.has(key)) {
                    approvedLeavesByDate.set(key, new Set());
                }
                approvedLeavesByDate.get(key).add(lv.user_id);
                cur.setDate(cur.getDate() + 1);
            }
        });

        const supAssignedStr = calendarData.supervisorAssignedAt
            ? String(calendarData.supervisorAssignedAt).slice(0, 10)
            : null;

        for (let d = 1; d <= daysInMonth; d++) {
            const dateStr = toYMD(year, month, d);
            const dow = new Date(year, month - 1, d).getDay();
            const isWorkingDay = workingDays.includes(dow);
            const holiday = holidayByDate.get(dateStr) || null;
            const beforeAssigned = Boolean(
                supAssignedStr && dateStr < supAssignedStr,
            );

            const pills = [];
            const dots = [];
            let heatLevel = null;
            let dimmed = beforeAssigned && !holiday;

            if (holiday) {
                const hType = holiday.is_national ? "holiday" : "holidayCustom";
                pills.push({
                    type: hType,
                    icon: "bi-calendar-heart",
                    label: holiday.name,
                });
                dots.push(hType);
            } else if (isWorkingDay && dateStr <= todayStr && !beforeAssigned) {
                const activeMembers = teamMembers.filter((m) =>
                    isMemberActiveOnDate(m, dateStr),
                );
                const activeIds = new Set(activeMembers.map((m) => m.id));
                const dayAtts = (attByDate.get(dateStr) || []).filter((a) =>
                    activeIds.has(a.user_id),
                );
                const realAtts = dayAtts.filter(
                    (a) => a.status !== "absent" && a.status !== "holiday",
                );
                const presentIds = new Set(realAtts.map((a) => a.user_id));
                const lateCount = realAtts.filter((a) => a.status === "late").length;
                const presentCount = realAtts.length;

                const leaveUserIds = approvedLeavesByDate.get(dateStr) || new Set();
                let leaveOnlyCount = 0;
                leaveUserIds.forEach((uid) => {
                    if (activeIds.has(uid) && !presentIds.has(uid)) {
                        leaveOnlyCount++;
                    }
                });

                const explicitAbsentCount = dayAtts.filter(
                    (a) => a.status === "absent" && !leaveUserIds.has(a.user_id),
                ).length;

                const absentCount =
                    dateStr < todayStr
                        ? Math.max(
                              0,
                              activeMembers.length - presentCount - leaveOnlyCount,
                          )
                        : explicitAbsentCount;

                if (presentCount > 0) {
                    pills.push({
                        type: "present",
                        icon: "bi-check-circle",
                        label: `${presentCount} Hadir`,
                    });
                    dots.push("present");
                }
                if (lateCount > 0) {
                    pills.push({
                        type: "late",
                        icon: "bi-clock",
                        label: `${lateCount} Telat`,
                    });
                    dots.push("late");
                }
                if (absentCount > 0) {
                    pills.push({
                        type: "absent",
                        icon: "bi-x-circle",
                        label: `${absentCount} Alpha`,
                    });
                    dots.push("absent");
                }
                if (leaveOnlyCount > 0) {
                    pills.push({
                        type: "leave",
                        icon: "bi-calendar-x",
                        label: `${leaveOnlyCount} Izin`,
                    });
                    dots.push("leave");
                }

                if (
                    activeMembers.length > 0 &&
                    (dateStr < todayStr || presentCount > 0)
                ) {
                    const rate = Math.round(
                        (presentCount / activeMembers.length) * 100,
                    );
                    heatLevel =
                        rate >= 85 ? "high" : rate >= 60 ? "mid" : "low";
                }

                if (statusFilter === "absent" && absentCount === 0) dimmed = true;
                if (statusFilter === "late" && lateCount === 0) dimmed = true;
                if (statusFilter === "leave" && leaveOnlyCount === 0) dimmed = true;
            } else if (!holiday && isWorkingDay && dateStr > todayStr) {
                // Show upcoming approved leaves on future dates
                const futureLeaveUsers = approvedLeavesByDate.get(dateStr) || new Set();
                if (futureLeaveUsers.size > 0) {
                    pills.push({
                        type: "leave",
                        icon: "bi-calendar-x",
                        label: `${futureLeaveUsers.size} Izin`,
                    });
                    dots.push("leave");
                }
                if (statusFilter !== "all" && !(statusFilter === "leave" && futureLeaveUsers.size > 0)) {
                    dimmed = true;
                }
            } else if (statusFilter !== "all") {
                dimmed = true;
            }

            map[dateStr] = {
                holiday,
                pills,
                dots,
                heatLevel,
                dimmed,
            };
        }

        return map;
    }, [
        calendarData,
        year,
        month,
        workingDays,
        todayStr,
        isSingleUser,
        teamMembers,
        statusFilter,
    ]);

    const summary = calendarData?.summary || {};
    const memberStats = calendarData?.memberStats || [];
    const monthBounds = useMemo(() => getMonthBoundsYMD(year, month), [year, month]);

    const toolbarFilters = (
        <>
            <select
                className="form-select form-select-sm"
                style={{ minWidth: "165px", maxWidth: "210px", height: "34px" }}
                value={selectedUserId}
                onChange={(e) => handleSelectUser(e.target.value)}
                aria-label="Filter anggota tim"
            >
                <option value="">Semua Anggota Tim ({teamMembers.length})</option>
                {teamMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                        {m.name}
                    </option>
                ))}
            </select>

            {!isSingleUser ? (
                <select
                    className="form-select form-select-sm"
                    style={{ width: "136px", height: "34px" }}
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    aria-label="Sorot hari berdasarkan status"
                >
                    <option value="all">Semua Hari</option>
                    <option value="absent">Ada Alpha</option>
                    <option value="late">Ada Terlambat</option>
                    <option value="leave">Ada Izin</option>
                </select>
            ) : (
                <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary"
                    style={{ height: "34px" }}
                    onClick={() => handleSelectUser("")}
                >
                    <i className="bi bi-people me-1" aria-hidden="true" />
                    Tampilan Tim
                </button>
            )}
        </>
    );

    return (
        <div className="work-calendar-container">
            {/* Page Header */}
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                <div>
                    <h1 className="page-title mb-1">
                        <i
                            className="bi bi-calendar3 text-primary me-2"
                            aria-hidden="true"
                        />
                        Kalender Tim
                    </h1>
                    <p className="text-muted small mb-0">
                        {isSingleUser && calendarData?.user?.name
                            ? `Menampilkan kalender individu: ${calendarData.user.name}`
                            : "Pantau tingkat kehadiran, keterlambatan, alpha, dan izin anggota tim"}
                    </p>
                </div>
            </div>

            {error && (
                <Alert variant="danger" className="mb-3">
                    <i
                        className="bi bi-exclamation-triangle-fill me-2"
                        aria-hidden="true"
                    />
                    {error}
                </Alert>
            )}

            {loading && !calendarData ? (
                <div className="text-center py-5">
                    <Spinner animation="border" variant="primary" />
                    <p className="text-muted small mt-2 mb-0">
                        Memuat kalender tim...
                    </p>
                </div>
            ) : (
                <>
                    {/* KPI Strip (Interactive deep-links) */}
                    {isSingleUser ? (
                        <Row className="g-3 mb-3">
                            <Col xs={6} lg={3}>
                                <Link
                                    to={buildCalendarModuleLink("supervisor", "attendance", {
                                        ...monthBounds,
                                        user_id: selectedUserId,
                                        status: "present",
                                    })}
                                    className="cal-kpi-link"
                                    title="Lihat presensi hadir bulan ini"
                                >
                                    <div className="kpi-card kpi-green h-100">
                                        <div className="kpi-card-body">
                                            <div className="min-w-0">
                                                <div className="kpi-card-value tabular-nums">
                                                    {summary.totalAttendances || 0}
                                                </div>
                                                <p className="kpi-card-label">Hadir</p>
                                                <div className="kpi-card-meta">
                                                    {summary.onTimeCount || 0} tepat waktu
                                                </div>
                                            </div>
                                            <span className="kpi-card-icon" aria-hidden="true">
                                                <i className="bi bi-check-circle-fill" />
                                            </span>
                                        </div>
                                    </div>
                                </Link>
                            </Col>
                            <Col xs={6} lg={3}>
                                <Link
                                    to={buildCalendarModuleLink("supervisor", "attendance", {
                                        ...monthBounds,
                                        user_id: selectedUserId,
                                        status: "late",
                                    })}
                                    className="cal-kpi-link"
                                    title="Lihat presensi terlambat bulan ini"
                                >
                                    <div className="kpi-card kpi-orange h-100">
                                        <div className="kpi-card-body">
                                            <div className="min-w-0">
                                                <div className="kpi-card-value tabular-nums">
                                                    {summary.lateCount || 0}
                                                </div>
                                                <p className="kpi-card-label">Terlambat</p>
                                                <div className="kpi-card-meta">
                                                    Logbook: {summary.totalLogbooks || 0}
                                                </div>
                                            </div>
                                            <span className="kpi-card-icon" aria-hidden="true">
                                                <i className="bi bi-clock-fill" />
                                            </span>
                                        </div>
                                    </div>
                                </Link>
                            </Col>
                            <Col xs={6} lg={3}>
                                <Link
                                    to={buildCalendarModuleLink("supervisor", "attendance", {
                                        ...monthBounds,
                                        user_id: selectedUserId,
                                        status: "absent",
                                    })}
                                    className="cal-kpi-link"
                                    title="Lihat presensi alpha bulan ini"
                                >
                                    <div className="kpi-card kpi-rose h-100">
                                        <div className="kpi-card-body">
                                            <div className="min-w-0">
                                                <div className="kpi-card-value tabular-nums">
                                                    {summary.absentCount || 0}
                                                </div>
                                                <p className="kpi-card-label">Alpha</p>
                                                <div className="kpi-card-meta">
                                                    Dari {summary.expectedWorkingDays || 0} hari kerja
                                                </div>
                                            </div>
                                            <span className="kpi-card-icon" aria-hidden="true">
                                                <i className="bi bi-x-circle-fill" />
                                            </span>
                                        </div>
                                    </div>
                                </Link>
                            </Col>
                            <Col xs={6} lg={3}>
                                <Link
                                    to={buildCalendarModuleLink("supervisor", "leave", {
                                        ...monthBounds,
                                        user_id: selectedUserId,
                                        status: "approved",
                                    })}
                                    className="cal-kpi-link"
                                    title="Lihat izin disetujui bulan ini"
                                >
                                    <div className="kpi-card kpi-blue h-100">
                                        <div className="kpi-card-body">
                                            <div className="min-w-0">
                                                <div className="kpi-card-value tabular-nums">
                                                    {summary.leaveDays ?? summary.leaveCount ?? 0}
                                                </div>
                                                <p className="kpi-card-label">Izin Disetujui</p>
                                                <div className="kpi-card-meta">
                                                    Hari izin bulan ini
                                                </div>
                                            </div>
                                            <span className="kpi-card-icon" aria-hidden="true">
                                                <i className="bi bi-calendar-check-fill" />
                                            </span>
                                        </div>
                                    </div>
                                </Link>
                            </Col>
                        </Row>
                    ) : (
                        <Row className="g-3 mb-3">
                            <Col xs={6} lg={3}>
                                <div className="kpi-card kpi-blue h-100">
                                    <div className="kpi-card-body">
                                        <div className="min-w-0">
                                            <div className="kpi-card-value tabular-nums">
                                                {summary.totalTeamMembers ?? teamMembers.length}
                                            </div>
                                            <p className="kpi-card-label">Anggota Tim</p>
                                            <div className="kpi-card-meta">
                                                Aktif di divisi Anda
                                            </div>
                                        </div>
                                        <span className="kpi-card-icon" aria-hidden="true">
                                            <i className="bi bi-people-fill" />
                                        </span>
                                    </div>
                                </div>
                            </Col>
                            <Col xs={6} lg={3}>
                                <Link
                                    to={buildCalendarModuleLink("supervisor", "attendance", {
                                        ...monthBounds,
                                    })}
                                    className="cal-kpi-link"
                                    title="Buka presensi tim bulan ini"
                                >
                                    <div className="kpi-card kpi-green h-100">
                                        <div className="kpi-card-body">
                                            <div className="min-w-0">
                                                <div className="kpi-card-value tabular-nums">
                                                    {summary.attendance?.total ?? summary.totalAttendances ?? 0}
                                                </div>
                                                <p className="kpi-card-label">Total Kehadiran</p>
                                                <div className="kpi-card-meta">
                                                    {summary.attendance?.onTime || 0} tepat • {summary.attendance?.late || 0} telat
                                                </div>
                                            </div>
                                            <span className="kpi-card-icon" aria-hidden="true">
                                                <i className="bi bi-calendar-check-fill" />
                                            </span>
                                        </div>
                                    </div>
                                </Link>
                            </Col>
                            <Col xs={6} lg={3}>
                                <Link
                                    to={buildCalendarModuleLink("supervisor", "logbook", {
                                        ...monthBounds,
                                    })}
                                    className="cal-kpi-link"
                                    title="Buka logbook tim bulan ini"
                                >
                                    <div className="kpi-card kpi-slate h-100">
                                        <div className="kpi-card-body">
                                            <div className="min-w-0">
                                                <div className="kpi-card-value tabular-nums">
                                                    {summary.logbook?.total ?? summary.totalLogbooks ?? 0}
                                                </div>
                                                <p className="kpi-card-label">Logbook Terisi</p>
                                                <div className="kpi-card-meta">
                                                    {summary.logbook?.pending || 0} menunggu review
                                                </div>
                                            </div>
                                            <span className="kpi-card-icon" aria-hidden="true">
                                                <i className="bi bi-journal-text" />
                                            </span>
                                        </div>
                                    </div>
                                </Link>
                            </Col>
                            <Col xs={6} lg={3}>
                                <Link
                                    to={buildCalendarModuleLink("supervisor", "leave", {
                                        ...monthBounds,
                                    })}
                                    className="cal-kpi-link"
                                    title="Buka perijinan tim bulan ini"
                                >
                                    <div className="kpi-card kpi-orange h-100">
                                        <div className="kpi-card-body">
                                            <div className="min-w-0">
                                                <div className="kpi-card-value tabular-nums">
                                                    {summary.leave?.approved || 0}
                                                </div>
                                                <p className="kpi-card-label">Pengajuan Izin</p>
                                                <div className="kpi-card-meta">
                                                    Disetujui • {summary.leave?.pending || 0} pending
                                                </div>
                                            </div>
                                            <span className="kpi-card-icon" aria-hidden="true">
                                                <i className="bi bi-calendar-event-fill" />
                                            </span>
                                        </div>
                                    </div>
                                </Link>
                            </Col>
                        </Row>
                    )}

                    {/* Main Split: Calendar + Inspector */}
                    <Row className="g-3 align-items-start mb-4">
                        <Col xl={8}>
                            <CalendarGrid
                                year={year}
                                month={month}
                                selectedDate={selectedDate}
                                onSelectDate={handleSelectDate}
                                onPrevMonth={handlePrevMonth}
                                onNextMonth={handleNextMonth}
                                onToday={handleToday}
                                onMonthYearChange={(y, m, d) => syncPeriod(y, m, d)}
                                workingDays={workingDays}
                                dayMap={dayMap}
                                loading={loading}
                                legendItems={isSingleUser ? USER_LEGEND : TEAM_LEGEND}
                                headerExtra={toolbarFilters}
                            />
                        </Col>
                        <Col xl={4}>
                            <CalendarDateInspector
                                selectedDate={selectedDate}
                                detail={dateDetail}
                                loading={loadingDetail}
                                role="supervisor"
                                selectedUserId={selectedUserId}
                                onStepDate={handleStepDate}
                            />
                        </Col>
                    </Row>

                    {/* Team Member Monthly Scorecard */}
                    {!isSingleUser && memberStats.length > 0 && (
                        <Card className="border-0 shadow-sm">
                            <Card.Header className="py-3 d-flex justify-content-between align-items-center">
                                <div>
                                    <h6 className="fw-bold mb-0">
                                        <i
                                            className="bi bi-bar-chart-line text-primary me-2"
                                            aria-hidden="true"
                                        />
                                        Ringkasan Kehadiran Anggota
                                    </h6>
                                    <small className="text-muted">
                                        Klik nama anggota untuk melihat kalender
                                        individunya
                                    </small>
                                </div>
                            </Card.Header>
                            <Card.Body className="p-0">
                                <Table responsive hover className="mb-0 align-middle">
                                    <thead>
                                        <tr>
                                            <th>Anggota</th>
                                            <th className="text-center">Hadir</th>
                                            <th className="text-center">Telat</th>
                                            <th className="text-center">Alpha</th>
                                            <th className="text-center">Izin</th>
                                            <th className="text-center">Logbook</th>
                                            <th style={{ minWidth: "160px" }}>
                                                Tingkat Hadir
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {memberStats.map((m) => (
                                            <tr
                                                key={m.id}
                                                style={{ cursor: "pointer" }}
                                                onClick={() =>
                                                    handleSelectUser(String(m.id))
                                                }
                                            >
                                                <td className="fw-semibold">
                                                    {m.name}
                                                </td>
                                                <td className="text-center tabular-nums text-success fw-semibold">
                                                    {m.attendanceDays}
                                                </td>
                                                <td className="text-center tabular-nums text-warning fw-semibold">
                                                    {m.lateDays}
                                                </td>
                                                <td className="text-center tabular-nums text-danger fw-semibold">
                                                    {m.absentDays}
                                                </td>
                                                <td className="text-center tabular-nums text-primary">
                                                    {m.leaveDays}
                                                </td>
                                                <td className="text-center tabular-nums">
                                                    {m.logbookDays}
                                                </td>
                                                <td>
                                                    <div className="d-flex align-items-center gap-2">
                                                        <ProgressBar
                                                            now={m.attendanceRate}
                                                            variant={
                                                                m.attendanceRate >= 85
                                                                    ? "success"
                                                                    : m.attendanceRate >=
                                                                        60
                                                                      ? "warning"
                                                                      : "danger"
                                                            }
                                                            style={{
                                                                height: "7px",
                                                                flex: 1,
                                                            }}
                                                        />
                                                        <span className="small fw-semibold tabular-nums">
                                                            {m.attendanceRate}%
                                                        </span>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </Table>
                            </Card.Body>
                        </Card>
                    )}
                </>
            )}
        </div>
    );
};

export default SupervisorWorkCalendar;

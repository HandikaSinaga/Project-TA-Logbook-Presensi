import { useState, useEffect, useCallback, useMemo } from "react";
import { Card, Row, Col, Alert, Spinner } from "react-bootstrap";
import { useSearchParams, Link } from "react-router-dom";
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

const USER_LEGEND = [
    { type: "present", label: "Hadir Tepat" },
    { type: "late", label: "Terlambat" },
    { type: "absent", label: "Alpha" },
    { type: "leave", label: "Izin Disetujui" },
    { type: "holiday", label: "Libur Nasional" },
    { type: "holidayCustom", label: "Libur Kantor" },
    { type: "logbook", label: "Logbook Terisi" },
];

const toYMD = (year, month, day) =>
    `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

const parseInitialPeriod = (searchParams) => {
    const todayStr = getJakartaDate();
    const [defY, defM] = todayStr.split("-").map(Number);
    const qDate = searchParams.get("date");
    if (isValidDateParam(qDate)) {
        const [dy, dm] = qDate.split("-").map(Number);
        return { year: dy, month: dm, date: qDate };
    }
    const qYear = parseInt(searchParams.get("year"), 10);
    const qMonth = parseInt(searchParams.get("month"), 10);
    const year = !Number.isNaN(qYear) && qYear >= 2020 && qYear <= 2035 ? qYear : defY;
    const month = !Number.isNaN(qMonth) && qMonth >= 1 && qMonth <= 12 ? qMonth : defM;
    return {
        year,
        month,
        date: year === defY && month === defM ? todayStr : null,
    };
};

const getLeaveShortLabel = (type, status) => {
    const base =
        type === "izin_sakit" || type === "sakit" || type === "sick"
            ? "Sakit"
            : "Izin";
    return status === "pending" ? `${base} (Pending)` : base;
};

const UserWorkCalendar = () => {
    const [searchParams, setSearchParams] = useSearchParams();
    const todayStr = getJakartaDate();
    const [todayY, todayM] = todayStr.split("-").map(Number);

    const initial = useMemo(() => parseInitialPeriod(searchParams), []);
    const [year, setYear] = useState(initial.year);
    const [month, setMonth] = useState(initial.month);

    const [calendarData, setCalendarData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    const [selectedDate, setSelectedDate] = useState(() => initial.date);
    const [dateDetail, setDateDetail] = useState(null);
    const [loadingDetail, setLoadingDetail] = useState(false);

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
            const qp = { year: String(nextYear), month: String(nextMonth) };
            if (nextSelected) qp.date = nextSelected;
            setSearchParams(qp, { replace: true });
        },
        [setSearchParams, todayY, todayM, todayStr],
    );

    const handleSelectDate = useCallback(
        (dateStr) => {
            setSelectedDate(dateStr);
            const qp = { year: String(year), month: String(month) };
            if (dateStr) qp.date = dateStr;
            setSearchParams(qp, { replace: true });
        },
        [year, month, setSearchParams],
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
            const res = await axiosInstance.get("/user/calendar", {
                params: { year, month },
            });
            if (res.data?.success) {
                setCalendarData(res.data.data);
            } else {
                setError(res.data?.message || "Gagal memuat data kalender");
            }
        } catch (err) {
            const msg =
                err.response?.data?.message || "Gagal memuat data kalender";
            setError(msg);
            toast.error(msg);
        } finally {
            setLoading(false);
        }
    }, [year, month]);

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
                const res = await axiosInstance.get(
                    `/user/calendar/date/${selectedDate}`,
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
    }, [selectedDate]);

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

    const dayMap = useMemo(() => {
        if (!calendarData) return {};
        const map = {};
        const daysInMonth = new Date(year, month, 0).getDate();

        const holidayByDate = new Map();
        (calendarData.holidays || []).forEach((h) => {
            holidayByDate.set(String(h.date).slice(0, 10), h);
        });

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
            const s = String(lv.start_date).slice(0, 10);
            const e = String(lv.end_date).slice(0, 10);
            const [sy, sm, sd] = s.split("-").map(Number);
            const [ey, em, ed] = e.split("-").map(Number);
            const cur = new Date(sy, sm - 1, sd);
            const end = new Date(ey, em - 1, ed);
            while (cur <= end) {
                const key = toYMD(
                    cur.getFullYear(),
                    cur.getMonth() + 1,
                    cur.getDate(),
                );
                // Prefer approved over pending if both exist
                if (
                    !leaveByDate.has(key) ||
                    lv.status === "approved"
                ) {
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
            if (logbookBadge) {
                dots.push("logbook");
            }

            map[dateStr] = {
                holiday,
                pills,
                dots,
                logbookBadge,
                dimmed: Boolean(joinDateStr && dateStr < joinDateStr && !holiday),
            };
        }

        return map;
    }, [calendarData, year, month, workingDays, todayStr]);

    const summary = calendarData?.summary || {};
    const monthBounds = useMemo(() => getMonthBoundsYMD(year, month), [year, month]);
    const hasNoDivision =
        calendarData && calendarData.user && !calendarData.user.division_id;

    return (
        <div className="work-calendar-container">
            {/* Page Header */}
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                <div>
                    <h4 className="fw-bold mb-1">
                        <i
                            className="bi bi-calendar3 text-primary me-2"
                            aria-hidden="true"
                        />
                        Kalender Kerja
                    </h4>
                    <p className="text-muted small mb-0">
                        Ringkasan presensi, logbook, izin, dan hari libur Anda
                    </p>
                </div>
                <div className="d-flex gap-2">
                    <Link
                        to={buildCalendarModuleLink("user", "attendance", {
                            date: selectedDate || undefined,
                        })}
                        className="btn btn-sm btn-outline-secondary"
                    >
                        <i className="bi bi-clock-history me-1" aria-hidden="true" />
                        Presensi
                    </Link>
                    <Link
                        to={buildCalendarModuleLink("user", "logbook", {
                            date: selectedDate || undefined,
                        })}
                        className="btn btn-sm btn-primary"
                    >
                        <i className="bi bi-journal-text me-1" aria-hidden="true" />
                        Logbook
                    </Link>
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
                        Memuat kalender kerja...
                    </p>
                </div>
            ) : hasNoDivision ? (
                <Card className="border-0 shadow-sm">
                    <Card.Body className="text-center py-5">
                        <i
                            className="bi bi-building-exclamation fs-1 text-warning d-block mb-3"
                            aria-hidden="true"
                        />
                        <h5 className="fw-bold mb-2">
                            Anda Belum Ditugaskan ke Divisi
                        </h5>
                        <p className="text-muted small mb-0">
                            Hubungi administrator agar akun Anda dimasukkan ke
                            divisi untuk mulai menggunakan kalender kerja.
                        </p>
                    </Card.Body>
                </Card>
            ) : (
                <>
                    {/* 4 Compact Interactive KPI Cards */}
                    <Row className="g-3 mb-3">
                        <Col xs={6} lg={3}>
                            <Link
                                to={buildCalendarModuleLink("user", "attendance", {
                                    ...monthBounds,
                                    status: "present",
                                })}
                                className="cal-kpi-link"
                                title="Lihat riwayat presensi tepat waktu bulan ini"
                            >
                                <Card className="border-0 shadow-sm h-100">
                                    <Card.Body className="py-3">
                                        <div className="d-flex justify-content-between align-items-start">
                                            <div>
                                                <div className="text-muted small fw-medium">
                                                    Hadir
                                                </div>
                                                <div className="fs-4 fw-bold text-success tabular-nums">
                                                    {summary.totalAttendances || 0}
                                                </div>
                                                <div className="text-muted small">
                                                    {summary.onTimeCount || 0} tepat
                                                    {summary.offsiteCount > 0
                                                        ? ` • ${summary.offsiteCount} offsite`
                                                        : ""}
                                                </div>
                                            </div>
                                            <span
                                                className="rounded-3 p-2"
                                                style={{
                                                    backgroundColor: "var(--success-soft)",
                                                    color: "var(--success-soft-text)",
                                                }}
                                            >
                                                <i
                                                    className="bi bi-check-circle-fill"
                                                    aria-hidden="true"
                                                />
                                            </span>
                                        </div>
                                    </Card.Body>
                                </Card>
                            </Link>
                        </Col>

                        <Col xs={6} lg={3}>
                            <Link
                                to={buildCalendarModuleLink("user", "attendance", {
                                    ...monthBounds,
                                    status: "late",
                                })}
                                className="cal-kpi-link"
                                title="Lihat riwayat presensi terlambat bulan ini"
                            >
                                <Card className="border-0 shadow-sm h-100">
                                    <Card.Body className="py-3">
                                        <div className="d-flex justify-content-between align-items-start">
                                            <div>
                                                <div className="text-muted small fw-medium">
                                                    Terlambat
                                                </div>
                                                <div className="fs-4 fw-bold text-warning tabular-nums">
                                                    {summary.lateCount || 0}
                                                </div>
                                                <div className="text-muted small">
                                                    Logbook: {summary.totalLogbooks || 0}
                                                </div>
                                            </div>
                                            <span
                                                className="rounded-3 p-2"
                                                style={{
                                                    backgroundColor: "var(--warning-soft)",
                                                    color: "var(--warning-soft-text)",
                                                }}
                                            >
                                                <i
                                                    className="bi bi-clock-fill"
                                                    aria-hidden="true"
                                                />
                                            </span>
                                        </div>
                                    </Card.Body>
                                </Card>
                            </Link>
                        </Col>

                        <Col xs={6} lg={3}>
                            <Link
                                to={buildCalendarModuleLink("user", "attendance", {
                                    ...monthBounds,
                                    status: "absent",
                                })}
                                className="cal-kpi-link"
                                title="Lihat riwayat alpha bulan ini"
                            >
                                <Card className="border-0 shadow-sm h-100">
                                    <Card.Body className="py-3">
                                        <div className="d-flex justify-content-between align-items-start">
                                            <div>
                                                <div className="text-muted small fw-medium">
                                                    Alpha
                                                </div>
                                                <div className="fs-4 fw-bold text-danger tabular-nums">
                                                    {summary.absentCount || 0}
                                                </div>
                                                <div className="text-muted small">
                                                    Dari {summary.expectedWorkingDays || 0}{" "}
                                                    hari kerja
                                                </div>
                                            </div>
                                            <span
                                                className="rounded-3 p-2"
                                                style={{
                                                    backgroundColor: "var(--danger-soft)",
                                                    color: "var(--danger-soft-text)",
                                                }}
                                            >
                                                <i
                                                    className="bi bi-x-circle-fill"
                                                    aria-hidden="true"
                                                />
                                            </span>
                                        </div>
                                    </Card.Body>
                                </Card>
                            </Link>
                        </Col>

                        <Col xs={6} lg={3}>
                            <Link
                                to={buildCalendarModuleLink("user", "leave", {
                                    ...monthBounds,
                                    status: "approved",
                                })}
                                className="cal-kpi-link"
                                title="Lihat daftar izin disetujui bulan ini"
                            >
                                <Card className="border-0 shadow-sm h-100">
                                    <Card.Body className="py-3">
                                        <div className="d-flex justify-content-between align-items-start">
                                            <div>
                                                <div className="text-muted small fw-medium">
                                                    Izin Disetujui
                                                </div>
                                                <div className="fs-4 fw-bold text-primary tabular-nums">
                                                    {summary.leaveDays ??
                                                        summary.leaveCount ??
                                                        0}
                                                </div>
                                                <div className="text-muted small">
                                                    Hari izin bulan ini
                                                </div>
                                            </div>
                                            <span
                                                className="rounded-3 p-2"
                                                style={{
                                                    backgroundColor: "var(--primary-soft)",
                                                    color: "var(--primary-soft-text)",
                                                }}
                                            >
                                                <i
                                                    className="bi bi-calendar-check-fill"
                                                    aria-hidden="true"
                                                />
                                            </span>
                                        </div>
                                    </Card.Body>
                                </Card>
                            </Link>
                        </Col>
                    </Row>

                    {/* Split Workspace: Calendar Grid + Sticky Date Inspector */}
                    <Row className="g-3 align-items-start">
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
                                legendItems={USER_LEGEND}
                            />
                        </Col>
                        <Col xl={4}>
                            <CalendarDateInspector
                                selectedDate={selectedDate}
                                detail={dateDetail}
                                loading={loadingDetail}
                                role="user"
                                onStepDate={handleStepDate}
                            />
                        </Col>
                    </Row>
                </>
            )}
        </div>
    );
};

export default UserWorkCalendar;

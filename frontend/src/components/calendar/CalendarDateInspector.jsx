import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { getJakartaDate } from "../../utils/dateUtils";
import { buildCalendarModuleLink } from "../../utils/calendarDeepLink";

const parseLocalDate = (dateStr) => {
    if (!dateStr) return null;
    const clean = String(dateStr).slice(0, 10);
    const parts = clean.split("-").map(Number);
    if (parts.length === 3 && !parts.some(Number.isNaN)) {
        return new Date(parts[0], parts[1] - 1, parts[2]);
    }
    return new Date(dateStr);
};

const formatFullDate = (dateStr) => {
    const d = parseLocalDate(dateStr);
    if (!d || Number.isNaN(d.getTime())) return dateStr || "-";
    return d.toLocaleDateString("id-ID", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
    });
};

const formatShortDate = (dateStr) => {
    const d = parseLocalDate(dateStr);
    if (!d || Number.isNaN(d.getTime())) return dateStr || "-";
    return d.toLocaleDateString("id-ID", {
        day: "numeric",
        month: "short",
        year: "numeric",
    });
};

const formatRoleName = (reviewer) => {
    if (!reviewer?.name) return null;
    const roleTag =
        reviewer.role === "admin"
            ? "Admin"
            : reviewer.role === "supervisor"
              ? "Supervisor"
              : null;
    return roleTag ? `${reviewer.name} (${roleTag})` : reviewer.name;
};

const getLeaveTypeLabel = (type) => {
    const map = {
        izin_sakit: "Sakit",
        sakit: "Sakit",
        sick: "Sakit",
        izin_keperluan: "Izin Keperluan",
        izin: "Izin Keperluan",
        permission: "Izin Keperluan",
    };
    return map[type] || type || "-";
};

const CalendarDateInspector = ({
    selectedDate,
    detail,
    loading,
    role = "user", // "user" | "supervisor" | "admin"
    divisionId = "",
    selectedUserId = "",
    onStepDate = null,
}) => {
    const [activeTab, setActiveTab] = useState("present");
    const todayStr = getJakartaDate();

    const teamAttendances =
        detail?._details?.attendances || detail?.attendances || [];
    const teamLogbooks = detail?._details?.logbooks || detail?.logbooks || [];
    const teamLeaves = detail?._details?.leaves || detail?.leaves || [];
    const teamAbsent =
        detail?._details?.absentMembers || detail?.absentUsers || [];

    // Smart default tab: show scheduled leaves on future dates or non-empty tab when present is 0
    useEffect(() => {
        if (!detail) {
            setActiveTab("present");
            return;
        }
        if (detail.isFuture) {
            setActiveTab("leave");
            return;
        }
        if (teamAttendances.length > 0) {
            setActiveTab("present");
        } else if (teamLeaves.length > 0) {
            setActiveTab("leave");
        } else if (teamLogbooks.length > 0) {
            setActiveTab("logbook");
        } else if (teamAbsent.length > 0) {
            setActiveTab("absent");
        } else {
            setActiveTab("present");
        }
    }, [
        selectedDate,
        detail?.isFuture,
        teamAttendances.length,
        teamLeaves.length,
        teamLogbooks.length,
        teamAbsent.length,
    ]);

    if (!selectedDate) {
        return (
            <div className="cal-inspector">
                <div className="cal-inspector-empty">
                    <i
                        className="bi bi-calendar2-event fs-2 text-primary opacity-75 mb-2"
                        aria-hidden="true"
                    />
                    <div className="fw-semibold mb-1">Pilih Tanggal</div>
                    <p className="text-muted small mb-0">
                        Klik salah satu tanggal pada kalender untuk melihat
                        rincian presensi, logbook, dan izin, lalu lompat
                        langsung ke data terkait.
                    </p>
                </div>
            </div>
        );
    }

    const isUserView = role === "user" || detail?.viewMode === "user";
    const holiday = detail?.holiday;
    const isFuture = Boolean(detail?.isFuture);
    const isToday = selectedDate === todayStr;
    const isWorkingDay = detail?.isWorkingDay ?? detail?.summary?.isWorkingDay;
    const effectiveUserId = selectedUserId || detail?.user?.id || "";

    const totalMembers =
        detail?.summary?.totalTeamMembers ?? detail?.summary?.totalUsers ?? 0;
    const presentCount =
        detail?.summary?.attendance?.total ??
        detail?.summary?.presentCount ??
        teamAttendances.length;
    const onTimeCount =
        detail?.summary?.attendance?.onTime ??
        detail?.summary?.onTimeCount ??
        teamAttendances.filter((a) => a.status === "present").length;
    const lateCount =
        detail?.summary?.attendance?.late ??
        detail?.summary?.lateCount ??
        teamAttendances.filter((a) => a.status === "late").length;
    const leaveApprovedCount =
        detail?.summary?.leave?.approved ??
        detail?.summary?.leaveCount ??
        teamLeaves.filter((l) => l.status === "approved").length;
    const absentCount =
        detail?.summary?.attendance?.absent ??
        detail?.summary?.absentCount ??
        teamAbsent.length;

    const pendingLogbookCount = teamLogbooks.filter(
        (l) => l.status === "pending",
    ).length;
    const pendingLeaveCount = teamLeaves.filter(
        (l) => l.status === "pending",
    ).length;

    const attendanceRate =
        totalMembers > 0 ? Math.round((presentCount / totalMembers) * 100) : 0;

    // Context-aware module links for single-user view
    const userAttendanceLink = buildCalendarModuleLink(role, "attendance", {
        date: selectedDate,
        user_id: role !== "user" ? effectiveUserId : undefined,
        division_id: role === "admin" ? divisionId : undefined,
        open: detail?.attendance?.id,
    });
    const userLogbookLink = buildCalendarModuleLink(role, "logbook", {
        date: selectedDate,
        user_id: role !== "user" ? effectiveUserId : undefined,
        division_id: role === "admin" ? divisionId : undefined,
        open: detail?.logbook?.id,
    });
    const userLeaveLink = buildCalendarModuleLink(role, "leave", {
        date: selectedDate,
        user_id: role !== "user" ? effectiveUserId : undefined,
        division_id: role === "admin" ? divisionId : undefined,
        open: detail?.leave?.id,
    });
    const applyLeaveLink = buildCalendarModuleLink("user", "leave", {
        apply_date: selectedDate,
    });
    const adminHolidayAddLink = buildCalendarModuleLink("admin", "holidays", {
        add_date: selectedDate,
        year: selectedDate.slice(0, 4),
    });
    const adminHolidayManageLink = buildCalendarModuleLink("admin", "holidays", {
        year: selectedDate.slice(0, 4),
        date: selectedDate,
    });

    // Context-aware footer CTA for team/org tabs
    const tabFooterMeta = {
        present: {
            label: "Buka Presensi Tanggal Ini",
            icon: "bi-clock-history",
            to: buildCalendarModuleLink(role, "attendance", {
                date: selectedDate,
                division_id: role === "admin" ? divisionId : undefined,
            }),
        },
        absent: {
            label: "Filter Alpha di Presensi",
            icon: "bi-person-x",
            to: buildCalendarModuleLink(role, "attendance", {
                date: selectedDate,
                status: "absent",
                division_id: role === "admin" ? divisionId : undefined,
            }),
        },
        logbook: {
            label: "Buka Logbook Tanggal Ini",
            icon: "bi-journal-text",
            to: buildCalendarModuleLink(role, "logbook", {
                date: selectedDate,
                division_id: role === "admin" ? divisionId : undefined,
            }),
        },
        leave: {
            label: "Buka Perijinan Tanggal Ini",
            icon: "bi-calendar-x",
            to: buildCalendarModuleLink(role, "leave", {
                date: selectedDate,
                division_id: role === "admin" ? divisionId : undefined,
            }),
        },
    };

    const renderSingleUserLeaveCard = () => (
        <div className="cal-detail-block">
            <div className="d-flex justify-content-between align-items-center gap-2 mb-2">
                <div className="cal-detail-title mb-0">
                    <i
                        className="bi bi-calendar-x text-primary"
                        aria-hidden="true"
                    />
                    Perijinan
                </div>
                {detail?.leave ? (
                    <Link
                        to={userLeaveLink}
                        className="cal-inline-link"
                        title="Buka halaman Perijinan dan filter langsung ke izin ini"
                    >
                        Buka Izin
                        <i
                            className="bi bi-arrow-up-right"
                            aria-hidden="true"
                        />
                    </Link>
                ) : (
                    <Link
                        to={userLeaveLink}
                        className="cal-inline-link text-secondary"
                    >
                        Filter Tanggal
                        <i
                            className="bi bi-arrow-up-right"
                            aria-hidden="true"
                        />
                    </Link>
                )}
            </div>
            {detail?.leave ? (
                <Link
                    to={userLeaveLink}
                    className="cal-clickable-preview small text-decoration-none d-block"
                >
                    <div className="d-flex flex-wrap gap-1 mb-2">
                        <span
                            className={`badge ${
                                detail.leave.status === "approved"
                                    ? "bg-success"
                                    : detail.leave.status === "rejected"
                                      ? "bg-danger"
                                      : "bg-warning"
                            }`}
                        >
                            {detail.leave.status === "approved"
                                ? "Disetujui"
                                : detail.leave.status === "rejected"
                                  ? "Ditolak"
                                  : "Menunggu"}
                        </span>
                        <span className="badge bg-primary">
                            {getLeaveTypeLabel(detail.leave.type)}
                        </span>
                    </div>
                    <div className="text-secondary mb-1">
                        {formatShortDate(detail.leave.start_date)} –{" "}
                        {formatShortDate(detail.leave.end_date)}
                    </div>
                    {detail.leave.reason && (
                        <div className="mb-1 text-body">
                            {detail.leave.reason}
                        </div>
                    )}
                    {detail.leave.reviewer && (
                        <div className="text-muted">
                            Diproses oleh:{" "}
                            {formatRoleName(detail.leave.reviewer)}
                        </div>
                    )}
                </Link>
            ) : (
                <div className="d-flex flex-column gap-2">
                    <div className="small text-muted">
                        Tidak ada pengajuan izin pada tanggal ini.
                    </div>
                    {role === "user" &&
                        isWorkingDay &&
                        !holiday &&
                        (isFuture ||
                            isToday ||
                            !detail?.attendance ||
                            detail.attendance.status === "absent") && (
                            <Link
                                to={applyLeaveLink}
                                className="btn btn-sm btn-outline-primary align-self-start"
                            >
                                <i
                                    className="bi bi-calendar-plus me-1"
                                    aria-hidden="true"
                                />
                                Ajukan Izin Tanggal Ini
                            </Link>
                        )}
                </div>
            )}
        </div>
    );

    return (
        <div className="cal-inspector">
            {/* Inspector Header */}
            <div className="cal-inspector-header">
                <div className="d-flex align-items-center justify-content-between gap-2 mb-1">
                    <div className="small text-secondary fw-semibold text-uppercase">
                        Detail Tanggal
                    </div>
                    {onStepDate && (
                        <div className="d-inline-flex gap-1">
                            <button
                                type="button"
                                className="cal-step-btn"
                                onClick={() => onStepDate(-1)}
                                aria-label="Hari sebelumnya"
                                title="Hari sebelumnya"
                            >
                                <i
                                    className="bi bi-chevron-left"
                                    aria-hidden="true"
                                />
                            </button>
                            <button
                                type="button"
                                className="cal-step-btn"
                                onClick={() => onStepDate(1)}
                                aria-label="Hari berikutnya"
                                title="Hari berikutnya"
                            >
                                <i
                                    className="bi bi-chevron-right"
                                    aria-hidden="true"
                                />
                            </button>
                        </div>
                    )}
                </div>
                <div className="fw-bold fs-6 mb-2">
                    {formatFullDate(selectedDate)}
                </div>
                <div className="d-flex flex-wrap gap-1">
                    {detail?.user?.name && (
                        <span className="badge bg-primary">
                            <i
                                className="bi bi-person me-1"
                                aria-hidden="true"
                            />
                            {detail.user.name}
                        </span>
                    )}
                    {isToday && (
                        <span className="badge bg-primary">Hari Ini</span>
                    )}
                    {holiday ? (
                        <span
                            className={`badge ${
                                holiday.is_national ? "bg-danger" : "bg-warning"
                            }`}
                        >
                            <i
                                className="bi bi-calendar-heart me-1"
                                aria-hidden="true"
                            />
                            {holiday.is_national
                                ? "Libur Nasional"
                                : "Libur Kantor"}
                        </span>
                    ) : isFuture ? (
                        <span className="badge bg-secondary">
                            Tanggal Mendatang
                        </span>
                    ) : isWorkingDay ? (
                        <span className="badge bg-success">Hari Kerja</span>
                    ) : (
                        <span className="badge bg-secondary">Akhir Pekan</span>
                    )}
                </div>
            </div>

            <div className="cal-inspector-body">
                {loading ? (
                    <div className="text-center py-5 text-muted small">
                        <div
                            className="spinner-border spinner-border-sm text-primary me-2"
                            role="status"
                        >
                            <span className="visually-hidden">Memuat...</span>
                        </div>
                        Memuat detail...
                    </div>
                ) : !detail ? (
                    <div className="text-center py-4 text-muted small">
                        Tidak ada detail tersedia.
                    </div>
                ) : (
                    <>
                        {/* Holiday Callout */}
                        {holiday && (
                            <div
                                className="rounded-3 p-3 mb-3 small"
                                style={{
                                    backgroundColor: holiday.is_national
                                        ? "var(--danger-soft)"
                                        : "var(--warning-soft)",
                                    border: `1px solid ${
                                        holiday.is_national
                                            ? "var(--danger-soft-border)"
                                            : "var(--warning-soft-border)"
                                    }`,
                                    color: holiday.is_national
                                        ? "var(--danger-soft-text)"
                                        : "var(--warning-soft-text)",
                                }}
                            >
                                <div className="d-flex justify-content-between align-items-start gap-2">
                                    <div className="fw-bold mb-1">
                                        <i
                                            className="bi bi-calendar-event-fill me-1"
                                            aria-hidden="true"
                                        />
                                        {holiday.name}
                                    </div>
                                    {role === "admin" && (
                                        <Link
                                            to={adminHolidayManageLink}
                                            className="small fw-semibold text-decoration-none flex-shrink-0"
                                            style={{ color: "inherit" }}
                                        >
                                            Kelola{" "}
                                            <i
                                                className="bi bi-arrow-up-right"
                                                aria-hidden="true"
                                            />
                                        </Link>
                                    )}
                                </div>
                                {holiday.description && (
                                    <div className="text-secondary">
                                        {holiday.description}
                                    </div>
                                )}
                            </div>
                        )}

                        {isFuture ? (
                            /* ================= FUTURE DATE VIEW ================= */
                            <div className="d-flex flex-column gap-3">
                                <div className="cal-detail-block small text-muted">
                                    <i
                                        className="bi bi-clock-history me-2 text-primary"
                                        aria-hidden="true"
                                    />
                                    Tanggal mendatang. Data presensi & logbook
                                    belum tersedia, namun jadwal izin dan hari
                                    libur dapat dilihat di bawah.
                                </div>

                                {isUserView ? (
                                    renderSingleUserLeaveCard()
                                ) : (
                                    <div className="cal-detail-block">
                                        <div className="d-flex justify-content-between align-items-center gap-2 mb-2">
                                            <div className="cal-detail-title mb-0">
                                                <i
                                                    className="bi bi-calendar-x text-primary"
                                                    aria-hidden="true"
                                                />
                                                Izin Terjadwal ({teamLeaves.length})
                                            </div>
                                            <Link
                                                to={tabFooterMeta.leave.to}
                                                className="cal-inline-link"
                                            >
                                                Buka Perijinan
                                                <i
                                                    className="bi bi-arrow-up-right"
                                                    aria-hidden="true"
                                                />
                                            </Link>
                                        </div>
                                        {teamLeaves.length === 0 ? (
                                            <div className="small text-muted">
                                                Belum ada pengajuan izin untuk
                                                tanggal ini.
                                            </div>
                                        ) : (
                                            <div className="cal-inspector-list">
                                                {teamLeaves.map((lv) => (
                                                    <Link
                                                        key={lv.id}
                                                        to={buildCalendarModuleLink(
                                                            role,
                                                            "leave",
                                                            {
                                                                date: selectedDate,
                                                                user_id:
                                                                    lv.user_id ||
                                                                    lv.user?.id,
                                                                division_id:
                                                                    role ===
                                                                    "admin"
                                                                        ? divisionId
                                                                        : undefined,
                                                                open: lv.id,
                                                            },
                                                        )}
                                                        className="cal-list-row cal-list-row-link"
                                                    >
                                                        <div className="min-w-0">
                                                            <div className="fw-semibold small text-break text-body">
                                                                {lv.user?.name ||
                                                                    "-"}
                                                            </div>
                                                            <div className="text-muted cal-subline text-break">
                                                                {getLeaveTypeLabel(
                                                                    lv.type,
                                                                )}
                                                                {lv.reason
                                                                    ? ` • ${lv.reason}`
                                                                    : ""}
                                                            </div>
                                                        </div>
                                                        <div className="d-flex align-items-center gap-1 flex-shrink-0">
                                                            <span
                                                                className={`badge ${
                                                                    lv.status ===
                                                                    "approved"
                                                                        ? "bg-success"
                                                                        : lv.status ===
                                                                            "rejected"
                                                                          ? "bg-danger"
                                                                          : "bg-warning"
                                                                }`}
                                                            >
                                                                {lv.status ===
                                                                "approved"
                                                                    ? "Disetujui"
                                                                    : lv.status ===
                                                                        "rejected"
                                                                      ? "Ditolak"
                                                                      : "Pending"}
                                                            </span>
                                                            <i
                                                                className="bi bi-chevron-right cal-row-chevron"
                                                                aria-hidden="true"
                                                            />
                                                        </div>
                                                    </Link>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                )}

                                {role === "admin" && !holiday && (
                                    <Link
                                        to={adminHolidayAddLink}
                                        className="btn btn-sm btn-outline-primary w-100"
                                    >
                                        <i
                                            className="bi bi-calendar-plus me-1"
                                            aria-hidden="true"
                                        />
                                        Jadikan Hari Libur
                                    </Link>
                                )}
                            </div>
                        ) : isUserView ? (
                            /* ================= USER / SINGLE-USER DETAIL ================= */
                            <div className="d-flex flex-column gap-3">
                                {/* Presensi */}
                                <div className="cal-detail-block">
                                    <div className="d-flex justify-content-between align-items-center gap-2 mb-2">
                                        <div className="cal-detail-title mb-0">
                                            <i
                                                className="bi bi-clock text-primary"
                                                aria-hidden="true"
                                            />
                                            Presensi
                                        </div>
                                        <Link
                                            to={userAttendanceLink}
                                            className="cal-inline-link"
                                            title="Buka halaman Presensi terfilter ke tanggal ini"
                                        >
                                            Buka Presensi
                                            <i
                                                className="bi bi-arrow-up-right"
                                                aria-hidden="true"
                                            />
                                        </Link>
                                    </div>
                                    {detail.attendance &&
                                    detail.attendance.status !== "absent" ? (
                                        <Link
                                            to={userAttendanceLink}
                                            className="cal-clickable-preview text-decoration-none d-block"
                                        >
                                            <div className="d-flex flex-wrap gap-1 mb-2">
                                                <span
                                                    className={`badge ${
                                                        detail.attendance
                                                            .status === "late"
                                                            ? "bg-warning"
                                                            : "bg-success"
                                                    }`}
                                                >
                                                    {detail.attendance
                                                        .status === "late"
                                                        ? "Terlambat"
                                                        : "Tepat Waktu"}
                                                </span>
                                                {detail.attendance
                                                    .work_type && (
                                                    <span
                                                        className={`badge ${
                                                            detail.attendance
                                                                .work_type ===
                                                            "onsite"
                                                                ? "bg-primary"
                                                                : "bg-warning"
                                                        }`}
                                                    >
                                                        {detail.attendance.work_type.toUpperCase()}
                                                    </span>
                                                )}
                                            </div>
                                            <div className="cal-kv-grid text-body">
                                                <div>
                                                    <span className="text-muted">
                                                        Check-in
                                                    </span>
                                                    <strong className="tabular-nums">
                                                        {detail.attendance.check_in_time?.slice(
                                                            0,
                                                            5,
                                                        ) || "—"}
                                                    </strong>
                                                </div>
                                                <div>
                                                    <span className="text-muted">
                                                        Check-out
                                                    </span>
                                                    <strong className="tabular-nums">
                                                        {detail.attendance.check_out_time?.slice(
                                                            0,
                                                            5,
                                                        ) || "—"}
                                                    </strong>
                                                </div>
                                            </div>
                                            {detail.attendance
                                                .check_in_address && (
                                                <div className="small text-secondary mt-2">
                                                    <i
                                                        className="bi bi-geo-alt me-1"
                                                        aria-hidden="true"
                                                    />
                                                    {
                                                        detail.attendance
                                                            .check_in_address
                                                    }
                                                </div>
                                            )}
                                        </Link>
                                    ) : (
                                        <div className="d-flex flex-column gap-2">
                                            <div className="small text-muted">
                                                {holiday
                                                    ? "Hari libur — tidak ada presensi."
                                                    : !isWorkingDay
                                                      ? "Hari non-kerja."
                                                      : detail.leave?.status ===
                                                          "approved"
                                                        ? "Sedang izin yang disetujui."
                                                        : isToday
                                                          ? "Belum melakukan check-in hari ini."
                                                          : "Tidak tercatat presensi (Alpha)."}
                                            </div>
                                            {role === "user" &&
                                                isToday &&
                                                isWorkingDay &&
                                                !holiday &&
                                                detail.leave?.status !==
                                                    "approved" && (
                                                    <Link
                                                        to="/user/attendance"
                                                        className="btn btn-sm btn-primary align-self-start"
                                                    >
                                                        <i
                                                            className="bi bi-box-arrow-in-right me-1"
                                                            aria-hidden="true"
                                                        />
                                                        Check-in Sekarang
                                                    </Link>
                                                )}
                                        </div>
                                    )}
                                </div>

                                {/* Logbook */}
                                <div className="cal-detail-block">
                                    <div className="d-flex justify-content-between align-items-center gap-2 mb-2">
                                        <div className="cal-detail-title mb-0">
                                            <i
                                                className="bi bi-journal-text text-primary"
                                                aria-hidden="true"
                                            />
                                            Logbook
                                        </div>
                                        <Link
                                            to={userLogbookLink}
                                            className="cal-inline-link"
                                            title="Buka halaman Logbook terfilter langsung ke tanggal ini"
                                        >
                                            Buka Logbook
                                            <i
                                                className="bi bi-arrow-up-right"
                                                aria-hidden="true"
                                            />
                                        </Link>
                                    </div>
                                    {detail.logbook ? (
                                        <Link
                                            to={userLogbookLink}
                                            className="cal-clickable-preview text-decoration-none d-block"
                                        >
                                            <span
                                                className={`badge mb-2 ${
                                                    detail.logbook.status ===
                                                    "approved"
                                                        ? "bg-success"
                                                        : detail.logbook
                                                                .status ===
                                                            "rejected"
                                                          ? "bg-danger"
                                                          : "bg-warning"
                                                }`}
                                            >
                                                {detail.logbook.status ===
                                                "approved"
                                                    ? "Disetujui"
                                                    : detail.logbook.status ===
                                                        "rejected"
                                                      ? "Ditolak"
                                                      : "Menunggu Review"}
                                            </span>
                                            <div className="fw-semibold small text-body mb-1">
                                                {detail.logbook.activity}
                                            </div>
                                            {detail.logbook.description && (
                                                <div className="small text-secondary cal-clamp-3">
                                                    {detail.logbook.description}
                                                </div>
                                            )}
                                            {detail.logbook.review_notes && (
                                                <div
                                                    className="rounded-2 p-2 mt-2 small"
                                                    style={{
                                                        backgroundColor:
                                                            detail.logbook
                                                                .status ===
                                                            "rejected"
                                                                ? "var(--danger-soft)"
                                                                : "var(--success-soft)",
                                                        color:
                                                            detail.logbook
                                                                .status ===
                                                            "rejected"
                                                                ? "var(--danger-soft-text)"
                                                                : "var(--success-soft-text)",
                                                    }}
                                                >
                                                    <strong>Catatan: </strong>
                                                    {
                                                        detail.logbook
                                                            .review_notes
                                                    }
                                                    {detail.logbook
                                                        .reviewer && (
                                                        <div className="text-secondary mt-1">
                                                            Oleh:{" "}
                                                            {formatRoleName(
                                                                detail.logbook
                                                                    .reviewer,
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </Link>
                                    ) : (
                                        <div className="d-flex flex-column gap-2">
                                            <div className="small text-muted">
                                                {holiday
                                                    ? "Hari libur — tidak wajib mengisi logbook."
                                                    : !isWorkingDay
                                                      ? "Hari non-kerja."
                                                      : detail.leave?.status ===
                                                          "approved"
                                                        ? "Sedang izin yang disetujui."
                                                        : "Belum mengisi logbook pada tanggal ini."}
                                            </div>
                                            {role === "user" &&
                                                isToday &&
                                                detail.attendance &&
                                                detail.attendance.status !==
                                                    "absent" && (
                                                    <Link
                                                        to={buildCalendarModuleLink(
                                                            "user",
                                                            "logbook",
                                                            {
                                                                date: selectedDate,
                                                                action: "create",
                                                            },
                                                        )}
                                                        className="btn btn-sm btn-primary align-self-start"
                                                    >
                                                        <i
                                                            className="bi bi-plus-lg me-1"
                                                            aria-hidden="true"
                                                        />
                                                        Isi Logbook Hari Ini
                                                    </Link>
                                                )}
                                        </div>
                                    )}
                                </div>

                                {/* Perijinan */}
                                {renderSingleUserLeaveCard()}

                                {role === "admin" && !holiday && (
                                    <Link
                                        to={adminHolidayAddLink}
                                        className="btn btn-sm btn-outline-secondary w-100"
                                    >
                                        <i
                                            className="bi bi-calendar-plus me-1"
                                            aria-hidden="true"
                                        />
                                        Jadikan Hari Libur
                                    </Link>
                                )}
                            </div>
                        ) : (
                            /* ================= TEAM / ORG DETAIL ================= */
                            <div>
                                {/* Attendance Progress Bar */}
                                {isWorkingDay &&
                                    !holiday &&
                                    totalMembers > 0 && (
                                        <div className="cal-detail-block mb-3">
                                            <div className="d-flex justify-content-between align-items-center small mb-1">
                                                <span className="fw-semibold">
                                                    Tingkat Kehadiran
                                                </span>
                                                <strong className="tabular-nums">
                                                    {presentCount}/
                                                    {totalMembers} (
                                                    {attendanceRate}%)
                                                </strong>
                                            </div>
                                            <div
                                                className="progress"
                                                style={{ height: "7px" }}
                                            >
                                                <div
                                                    className={`progress-bar ${
                                                        attendanceRate >= 85
                                                            ? "bg-success"
                                                            : attendanceRate >=
                                                                60
                                                              ? "bg-warning"
                                                              : "bg-danger"
                                                    }`}
                                                    style={{
                                                        width: `${attendanceRate}%`,
                                                    }}
                                                />
                                            </div>

                                            <div className="cal-mini-stats mt-3">
                                                <div>
                                                    <strong className="text-success">
                                                        {onTimeCount}
                                                    </strong>
                                                    <span>Tepat</span>
                                                </div>
                                                <div>
                                                    <strong className="text-warning">
                                                        {lateCount}
                                                    </strong>
                                                    <span>Telat</span>
                                                </div>
                                                <div>
                                                    <strong className="text-primary">
                                                        {leaveApprovedCount}
                                                    </strong>
                                                    <span>Izin</span>
                                                </div>
                                                <div>
                                                    <strong className="text-danger">
                                                        {absentCount}
                                                    </strong>
                                                    <span>Alpha</span>
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                {/* Tabbed Member Breakdown */}
                                <div
                                    className="cal-inspector-tabs"
                                    role="tablist"
                                >
                                    {[
                                        {
                                            id: "present",
                                            label: `Hadir (${teamAttendances.length})`,
                                            pending: 0,
                                        },
                                        {
                                            id: "absent",
                                            label: `Alpha (${teamAbsent.length})`,
                                            pending: 0,
                                        },
                                        {
                                            id: "logbook",
                                            label: `Logbook (${teamLogbooks.length})`,
                                            pending: pendingLogbookCount,
                                        },
                                        {
                                            id: "leave",
                                            label: `Izin (${teamLeaves.length})`,
                                            pending: pendingLeaveCount,
                                        },
                                    ].map((t) => (
                                        <button
                                            key={t.id}
                                            type="button"
                                            role="tab"
                                            aria-selected={activeTab === t.id}
                                            className={`cal-inspector-tab ${
                                                activeTab === t.id
                                                    ? "active"
                                                    : ""
                                            }`}
                                            onClick={() => setActiveTab(t.id)}
                                        >
                                            <span>{t.label}</span>
                                            {t.pending > 0 && (
                                                <span
                                                    className="cal-tab-dot"
                                                    title={`${t.pending} menunggu review`}
                                                    aria-label={`${t.pending} menunggu review`}
                                                />
                                            )}
                                        </button>
                                    ))}
                                </div>

                                <div className="cal-inspector-list">
                                    {activeTab === "present" &&
                                        (teamAttendances.length === 0 ? (
                                            <div className="text-muted small text-center py-3">
                                                Tidak ada presensi tercatat.
                                            </div>
                                        ) : (
                                            teamAttendances.map((att) => (
                                                <Link
                                                    key={att.id}
                                                    to={buildCalendarModuleLink(
                                                        role,
                                                        "attendance",
                                                        {
                                                            date: selectedDate,
                                                            user_id:
                                                                att.user_id ||
                                                                att.user?.id,
                                                            division_id:
                                                                role === "admin"
                                                                    ? divisionId
                                                                    : undefined,
                                                            open: att.id,
                                                        },
                                                    )}
                                                    className="cal-list-row cal-list-row-link"
                                                    title="Buka detail presensi di halaman Presensi"
                                                >
                                                    <div className="min-w-0">
                                                        <div className="fw-semibold small text-break text-body">
                                                            {att.user?.name ||
                                                                "-"}
                                                        </div>
                                                        <div className="text-muted cal-subline">
                                                            {att.check_in_time?.slice(
                                                                0,
                                                                5,
                                                            ) || "—"}{" "}
                                                            –{" "}
                                                            {att.check_out_time?.slice(
                                                                0,
                                                                5,
                                                            ) || "—"}
                                                            {att.user?.division
                                                                ?.name
                                                                ? ` • ${att.user.division.name}`
                                                                : ""}
                                                        </div>
                                                    </div>
                                                    <div className="d-flex align-items-center gap-1 flex-shrink-0">
                                                        <span
                                                            className={`badge ${
                                                                att.status ===
                                                                "late"
                                                                    ? "bg-warning"
                                                                    : "bg-success"
                                                            }`}
                                                        >
                                                            {att.status ===
                                                            "late"
                                                                ? "Telat"
                                                                : "Tepat"}
                                                        </span>
                                                        <i
                                                            className="bi bi-chevron-right cal-row-chevron"
                                                            aria-hidden="true"
                                                        />
                                                    </div>
                                                </Link>
                                            ))
                                        ))}

                                    {activeTab === "absent" &&
                                        (teamAbsent.length === 0 ? (
                                            <div className="text-muted small text-center py-3">
                                                Tidak ada anggota alpha.
                                            </div>
                                        ) : (
                                            teamAbsent.map((m) => (
                                                <Link
                                                    key={m.id}
                                                    to={buildCalendarModuleLink(
                                                        role,
                                                        "attendance",
                                                        {
                                                            date: selectedDate,
                                                            user_id: m.id,
                                                            status: "absent",
                                                            division_id:
                                                                role === "admin"
                                                                    ? divisionId
                                                                    : undefined,
                                                        },
                                                    )}
                                                    className="cal-list-row cal-list-row-link"
                                                    title="Filter presensi alpha untuk anggota ini"
                                                >
                                                    <div className="min-w-0">
                                                        <div className="fw-semibold small text-break text-body">
                                                            {m.name}
                                                        </div>
                                                        {m.division && (
                                                            <div className="text-muted cal-subline">
                                                                {m.division}
                                                            </div>
                                                        )}
                                                    </div>
                                                    <div className="d-flex align-items-center gap-1 flex-shrink-0">
                                                        <span className="badge bg-danger">
                                                            Alpha
                                                        </span>
                                                        <i
                                                            className="bi bi-chevron-right cal-row-chevron"
                                                            aria-hidden="true"
                                                        />
                                                    </div>
                                                </Link>
                                            ))
                                        ))}

                                    {activeTab === "logbook" &&
                                        (teamLogbooks.length === 0 ? (
                                            <div className="text-muted small text-center py-3">
                                                Belum ada logbook pada tanggal
                                                ini.
                                            </div>
                                        ) : (
                                            teamLogbooks.map((lb) => (
                                                <Link
                                                    key={lb.id}
                                                    to={buildCalendarModuleLink(
                                                        role,
                                                        "logbook",
                                                        {
                                                            date: selectedDate,
                                                            user_id:
                                                                lb.user_id ||
                                                                lb.user?.id,
                                                            division_id:
                                                                role === "admin"
                                                                    ? divisionId
                                                                    : undefined,
                                                            open: lb.id,
                                                        },
                                                    )}
                                                    className="cal-list-row cal-list-row-link"
                                                    title="Buka dan filter langsung ke logbook ini"
                                                >
                                                    <div className="min-w-0">
                                                        <div className="fw-semibold small text-break text-body">
                                                            {lb.user?.name ||
                                                                "-"}
                                                        </div>
                                                        <div className="text-muted cal-subline text-break">
                                                            {lb.activity ||
                                                                lb.description ||
                                                                "-"}
                                                        </div>
                                                    </div>
                                                    <div className="d-flex align-items-center gap-1 flex-shrink-0">
                                                        <span
                                                            className={`badge ${
                                                                lb.status ===
                                                                "approved"
                                                                    ? "bg-success"
                                                                    : lb.status ===
                                                                        "rejected"
                                                                      ? "bg-danger"
                                                                      : "bg-warning"
                                                            }`}
                                                        >
                                                            {lb.status ===
                                                            "approved"
                                                                ? "Disetujui"
                                                                : lb.status ===
                                                                    "rejected"
                                                                  ? "Ditolak"
                                                                  : "Pending"}
                                                        </span>
                                                        <i
                                                            className="bi bi-chevron-right cal-row-chevron"
                                                            aria-hidden="true"
                                                        />
                                                    </div>
                                                </Link>
                                            ))
                                        ))}

                                    {activeTab === "leave" &&
                                        (teamLeaves.length === 0 ? (
                                            <div className="text-muted small text-center py-3">
                                                Tidak ada pengajuan izin pada
                                                tanggal ini.
                                            </div>
                                        ) : (
                                            teamLeaves.map((lv) => (
                                                <Link
                                                    key={lv.id}
                                                    to={buildCalendarModuleLink(
                                                        role,
                                                        "leave",
                                                        {
                                                            date: selectedDate,
                                                            user_id:
                                                                lv.user_id ||
                                                                lv.user?.id,
                                                            division_id:
                                                                role === "admin"
                                                                    ? divisionId
                                                                    : undefined,
                                                            open: lv.id,
                                                        },
                                                    )}
                                                    className="cal-list-row cal-list-row-link"
                                                    title="Buka dan filter langsung ke pengajuan izin ini"
                                                >
                                                    <div className="min-w-0">
                                                        <div className="fw-semibold small text-break text-body">
                                                            {lv.user?.name ||
                                                                "-"}
                                                        </div>
                                                        <div className="text-muted cal-subline text-break">
                                                            {getLeaveTypeLabel(
                                                                lv.type,
                                                            )}
                                                            {lv.reason
                                                                ? ` • ${lv.reason}`
                                                                : ""}
                                                        </div>
                                                    </div>
                                                    <div className="d-flex align-items-center gap-1 flex-shrink-0">
                                                        <span
                                                            className={`badge ${
                                                                lv.status ===
                                                                "approved"
                                                                    ? "bg-success"
                                                                    : lv.status ===
                                                                        "rejected"
                                                                      ? "bg-danger"
                                                                      : "bg-warning"
                                                            }`}
                                                        >
                                                            {lv.status ===
                                                            "approved"
                                                                ? "Disetujui"
                                                                : lv.status ===
                                                                    "rejected"
                                                                  ? "Ditolak"
                                                                  : "Pending"}
                                                        </span>
                                                        <i
                                                            className="bi bi-chevron-right cal-row-chevron"
                                                            aria-hidden="true"
                                                        />
                                                    </div>
                                                </Link>
                                            ))
                                        ))}
                                </div>

                                {/* Contextual Action Footer */}
                                <div className="cal-inspector-footer mt-3 pt-2 border-top d-flex flex-column gap-2">
                                    <Link
                                        to={tabFooterMeta[activeTab].to}
                                        className="btn btn-sm btn-outline-primary w-100 d-inline-flex align-items-center justify-content-center gap-1"
                                    >
                                        <i
                                            className={`bi ${tabFooterMeta[activeTab].icon}`}
                                            aria-hidden="true"
                                        />
                                        <span>
                                            {tabFooterMeta[activeTab].label}
                                        </span>
                                        <i
                                            className="bi bi-arrow-up-right ms-1"
                                            aria-hidden="true"
                                        />
                                    </Link>

                                    {role === "admin" && !holiday && (
                                        <Link
                                            to={adminHolidayAddLink}
                                            className="btn btn-sm btn-outline-secondary w-100 d-inline-flex align-items-center justify-content-center gap-1"
                                        >
                                            <i
                                                className="bi bi-calendar-plus"
                                                aria-hidden="true"
                                            />
                                            <span>Jadikan Hari Libur</span>
                                        </Link>
                                    )}
                                </div>
                            </div>
                        )}
                    </>
                )}
            </div>
        </div>
    );
};

export default CalendarDateInspector;

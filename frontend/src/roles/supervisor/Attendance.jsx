import React, { useState, useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import axiosInstance from "../../utils/axiosInstance";
import { getAvatarUrl, getImageUrl } from "../../utils/Constant";
import { getJakartaDate } from "../../utils/dateUtils";
import { parseModuleDeepLink } from "../../utils/calendarDeepLink";
import toast from "react-hot-toast";
import { Button, Badge, Form, OverlayTrigger, Tooltip } from "react-bootstrap";
import AttendanceDetailModal from "../../components/AttendanceDetailModal";
import AdvancedFilters from "../../components/common/AdvancedFilters";

const Attendance = () => {
    const [searchParams, setSearchParams] = useSearchParams();
    const initialDeepLink = parseModuleDeepLink(searchParams, [
        "present",
        "late",
        "absent",
        "holiday",
    ]);
    const openedRecordRef = useRef(null);

    const [attendances, setAttendances] = useState([]);
    const [loading, setLoading] = useState(true);

    // Enhanced Filters (supports ?date=, ?date_from=, ?date_to=, ?status=, ?user_id=, ?open=)
    const [filters, setFilters] = useState({
        work_type: "all",
        date_from: initialDeepLink.dateFrom,
        date_to: initialDeepLink.dateTo,
        status: initialDeepLink.status || "all",
        periode: "",
        sumber_magang: "",
    });

    const [selectedUserIds, setSelectedUserIds] = useState(
        initialDeepLink.userIds,
    );

    const [showDetailModal, setShowDetailModal] = useState(false);
    const [selectedAttendance, setSelectedAttendance] = useState(null);

    // Pagination state
    const [page, setPage] = useState(1);
    const [pagination, setPagination] = useState(null);
    const [activeQuickDate, setActiveQuickDate] = useState("");

    // Stats
    const [stats, setStats] = useState({
        total: 0,
        present: 0,
        late: 0,
        absent: 0,
        onsite: 0,
        offsite: 0,
    });

    useEffect(() => {
        const dl = parseModuleDeepLink(searchParams, [
            "present",
            "late",
            "absent",
            "holiday",
            "all",
        ]);
        if (dl.hasDateFilter || dl.status) {
            setFilters((prev) => ({
                ...prev,
                ...(dl.hasDateFilter
                    ? { date_from: dl.dateFrom, date_to: dl.dateTo }
                    : {}),
                ...(dl.status ? { status: dl.status } : {}),
            }));
            setPage(1);
        }
        if (dl.userIds.length > 0) {
            setSelectedUserIds(dl.userIds);
            setPage(1);
        }
    }, [searchParams]);

    useEffect(() => {
        const dl = parseModuleDeepLink(searchParams);
        if (
            dl.openId &&
            openedRecordRef.current !== dl.openId &&
            attendances.length > 0
        ) {
            const match = attendances.find((a) => Number(a.id) === dl.openId);
            if (match) {
                openedRecordRef.current = dl.openId;
                setSelectedAttendance(match);
                setShowDetailModal(true);
            }
        }
    }, [attendances, searchParams]);

    useEffect(() => {
        fetchAttendances();
    }, [
        filters.work_type,
        filters.status,
        filters.date_from,
        filters.date_to,
        filters.periode,
        filters.sumber_magang,
        selectedUserIds,
        page,
    ]);

    const fetchAttendances = async () => {
        try {
            setLoading(true);
            const params = {
                page,
                limit: 20,
            };

            if (filters.work_type !== "all") {
                params.work_type = filters.work_type;
            }
            if (filters.status !== "all") {
                params.status = filters.status;
            }
            if (filters.date_from) {
                params.date_from = filters.date_from;
            }
            if (filters.date_to) {
                params.date_to = filters.date_to;
            }
            if (filters.periode) {
                params.periode = filters.periode;
            }
            if (filters.sumber_magang) {
                params.sumber_magang = filters.sumber_magang;
            }
            if (selectedUserIds.length > 0) {
                params.user_ids = selectedUserIds.join(",");
            }

            const response = await axiosInstance.get("/supervisor/attendance", {
                params,
            });

            const data = response.data.data || [];
            setAttendances(data);
            setPagination(response.data.pagination);

            const apiStats = response.data.stats;
            if (apiStats) {
                setStats({
                    total: apiStats.total ?? 0,
                    present: apiStats.present ?? 0,
                    late: apiStats.late ?? 0,
                    absent: apiStats.absent ?? 0,
                    onsite: apiStats.onsite ?? 0,
                    offsite: apiStats.offsite ?? 0,
                });
            } else {
                setStats({
                    total: response.data.pagination?.total_records || data.length,
                    present: data.filter((a) => a.status === "present").length,
                    late: data.filter((a) => a.status === "late").length,
                    absent: data.filter((a) => a.status === "absent").length,
                    onsite: data.filter((a) => a.work_type === "onsite").length,
                    offsite: data.filter((a) => a.work_type === "offsite").length,
                });
            }
        } catch (error) {
            console.error("Error fetching attendances:", error);
            toast.error("Gagal memuat data presensi");
        } finally {
            setLoading(false);
        }
    };

    const handleShowDetail = (attendance) => {
        setSelectedAttendance(attendance);
        setShowDetailModal(true);
    };

    const handleCloseDetail = () => {
        setShowDetailModal(false);
        setSelectedAttendance(null);
    };

    const handleFilterChange = (key, value) => {
        setFilters((prev) => ({ ...prev, [key]: value }));
        if (key === "date_from" || key === "date_to") {
            setActiveQuickDate("");
        }
        if (key !== "user_name") {
            setPage(1); // Reset to page 1 when changing filters
        }
    };

    const handleResetFilters = () => {
        setFilters({
            work_type: "all",
            date_from: "",
            date_to: "",
            status: "all",
            periode: "",
            sumber_magang: "",
        });
        setSelectedUserIds([]);
        setActiveQuickDate("");
        setPage(1);
        if (searchParams.toString()) {
            setSearchParams({}, { replace: true });
        }
    };

    const handleStatCardFilter = (field, value) => {
        setFilters((prev) => {
            if (field === "reset") {
                return { ...prev, status: "all", work_type: "all" };
            }
            return {
                ...prev,
                [field]: prev[field] === value ? "all" : value,
            };
        });
        setPage(1);
    };

    // Quick date filters
    const handleQuickDate = (type) => {
        const today = new Date();
        let startDate, endDate;

        switch (type) {
            case "today":
                startDate = endDate = new Date();
                break;
            case "thisWeek": {
                const dayOfWeek = today.getDay();
                const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
                startDate = new Date(today);
                startDate.setDate(today.getDate() + diffToMonday);
                endDate = new Date(startDate);
                endDate.setDate(startDate.getDate() + 6);
                break;
            }
            case "thisMonth":
                startDate = new Date(today.getFullYear(), today.getMonth(), 1);
                endDate = new Date(
                    today.getFullYear(),
                    today.getMonth() + 1,
                    0,
                );
                break;
            case "thisYear":
                startDate = new Date(today.getFullYear(), 0, 1);
                endDate = new Date(today.getFullYear(), 11, 31);
                break;
            default:
                return;
        }

        setFilters((prev) => ({
            ...prev,
            date_from: getJakartaDate(startDate),
            date_to: getJakartaDate(endDate),
        }));
        setActiveQuickDate(type);
        setPage(1);
    };

    const getWorkTypeBadge = (workType) => {
        const badges = {
            onsite: { bg: "primary", text: "Onsite", icon: "building" },
            offsite: { bg: "warning", text: "Offsite", icon: "geo-alt" },
        };
        return (
            badges[workType] || {
                bg: "secondary",
                text: workType,
                icon: "question-circle",
            }
        );
    };

    const getStatusBadge = (status) => {
        const badges = {
            present: { bg: "success", icon: "check-circle", text: "Hadir" },
            late: { bg: "warning", icon: "clock", text: "Terlambat" },
            absent: { bg: "danger", icon: "x-circle", text: "Tidak Hadir" },
            excused: { bg: "info", icon: "info-circle", text: "Izin" },
            holiday: { bg: "danger", icon: "calendar-event", text: "Hari Libur" },
        };
        return (
            badges[status] || {
                bg: "secondary",
                icon: "question",
                text: status,
            }
        );
    };

    return (
        <div className="supervisor-attendance">
            {/* Header */}
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-4">
                <div>
                    <nav aria-label="breadcrumb" className="mb-1">
                        <span className="small text-primary fw-medium">
                            Home <span className="mx-1">&raquo;</span> Presensi Tim
                        </span>
                    </nav>
                    <h1 className="page-title mb-1">Riwayat Presensi</h1>
                    <p className="page-desc mb-0">
                        Monitor riwayat presensi anggota divisi Anda
                    </p>
                </div>
                <Button
                    variant="outline-primary"
                    size="sm"
                    onClick={fetchAttendances}
                    disabled={loading}
                >
                    <i className="bi bi-arrow-clockwise" aria-hidden="true"></i>
                    Refresh
                </Button>
            </div>

            {/* Stats Cards — Highlighted Responsive Grid (Interactive Filter) */}
            <div className="row g-3 mb-4">
                <div className="col-6 col-md-4 col-xl-2">
                    <button
                        type="button"
                        className={`stat-card stat-highlight-blue h-100 ${filters.status === "all" && filters.work_type === "all" ? "is-active" : ""}`}
                        onClick={() => handleStatCardFilter("reset")}
                        aria-pressed={filters.status === "all" && filters.work_type === "all"}
                        title="Tampilkan semua presensi"
                    >
                        <div className="d-flex align-items-center gap-3">
                            <span className="stat-icon-chip" aria-hidden="true">
                                <i className="bi bi-list-check"></i>
                            </span>
                            <div>
                                <small className="text-muted d-block">Total</small>
                                <h4 className="mb-0 fw-bold">{stats.total}</h4>
                            </div>
                        </div>
                    </button>
                </div>
                <div className="col-6 col-md-4 col-xl-2">
                    <button
                        type="button"
                        className={`stat-card stat-highlight-green h-100 ${filters.status === "present" ? "is-active" : ""}`}
                        onClick={() => handleStatCardFilter("status", "present")}
                        aria-pressed={filters.status === "present"}
                        title="Filter status Hadir"
                    >
                        <div className="d-flex align-items-center gap-3">
                            <span className="stat-icon-chip chip-success" aria-hidden="true">
                                <i className="bi bi-check-circle"></i>
                            </span>
                            <div>
                                <small className="text-muted d-block">Hadir</small>
                                <h4 className="mb-0 fw-bold text-success">{stats.present}</h4>
                            </div>
                        </div>
                    </button>
                </div>
                <div className="col-6 col-md-4 col-xl-2">
                    <button
                        type="button"
                        className={`stat-card stat-highlight-orange h-100 ${filters.status === "late" ? "is-active" : ""}`}
                        onClick={() => handleStatCardFilter("status", "late")}
                        aria-pressed={filters.status === "late"}
                        title="Filter status Terlambat"
                    >
                        <div className="d-flex align-items-center gap-3">
                            <span className="stat-icon-chip chip-warning" aria-hidden="true">
                                <i className="bi bi-clock-history"></i>
                            </span>
                            <div>
                                <small className="text-muted d-block">Terlambat</small>
                                <h4 className="mb-0 fw-bold text-warning">{stats.late}</h4>
                            </div>
                        </div>
                    </button>
                </div>
                <div className="col-6 col-md-4 col-xl-2">
                    <button
                        type="button"
                        className={`stat-card stat-highlight-rose h-100 ${filters.status === "absent" ? "is-active" : ""}`}
                        onClick={() => handleStatCardFilter("status", "absent")}
                        aria-pressed={filters.status === "absent"}
                        title="Filter status Tidak Hadir"
                    >
                        <div className="d-flex align-items-center gap-3">
                            <span className="stat-icon-chip chip-danger" aria-hidden="true">
                                <i className="bi bi-x-circle"></i>
                            </span>
                            <div>
                                <small className="text-muted d-block">Tidak Hadir</small>
                                <h4 className="mb-0 fw-bold text-danger">{stats.absent}</h4>
                            </div>
                        </div>
                    </button>
                </div>
                <div className="col-6 col-md-4 col-xl-2">
                    <button
                        type="button"
                        className={`stat-card stat-highlight-green h-100 ${filters.work_type === "onsite" ? "is-active" : ""}`}
                        onClick={() => handleStatCardFilter("work_type", "onsite")}
                        aria-pressed={filters.work_type === "onsite"}
                        title="Filter tipe kerja Onsite"
                    >
                        <div className="d-flex align-items-center gap-3">
                            <span className="stat-icon-chip chip-success" aria-hidden="true">
                                <i className="bi bi-building"></i>
                            </span>
                            <div>
                                <small className="text-muted d-block">Onsite</small>
                                <h4 className="mb-0 fw-bold">{stats.onsite}</h4>
                            </div>
                        </div>
                    </button>
                </div>
                <div className="col-6 col-md-4 col-xl-2">
                    <button
                        type="button"
                        className={`stat-card stat-highlight-blue h-100 ${filters.work_type === "offsite" ? "is-active" : ""}`}
                        onClick={() => handleStatCardFilter("work_type", "offsite")}
                        aria-pressed={filters.work_type === "offsite"}
                        title="Filter tipe kerja Offsite"
                    >
                        <div className="d-flex align-items-center gap-3">
                            <span className="stat-icon-chip" aria-hidden="true">
                                <i className="bi bi-house-door"></i>
                            </span>
                            <div>
                                <small className="text-muted d-block">Offsite</small>
                                <h4 className="mb-0 fw-bold">{stats.offsite}</h4>
                            </div>
                        </div>
                    </button>
                </div>
            </div>

            {/* Filters */}
            <div className="card border-0 shadow-sm mb-4">
                <div className="card-body">
                    <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                        <h5 className="card-title mb-0 fs-6 fw-bold">
                            <i className="bi bi-funnel text-primary me-2" aria-hidden="true"></i>
                            Filter Data
                        </h5>
                        <div className="d-flex gap-2 flex-wrap">
                            <OverlayTrigger placement="top" overlay={<Tooltip>Tampilkan data hari ini</Tooltip>}>
                                <button
                                    type="button"
                                    className={`btn btn-sm ${activeQuickDate === "today" ? "btn-primary" : "btn-outline-primary"}`}
                                    onClick={() => handleQuickDate("today")}
                                >
                                    <i className="bi bi-calendar-day me-1"></i> Hari Ini
                                </button>
                            </OverlayTrigger>
                            <OverlayTrigger placement="top" overlay={<Tooltip>Tampilkan data minggu ini</Tooltip>}>
                                <button
                                    type="button"
                                    className={`btn btn-sm ${activeQuickDate === "thisWeek" ? "btn-primary" : "btn-outline-primary"}`}
                                    onClick={() => handleQuickDate("thisWeek")}
                                >
                                    <i className="bi bi-calendar-week me-1"></i> Minggu Ini
                                </button>
                            </OverlayTrigger>
                            <OverlayTrigger placement="top" overlay={<Tooltip>Tampilkan data bulan ini</Tooltip>}>
                                <button
                                    type="button"
                                    className={`btn btn-sm ${activeQuickDate === "thisMonth" ? "btn-primary" : "btn-outline-primary"}`}
                                    onClick={() => handleQuickDate("thisMonth")}
                                >
                                    <i className="bi bi-calendar-month me-1"></i> Bulan Ini
                                </button>
                            </OverlayTrigger>
                            <OverlayTrigger placement="top" overlay={<Tooltip>Tampilkan data tahun ini</Tooltip>}>
                                <button
                                    type="button"
                                    className={`btn btn-sm ${activeQuickDate === "thisYear" ? "btn-primary" : "btn-outline-primary"}`}
                                    onClick={() => handleQuickDate("thisYear")}
                                >
                                    <i className="bi bi-calendar-range me-1"></i> Tahun Ini
                                </button>
                            </OverlayTrigger>
                        </div>
                    </div>
                    
                    <AdvancedFilters
                        filters={filters}
                        setFilters={setFilters}
                        selectedUserIds={selectedUserIds}
                        setSelectedUserIds={setSelectedUserIds}
                        showDivision={false}
                        showPeriode={true}
                        showUser={true}
                        showSumberMagang={true}
                        role="supervisor"
                    />

                    <div className="row g-2 g-md-3 mt-2 align-items-end">
                        <div className="col-6 col-md-2">
                            <label className="form-label small fw-semibold mb-1">
                                Tipe Kerja
                            </label>
                            <Form.Select
                                size="sm"
                                value={filters.work_type}
                                onChange={(e) =>
                                    handleFilterChange(
                                        "work_type",
                                        e.target.value
                                    )
                                }
                            >
                                <option value="all">Semua</option>
                                <option value="onsite">Onsite</option>
                                <option value="offsite">Offsite</option>
                            </Form.Select>
                        </div>
                        <div className="col-6 col-md-2">
                            <label className="form-label small fw-semibold mb-1">
                                Status Kehadiran
                            </label>
                            <Form.Select
                                size="sm"
                                value={filters.status}
                                onChange={(e) =>
                                    handleFilterChange("status", e.target.value)
                                }
                            >
                                <option value="all">Semua</option>
                                <option value="present">Hadir</option>
                                <option value="late">Terlambat</option>
                                <option value="absent">Tidak Hadir</option>
                            </Form.Select>
                        </div>
                        <div className="col-6 col-md-3">
                            <label className="form-label small fw-semibold mb-1">
                                Dari Tanggal
                            </label>
                            <Form.Control
                                size="sm"
                                type="date"
                                value={filters.date_from}
                                onChange={(e) =>
                                    handleFilterChange(
                                        "date_from",
                                        e.target.value
                                    )
                                }
                            />
                        </div>
                        <div className="col-6 col-md-3">
                            <label className="form-label small fw-semibold mb-1">
                                Sampai Tanggal
                            </label>
                            <Form.Control
                                size="sm"
                                type="date"
                                value={filters.date_to}
                                onChange={(e) =>
                                    handleFilterChange(
                                        "date_to",
                                        e.target.value
                                    )
                                }
                            />
                        </div>
                        <div className="col-12 col-md-2">
                            <Button
                                variant="outline-danger"
                                size="sm"
                                className="w-100"
                                onClick={handleResetFilters}
                            >
                                <i className="bi bi-arrow-counterclockwise" aria-hidden="true"></i>
                                Reset Filter
                            </Button>
                        </div>
                    </div>
                </div>
            </div>

            {/* Table */}
            <div className="card border-0 shadow-sm">
                <div className="card-body p-0">
                    {loading ? (
                        <div className="text-center py-5">
                            <div
                                className="spinner-border text-primary"
                                role="status"
                            >
                                <span className="visually-hidden">
                                    Loading...
                                </span>
                            </div>
                            <p className="text-muted mt-3">
                                Memuat data presensi...
                            </p>
                        </div>
                    ) : attendances.length === 0 ? (
                        <div className="text-center py-5">
                            <i className="bi bi-inbox display-1 text-muted"></i>
                            <p className="text-muted mt-3">
                                Tidak ada data presensi
                            </p>
                            {(filters.user_name ||
                                filters.date_from ||
                                filters.date_to) && (
                                    <Button
                                        variant="outline-primary"
                                        size="sm"
                                        onClick={handleResetFilters}
                                    >
                                        Reset Filter
                                    </Button>
                                )}
                        </div>
                    ) : (
                        <>
                            <div className="table-responsive d-none d-md-block">
                                <table className="table table-hover align-middle mb-0">
                                    <thead className="table-light">
                                        <tr>
                                            <th>Karyawan</th>
                                            <th>Tanggal</th>
                                            <th>Waktu</th>
                                            <th>Keterangan Check-in</th>
                                            <th>Keterangan Check-out</th>
                                            <th>Status</th>
                                            <th className="text-center">
                                                Aksi
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {attendances.map((attendance) => {
                                            const statusBadge = getStatusBadge(
                                                attendance.status
                                            );
                                            return (
                                                <tr key={attendance.id}>
                                                    <td>
                                                        <div className="d-flex align-items-center">
                                                            <img
                                                                src={getAvatarUrl(
                                                                    attendance.user
                                                                )}
                                                                alt={
                                                                    attendance
                                                                        .user
                                                                        ?.name
                                                                }
                                                                className="rounded-circle me-3"
                                                                style={{
                                                                    width: "40px",
                                                                    height: "40px",
                                                                    objectFit:
                                                                        "cover",
                                                                }}
                                                                onError={(
                                                                    e
                                                                ) => {
                                                                    e.target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                                                                        attendance
                                                                            .user
                                                                            ?.name ||
                                                                        "User"
                                                                    )}&background=random&color=fff&size=128`;
                                                                }}
                                                            />
                                                            <div>
                                                                <div className="fw-semibold">
                                                                    {attendance
                                                                        .user
                                                                        ?.name ||
                                                                        "-"}
                                                                </div>
                                                                <small className="text-muted">
                                                                    {attendance
                                                                        .user
                                                                        ?.email ||
                                                                        "-"}
                                                                </small>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td>
                                                        <div>
                                                            <div className="fw-semibold">
                                                                {new Date(
                                                                    attendance.date
                                                                ).toLocaleDateString(
                                                                    "id-ID",
                                                                    {
                                                                        weekday:
                                                                            "short",
                                                                        day: "2-digit",
                                                                        month: "short",
                                                                        year: "numeric",
                                                                    }
                                                                )}
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td>
                                                        <div>
                                                            <div className="d-flex align-items-center mb-1">
                                                                <i className="bi bi-box-arrow-in-right text-success me-2"></i>
                                                                <span className="fw-semibold">
                                                                    {attendance.check_in_time ||
                                                                        "-"}
                                                                </span>
                                                            </div>
                                                            <div className="d-flex align-items-center">
                                                                <i className="bi bi-box-arrow-right text-danger me-2"></i>
                                                                <span className="fw-semibold">
                                                                    {attendance.check_out_time ||
                                                                        "Belum"}
                                                                </span>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    {/* Keterangan Check-in */}
                                                    <td>
                                                        {attendance.check_in_time ? (
                                                            <div style={{ minWidth: "160px" }}>
                                                                {/* Badge ONSITE / OFFSITE */}
                                                                <span className={`badge bg-${attendance.work_type === 'onsite' ? 'primary' : 'warning text-dark'} me-1`}>
                                                                    <i className={`bi bi-${attendance.work_type === 'onsite' ? 'building' : 'house-door'} me-1`}></i>
                                                                    {attendance.work_type === 'onsite' ? 'ONSITE' : 'OFFSITE'}
                                                                </span>
                                                                {attendance.work_type !== 'onsite' && (
                                                                    <div className="mt-1">
                                                                        <span className="small" title={attendance.offsite_reason || ""}>
                                                                            {attendance.offsite_reason
                                                                                ? (attendance.offsite_reason.length > 30
                                                                                    ? attendance.offsite_reason.substring(0, 30) + "..."
                                                                                    : attendance.offsite_reason)
                                                                                : "Tidak ada keterangan"}
                                                                            {attendance.check_in_photo && (
                                                                                <i className="bi bi-image ms-1 text-primary" title="Bukti Foto"></i>
                                                                            )}
                                                                        </span>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        ) : attendance.status === "holiday" ? (
                                                            <span className="text-danger small fw-semibold">
                                                                {attendance.notes || "Hari Libur Nasional"}
                                                            </span>
                                                        ) : (
                                                            <span className="text-muted">-</span>
                                                        )}
                                                    </td>
                                                    
                                                    {/* Keterangan Check-out */}
                                                    <td>
                                                        {attendance.check_out_time ? (
                                                            <div style={{ minWidth: "160px" }}>
                                                                {/* Badge ONSITE / OFFSITE untuk checkout */}
                                                                <span className={`badge bg-${!attendance.checkout_offsite_reason && !attendance.check_out_photo ? 'primary' : 'warning text-dark'} me-1`}>
                                                                    <i className={`bi bi-${!attendance.checkout_offsite_reason && !attendance.check_out_photo ? 'building' : 'house-door'} me-1`}></i>
                                                                    {!attendance.checkout_offsite_reason && !attendance.check_out_photo ? 'ONSITE' : 'OFFSITE'}
                                                                </span>
                                                                {(attendance.checkout_offsite_reason || attendance.check_out_photo) && (
                                                                    <div className="mt-1">
                                                                        <span className="small" title={attendance.checkout_offsite_reason || ""}>
                                                                            {attendance.checkout_offsite_reason
                                                                                ? (attendance.checkout_offsite_reason.length > 30
                                                                                    ? attendance.checkout_offsite_reason.substring(0, 30) + "..."
                                                                                    : attendance.checkout_offsite_reason)
                                                                                : "Tidak ada keterangan"}
                                                                            {attendance.check_out_photo && (
                                                                                <i className="bi bi-image ms-1 text-primary" title="Bukti Foto"></i>
                                                                            )}
                                                                        </span>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        ) : (
                                                            <span className="text-muted">-</span>
                                                        )}
                                                    </td>
                                                    <td>
                                                        <Badge bg={statusBadge.bg}>
                                                            <i className={`bi bi-${statusBadge.icon} me-1`}></i>
                                                            {statusBadge.text}
                                                        </Badge>
                                                    </td>
                                                    <td className="text-center">
                                                        <Button
                                                            variant="outline-primary"
                                                            size="sm"
                                                            onClick={() =>
                                                                handleShowDetail(
                                                                    attendance
                                                                )
                                                            }
                                                        >
                                                            <i className="bi bi-eye me-1"></i>
                                                            Detail
                                                        </Button>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>

                            {/* Mobile Card List (Zero Horizontal Scroll on Phone) */}
                            <div className="attendance-mobile-list d-md-none">
                                {attendances.map((attendance) => {
                                    const statusBadge = getStatusBadge(
                                        attendance.status
                                    );
                                    return (
                                        <div
                                            key={attendance.id}
                                            className="attendance-mobile-card"
                                        >
                                            <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
                                                <div className="d-flex align-items-center gap-2 min-w-0">
                                                    <img
                                                        src={getAvatarUrl(
                                                            attendance.user
                                                        )}
                                                        alt={attendance.user?.name}
                                                        className="rounded-circle flex-shrink-0"
                                                        style={{
                                                            width: "36px",
                                                            height: "36px",
                                                            objectFit: "cover",
                                                        }}
                                                        onError={(e) => {
                                                            e.target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                                                                attendance.user?.name || "User"
                                                            )}&background=3899E6&color=fff&size=128`;
                                                        }}
                                                    />
                                                    <div className="min-w-0">
                                                        <div className="fw-semibold text-truncate">
                                                            {attendance.user?.name || "-"}
                                                        </div>
                                                        <small className="text-muted">
                                                            {new Date(
                                                                attendance.date
                                                            ).toLocaleDateString("id-ID", {
                                                                weekday: "short",
                                                                day: "2-digit",
                                                                month: "short",
                                                                year: "numeric",
                                                            })}
                                                        </small>
                                                    </div>
                                                </div>
                                                <Badge bg={statusBadge.bg}>
                                                    <i className={`bi bi-${statusBadge.icon} me-1`}></i>
                                                    {statusBadge.text}
                                                </Badge>
                                            </div>
                                            <div className="row g-2 mb-2 small">
                                                <div className="col-6">
                                                    <span className="text-muted d-block">Masuk</span>
                                                    <strong className="me-1">
                                                        {attendance.check_in_time || "-"}
                                                    </strong>
                                                    {attendance.check_in_time && (
                                                        <span className={`badge bg-${attendance.work_type === "onsite" ? "primary" : "warning"}`}>
                                                            {attendance.work_type === "onsite" ? "ONSITE" : "OFFSITE"}
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="col-6">
                                                    <span className="text-muted d-block">Pulang</span>
                                                    <strong>
                                                        {attendance.check_out_time || "Belum"}
                                                    </strong>
                                                </div>
                                            </div>
                                            <div className="d-flex justify-content-end">
                                                <Button
                                                    variant="outline-primary"
                                                    size="sm"
                                                    onClick={() =>
                                                        handleShowDetail(attendance)
                                                    }
                                                >
                                                    <i className="bi bi-eye me-1"></i>
                                                    Detail
                                                </Button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>

                            {/* Pagination */}
                            {pagination && pagination.total_pages > 1 && (
                                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 px-3 py-3 border-top">
                                    <div className="text-muted small">
                                        Menampilkan{" "}
                                        {(page - 1) * pagination.limit + 1} -{" "}
                                        {Math.min(
                                            page * pagination.limit,
                                            pagination.total_records
                                        )}{" "}
                                        dari {pagination.total_records} data
                                    </div>
                                    <nav>
                                        <ul className="pagination mb-0">
                                            <li
                                                className={`page-item ${!pagination.has_prev
                                                        ? "disabled"
                                                        : ""
                                                    }`}
                                            >
                                                <button
                                                    className="page-link"
                                                    onClick={() =>
                                                        setPage(page - 1)
                                                    }
                                                    disabled={
                                                        !pagination.has_prev
                                                    }
                                                >
                                                    <i className="bi bi-chevron-left"></i>
                                                </button>
                                            </li>

                                            {/* Page Numbers */}
                                            {Array.from(
                                                {
                                                    length: Math.min(
                                                        5,
                                                        pagination.total_pages
                                                    ),
                                                },
                                                (_, i) => {
                                                    let pageNum;
                                                    if (
                                                        pagination.total_pages <=
                                                        5
                                                    ) {
                                                        pageNum = i + 1;
                                                    } else if (page <= 3) {
                                                        pageNum = i + 1;
                                                    } else if (
                                                        page >=
                                                        pagination.total_pages -
                                                        2
                                                    ) {
                                                        pageNum =
                                                            pagination.total_pages -
                                                            4 +
                                                            i;
                                                    } else {
                                                        pageNum = page - 2 + i;
                                                    }

                                                    return (
                                                        <li
                                                            key={pageNum}
                                                            className={`page-item ${page === pageNum
                                                                    ? "active"
                                                                    : ""
                                                                }`}
                                                        >
                                                            <button
                                                                className="page-link"
                                                                onClick={() =>
                                                                    setPage(
                                                                        pageNum
                                                                    )
                                                                }
                                                            >
                                                                {pageNum}
                                                            </button>
                                                        </li>
                                                    );
                                                }
                                            )}

                                            <li
                                                className={`page-item ${!pagination.has_next
                                                        ? "disabled"
                                                        : ""
                                                    }`}
                                            >
                                                <button
                                                    className="page-link"
                                                    onClick={() =>
                                                        setPage(page + 1)
                                                    }
                                                    disabled={
                                                        !pagination.has_next
                                                    }
                                                >
                                                    <i className="bi bi-chevron-right"></i>
                                                </button>
                                            </li>
                                        </ul>
                                    </nav>
                                </div>
                            )}
                        </>
                    )}
                </div>
            </div>

            {/* Detail Modal */}
            <AttendanceDetailModal
                show={showDetailModal}
                onClose={handleCloseDetail}
                attendance={selectedAttendance}
                showUserInfo={true}
            />
        </div>
    );
};

export default Attendance;


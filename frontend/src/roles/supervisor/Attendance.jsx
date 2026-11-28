import React, { useState, useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import axiosInstance from "../../utils/axiosInstance";
import { getAvatarUrl, getImageUrl } from "../../utils/Constant";
import {
    getJakartaDate,
    formatDateDMY,
    getWeekdayLabel,
    getRowNumber,
} from "../../utils/dateUtils";
import { parseModuleDeepLink } from "../../utils/calendarDeepLink";
import {
    DATE_PRESETS_ADMIN,
    getDatePresetRange,
    detectDatePreset,
    normalizeDateBounds,
    formatShortDateRange,
    SUMBER_MAGANG_LABELS,
    useDebounce,
} from "../../utils/filterUtils";
import toast from "react-hot-toast";
import { Button, Badge, Form, OverlayTrigger, Tooltip } from "react-bootstrap";
import AttendanceDetailModal from "../../components/AttendanceDetailModal";
import AdvancedFilters from "../../components/common/AdvancedFilters";
import FilterBar from "../../components/common/FilterBar";
import HistoryPagination from "../../components/common/HistoryPagination";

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
    const [searchTerm, setSearchTerm] = useState("");
    const debouncedSearch = useDebounce(searchTerm, 320);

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
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
        filters.work_type,
        filters.status,
        filters.date_from,
        filters.date_to,
        filters.periode,
        filters.sumber_magang,
        debouncedSearch,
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
            if (debouncedSearch.trim()) {
                params.search = debouncedSearch.trim();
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
        if (key === "date_from" || key === "date_to") {
            setFilters((prev) => {
                const { from, to } = normalizeDateBounds(
                    key === "date_from" ? "from" : "to",
                    value,
                    prev.date_from,
                    prev.date_to,
                );
                return { ...prev, date_from: from, date_to: to };
            });
            setPage(1);
            return;
        }
        setFilters((prev) => ({ ...prev, [key]: value }));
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
        setSearchTerm("");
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

    // Quick date filters (WIB-safe)
    const handleQuickDate = (type) => {
        const { from, to } = getDatePresetRange(type);
        setFilters((prev) => ({
            ...prev,
            date_from: from,
            date_to: to,
        }));
        setPage(1);
    };

    const activePreset = detectDatePreset(
        filters.date_from,
        filters.date_to,
        DATE_PRESETS_ADMIN,
    );

    const activeFilterChips = (() => {
        const chips = [];
        if (filters.periode) {
            chips.push({
                key: "periode",
                label: `Periode: ${filters.periode}`,
                onRemove: () => handleFilterChange("periode", ""),
            });
        }
        if (filters.sumber_magang) {
            chips.push({
                key: "sumber",
                label: `Sumber: ${SUMBER_MAGANG_LABELS[filters.sumber_magang] || filters.sumber_magang}`,
                onRemove: () => handleFilterChange("sumber_magang", ""),
            });
        }
        if (selectedUserIds.length > 0) {
            chips.push({
                key: "users",
                label: `User: ${selectedUserIds.length} dipilih`,
                onRemove: () => {
                    setSelectedUserIds([]);
                    setPage(1);
                },
            });
        }
        if (filters.work_type && filters.work_type !== "all") {
            chips.push({
                key: "work_type",
                label: `Tipe: ${filters.work_type === "onsite" ? "Onsite" : "Offsite"}`,
                onRemove: () => handleFilterChange("work_type", "all"),
            });
        }
        if (filters.status && filters.status !== "all") {
            const st = {
                present: "Hadir",
                late: "Terlambat",
                no_checkout: "Tidak Checkout",
                absent: "Tidak Hadir",
                holiday: "Hari Libur",
            };
            chips.push({
                key: "status",
                label: `Status: ${st[filters.status] || filters.status}`,
                onRemove: () => handleFilterChange("status", "all"),
            });
        }
        if (searchTerm.trim()) {
            chips.push({
                key: "search",
                label: `Cari: "${searchTerm.trim()}"`,
                onRemove: () => {
                    setSearchTerm("");
                    setPage(1);
                },
            });
        }
        if (filters.date_from || filters.date_to) {
            chips.push({
                key: "date",
                label: `Tanggal: ${formatShortDateRange(filters.date_from, filters.date_to)}`,
                onRemove: () => handleQuickDate("all"),
            });
        }
        return chips;
    })();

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

            {/* Unified Filter Bar */}
            <FilterBar
                presets={DATE_PRESETS_ADMIN}
                activePreset={activePreset}
                onPresetSelect={handleQuickDate}
                activeChips={activeFilterChips}
                onReset={handleResetFilters}
            >
                <AdvancedFilters
                    filters={filters}
                    setFilters={setFilters}
                    selectedUserIds={selectedUserIds}
                    setSelectedUserIds={setSelectedUserIds}
                    onFilterChange={() => setPage(1)}
                    showDivision={false}
                    showPeriode={true}
                    showUser={true}
                    showSumberMagang={true}
                    role="supervisor"
                />

                <div className="row g-2 align-items-end">
                    <div className="col-12 col-md-3">
                        <label
                            htmlFor="sup-att-search"
                            className="form-label small fw-semibold mb-1"
                        >
                            Cari Anggota
                        </label>
                        <Form.Control
                            id="sup-att-search"
                            size="sm"
                            type="text"
                            placeholder="Nama, NIP, email..."
                            value={searchTerm}
                            onChange={(e) => {
                                setSearchTerm(e.target.value);
                                setPage(1);
                            }}
                        />
                    </div>
                    <div className="col-6 col-md-2">
                        <label
                            htmlFor="sup-att-worktype"
                            className="form-label small fw-semibold mb-1"
                        >
                            Tipe Kerja
                        </label>
                        <Form.Select
                            id="sup-att-worktype"
                            size="sm"
                            value={filters.work_type}
                            onChange={(e) =>
                                handleFilterChange("work_type", e.target.value)
                            }
                        >
                            <option value="all">Semua Tipe</option>
                            <option value="onsite">Onsite</option>
                            <option value="offsite">Offsite</option>
                        </Form.Select>
                    </div>
                    <div className="col-6 col-md-2">
                        <label
                            htmlFor="sup-att-status"
                            className="form-label small fw-semibold mb-1"
                        >
                            Status Kehadiran
                        </label>
                        <Form.Select
                            id="sup-att-status"
                            size="sm"
                            value={filters.status}
                            onChange={(e) =>
                                handleFilterChange("status", e.target.value)
                            }
                        >
                            <option value="all">Semua Status</option>
                            <option value="present">Hadir</option>
                            <option value="late">Terlambat</option>
                            <option value="no_checkout">Tidak Checkout</option>
                            <option value="absent">Tidak Hadir</option>
                            <option value="holiday">Hari Libur</option>
                        </Form.Select>
                    </div>
                    <div className="col-6 col-md-2">
                        <label
                            htmlFor="sup-att-from"
                            className="form-label small fw-semibold mb-1"
                        >
                            Dari Tanggal
                        </label>
                        <Form.Control
                            id="sup-att-from"
                            size="sm"
                            type="date"
                            value={filters.date_from}
                            onChange={(e) =>
                                handleFilterChange("date_from", e.target.value)
                            }
                        />
                    </div>
                    <div className="col-6 col-md-3">
                        <label
                            htmlFor="sup-att-to"
                            className="form-label small fw-semibold mb-1"
                        >
                            Sampai Tanggal
                        </label>
                        <Form.Control
                            id="sup-att-to"
                            size="sm"
                            type="date"
                            value={filters.date_to}
                            min={filters.date_from || undefined}
                            onChange={(e) =>
                                handleFilterChange("date_to", e.target.value)
                            }
                        />
                    </div>
                </div>
            </FilterBar>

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
                        <div className="text-center py-5 px-3">
                            <i className="bi bi-inbox display-1 text-muted opacity-50"></i>
                            <p className="text-muted mt-3 mb-2">
                                {activeFilterChips.length > 0
                                    ? "Tidak ada data presensi yang sesuai dengan filter."
                                    : "Belum ada data presensi."}
                            </p>
                            {activeFilterChips.length > 0 && (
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
                                            <th className="text-center" style={{ width: "54px" }}>No</th>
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
                                        {attendances.map((attendance, idx) => {
                                            const rowNum = getRowNumber(
                                                page,
                                                pagination?.limit || 20,
                                                idx,
                                            );
                                            const statusBadge = getStatusBadge(
                                                attendance.status
                                            );
                                            return (
                                                <tr
                                                    key={attendance.id}
                                                    className="history-clickable-row"
                                                    onClick={() => handleShowDetail(attendance)}
                                                >
                                                    <td className="text-center">
                                                        <span className="history-row-num">
                                                            {rowNum}
                                                        </span>
                                                    </td>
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
                                                    <td className="text-nowrap">
                                                        <div className="history-date-dmy">
                                                            {formatDateDMY(attendance.date)}
                                                        </div>
                                                        {attendance.date && (
                                                            <div className="history-date-day">
                                                                {getWeekdayLabel(attendance.date)}
                                                            </div>
                                                        )}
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
                                                    <td
                                                        className="text-center"
                                                        onClick={(e) => e.stopPropagation()}
                                                    >
                                                        <Button
                                                            type="button"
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
                                {attendances.map((attendance, idx) => {
                                    const rowNum = getRowNumber(
                                        page,
                                        pagination?.limit || 20,
                                        idx,
                                    );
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
                                                    <span className="history-row-num">
                                                        #{rowNum}
                                                    </span>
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
                                                        <div className="history-date-dmy small text-muted">
                                                            {formatDateDMY(attendance.date)}
                                                            {attendance.date && ` · ${getWeekdayLabel(attendance.date, true)}`}
                                                        </div>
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

                            {/* Unified Pagination */}
                            {pagination && pagination.total_records > 0 && (
                                <HistoryPagination
                                    page={page}
                                    totalPages={pagination.total_pages}
                                    totalRecords={pagination.total_records}
                                    limit={pagination.limit || 20}
                                    onPageChange={setPage}
                                    itemLabel="presensi"
                                    ariaLabel="Navigasi halaman riwayat presensi tim"
                                />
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


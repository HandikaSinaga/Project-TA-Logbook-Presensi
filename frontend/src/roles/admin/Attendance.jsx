import { useState, useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import {
    Modal,
    Badge,
    Spinner,
    OverlayTrigger,
    Tooltip,
} from "react-bootstrap";
import axiosInstance from "../../utils/axiosInstance";
import { getAvatarUrl, getImageUrl } from "../../utils/Constant";
import {
    getJakartaDate,
    getJakartaFirstDayOfMonth,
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
import AttendanceDetailModal from "../../components/AttendanceDetailModal";
import AdvancedFilters from "../../components/common/AdvancedFilters";
import FilterBar from "../../components/common/FilterBar";
import HistoryPagination from "../../components/common/HistoryPagination";

const AdminAttendance = () => {
    const [searchParams, setSearchParams] = useSearchParams();
    const initialDeepLink = parseModuleDeepLink(searchParams, [
        "present",
        "late",
        "absent",
        "holiday",
    ]);
    const openedRecordRef = useRef(null);

    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [attendances, setAttendances] = useState([]);
    const [divisions, setDivisions] = useState([]);
    const [users, setUsers] = useState([]);
    const [stats, setStats] = useState({
        total: 0,
        present: 0,
        late: 0,
        absent: 0,
        onLeave: 0,
        onsite: 0,
        offsite: 0,
        presentPercentage: 0,
        latePercentage: 0,
        absentPercentage: 0,
        onLeavePercentage: 0,
    });
    const [searchTerm, setSearchTerm] = useState("");
    const debouncedSearch = useDebounce(searchTerm, 320);

    // Filters - Default to Bulan Ini, overridden by Calendar/URL deep-link params
    const [filters, setFilters] = useState({
        start_date: initialDeepLink.hasDateFilter
            ? initialDeepLink.dateFrom
            : getJakartaFirstDayOfMonth(),
        end_date: initialDeepLink.hasDateFilter
            ? initialDeepLink.dateTo
            : getJakartaDate(),
        division_id: initialDeepLink.divisionId,
        periode: "",
        sumber_magang: "",
        status: initialDeepLink.status,
        work_type: "",
    });

    const [selectedUserIds, setSelectedUserIds] = useState(
        initialDeepLink.userIds,
    );

    // Pagination state
    const [page, setPage] = useState(1);
    const [pagination, setPagination] = useState(null);
    const fetchReqIdRef = useRef(0);

    // View mode
    const [viewMode, setViewMode] = useState("table"); // table or grid

    // Detail modal
    const [showDetailModal, setShowDetailModal] = useState(false);
    const [selectedAttendance, setSelectedAttendance] = useState(null);

    // Auto refresh
    const [autoRefresh, setAutoRefresh] = useState(false);
    const refreshInterval = useRef(null);



    useEffect(() => {
        const dl = parseModuleDeepLink(searchParams, [
            "present",
            "late",
            "absent",
            "holiday",
        ]);
        if (dl.hasDateFilter || dl.status || dl.divisionId) {
            setFilters((prev) => ({
                ...prev,
                ...(dl.hasDateFilter
                    ? { start_date: dl.dateFrom, end_date: dl.dateTo }
                    : {}),
                ...(dl.divisionId ? { division_id: dl.divisionId } : {}),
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
        fetchDivisions();
        fetchUsers();
    }, []);

    useEffect(() => {
        fetchAttendances();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
        filters.start_date,
        filters.end_date,
        filters.division_id,
        filters.periode,
        filters.sumber_magang,
        filters.status,
        filters.work_type,
        debouncedSearch,
        selectedUserIds,
        page,
    ]);

    useEffect(() => {
        if (autoRefresh) {
            refreshInterval.current = setInterval(() => {
                fetchAttendances(true);
            }, 30000); // Refresh every 30 seconds
        } else {
            if (refreshInterval.current) {
                clearInterval(refreshInterval.current);
            }
        }

        return () => {
            if (refreshInterval.current) {
                clearInterval(refreshInterval.current);
            }
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [autoRefresh, filters, debouncedSearch, selectedUserIds, page]);

    const fetchDivisions = async () => {
        try {
            const response = await axiosInstance.get("/admin/divisions");
            const data = response.data.data || response.data || [];
            setDivisions(Array.isArray(data) ? data : []);
        } catch (error) {
            console.error("Error fetching divisions:", error);
        }
    };

    const fetchUsers = async () => {
        try {
            const response = await axiosInstance.get("/admin/users");
            const data = response.data.data || response.data || [];
            setUsers(Array.isArray(data) ? data : []);
        } catch (error) {
            console.error("Error fetching users:", error);
        }
    };

    const fetchAttendances = async (silent = false) => {
        const reqId = ++fetchReqIdRef.current;
        try {
            if (!silent) setLoading(true);
            else setRefreshing(true);

            const params = {
                page,
                limit: 20,
            };

            if (filters.start_date) params.date_from = filters.start_date;
            if (filters.end_date) params.date_to = filters.end_date;
            if (filters.division_id) params.division_id = filters.division_id;
            if (filters.periode) params.periode = filters.periode;
            if (filters.sumber_magang) params.sumber_magang = filters.sumber_magang;
            if (filters.status) params.status = filters.status;
            if (filters.work_type) params.work_type = filters.work_type;
            if (debouncedSearch.trim()) params.search = debouncedSearch.trim();
            if (selectedUserIds.length > 0) {
                params.user_ids = selectedUserIds.join(",");
            }

            const response = await axiosInstance.get("/admin/attendances", {
                params,
            });
            if (reqId !== fetchReqIdRef.current) return;

            const raw = response.data.data || [];
            const data = Array.isArray(raw) ? raw : [];

            setAttendances(data);
            setPagination(response.data.pagination || null);

            const apiStats = response.data.stats;
            const totalRecords =
                apiStats?.total ??
                response.data.pagination?.total_records ??
                data.length;
            const present =
                apiStats?.present ??
                data.filter((a) => a.status === "present").length;
            const late =
                apiStats?.late ?? data.filter((a) => a.status === "late").length;
            const absent =
                apiStats?.absent ??
                data.filter((a) => a.status === "absent").length;
            const onsite =
                apiStats?.onsite ??
                data.filter((a) => a.work_type === "onsite").length;
            const offsite =
                apiStats?.offsite ??
                data.filter((a) => a.work_type === "offsite").length;
            const onLeave = data.filter(
                (a) => a.status === "leave" || a.status === "sick" || a.status === "excused",
            ).length;

            setStats({
                total: totalRecords,
                present,
                late,
                absent,
                onLeave,
                onsite,
                offsite,
                presentPercentage:
                    totalRecords > 0 ? ((present / totalRecords) * 100).toFixed(1) : 0,
                latePercentage:
                    totalRecords > 0 ? ((late / totalRecords) * 100).toFixed(1) : 0,
                absentPercentage:
                    totalRecords > 0 ? ((absent / totalRecords) * 100).toFixed(1) : 0,
                onLeavePercentage:
                    totalRecords > 0 ? ((onLeave / totalRecords) * 100).toFixed(1) : 0,
            });

            if (silent) {
                toast.success("Data diperbarui", {
                    duration: 2000,
                });
            }
        } catch (error) {
            if (reqId !== fetchReqIdRef.current) return;
            console.error("Error fetching attendances:", error);
            if (!silent) {
                toast.error("Gagal memuat data presensi");
            }
        } finally {
            if (reqId === fetchReqIdRef.current) {
                setLoading(false);
                setRefreshing(false);
            }
        }
    };

    const handleFilterChange = (key, value) => {
        if (key === "start_date" || key === "end_date") {
            setFilters((prev) => {
                const { from, to } = normalizeDateBounds(
                    key === "start_date" ? "from" : "to",
                    value,
                    prev.start_date,
                    prev.end_date,
                );
                return { ...prev, start_date: from, end_date: to };
            });
            setPage(1);
            return;
        }
        setFilters((prev) => ({ ...prev, [key]: value }));
        if (key !== "search") {
            setPage(1);
        }
    };

    const handleRefresh = () => {
        setPage(1);
        fetchAttendances(true);
    };

    const handleResetFilters = () => {
        setFilters({
            start_date: getJakartaFirstDayOfMonth(),
            end_date: getJakartaDate(),
            division_id: "",
            periode: "",
            sumber_magang: "",
            status: "",
            work_type: "",
        });
        setSelectedUserIds([]);
        setSearchTerm("");
        setPage(1);
        if (searchParams.toString()) {
            setSearchParams({}, { replace: true });
        }
    };

    const handleKpiStatusFilter = (statusValue) => {
        setFilters((prev) => ({
            ...prev,
            status:
                statusValue === ""
                    ? ""
                    : prev.status === statusValue
                      ? ""
                      : statusValue,
            ...(statusValue === "" ? { work_type: "" } : {}),
        }));
        setPage(1);
    };

    // Quick date filters (WIB-safe)
    const handleQuickDate = (type) => {
        const { from, to } = getDatePresetRange(type);
        setFilters((prev) => ({
            ...prev,
            start_date: from,
            end_date: to,
        }));
        setPage(1);
    };

    const activePreset = detectDatePreset(
        filters.start_date,
        filters.end_date,
        DATE_PRESETS_ADMIN,
    );

    const activeFilterChips = (() => {
        const chips = [];
        if (filters.division_id) {
            const d = divisions.find(
                (x) => Number(x.id) === Number(filters.division_id),
            );
            chips.push({
                key: "division",
                label: `Divisi: ${d?.name || `#${filters.division_id}`}`,
                onRemove: () => handleFilterChange("division_id", ""),
            });
        }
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
        if (filters.status) {
            const statusLabels = {
                present: "Hadir",
                late: "Terlambat",
                no_checkout: "Tidak Checkout",
                absent: "Tidak Hadir",
                holiday: "Hari Libur",
            };
            chips.push({
                key: "status",
                label: `Status: ${statusLabels[filters.status] || filters.status}`,
                onRemove: () => handleFilterChange("status", ""),
            });
        }
        if (filters.work_type) {
            chips.push({
                key: "work_type",
                label: `Tipe: ${filters.work_type === "onsite" ? "Onsite" : "Offsite"}`,
                onRemove: () => handleFilterChange("work_type", ""),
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
        if (filters.start_date || filters.end_date) {
            chips.push({
                key: "date",
                label: `Tanggal: ${formatShortDateRange(filters.start_date, filters.end_date)}`,
                onRemove: () => handleQuickDate("all"),
            });
        }
        return chips;
    })();

    const handleViewDetail = (attendance) => {
        setSelectedAttendance(attendance);
        setShowDetailModal(true);
    };



    const getStatusBadge = (status) => {
        const badges = {
            present: { bg: "success", text: "Hadir", icon: "check-circle" },
            late: {
                bg: "warning",
                text: "Terlambat",
                icon: "exclamation-circle",
            },
            absent: { bg: "danger", text: "Tidak Hadir", icon: "x-circle" },
            leave: { bg: "info", text: "Izin", icon: "file-earmark-text" },
            sick: { bg: "secondary", text: "Sakit", icon: "hospital" },
            holiday: { bg: "danger", text: "Hari Libur", icon: "calendar-event" },
        };
        return (
            badges[status] || {
                bg: "secondary",
                text: status,
                icon: "question-circle",
            }
        );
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

    const getRoleBadge = (role) => {
        const badges = {
            admin: { bg: "danger", text: "Admin" },
            supervisor: { bg: "warning", text: "Supervisor" },
            user: { bg: "primary", text: "User" },
        };
        return badges[role] || { bg: "secondary", text: role };
    };

    const formatTime = (timeString) => {
        if (!timeString) return "-";
        return new Date(`2000-01-01T${timeString}`).toLocaleTimeString(
            "id-ID",
            {
                hour: "2-digit",
                minute: "2-digit",
                hour12: false,
            },
        );
    };

    const formatDate = (dateString) => formatDateDMY(dateString);

    // Pagination component
    const renderPagination = () => {
        if (!pagination || pagination.total_pages <= 1) return null;

        return (
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                <div className="text-muted small">
                    Menampilkan {(page - 1) * pagination.limit + 1} -{" "}
                    {Math.min(
                        page * pagination.limit,
                        pagination.total_records,
                    )}{" "}
                    dari {pagination.total_records} data
                </div>
                <nav aria-label="Navigasi halaman presensi">
                    <ul className="pagination pagination-sm mb-0">
                        <li
                            className={`page-item ${!pagination.has_prev ? "disabled" : ""
                                }`}
                        >
                            <button
                                className="page-link"
                                onClick={() => setPage(page - 1)}
                                disabled={!pagination.has_prev}
                            >
                                <i className="bi bi-chevron-left"></i>
                            </button>
                        </li>

                        {Array.from(
                            { length: Math.min(5, pagination.total_pages) },
                            (_, i) => {
                                let pageNum;
                                if (pagination.total_pages <= 5) {
                                    pageNum = i + 1;
                                } else if (page <= 3) {
                                    pageNum = i + 1;
                                } else if (page >= pagination.total_pages - 2) {
                                    pageNum = pagination.total_pages - 4 + i;
                                } else {
                                    pageNum = page - 2 + i;
                                }

                                return (
                                    <li
                                        key={pageNum}
                                        className={`page-item ${page === pageNum ? "active" : ""
                                            }`}
                                    >
                                        <button
                                            className="page-link"
                                            onClick={() => setPage(pageNum)}
                                        >
                                            {pageNum}
                                        </button>
                                    </li>
                                );
                            },
                        )}

                        <li
                            className={`page-item ${!pagination.has_next ? "disabled" : ""
                                }`}
                        >
                            <button
                                className="page-link"
                                onClick={() => setPage(page + 1)}
                                disabled={!pagination.has_next}
                            >
                                <i className="bi bi-chevron-right"></i>
                            </button>
                        </li>
                    </ul>
                </nav>
            </div>
        );
    };

    if (loading) {
        return (
            <div
                className="d-flex justify-content-center align-items-center"
                style={{ minHeight: "400px" }}
            >
                <div className="text-center">
                    <Spinner animation="border" variant="primary" />
                    <p className="mt-3 text-muted">Memuat data presensi...</p>
                </div>
            </div>
        );
    }

    return (
        <div className="admin-attendance">
            {/* Header */}
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-4">
                <div>
                    <h1 className="page-title mb-1">Monitoring Presensi</h1>
                    <p className="page-desc mb-0">
                        Kelola dan monitor data presensi karyawan
                    </p>
                </div>
                <div className="d-flex flex-wrap align-items-center gap-2">
                    <div className="btn-group btn-group-sm" role="group" aria-label="Mode tampilan">
                        <button
                            type="button"
                            className={`btn ${viewMode === "table" ? "btn-primary" : "btn-outline-secondary"}`}
                            onClick={() => setViewMode("table")}
                            title="Tampilan Tabel"
                        >
                            <i className="bi bi-table" aria-hidden="true"></i>
                        </button>
                        <button
                            type="button"
                            className={`btn ${viewMode === "grid" ? "btn-primary" : "btn-outline-secondary"}`}
                            onClick={() => setViewMode("grid")}
                            title="Tampilan Kartu"
                        >
                            <i className="bi bi-grid-3x3-gap" aria-hidden="true"></i>
                        </button>
                    </div>
                    <OverlayTrigger
                        placement="bottom"
                        overlay={
                            <Tooltip>Auto-refresh setiap 30 detik</Tooltip>
                        }
                    >
                        <button
                            type="button"
                            className={`btn btn-sm ${autoRefresh
                                    ? "btn-success"
                                    : "btn-outline-secondary"
                                }`}
                            onClick={() => setAutoRefresh(!autoRefresh)}
                        >
                            <i
                                className={`bi ${autoRefresh
                                        ? "bi-toggle-on"
                                        : "bi-toggle-off"
                                    }`}
                                aria-hidden="true"
                            ></i>
                            Auto-Refresh{" "}
                            {autoRefresh && refreshing && (
                                <Spinner
                                    animation="border"
                                    size="sm"
                                    className="ms-1"
                                />
                            )}
                        </button>
                    </OverlayTrigger>
                    <button
                        type="button"
                        className="btn btn-sm btn-outline-primary"
                        onClick={handleRefresh}
                    >
                        <i className="bi bi-arrow-clockwise" aria-hidden="true"></i>
                        Refresh
                    </button>
                </div>
            </div>

            {/* Statistics Cards — Vivid Highlight Boxes (Interactive Filter) */}
            <div className="row g-3 mb-4">
                <div className="col-6 col-lg-3">
                    <button
                        type="button"
                        className={`kpi-card kpi-blue h-100 ${!filters.status && !filters.work_type ? "is-active" : ""}`}
                        onClick={() => handleKpiStatusFilter("")}
                        aria-pressed={!filters.status && !filters.work_type}
                        title="Tampilkan semua presensi"
                    >
                        <div className="kpi-card-body">
                            <div>
                                <h3 className="kpi-card-value">{stats.total}</h3>
                                <p className="kpi-card-label">Total Presensi</p>
                            </div>
                            <span className="kpi-card-icon" aria-hidden="true">
                                <i className="bi bi-people-fill"></i>
                            </span>
                        </div>
                    </button>
                </div>
                <div className="col-6 col-lg-3">
                    <button
                        type="button"
                        className={`kpi-card kpi-green h-100 ${filters.status === "present" ? "is-active" : ""}`}
                        onClick={() => handleKpiStatusFilter("present")}
                        aria-pressed={filters.status === "present"}
                        title="Filter status Hadir"
                    >
                        <div className="kpi-card-body">
                            <div>
                                <h3 className="kpi-card-value">{stats.present}</h3>
                                <p className="kpi-card-label">Hadir ({stats.presentPercentage}%)</p>
                            </div>
                            <span className="kpi-card-icon" aria-hidden="true">
                                <i className="bi bi-check-circle-fill"></i>
                            </span>
                        </div>
                    </button>
                </div>
                <div className="col-6 col-lg-3">
                    <button
                        type="button"
                        className={`kpi-card kpi-orange h-100 ${filters.status === "late" ? "is-active" : ""}`}
                        onClick={() => handleKpiStatusFilter("late")}
                        aria-pressed={filters.status === "late"}
                        title="Filter status Terlambat"
                    >
                        <div className="kpi-card-body">
                            <div>
                                <h3 className="kpi-card-value">{stats.late}</h3>
                                <p className="kpi-card-label">Terlambat ({stats.latePercentage}%)</p>
                            </div>
                            <span className="kpi-card-icon" aria-hidden="true">
                                <i className="bi bi-exclamation-circle-fill"></i>
                            </span>
                        </div>
                    </button>
                </div>
                <div className="col-6 col-lg-3">
                    <button
                        type="button"
                        className={`kpi-card kpi-rose h-100 ${filters.status === "absent" ? "is-active" : ""}`}
                        onClick={() => handleKpiStatusFilter("absent")}
                        aria-pressed={filters.status === "absent"}
                        title="Filter status Tidak Hadir"
                    >
                        <div className="kpi-card-body">
                            <div>
                                <h3 className="kpi-card-value">{stats.absent}</h3>
                                <p className="kpi-card-label">Tidak Hadir ({stats.absentPercentage}%)</p>
                            </div>
                            <span className="kpi-card-icon" aria-hidden="true">
                                <i className="bi bi-x-circle-fill"></i>
                            </span>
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
                    showDivision={true}
                    showPeriode={true}
                    showUser={true}
                    showSumberMagang={true}
                    role="admin"
                    externalUsers={users}
                    externalDivisions={divisions}
                />

                <div className="row g-2 align-items-end">
                    <div className="col-12 col-md-3">
                        <label
                            htmlFor="admin-att-search"
                            className="form-label small fw-semibold mb-1"
                        >
                            Cari Karyawan
                        </label>
                        <input
                            id="admin-att-search"
                            type="text"
                            className="form-control form-control-sm"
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
                            htmlFor="admin-att-status"
                            className="form-label small fw-semibold mb-1"
                        >
                            Status Kehadiran
                        </label>
                        <select
                            id="admin-att-status"
                            className="form-select form-select-sm"
                            value={filters.status}
                            onChange={(e) =>
                                handleFilterChange("status", e.target.value)
                            }
                        >
                            <option value="">Semua Status</option>
                            <option value="present">Hadir</option>
                            <option value="late">Terlambat</option>
                            <option value="no_checkout">Tidak Checkout</option>
                            <option value="absent">Tidak Hadir</option>
                            <option value="holiday">Hari Libur</option>
                        </select>
                    </div>
                    <div className="col-6 col-md-2">
                        <label
                            htmlFor="admin-att-worktype"
                            className="form-label small fw-semibold mb-1"
                        >
                            Tipe Kerja
                        </label>
                        <select
                            id="admin-att-worktype"
                            className="form-select form-select-sm"
                            value={filters.work_type}
                            onChange={(e) =>
                                handleFilterChange("work_type", e.target.value)
                            }
                        >
                            <option value="">Semua Tipe</option>
                            <option value="onsite">Onsite</option>
                            <option value="offsite">Offsite</option>
                        </select>
                    </div>
                    <div className="col-6 col-md-2">
                        <label
                            htmlFor="admin-att-start"
                            className="form-label small fw-semibold mb-1"
                        >
                            Dari Tanggal
                        </label>
                        <input
                            id="admin-att-start"
                            type="date"
                            className="form-control form-control-sm"
                            value={filters.start_date}
                            onChange={(e) =>
                                handleFilterChange("start_date", e.target.value)
                            }
                        />
                    </div>
                    <div className="col-6 col-md-3">
                        <label
                            htmlFor="admin-att-end"
                            className="form-label small fw-semibold mb-1"
                        >
                            Sampai Tanggal
                        </label>
                        <input
                            id="admin-att-end"
                            type="date"
                            className="form-control form-control-sm"
                            value={filters.end_date}
                            min={filters.start_date || undefined}
                            onChange={(e) =>
                                handleFilterChange("end_date", e.target.value)
                            }
                        />
                    </div>
                </div>
            </FilterBar>

            {/* Content - Table View (Desktop Zebra Table + Mobile Card List) */}
            {viewMode === "table" && (
                <div className="card border-0 shadow-sm mb-3">
                    <div className="card-body p-0">
                        <div className="table-responsive d-none d-md-block">
                            <table className="table table-hover align-middle mb-0">
                                <thead>
                                    <tr>
                                        <th className="text-center" style={{ width: "54px" }}>No</th>
                                        <th>Karyawan</th>
                                        <th>Divisi</th>
                                        <th>Tanggal</th>
                                        <th>Waktu</th>
                                        <th>Status</th>
                                        <th>Keterangan Check-in</th>
                                        <th>Keterangan Check-out</th>
                                        <th className="text-center" style={{ width: "96px" }}>Aksi</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {attendances.length > 0 ? (
                                        attendances.map((attendance, idx) => {
                                            const rowNum = getRowNumber(
                                                page,
                                                pagination?.limit || 20,
                                                idx,
                                            );
                                            const statusBadge = getStatusBadge(
                                                attendance.status,
                                            );

                                            return (
                                                <tr
                                                    key={attendance.id}
                                                    className="history-clickable-row"
                                                    onClick={() => handleViewDetail(attendance)}
                                                >
                                                    <td className="text-center">
                                                        <span className="history-row-num">
                                                            {rowNum}
                                                        </span>
                                                    </td>
                                                    <td>
                                                        <div className="d-flex align-items-center gap-2">
                                                            <img
                                                                src={getAvatarUrl(
                                                                    attendance.user,
                                                                )}
                                                                alt={
                                                                    attendance.user
                                                                        ?.name
                                                                }
                                                                className="rounded-circle flex-shrink-0"
                                                                style={{
                                                                    width: "36px",
                                                                    height: "36px",
                                                                    objectFit:
                                                                        "cover",
                                                                }}
                                                            />
                                                            <div>
                                                                <div className="fw-semibold">
                                                                    {
                                                                        attendance
                                                                            .user
                                                                            ?.name
                                                                    }
                                                                </div>
                                                                {attendance.user
                                                                    ?.nip && (
                                                                    <small className="text-muted">
                                                                        NIP:{" "}
                                                                        {
                                                                            attendance
                                                                                .user
                                                                                .nip
                                                                        }
                                                                    </small>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td className="text-nowrap">
                                                        {attendance.user?.division?.name ? (
                                                            <span
                                                                className="badge bg-primary bg-opacity-10 text-primary"
                                                                title={attendance.user.division.name}
                                                            >
                                                                {attendance.user.division.name}
                                                            </span>
                                                        ) : (
                                                            <span className="text-muted small">-</span>
                                                        )}
                                                    </td>
                                                    <td className="text-nowrap">
                                                        <div className="history-date-dmy">
                                                            {formatDate(
                                                                attendance.date,
                                                            )}
                                                        </div>
                                                        {attendance.date && (
                                                            <div className="history-date-day">
                                                                {getWeekdayLabel(attendance.date)}
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td className="text-nowrap">
                                                        <div className="d-flex align-items-center mb-1">
                                                            <i className="bi bi-box-arrow-in-right text-success me-2" aria-hidden="true"></i>
                                                            <span className="fw-semibold">
                                                                {formatTime(
                                                                    attendance.check_in_time,
                                                                )}
                                                            </span>
                                                        </div>
                                                        <div className="d-flex align-items-center">
                                                            <i className="bi bi-box-arrow-right text-danger me-2" aria-hidden="true"></i>
                                                            <span className="fw-semibold">
                                                                {formatTime(
                                                                    attendance.check_out_time,
                                                                )}
                                                            </span>
                                                        </div>
                                                    </td>
                                                    <td>
                                                        <Badge
                                                            bg={statusBadge.bg}
                                                        >
                                                            <i
                                                                className={`bi bi-${statusBadge.icon} me-1`}
                                                            ></i>
                                                            {statusBadge.text}
                                                        </Badge>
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
                                                    <td
                                                        className="text-center"
                                                        onClick={(e) => e.stopPropagation()}
                                                    >
                                                        <button
                                                            type="button"
                                                            className="btn btn-sm btn-outline-primary"
                                                            onClick={() =>
                                                                handleViewDetail(
                                                                    attendance,
                                                                )
                                                            }
                                                        >
                                                            <i className="bi bi-eye me-1"></i>
                                                            Detail
                                                        </button>
                                                    </td>
                                                </tr>
                                            );
                                        })
                                    ) : (
                                        <tr>
                                            <td
                                                colSpan="9"
                                                className="text-center py-5"
                                            >
                                                <div className="text-muted">
                                                    <i className="bi bi-inbox fs-1 d-block mb-2"></i>
                                                    <p className="mb-0">
                                                        Tidak ada data presensi
                                                    </p>
                                                    <small>
                                                        Silakan ubah filter atau
                                                        pilih rentang tanggal
                                                        lain
                                                    </small>
                                                </div>
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>

                        {/* Mobile Card List (Zero Horizontal Scroll on Phone) */}
                        <div className="attendance-mobile-list d-md-none">
                            {attendances.length > 0 ? (
                                attendances.map((attendance, idx) => {
                                    const rowNum = getRowNumber(
                                        page,
                                        pagination?.limit || 20,
                                        idx,
                                    );
                                    const statusBadge = getStatusBadge(
                                        attendance.status,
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
                                                            attendance.user,
                                                        )}
                                                        alt={attendance.user?.name}
                                                        className="rounded-circle flex-shrink-0"
                                                        style={{
                                                            width: "36px",
                                                            height: "36px",
                                                            objectFit: "cover",
                                                        }}
                                                    />
                                                    <div className="min-w-0">
                                                        <div className="fw-semibold text-truncate">
                                                            {attendance.user?.name}
                                                        </div>
                                                        <small className="history-date-dmy text-muted">
                                                            {attendance.user?.division?.name || "-"} ·{" "}
                                                            {formatDate(attendance.date)}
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
                                                        {formatTime(attendance.check_in_time)}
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
                                                        {formatTime(attendance.check_out_time)}
                                                    </strong>
                                                </div>
                                            </div>
                                            <div className="d-flex justify-content-end">
                                                <button
                                                    type="button"
                                                    className="btn btn-sm btn-outline-primary"
                                                    onClick={() =>
                                                        handleViewDetail(attendance)
                                                    }
                                                >
                                                    <i className="bi bi-eye me-1"></i>
                                                    Detail
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })
                            ) : (
                                <div className="text-center py-5 px-3 text-muted">
                                    <i className="bi bi-inbox fs-1 d-block mb-2"></i>
                                    <p className="mb-0">Tidak ada data presensi</p>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Content - Grid View */}
            {viewMode === "grid" && (
                <div className="row g-3 mb-4">
                    {attendances.length > 0 ? (
                        attendances.map((attendance, idx) => {
                            const rowNum = getRowNumber(
                                page,
                                pagination?.limit || 20,
                                idx,
                            );
                            const statusBadge = getStatusBadge(
                                attendance.status,
                            );
                            const workTypeBadge = getWorkTypeBadge(
                                attendance.work_type,
                            );

                            return (
                                <div
                                    key={attendance.id}
                                    className="col-md-6 col-lg-4 col-xl-3"
                                >
                                    <div
                                        className="card border-0 shadow-sm h-100 hover-lift"
                                        style={{
                                            cursor: "pointer",
                                            transition: "all 0.2s",
                                        }}
                                        onClick={() =>
                                            handleViewDetail(attendance)
                                        }
                                    >
                                        <div className="card-body">
                                            <div className="d-flex align-items-start gap-2 mb-3">
                                                <span className="history-row-num mt-1">
                                                    #{rowNum}
                                                </span>
                                                <img
                                                    src={getAvatarUrl(
                                                        attendance.user,
                                                    )}
                                                    alt={attendance.user?.name}
                                                    className="rounded-circle"
                                                    style={{
                                                        width: "44px",
                                                        height: "44px",
                                                        objectFit: "cover",
                                                    }}
                                                />
                                                <div className="flex-grow-1 min-w-0">
                                                    <h6 className="mb-1 fw-semibold text-truncate">
                                                        {attendance.user?.name}
                                                    </h6>
                                                    {attendance.user?.nip && (
                                                        <small className="text-muted d-block">
                                                            NIP:{" "}
                                                            {
                                                                attendance.user
                                                                    .nip
                                                            }
                                                        </small>
                                                    )}
                                                    <small className="history-date-dmy text-primary">
                                                        <i className="bi bi-calendar-event me-1"></i>
                                                        {formatDate(
                                                            attendance.date,
                                                        )}
                                                    </small>
                                                </div>
                                            </div>
                                            <div className="mb-2">
                                                <small className="text-muted d-block mb-1">
                                                    Divisi:
                                                </small>
                                                <span className="badge bg-secondary bg-opacity-10 text-secondary">
                                                    {attendance.user?.division
                                                        ?.name || "-"}
                                                </span>
                                            </div>
                                            <div className="row g-2 mb-2">
                                                <div className="col-6">
                                                    <small className="text-muted d-block">
                                                        Check In
                                                    </small>
                                                    <strong>
                                                        {formatTime(
                                                            attendance.check_in_time,
                                                        )}
                                                    </strong>
                                                </div>
                                                <div className="col-6">
                                                    <small className="text-muted d-block">
                                                        Check Out
                                                    </small>
                                                    <strong>
                                                        {formatTime(
                                                            attendance.check_out_time,
                                                        )}
                                                    </strong>
                                                </div>
                                            </div>
                                            <div className="d-flex justify-content-between align-items-center">
                                                <Badge bg={statusBadge.bg}>
                                                    <i
                                                        className={`bi bi-${statusBadge.icon} me-1`}
                                                    ></i>
                                                    {statusBadge.text}
                                                </Badge>
                                                <Badge bg={workTypeBadge.bg}>
                                                    <i
                                                        className={`bi bi-${workTypeBadge.icon} me-1`}
                                                    ></i>
                                                    {workTypeBadge.text}
                                                </Badge>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            );
                        })
                    ) : (
                        <div className="card border-0 shadow-sm">
                            <div className="card-body text-center py-5">
                                <i className="bi bi-inbox fs-1 d-block mb-2 text-muted"></i>
                                <p className="mb-0 text-muted">
                                    Tidak ada data presensi
                                </p>
                                <small className="text-muted">
                                    Silakan ubah filter atau pilih rentang
                                    tanggal lain
                                </small>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* Unified Pagination */}
            {pagination && pagination.total_records > 0 && (
                <div className="card border-0 shadow-sm overflow-hidden">
                    <HistoryPagination
                        page={page}
                        totalPages={pagination.total_pages}
                        totalRecords={pagination.total_records}
                        limit={pagination.limit || 20}
                        onPageChange={setPage}
                        itemLabel="presensi"
                        ariaLabel="Navigasi halaman presensi admin"
                    />
                </div>
            )}

            {/* Detail Modal */}
            <AttendanceDetailModal
                show={showDetailModal}
                onClose={() => setShowDetailModal(false)}
                attendance={selectedAttendance}
                showUserInfo={true}
            />
        </div>
    );
};

export default AdminAttendance;

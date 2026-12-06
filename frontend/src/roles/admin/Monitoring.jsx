import { useState, useEffect, useRef } from "react";
import {
    Badge,
    Spinner,
    OverlayTrigger,
    Tooltip,
} from "react-bootstrap";
import axiosInstance from "../../utils/axiosInstance";
import { getAvatarUrl } from "../../utils/Constant";
import { getJakartaDate } from "../../utils/dateUtils";
import toast from "react-hot-toast";
import AdvancedFilters from "../../components/common/AdvancedFilters";
import AttendanceDetailModal from "../../components/AttendanceDetailModal";

const Monitoring = () => {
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
    });

    // Filters
    const [filters, setFilters] = useState({
        date: getJakartaDate(),
        division_id: "",
        status: "",
        work_type: "",
        search: "",
        sumber_magang: "",
        periode: "",
    });

    // Multi-select user filter
    const [selectedUserIds, setSelectedUserIds] = useState([]);

    // View mode
    const [viewMode, setViewMode] = useState("grid"); // grid or table

    // Detail modal
    const [showDetailModal, setShowDetailModal] = useState(false);
    const [selectedAttendance, setSelectedAttendance] = useState(null);

    // Auto refresh
    const [autoRefresh, setAutoRefresh] = useState(false);
    const refreshInterval = useRef(null);
    const fetchReqIdRef = useRef(0);

    // Pagination
    const [currentPage, setCurrentPage] = useState(1);
    const itemsPerPage = viewMode === "grid" ? 12 : 20;

    useEffect(() => {
        fetchDivisions();
        fetchUsers();
    }, []);

    useEffect(() => {
        fetchAttendances();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [filters, selectedUserIds]);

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
    }, [autoRefresh, filters, selectedUserIds]);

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
        setCurrentPage(1);
    };

    const handleQuickDate = (type) => {
        const today = new Date();
        let date;
        switch (type) {
            case "today":
                date = today;
                break;
            case "yesterday":
                date = new Date(today);
                date.setDate(today.getDate() - 1);
                break;
            case "thisMonday": {
                const day = today.getDay();
                const diff = day === 0 ? -6 : 1 - day;
                date = new Date(today);
                date.setDate(today.getDate() + diff);
                break;
            }
            default:
                return;
        }
        setFilters((f) => ({ ...f, date: getJakartaDate(date) }));
        setCurrentPage(1);
    };

    const fetchAttendances = async (silent = false) => {
        const reqId = ++fetchReqIdRef.current;
        try {
            if (!silent) setLoading(true);
            else setRefreshing(true);

            const params = new URLSearchParams();
            params.append("limit", "500");
            if (filters.date) params.append("date", filters.date);
            if (filters.division_id)
                params.append("division_id", filters.division_id);
            if (filters.status) params.append("status", filters.status);
            if (filters.work_type)
                params.append("work_type", filters.work_type);
            if (filters.sumber_magang)
                params.append("sumber_magang", filters.sumber_magang);
            if (filters.periode)
                params.append("periode", filters.periode);
            if (filters.search?.trim())
                params.append("search", filters.search.trim());
            if (selectedUserIds.length > 0)
                params.append("user_ids", selectedUserIds.join(","));

            const response = await axiosInstance.get(
                `/admin/attendances?${params.toString()}`,
            );
            if (reqId !== fetchReqIdRef.current) return;
            let data = response.data.data || response.data || [];
            data = Array.isArray(data) ? data : [];

            setAttendances(data);
            calculateStats(data);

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

    const calculateStats = (data) => {
        const stats = {
            total: data.length,
            present: data.filter((a) => a.status === "present").length,
            late: data.filter((a) => a.status === "late").length,
            absent: data.filter((a) => a.status === "absent").length,
            onLeave: data.filter(
                (a) => a.status === "leave" || a.status === "sick" || a.status === "excused",
            ).length,
            onsite: data.filter((a) => a.work_type === "onsite").length,
            offsite: data.filter((a) => a.work_type === "offsite").length,
        };
        setStats(stats);
    };

    const handleRefresh = () => {
        setCurrentPage(1);
        fetchAttendances(true);
    };

    const handleResetFilters = () => {
        setFilters({
            date: getJakartaDate(),
            division_id: "",
            status: "",
            work_type: "",
            search: "",
            sumber_magang: "",
            periode: "",
        });
        setSelectedUserIds([]);
        setCurrentPage(1);
    };

    const handleViewDetail = (attendance) => {
        setSelectedAttendance(attendance);
        setShowDetailModal(true);
    };

    const handleExport = async () => {
        try {
            toast.loading("Mengekspor data...", { id: "export" });

            const params = new URLSearchParams();
            if (filters.date) params.append("date", filters.date);
            if (filters.division_id)
                params.append("division_id", filters.division_id);
            if (filters.status) params.append("status", filters.status);

            const response = await axiosInstance.get(
                `/admin/attendance/export?${params.toString()}`,
                { responseType: "blob" },
            );

            const url = window.URL.createObjectURL(new Blob([response.data]));
            const link = document.createElement("a");
            link.href = url;
            link.setAttribute("download", `attendance_${filters.date}.xlsx`);
            document.body.appendChild(link);
            link.click();
            link.remove();

            toast.success("Data berhasil diekspor", { id: "export" });
        } catch (error) {
            console.error("Export error:", error);
            toast.error("Gagal mengekspor data", { id: "export" });
        }
    };

    // Pagination
    const indexOfLastItem = currentPage * itemsPerPage;
    const indexOfFirstItem = indexOfLastItem - itemsPerPage;
    const currentAttendances = attendances.slice(
        indexOfFirstItem,
        indexOfLastItem,
    );
    const totalPages = Math.ceil(attendances.length / itemsPerPage);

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
            offsite: { bg: "warning", text: "Offsite", icon: "house" },
        };
        return (
            badges[workType] || {
                bg: "secondary",
                text: workType,
                icon: "geo-alt",
            }
        );
    };

    if (loading) {
        return (
            <div
                className="d-flex flex-column justify-content-center align-items-center"
                style={{ minHeight: "70vh" }}
            >
                <Spinner
                    animation="border"
                    variant="primary"
                    style={{ width: "3rem", height: "3rem" }}
                />
                <p className="mt-3 text-muted">Memuat data monitoring...</p>
            </div>
        );
    }

    return (
        <div className="monitoring-container">
            {/* Header */}
            <div className="d-flex justify-content-between align-items-center mb-4">
                <div>
                    <h1 className="page-title mb-1">
                        <i className="bi bi-display me-2 text-primary" aria-hidden="true"></i>
                        Monitoring Presensi Real-Time
                    </h1>
                    <p className="text-muted mb-0">
                        Monitor kehadiran karyawan secara real-time
                        {autoRefresh && (
                            <Badge bg="success" className="ms-2">
                                <i className="bi bi-arrow-repeat me-1"></i>
                                Auto-Refresh Aktif
                            </Badge>
                        )}
                    </p>
                </div>
                <div className="d-flex gap-2">
                    <button
                        className="btn btn-outline-primary"
                        onClick={handleRefresh}
                        disabled={refreshing}
                    >
                        <i
                            className={`bi bi-arrow-clockwise me-2 ${refreshing ? "spin" : ""}`}
                        ></i>
                        Refresh
                    </button>
                    <button
                        className={`btn btn-outline-${autoRefresh ? "danger" : "success"}`}
                        onClick={() => setAutoRefresh(!autoRefresh)}
                    >
                        <i
                            className={`bi bi-${autoRefresh ? "pause" : "play"}-fill me-2`}
                        ></i>
                        {autoRefresh ? "Stop Auto" : "Auto Refresh"}
                    </button>
                </div>
            </div>

            {/* Stats Cards — Vivid Highlight Boxes (Interactive Filter) */}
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
                                <p className="kpi-card-label">
                                    Hadir (
                                    {stats.total > 0
                                        ? ((stats.present / stats.total) * 100).toFixed(1)
                                        : 0}
                                    %)
                                </p>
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
                                <p className="kpi-card-label">
                                    Terlambat (
                                    {stats.total > 0
                                        ? ((stats.late / stats.total) * 100).toFixed(1)
                                        : 0}
                                    %)
                                </p>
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
                                <p className="kpi-card-label">
                                    Tidak Hadir (
                                    {stats.total > 0
                                        ? ((stats.absent / stats.total) * 100).toFixed(1)
                                        : 0}
                                    %)
                                </p>
                            </div>
                            <span className="kpi-card-icon" aria-hidden="true">
                                <i className="bi bi-x-circle-fill"></i>
                            </span>
                        </div>
                    </button>
                </div>
            </div>

            {/* Filters & Actions */}
            <div className="card border-0 shadow-sm mb-4">
                <div className="card-header bg-white py-3 border-bottom">
                    <h6 className="mb-0 fw-semibold">
                        <i className="bi bi-funnel me-2 text-primary"></i>
                        Filter Monitoring
                    </h6>
                </div>
                <div className="card-body">
                    {/* Quick Date Buttons */}
                    <div className="mb-3 pb-3 border-bottom">
                        <label className="form-label small fw-semibold mb-2">
                            <i className="bi bi-calendar-check me-1"></i>
                            Pilih Cepat Tanggal
                        </label>
                        <div className="d-flex gap-2 flex-wrap align-items-center">
                            <button
                                type="button"
                                className={`btn btn-sm ${filters.date === getJakartaDate() ? "btn-primary" : "btn-outline-primary"}`}
                                onClick={() => handleQuickDate("today")}
                            >
                                <i className="bi bi-calendar-day me-1"></i>
                                Hari Ini
                            </button>
                            <button
                                type="button"
                                className={`btn btn-sm ${(() => {
                                    const y = new Date();
                                    y.setDate(y.getDate() - 1);
                                    return filters.date === getJakartaDate(y)
                                        ? "btn-primary"
                                        : "btn-outline-primary";
                                })()}`}
                                onClick={() => handleQuickDate("yesterday")}
                            >
                                <i className="bi bi-calendar-minus me-1"></i>
                                Kemarin
                            </button>
                            <button
                                type="button"
                                className={`btn btn-sm ${(() => {
                                    const m = new Date();
                                    const day = m.getDay();
                                    m.setDate(m.getDate() + (day === 0 ? -6 : 1 - day));
                                    return filters.date === getJakartaDate(m)
                                        ? "btn-primary"
                                        : "btn-outline-primary";
                                })()}`}
                                onClick={() => handleQuickDate("thisMonday")}
                            >
                                <i className="bi bi-calendar-week me-1"></i>
                                Senin Ini
                            </button>
                            <button
                                type="button"
                                className="btn btn-sm btn-outline-danger ms-auto"
                                onClick={handleResetFilters}
                            >
                                <i className="bi bi-arrow-counterclockwise me-1"></i>
                                Reset Filter
                            </button>
                        </div>
                    </div>

                    {/* Advanced Filters */}
                    <AdvancedFilters
                        filters={filters}
                        setFilters={setFilters}
                        selectedUserIds={selectedUserIds}
                        setSelectedUserIds={setSelectedUserIds}
                        onFilterChange={() => setCurrentPage(1)}
                        showDivision={true}
                        showPeriode={true}
                        showUser={true}
                        showSumberMagang={true}
                        role="admin"
                        externalUsers={users}
                        externalDivisions={divisions}
                    />

                    {/* Date, Status, Work Type */}
                    <div className="row g-3">
                        <div className="col-md-4">
                            <label className="form-label small fw-semibold">
                                <i className="bi bi-calendar3 me-1"></i>
                                Tanggal
                            </label>
                            <input
                                type="date"
                                className="form-control"
                                value={filters.date}
                                onChange={(e) =>
                                    setFilters({ ...filters, date: e.target.value })
                                }
                            />
                        </div>
                        <div className="col-md-4">
                            <label className="form-label small fw-semibold">
                                <i className="bi bi-check-circle me-1"></i>
                                Status Kehadiran
                            </label>
                            <select
                                className="form-select"
                                value={filters.status}
                                onChange={(e) => setFilters({ ...filters, status: e.target.value })}
                            >
                                <option value="">Semua Status</option>
                                <option value="present">Hadir</option>
                                <option value="late">Terlambat</option>
                                <option value="leave">Izin/Cuti</option>
                                <option value="sick">Sakit</option>
                                <option value="absent">Tidak Hadir</option>
                            </select>
                        </div>
                        <div className="col-md-4">
                            <label className="form-label small fw-semibold">
                                <i className="bi bi-briefcase me-1"></i>
                                Tipe Kerja
                            </label>
                            <select
                                className="form-select"
                                value={filters.work_type}
                                onChange={(e) => setFilters({ ...filters, work_type: e.target.value })}
                            >
                                <option value="">Semua Tipe</option>
                                <option value="onsite">Onsite</option>
                                <option value="offsite">Offsite</option>
                            </select>
                        </div>
                    </div>


                    {/* Bottom bar: View toggle + Export */}
                    <div className="d-flex justify-content-between align-items-center mt-3 pt-3 border-top">
                        <div className="btn-group" role="group">
                            <button
                                type="button"
                                className={`btn btn-sm ${viewMode === "grid" ? "btn-primary" : "btn-outline-primary"}`}
                                onClick={() => setViewMode("grid")}
                            >
                                <i className="bi bi-grid-3x3-gap me-1"></i>
                                Grid
                            </button>
                            <button
                                type="button"
                                className={`btn btn-sm ${viewMode === "table" ? "btn-primary" : "btn-outline-primary"}`}
                                onClick={() => setViewMode("table")}
                            >
                                <i className="bi bi-table me-1"></i>
                                Table
                            </button>
                        </div>
                        <div className="d-flex align-items-center gap-2">
                            <span className="text-muted small">
                                <i className="bi bi-people me-1"></i>
                                {attendances.length} data ditemukan
                            </span>
                            <button
                                className="btn btn-sm btn-success"
                                onClick={handleExport}
                            >
                                <i className="bi bi-file-earmark-excel me-1"></i>
                                Export Excel
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            {/* Content */}

            {currentAttendances.length === 0 ? (
                <div className="card border-0 shadow-sm">
                    <div className="card-body text-center py-5">
                        <i className="bi bi-inbox fs-1 text-muted mb-3 d-block"></i>
                        <h5 className="text-muted">Tidak Ada Data Presensi</h5>
                        <p className="text-muted mb-3">
                            Tidak ada data presensi untuk filter yang dipilih
                        </p>
                        <button
                            className="btn btn-primary"
                            onClick={handleResetFilters}
                        >
                            <i className="bi bi-arrow-clockwise me-2"></i>
                            Reset Filter
                        </button>
                    </div>
                </div>
            ) : viewMode === "grid" ? (
                <>
                    {/* Grid View */}
                    <div className="row g-3 mb-4">
                        {currentAttendances.map((attendance) => {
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
                                        className="card border-0 shadow-sm h-100 card-hover"
                                        style={{ cursor: "pointer" }}
                                        onClick={() =>
                                            handleViewDetail(attendance)
                                        }
                                    >
                                        <div className="card-body">
                                            <div className="d-flex align-items-start mb-3">
                                                <img
                                                    src={getAvatarUrl(
                                                        attendance.user,
                                                    )}
                                                    alt={attendance.user?.name}
                                                    className="rounded-circle me-3"
                                                    width="48"
                                                    height="48"
                                                    style={{
                                                        objectFit: "cover",
                                                    }}
                                                    onError={(e) => {
                                                        e.target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                                                            attendance.user
                                                                ?.name ||
                                                            "User",
                                                        )}&background=0D8ABC&color=fff&size=128`;
                                                    }}
                                                />
                                                <div className="flex-grow-1">
                                                    <h6 className="mb-0">
                                                        {attendance.user?.name}
                                                    </h6>
                                                    <small className="text-muted">
                                                        {attendance.user?.nip}
                                                    </small>
                                                    <br />
                                                    {attendance.user?.division?.name ? (
                                                        <span
                                                            className="badge bg-primary bg-opacity-10 text-primary mt-1"
                                                            title={attendance.user.division.name}
                                                        >
                                                            {attendance.user.division.name}
                                                        </span>
                                                    ) : (
                                                        <span className="badge bg-secondary bg-opacity-10 text-secondary mt-1">
                                                            Tanpa Divisi
                                                        </span>
                                                    )}
                                                </div>
                                            </div>

                                            <div className="d-flex justify-content-between align-items-center mb-2">
                                                <span className="small text-muted">
                                                    <i className="bi bi-clock-history me-1"></i>
                                                    Check In
                                                </span>
                                                <strong>
                                                    {attendance.check_in_time
                                                        ? new Date(
                                                            attendance.check_in_time,
                                                        ).toLocaleTimeString(
                                                            "id-ID",
                                                            {
                                                                hour: "2-digit",
                                                                minute: "2-digit",
                                                                hour12: false,
                                                            },
                                                        )
                                                        : "-"}
                                                </strong>
                                            </div>

                                            <div className="d-flex justify-content-between align-items-center mb-3">
                                                <span className="small text-muted">
                                                    <i className="bi bi-clock-history me-1"></i>
                                                    Check Out
                                                </span>
                                                <strong>
                                                    {attendance.check_out_time ? (
                                                        new Date(
                                                            attendance.check_out_time,
                                                        ).toLocaleTimeString(
                                                            "id-ID",
                                                            {
                                                                hour: "2-digit",
                                                                minute: "2-digit",
                                                                hour12: false,
                                                            },
                                                        )
                                                    ) : (
                                                        <Badge bg="warning">
                                                            Belum
                                                        </Badge>
                                                    )}
                                                </strong>
                                            </div>

                                            <div className="d-flex gap-2">
                                                <Badge
                                                    bg={statusBadge.bg}
                                                    className="flex-fill text-center"
                                                >
                                                    <i
                                                        className={`bi bi-${statusBadge.icon} me-1`}
                                                    ></i>
                                                    {statusBadge.text}
                                                </Badge>
                                                <Badge
                                                    bg={workTypeBadge.bg}
                                                    className="flex-fill text-center"
                                                >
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
                        })}
                    </div>
                </>
            ) : (
                <>
                    {/* Table View */}
                    <div className="card border-0 shadow-sm mb-4">
                        <div className="card-body p-0">
                            <div className="table-responsive">
                                <table className="table table-hover mb-0">
                                    <thead className="table-light">
                                        <tr>
                                            <th style={{ width: "5%" }}>No</th>
                                            <th style={{ width: "25%" }}>
                                                User
                                            </th>
                                            <th style={{ width: "15%" }}>
                                                Divisi
                                            </th>
                                            <th style={{ width: "12%" }}>
                                                Check In
                                            </th>
                                            <th style={{ width: "12%" }}>
                                                Check Out
                                            </th>
                                            <th style={{ width: "12%" }}>
                                                Status
                                            </th>
                                            <th style={{ width: "12%" }}>
                                                Tipe Kerja
                                            </th>
                                            <th style={{ width: "7%" }}>
                                                Aksi
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {currentAttendances.map(
                                            (attendance, index) => {
                                                const statusBadge =
                                                    getStatusBadge(
                                                        attendance.status,
                                                    );
                                                const workTypeBadge =
                                                    getWorkTypeBadge(
                                                        attendance.work_type,
                                                    );
                                                return (
                                                    <tr key={attendance.id}>
                                                        <td>
                                                            {indexOfFirstItem +
                                                                index +
                                                                1}
                                                        </td>
                                                        <td>
                                                            <div className="d-flex align-items-center">
                                                                <img
                                                                    src={getAvatarUrl(
                                                                        attendance.user,
                                                                    )}
                                                                    alt={
                                                                        attendance
                                                                            .user
                                                                            ?.name
                                                                    }
                                                                    className="rounded-circle me-2"
                                                                    width="32"
                                                                    height="32"
                                                                    style={{
                                                                        objectFit:
                                                                            "cover",
                                                                    }}
                                                                    onError={(
                                                                        e,
                                                                    ) => {
                                                                        e.target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                                                                            attendance
                                                                                .user
                                                                                ?.name ||
                                                                            "User",
                                                                        )}&background=0D8ABC&color=fff&size=128`;
                                                                    }}
                                                                />
                                                                <div>
                                                                    <strong className="d-block">
                                                                        {
                                                                            attendance
                                                                                .user
                                                                                ?.name
                                                                        }
                                                                    </strong>
                                                                    <small className="text-muted">
                                                                        {
                                                                            attendance
                                                                                .user
                                                                                ?.nip
                                                                        }
                                                                    </small>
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
                                                        <td>
                                                            {attendance.check_in_time ? (
                                                                <>
                                                                    <i className="bi bi-clock me-1 text-muted"></i>
                                                                    {new Date(
                                                                        attendance.check_in_time,
                                                                    ).toLocaleTimeString(
                                                                        "id-ID",
                                                                        {
                                                                            hour: "2-digit",
                                                                            minute: "2-digit",
                                                                            hour12: false,
                                                                        },
                                                                    )}
                                                                </>
                                                            ) : (
                                                                <span className="text-muted">
                                                                    -
                                                                </span>
                                                            )}
                                                        </td>
                                                        <td>
                                                            {attendance.check_out_time ? (
                                                                <>
                                                                    <i className="bi bi-clock me-1 text-muted"></i>
                                                                    {new Date(
                                                                        attendance.check_out_time,
                                                                    ).toLocaleTimeString(
                                                                        "id-ID",
                                                                        {
                                                                            hour: "2-digit",
                                                                            minute: "2-digit",
                                                                            hour12: false,
                                                                        },
                                                                    )}
                                                                </>
                                                            ) : (
                                                                <Badge
                                                                    bg="warning"
                                                                    text="dark"
                                                                >
                                                                    Belum
                                                                </Badge>
                                                            )}
                                                        </td>
                                                        <td>
                                                            <Badge
                                                                bg={
                                                                    statusBadge.bg
                                                                }
                                                            >
                                                                <i
                                                                    className={`bi bi-${statusBadge.icon} me-1`}
                                                                ></i>
                                                                {
                                                                    statusBadge.text
                                                                }
                                                            </Badge>
                                                        </td>
                                                        <td>
                                                            <Badge
                                                                bg={
                                                                    workTypeBadge.bg
                                                                }
                                                            >
                                                                <i
                                                                    className={`bi bi-${workTypeBadge.icon} me-1`}
                                                                ></i>
                                                                {
                                                                    workTypeBadge.text
                                                                }
                                                            </Badge>
                                                        </td>
                                                        <td>
                                                            <OverlayTrigger
                                                                placement="top"
                                                                overlay={
                                                                    <Tooltip>
                                                                        Lihat
                                                                        Detail
                                                                    </Tooltip>
                                                                }
                                                            >
                                                                <button
                                                                    className="btn btn-sm btn-outline-primary"
                                                                    onClick={() =>
                                                                        handleViewDetail(
                                                                            attendance,
                                                                        )
                                                                    }
                                                                >
                                                                    <i className="bi bi-eye"></i>
                                                                </button>
                                                            </OverlayTrigger>
                                                        </td>
                                                    </tr>
                                                );
                                            },
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                </>
            )}

            {/* Pagination */}
            {totalPages > 1 && (
                <div className="d-flex justify-content-between align-items-center">
                    <p className="text-muted mb-0">
                        Menampilkan {indexOfFirstItem + 1} -{" "}
                        {Math.min(indexOfLastItem, attendances.length)} dari{" "}
                        {attendances.length} data
                    </p>
                    <nav>
                        <ul className="pagination mb-0">
                            <li
                                className={`page-item ${currentPage === 1 ? "disabled" : ""}`}
                            >
                                <button
                                    className="page-link"
                                    onClick={() =>
                                        setCurrentPage(currentPage - 1)
                                    }
                                >
                                    <i className="bi bi-chevron-left"></i>
                                </button>
                            </li>
                            {[...Array(totalPages)].map((_, i) => {
                                const page = i + 1;
                                // Show first, last, current, and adjacent pages
                                if (
                                    page === 1 ||
                                    page === totalPages ||
                                    (page >= currentPage - 1 &&
                                        page <= currentPage + 1)
                                ) {
                                    return (
                                        <li
                                            key={page}
                                            className={`page-item ${currentPage === page ? "active" : ""}`}
                                        >
                                            <button
                                                className="page-link"
                                                onClick={() =>
                                                    setCurrentPage(page)
                                                }
                                            >
                                                {page}
                                            </button>
                                        </li>
                                    );
                                } else if (
                                    page === currentPage - 2 ||
                                    page === currentPage + 2
                                ) {
                                    return (
                                        <li
                                            key={page}
                                            className="page-item disabled"
                                        >
                                            <span className="page-link">
                                                ...
                                            </span>
                                        </li>
                                    );
                                }
                                return null;
                            })}
                            <li
                                className={`page-item ${currentPage === totalPages ? "disabled" : ""}`}
                            >
                                <button
                                    className="page-link"
                                    onClick={() =>
                                        setCurrentPage(currentPage + 1)
                                    }
                                >
                                    <i className="bi bi-chevron-right"></i>
                                </button>
                            </li>
                        </ul>
                    </nav>
                </div>
            )}

            {/* Detail Modal — unified AttendanceDetailModal */}
            <AttendanceDetailModal
                show={showDetailModal}
                onClose={() => setShowDetailModal(false)}
                attendance={selectedAttendance}
                showUserInfo={true}
            />

            {/* Custom CSS */}
            <style>{`
                .card-hover {
                    transition: all 0.3s ease;
                }
                .card-hover:hover {
                    transform: translateY(-5px);
                    box-shadow: 0 0.5rem 1rem rgba(0, 0, 0, 0.15) !important;
                }
                .spin {
                    animation: spin 1s linear infinite;
                }
                @keyframes spin {
                    from {
                        transform: rotate(0deg);
                    }
                    to {
                        transform: rotate(360deg);
                    }
                }
            `}</style>
        </div>
    );
};

export default Monitoring;

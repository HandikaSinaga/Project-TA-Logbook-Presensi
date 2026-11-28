import { useState, useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import axiosInstance from "../../utils/axiosInstance";
import toast from "react-hot-toast";
import {
    Card,
    Row,
    Col,
    Form,
    Button,
    Badge,
    Spinner,
    OverlayTrigger,
    Tooltip,
} from "react-bootstrap";
import { getAvatarUrl } from "../../utils/Constant";
import {
    getJakartaDate,
    getJakartaFirstDayOfMonth,
    formatDateDMY,
    formatDateRangeDMY,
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
import LeaveDetailModal from "../../components/LeaveDetailModal";
import AppModal from "../../components/common/AppModal";
import AdvancedFilters from "../../components/common/AdvancedFilters";
import FilterBar from "../../components/common/FilterBar";
import HistoryPagination from "../../components/common/HistoryPagination";

const AdminLeave = () => {
    const [searchParams, setSearchParams] = useSearchParams();
    const initialDeepLink = parseModuleDeepLink(searchParams, [
        "pending",
        "approved",
        "rejected",
    ]);
    const openedLeaveRef = useRef(null);

    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [leaves, setLeaves] = useState([]);
    const [divisions, setDivisions] = useState([]);
    const [users, setUsers] = useState([]);

    // Pagination state
    const [page, setPage] = useState(1);
    const [pagination, setPagination] = useState(null);
    const [searchTerm, setSearchTerm] = useState("");
    const debouncedSearch = useDebounce(searchTerm, 320);

    const [filters, setFilters] = useState({
        start_date: initialDeepLink.hasDateFilter
            ? initialDeepLink.dateFrom
            : initialDeepLink.status && !initialDeepLink.fromCalendar
              ? ""
              : getJakartaFirstDayOfMonth(),
        end_date: initialDeepLink.hasDateFilter
            ? initialDeepLink.dateTo
            : initialDeepLink.status && !initialDeepLink.fromCalendar
              ? ""
              : getJakartaDate(),
        division_id: initialDeepLink.divisionId,
        leave_type: "",
        periode: "",
        sumber_magang: "",
        status: initialDeepLink.status,
    });

    const [selectedUserIds, setSelectedUserIds] = useState(
        initialDeepLink.userIds,
    );
    const [stats, setStats] = useState({
        total: 0,
        pending: 0,
        approved: 0,
        rejected: 0,
    });
    const [showDetailModal, setShowDetailModal] = useState(false);
    const [showRejectModal, setShowRejectModal] = useState(false);
    const [selectedLeave, setSelectedLeave] = useState(null);
    const [rejectionReason, setRejectionReason] = useState("");

    useEffect(() => {
        const dl = parseModuleDeepLink(searchParams, [
            "pending",
            "approved",
            "rejected",
        ]);
        if (dl.hasDateFilter || dl.status || dl.divisionId) {
            setFilters((prev) => ({
                ...prev,
                ...(dl.hasDateFilter
                    ? { start_date: dl.dateFrom, end_date: dl.dateTo }
                    : dl.status && !dl.fromCalendar
                      ? { start_date: "", end_date: "" }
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
            openedLeaveRef.current !== dl.openId &&
            leaves.length > 0
        ) {
            const match = leaves.find((l) => Number(l.id) === dl.openId);
            if (match) {
                openedLeaveRef.current = dl.openId;
                setSelectedLeave(match);
                setShowDetailModal(true);
            }
        }
    }, [leaves, searchParams]);

    useEffect(() => {
        fetchDivisions();
        fetchUsers();
    }, []);

    useEffect(() => {
        fetchLeaves();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
        filters.start_date,
        filters.end_date,
        filters.division_id,
        filters.status,
        filters.leave_type,
        filters.periode,
        filters.sumber_magang,
        debouncedSearch,
        selectedUserIds,
        page,
    ]);

    const fetchDivisions = async () => {
        try {
            const response = await axiosInstance.get("/admin/divisions");
            setDivisions(response.data.data || response.data || []);
        } catch (error) {
            console.error("Fetch divisions error:", error);
        }
    };

    const fetchUsers = async () => {
        try {
            const response = await axiosInstance.get("/admin/users");
            setUsers(response.data.data || response.data || []);
        } catch (error) {
            console.error("Fetch users error:", error);
        }
    };

    const fetchLeaves = async () => {
        try {
            setLoading(true);

            const params = {
                page,
                limit: 20,
            };

            if (filters.start_date) params.start_date = filters.start_date;
            if (filters.end_date) params.end_date = filters.end_date;
            if (filters.division_id) params.division_id = filters.division_id;
            if (filters.status) params.status = filters.status;
            if (filters.leave_type) params.type = filters.leave_type;
            if (filters.periode) params.periode = filters.periode;
            if (filters.sumber_magang) params.sumber_magang = filters.sumber_magang;
            if (debouncedSearch.trim()) params.search = debouncedSearch.trim();
            if (selectedUserIds.length > 0) {
                params.user_ids = selectedUserIds.join(",");
            }

            const response = await axiosInstance.get("/admin/izin", {
                params,
            });
            const data = Array.isArray(response.data.data)
                ? response.data.data
                : [];

            setLeaves(data);
            setPagination(response.data.pagination || null);

            const apiStats = response.data.stats;
            if (apiStats) {
                setStats({
                    total: apiStats.total ?? 0,
                    pending: apiStats.pending ?? 0,
                    approved: apiStats.approved ?? 0,
                    rejected: apiStats.rejected ?? 0,
                });
            } else {
                setStats({
                    total: response.data.pagination?.total_records || data.length,
                    pending: data.filter((l) => l.status === "pending").length,
                    approved: data.filter((l) => l.status === "approved").length,
                    rejected: data.filter((l) => l.status === "rejected").length,
                });
            }
        } catch (error) {
            console.error("Fetch leave error:", error);
            toast.error(
                error.response?.data?.message || "Gagal memuat data perizinan"
            );
            setLeaves([]);
            setStats({ total: 0, pending: 0, approved: 0, rejected: 0 });
        } finally {
            setLoading(false);
        }
    };

    const handleApprove = async (id) => {
        try {
            setSubmitting(true);
            await axiosInstance.put(`/admin/izin/${id}/approve`);
            toast.success("Pengajuan izin berhasil disetujui");
            setShowDetailModal(false);
            setSelectedLeave(null);
            fetchLeaves();
        } catch (error) {
            console.error("Admin approve leave error:", error);
            toast.error(
                error.response?.data?.message || "Gagal menyetujui pengajuan izin",
            );
        } finally {
            setSubmitting(false);
        }
    };

    const openRejectModal = (leave) => {
        setSelectedLeave(leave);
        setRejectionReason("");
        setShowRejectModal(true);
    };

    const handleReject = async () => {
        if (!rejectionReason.trim()) {
            toast.error("Alasan penolakan harus diisi");
            return;
        }
        try {
            setSubmitting(true);
            await axiosInstance.put(`/admin/izin/${selectedLeave.id}/reject`, {
                rejection_reason: rejectionReason.trim(),
            });
            toast.success("Pengajuan izin ditolak");
            setShowRejectModal(false);
            setShowDetailModal(false);
            setRejectionReason("");
            setSelectedLeave(null);
            fetchLeaves();
        } catch (error) {
            console.error("Admin reject leave error:", error);
            toast.error(
                error.response?.data?.message || "Gagal menolak pengajuan izin",
            );
        } finally {
            setSubmitting(false);
        }
    };

    const handleFilterChange = (field, value) => {
        if (field === "start_date" || field === "end_date") {
            setFilters((prev) => {
                const { from, to } = normalizeDateBounds(
                    field === "start_date" ? "from" : "to",
                    value,
                    prev.start_date,
                    prev.end_date,
                );
                return { ...prev, start_date: from, end_date: to };
            });
            setPage(1);
            return;
        }
        setFilters((prev) => ({ ...prev, [field]: value }));
        if (field !== "search") {
            setPage(1);
        }
    };

    const handleResetFilters = () => {
        setFilters({
            start_date: getJakartaFirstDayOfMonth(),
            end_date: getJakartaDate(),
            division_id: "",
            leave_type: "",
            periode: "",
            sumber_magang: "",
            status: "",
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
        if (filters.leave_type) {
            chips.push({
                key: "type",
                label: `Tipe: ${filters.leave_type === "izin_sakit" ? "Sakit" : "Izin Keperluan"}`,
                onRemove: () => handleFilterChange("leave_type", ""),
            });
        }
        if (filters.status) {
            const st = {
                pending: "Menunggu",
                approved: "Disetujui",
                rejected: "Ditolak",
            };
            chips.push({
                key: "status",
                label: `Status: ${st[filters.status] || filters.status}`,
                onRemove: () => handleFilterChange("status", ""),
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

    const handleViewDetail = (leave) => {
        setSelectedLeave(leave);
        setShowDetailModal(true);
    };

    const getStatusBadge = (status) => {
        const badges = {
            pending: "warning",
            approved: "success",
            rejected: "danger",
        };
        return badges[status] || "secondary";
    };

    const getStatusText = (status) => {
        const texts = {
            pending: "Menunggu",
            approved: "Disetujui",
            rejected: "Ditolak",
        };
        return texts[status] || status;
    };

    const getLeaveTypeBadge = (type) => {
        const badges = {
            izin_sakit: "warning",
            sakit: "warning",
            sick: "warning",
            izin_keperluan: "info",
            izin: "info",
            permission: "info",
            cuti_tahunan: "primary",
            cuti_bersama: "info",
            keperluan_keluarga: "secondary",
            lainnya: "dark",
        };
        return badges[type] || "secondary";
    };

    const getLeaveTypeText = (type) => {
        const texts = {
            izin_sakit: "Sakit",
            sakit: "Sakit",
            sick: "Sakit",
            izin_keperluan: "Izin Keperluan",
            izin: "Izin Keperluan",
            permission: "Izin Keperluan",
            cuti_tahunan: "Cuti Tahunan",
            cuti_bersama: "Cuti Bersama",
            keperluan_keluarga: "Keperluan Keluarga",
            lainnya: "Lainnya",
        };
        return texts[type] || type;
    };

    const formatDate = (dateString) => formatDateDMY(dateString);

    const calculateDuration = (startDate, endDate) => {
        if (!startDate || !endDate) return 0;
        const start = new Date(startDate);
        const end = new Date(endDate);
        const diffTime = Math.abs(end - start);
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
        return diffDays;
    };

    return (
        <div className="admin-leave">
            {/* Header */}
            <div className="d-flex justify-content-between align-items-center mb-4">
                <div>
                    <h2 className="mb-1">
                        <i className="bi bi-calendar-x me-2 text-primary"></i>
                        Monitoring Izin
                    </h2>
                    <p className="text-muted mb-0">
                        Kelola pengajuan izin dan cuti karyawan
                    </p>
                </div>
                <button
                    className="btn btn-outline-primary"
                    onClick={fetchLeaves}
                >
                    <i className="bi bi-arrow-clockwise me-2"></i>
                    Refresh
                </button>
            </div>

            {/* Statistics Cards (Interactive Filter) */}
            <div className="row g-3 mb-4">
                <div className="col-6 col-lg-3">
                    <button
                        type="button"
                        className={`kpi-card kpi-blue h-100 ${!filters.status ? "is-active" : ""}`}
                        onClick={() => handleKpiStatusFilter("")}
                        aria-pressed={!filters.status}
                        title="Tampilkan semua pengajuan izin"
                    >
                        <div className="kpi-card-body">
                            <div>
                                <h3 className="kpi-card-value">{stats.total}</h3>
                                <p className="kpi-card-label">Total Izin</p>
                            </div>
                            <span className="kpi-card-icon" aria-hidden="true">
                                <i className="bi bi-calendar-x-fill"></i>
                            </span>
                        </div>
                    </button>
                </div>
                <div className="col-6 col-lg-3">
                    <button
                        type="button"
                        className={`kpi-card kpi-orange h-100 ${filters.status === "pending" ? "is-active" : ""}`}
                        onClick={() => handleKpiStatusFilter("pending")}
                        aria-pressed={filters.status === "pending"}
                        title="Filter status Menunggu"
                    >
                        <div className="kpi-card-body">
                            <div>
                                <h3 className="kpi-card-value">{stats.pending}</h3>
                                <p className="kpi-card-label">Menunggu</p>
                            </div>
                            <span className="kpi-card-icon" aria-hidden="true">
                                <i className="bi bi-clock-history"></i>
                            </span>
                        </div>
                    </button>
                </div>
                <div className="col-6 col-lg-3">
                    <button
                        type="button"
                        className={`kpi-card kpi-green h-100 ${filters.status === "approved" ? "is-active" : ""}`}
                        onClick={() => handleKpiStatusFilter("approved")}
                        aria-pressed={filters.status === "approved"}
                        title="Filter status Disetujui"
                    >
                        <div className="kpi-card-body">
                            <div>
                                <h3 className="kpi-card-value">{stats.approved}</h3>
                                <p className="kpi-card-label">Disetujui</p>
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
                        className={`kpi-card kpi-rose h-100 ${filters.status === "rejected" ? "is-active" : ""}`}
                        onClick={() => handleKpiStatusFilter("rejected")}
                        aria-pressed={filters.status === "rejected"}
                        title="Filter status Ditolak"
                    >
                        <div className="kpi-card-body">
                            <div>
                                <h3 className="kpi-card-value">{stats.rejected}</h3>
                                <p className="kpi-card-label">Ditolak</p>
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

                <Row className="g-2 align-items-end">
                    <Col xs={12} md={3}>
                        <Form.Label
                            htmlFor="admin-leave-search"
                            className="small fw-semibold mb-1"
                        >
                            Cari Karyawan / Alasan
                        </Form.Label>
                        <Form.Control
                            id="admin-leave-search"
                            size="sm"
                            type="text"
                            placeholder="Nama, NIP, alasan izin..."
                            value={searchTerm}
                            onChange={(e) => {
                                setSearchTerm(e.target.value);
                                setPage(1);
                            }}
                        />
                    </Col>
                    <Col xs={6} md={2}>
                        <Form.Label
                            htmlFor="admin-leave-type"
                            className="small fw-semibold mb-1"
                        >
                            Tipe Izin
                        </Form.Label>
                        <Form.Select
                            id="admin-leave-type"
                            size="sm"
                            value={filters.leave_type}
                            onChange={(e) =>
                                handleFilterChange("leave_type", e.target.value)
                            }
                        >
                            <option value="">Semua Tipe</option>
                            <option value="izin_sakit">Sakit</option>
                            <option value="izin_keperluan">
                                Izin Keperluan
                            </option>
                        </Form.Select>
                    </Col>
                    <Col xs={6} md={2}>
                        <Form.Label
                            htmlFor="admin-leave-status"
                            className="small fw-semibold mb-1"
                        >
                            Status
                        </Form.Label>
                        <Form.Select
                            id="admin-leave-status"
                            size="sm"
                            value={filters.status}
                            onChange={(e) =>
                                handleFilterChange("status", e.target.value)
                            }
                        >
                            <option value="">Semua Status</option>
                            <option value="pending">Menunggu</option>
                            <option value="approved">Disetujui</option>
                            <option value="rejected">Ditolak</option>
                        </Form.Select>
                    </Col>
                    <Col xs={6} md={2}>
                        <Form.Label
                            htmlFor="admin-leave-start"
                            className="small fw-semibold mb-1"
                        >
                            Dari Tanggal
                        </Form.Label>
                        <Form.Control
                            id="admin-leave-start"
                            size="sm"
                            type="date"
                            value={filters.start_date}
                            onChange={(e) =>
                                handleFilterChange("start_date", e.target.value)
                            }
                        />
                    </Col>
                    <Col xs={6} md={3}>
                        <Form.Label
                            htmlFor="admin-leave-end"
                            className="small fw-semibold mb-1"
                        >
                            Sampai Tanggal
                        </Form.Label>
                        <Form.Control
                            id="admin-leave-end"
                            size="sm"
                            type="date"
                            value={filters.end_date}
                            min={filters.start_date || undefined}
                            onChange={(e) =>
                                handleFilterChange("end_date", e.target.value)
                            }
                        />
                    </Col>
                </Row>
            </FilterBar>

            {/* Leave Table + Mobile Cards */}
            <Card className="border-0 shadow-sm">
                <Card.Body className="p-0">
                    {loading ? (
                        <div className="text-center py-5">
                            <Spinner animation="border" size="sm" className="me-2" />
                            <span className="text-muted small">Memuat data perizinan...</span>
                        </div>
                    ) : leaves.length === 0 ? (
                        <div className="text-center py-5 px-3 text-muted">
                            <i className="bi bi-inbox fs-1 d-block mb-2 opacity-50" aria-hidden="true"></i>
                            <p className="mb-2">Tidak ada data perizinan.</p>
                            {activeFilterChips.length > 0 && (
                                <Button variant="outline-primary" size="sm" onClick={handleResetFilters}>
                                    Reset Filter
                                </Button>
                            )}
                        </div>
                    ) : (
                        <>
                            {/* Desktop Table */}
                            <div className="table-responsive d-none d-md-block" style={{ maxHeight: "600px", overflowY: "auto" }}>
                                <table className="table table-hover align-middle mb-0">
                                    <thead
                                        className="table-light"
                                        style={{
                                            position: "sticky",
                                            top: 0,
                                            zIndex: 1,
                                        }}
                                    >
                                        <tr>
                                            <th className="text-center" style={{ width: "54px" }}>No</th>
                                            <th>User</th>
                                            <th>Divisi</th>
                                            <th>Jenis Izin</th>
                                            <th>Periode Tanggal</th>
                                            <th>Durasi</th>
                                            <th>Status</th>
                                            <th className="text-center" style={{ width: "90px" }}>Aksi</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {leaves.map((leave, idx) => {
                                            const rowNum = getRowNumber(
                                                page,
                                                pagination?.limit || 20,
                                                idx,
                                            );
                                            const duration = calculateDuration(
                                                leave.start_date,
                                                leave.end_date,
                                            );
                                            return (
                                                <tr
                                                    key={leave.id}
                                                    className="history-clickable-row"
                                                    onClick={() => handleViewDetail(leave)}
                                                >
                                                    <td className="text-center">
                                                        <span className="history-row-num">
                                                            {rowNum}
                                                        </span>
                                                    </td>
                                                    <td>
                                                        <div className="d-flex align-items-center">
                                                            <img
                                                                src={getAvatarUrl(leave.user)}
                                                                alt={leave.user?.name}
                                                                className="rounded-circle me-2"
                                                                style={{
                                                                    width: "34px",
                                                                    height: "34px",
                                                                    objectFit: "cover",
                                                                }}
                                                                onError={(e) => {
                                                                    e.target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                                                                        leave.user?.name || "User",
                                                                    )}&background=0D8ABC&color=fff&size=128`;
                                                                }}
                                                            />
                                                            <div>
                                                                <div className="fw-semibold small">
                                                                    {leave.user?.name || "Unknown"}
                                                                </div>
                                                                <div className="text-muted small">
                                                                    {leave.user?.email}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td>
                                                        <span className="badge bg-secondary bg-opacity-10 text-secondary">
                                                            {leave.user?.division?.name || "-"}
                                                        </span>
                                                    </td>
                                                    <td className="text-nowrap">
                                                        <Badge bg={getLeaveTypeBadge(leave.type)}>
                                                            {getLeaveTypeText(leave.type)}
                                                        </Badge>
                                                    </td>
                                                    <td className="text-nowrap">
                                                        <div className="history-date-dmy small">
                                                            <i className="bi bi-calendar-range text-primary me-1" aria-hidden="true"></i>
                                                            {formatDateRangeDMY(
                                                                leave.start_date,
                                                                leave.end_date,
                                                            )}
                                                        </div>
                                                        {leave.created_at && (
                                                            <div className="history-date-day">
                                                                Ajuan: {formatDate(leave.created_at)}
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td className="text-nowrap">
                                                        <span className="history-duration-chip">
                                                            {duration} hari
                                                        </span>
                                                    </td>
                                                    <td className="text-nowrap">
                                                        <Badge bg={getStatusBadge(leave.status)}>
                                                            {getStatusText(leave.status)}
                                                        </Badge>
                                                    </td>
                                                    <td
                                                        className="text-center"
                                                        onClick={(e) => e.stopPropagation()}
                                                    >
                                                        <Button
                                                            variant="outline-primary"
                                                            size="sm"
                                                            onClick={() => handleViewDetail(leave)}
                                                            title="Lihat detail izin"
                                                            aria-label="Lihat detail izin"
                                                        >
                                                            <i className="bi bi-eye" aria-hidden="true"></i>
                                                        </Button>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>

                            {/* Mobile Card List */}
                            <div className="d-md-none attendance-mobile-list p-2">
                                {leaves.map((leave, idx) => {
                                    const rowNum = getRowNumber(
                                        page,
                                        pagination?.limit || 20,
                                        idx,
                                    );
                                    const duration = calculateDuration(
                                        leave.start_date,
                                        leave.end_date,
                                    );
                                    return (
                                        <div
                                            key={leave.id}
                                            className="attendance-mobile-card is-clickable"
                                            role="button"
                                            tabIndex={0}
                                            onClick={() => handleViewDetail(leave)}
                                            onKeyDown={(e) => {
                                                if (e.key === "Enter" || e.key === " ") {
                                                    e.preventDefault();
                                                    handleViewDetail(leave);
                                                }
                                            }}
                                        >
                                            <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
                                                <div className="d-flex align-items-center gap-2 min-w-0">
                                                    <span className="history-row-num">
                                                        #{rowNum}
                                                    </span>
                                                    <div className="min-w-0">
                                                        <div className="fw-semibold small text-truncate">
                                                            {leave.user?.name || "Unknown"}
                                                        </div>
                                                        <div className="history-date-dmy small text-muted">
                                                            {formatDateRangeDMY(
                                                                leave.start_date,
                                                                leave.end_date,
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                                <Badge bg={getStatusBadge(leave.status)} className="flex-shrink-0">
                                                    {getStatusText(leave.status)}
                                                </Badge>
                                            </div>
                                            <div className="d-flex flex-wrap align-items-center gap-2 small">
                                                <Badge bg={getLeaveTypeBadge(leave.type)}>
                                                    {getLeaveTypeText(leave.type)}
                                                </Badge>
                                                <span className="history-duration-chip" style={{ fontSize: "0.72rem" }}>
                                                    {duration} hari
                                                </span>
                                                <span className="text-muted ms-auto text-truncate" style={{ fontSize: "0.72rem" }}>
                                                    {leave.user?.division?.name || "-"}
                                                </span>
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
                                    itemLabel="pengajuan"
                                    ariaLabel="Navigasi halaman perizinan admin"
                                />
                            )}
                        </>
                    )}
                </Card.Body>
            </Card>

            {/* Detail Modal – shared component (Admin can also audit escalated pending leaves) */}
            <LeaveDetailModal
                show={showDetailModal}
                onClose={() => setShowDetailModal(false)}
                leave={selectedLeave}
                onApprove={handleApprove}
                onReject={openRejectModal}
            />

            {/* Admin Reject Modal */}
            <AppModal
                show={showRejectModal}
                onClose={() => {
                    if (submitting) return;
                    setShowRejectModal(false);
                    setRejectionReason("");
                }}
                title="Tolak Pengajuan Izin"
                subtitle={selectedLeave?.user?.name || ""}
                icon="bi-x-circle-fill"
                tone="danger"
                size="md"
                staticBackdrop
                footer={
                    <>
                        <button
                            type="button"
                            className="btn btn-outline-secondary btn-compact-mobile"
                            disabled={submitting}
                            onClick={() => {
                                setShowRejectModal(false);
                                setRejectionReason("");
                            }}
                        >
                            Batal
                        </button>
                        <button
                            type="button"
                            className="btn btn-danger btn-compact-mobile"
                            onClick={handleReject}
                            disabled={submitting || !rejectionReason.trim()}
                        >
                            <i className="bi bi-x-circle" aria-hidden="true" />
                            {submitting ? "Menyimpan..." : "Ya, Tolak Pengajuan"}
                        </button>
                    </>
                }
            >
                <Form.Group>
                    <Form.Label className="fw-semibold">
                        Alasan Penolakan <span className="text-danger">*</span>
                    </Form.Label>
                    <Form.Control
                        as="textarea"
                        rows={4}
                        placeholder="Jelaskan alasan penolakan pengajuan izin ini..."
                        value={rejectionReason}
                        onChange={(e) => setRejectionReason(e.target.value)}
                        disabled={submitting}
                    />
                </Form.Group>
            </AppModal>
        </div>
    );
};

export default AdminLeave;

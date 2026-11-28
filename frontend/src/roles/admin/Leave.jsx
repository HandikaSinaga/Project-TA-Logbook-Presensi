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
} from "../../utils/dateUtils";
import { parseModuleDeepLink } from "../../utils/calendarDeepLink";
import LeaveDetailModal from "../../components/LeaveDetailModal";
import AppModal from "../../components/common/AppModal";
import AdvancedFilters from "../../components/common/AdvancedFilters";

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
    const [activeQuickDate, setActiveQuickDate] = useState("");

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
        setFilters((prev) => ({ ...prev, [field]: value }));
        if (field === "start_date" || field === "end_date") {
            setActiveQuickDate("");
        }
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
        setActiveQuickDate("");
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

    // Quick date filters
    const handleQuickDate = (type) => {
        if (type === "all") {
            setFilters((prev) => ({ ...prev, start_date: "", end_date: "" }));
            setActiveQuickDate("");
            setPage(1);
            return;
        }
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
                    0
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
            start_date: getJakartaDate(startDate),
            end_date: getJakartaDate(endDate),
        }));
        setActiveQuickDate(type);
        setPage(1);
    };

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

    const formatDate = (dateString) => {
        if (!dateString) return "-";
        const date = new Date(dateString);
        return date.toLocaleDateString("id-ID", {
            day: "2-digit",
            month: "long",
            year: "numeric",
        });
    };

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

            {/* Filters */}
            <Card className="border-0 shadow-sm mb-4">
                <Card.Body>
                    <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                        <h5 className="mb-0">
                            <i className="bi bi-funnel me-2"></i>
                            Filter Data
                        </h5>
                        <div className="d-flex flex-wrap gap-2">
                            <OverlayTrigger
                                placement="top"
                                overlay={
                                    <Tooltip>Tampilkan data hari ini</Tooltip>
                                }
                            >
                                <Button
                                    type="button"
                                    size="sm"
                                    variant={activeQuickDate === "today" ? "primary" : "outline-primary"}
                                    onClick={() => handleQuickDate("today")}
                                >
                                    <i className="bi bi-calendar-day me-1"></i>
                                    Hari Ini
                                </Button>
                            </OverlayTrigger>
                            <OverlayTrigger
                                placement="top"
                                overlay={
                                    <Tooltip>
                                        Tampilkan data minggu ini (Senin -
                                        Minggu)
                                    </Tooltip>
                                }
                            >
                                <Button
                                    type="button"
                                    size="sm"
                                    variant={activeQuickDate === "thisWeek" ? "primary" : "outline-primary"}
                                    onClick={() => handleQuickDate("thisWeek")}
                                >
                                    <i className="bi bi-calendar-week me-1"></i>
                                    Minggu Ini
                                </Button>
                            </OverlayTrigger>
                            <OverlayTrigger
                                placement="top"
                                overlay={
                                    <Tooltip>Tampilkan data bulan ini</Tooltip>
                                }
                            >
                                <Button
                                    type="button"
                                    size="sm"
                                    variant={activeQuickDate === "thisMonth" ? "primary" : "outline-primary"}
                                    onClick={() => handleQuickDate("thisMonth")}
                                >
                                    <i className="bi bi-calendar-month me-1"></i>
                                    Bulan Ini
                                </Button>
                            </OverlayTrigger>
                            <OverlayTrigger
                                placement="top"
                                overlay={
                                    <Tooltip>Tampilkan data tahun ini</Tooltip>
                                }
                            >
                                <Button
                                    type="button"
                                    size="sm"
                                    variant={activeQuickDate === "thisYear" ? "primary" : "outline-primary"}
                                    onClick={() => handleQuickDate("thisYear")}
                                >
                                    <i className="bi bi-calendar-range me-1"></i>
                                    Tahun Ini
                                </Button>
                            </OverlayTrigger>
                        </div>
                    </div>

                    <AdvancedFilters
                        filters={filters}
                        setFilters={setFilters}
                        selectedUserIds={selectedUserIds}
                        setSelectedUserIds={setSelectedUserIds}
                        showDivision={true}
                        showPeriode={true}
                        showUser={true}
                        showSumberMagang={true}
                        role="admin"
                        externalUsers={users}
                        externalDivisions={divisions}
                    />

                    <Row className="g-3 mt-2">
                        <Col md={3}>
                            <Form.Group>
                                <Form.Label className="small fw-semibold">
                                    Tanggal Mulai
                                    <span className="text-danger">*</span>
                                </Form.Label>
                                <Form.Control
                                    type="date"
                                    value={filters.start_date}
                                    onChange={(e) =>
                                        handleFilterChange(
                                            "start_date",
                                            e.target.value
                                        )
                                    }
                                />
                            </Form.Group>
                        </Col>
                        <Col md={3}>
                            <Form.Group>
                                <Form.Label className="small fw-semibold">
                                    Tanggal Akhir
                                    <span className="text-danger">*</span>
                                </Form.Label>
                                <Form.Control
                                    type="date"
                                    value={filters.end_date}
                                    onChange={(e) =>
                                        handleFilterChange(
                                            "end_date",
                                            e.target.value
                                        )
                                    }
                                    min={filters.start_date}
                                />
                            </Form.Group>
                        </Col>
                        <Col md={2}>
                            <Form.Group>
                                <Form.Label className="small fw-semibold">
                                    Tipe Izin
                                </Form.Label>
                                <Form.Select
                                    value={filters.leave_type}
                                    onChange={(e) =>
                                        handleFilterChange(
                                            "leave_type",
                                            e.target.value
                                        )
                                    }
                                >
                                    <option value="">Semua Tipe</option>
                                    <option value="izin_sakit">Sakit</option>
                                    <option value="izin_keperluan">Izin Keperluan</option>
                                </Form.Select>
                            </Form.Group>
                        </Col>
                        <Col md={2}>
                            <Form.Group>
                                <Form.Label className="small fw-semibold">
                                    Status
                                </Form.Label>
                                <Form.Select
                                    value={filters.status}
                                    onChange={(e) =>
                                        handleFilterChange(
                                            "status",
                                            e.target.value
                                        )
                                    }
                                >
                                    <option value="">Semua Status</option>
                                    <option value="pending">Menunggu</option>
                                    <option value="approved">Disetujui</option>
                                    <option value="rejected">Ditolak</option>
                                </Form.Select>
                            </Form.Group>
                        </Col>
                        <Col md={2} className="d-flex align-items-end gap-2">
                            <Button
                                variant="outline-danger"
                                onClick={handleResetFilters}
                                className="w-100"
                            >
                                <i className="bi bi-arrow-clockwise me-2"></i>
                                Reset
                            </Button>
                        </Col>
                    </Row>
                </Card.Body>
            </Card>

            {/* Leave Table */}
            <Card className="border-0 shadow-sm">
                <Card.Body className="p-0">
                    <div style={{ maxHeight: "600px", overflowY: "auto" }}>
                        <table className="table table-hover mb-0">
                            <thead
                                className="table-light"
                                style={{
                                    position: "sticky",
                                    top: 0,
                                    zIndex: 1,
                                }}
                            >
                                <tr>
                                    <th>User</th>
                                    <th>Divisi</th>
                                    <th>Jenis Izin</th>
                                    <th>Tanggal</th>
                                    <th>Durasi</th>
                                    <th>Status</th>
                                    <th>Aksi</th>
                                </tr>
                            </thead>
                            <tbody>
                                {loading ? (
                                    <tr>
                                        <td
                                            colSpan="7"
                                            className="text-center py-4"
                                        >
                                            <Spinner
                                                animation="border"
                                                size="sm"
                                                className="me-2"
                                            />
                                            Memuat data...
                                        </td>
                                    </tr>
                                ) : leaves.length > 0 ? (
                                    leaves.map((leave) => (
                                        <tr key={leave.id}>
                                            <td>
                                                <div className="d-flex align-items-center">
                                                    <img
                                                        src={getAvatarUrl(
                                                            leave.user
                                                        )}
                                                        alt={leave.user?.name}
                                                        className="rounded-circle me-2"
                                                        style={{
                                                            width: "32px",
                                                            height: "32px",
                                                            objectFit: "cover",
                                                        }}
                                                        onError={(e) => {
                                                            e.target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                                                                leave.user
                                                                    ?.name ||
                                                                    "User"
                                                            )}&background=0D8ABC&color=fff&size=128`;
                                                        }}
                                                    />
                                                    <div>
                                                        <div className="fw-semibold small">
                                                            {leave.user?.name ||
                                                                "Unknown"}
                                                        </div>
                                                        <div className="text-muted small">
                                                            {leave.user?.email}
                                                        </div>
                                                    </div>
                                                </div>
                                            </td>
                                            <td>
                                                <span className="badge bg-light text-dark">
                                                    {leave.user?.division
                                                        ?.name || "N/A"}
                                                </span>
                                            </td>
                                            <td>
                                                <Badge
                                                    bg={getLeaveTypeBadge(
                                                        leave.type
                                                    )}
                                                >
                                                    {getLeaveTypeText(
                                                        leave.type
                                                    )}
                                                </Badge>
                                            </td>
                                            <td>
                                                <div className="small">
                                                    <div>
                                                        <i className="bi bi-calendar-event me-1"></i>
                                                        {formatDate(
                                                            leave.start_date
                                                        )}
                                                    </div>
                                                    {leave.end_date &&
                                                        leave.end_date !==
                                                            leave.start_date && (
                                                            <div className="text-muted">
                                                                <i className="bi bi-arrow-right me-1"></i>
                                                                {formatDate(
                                                                    leave.end_date
                                                                )}
                                                            </div>
                                                        )}
                                                </div>
                                            </td>
                                            <td>
                                                <span className="badge bg-info">
                                                    {calculateDuration(
                                                        leave.start_date,
                                                        leave.end_date
                                                    )}{" "}
                                                    hari
                                                </span>
                                            </td>
                                            <td>
                                                <Badge
                                                    bg={getStatusBadge(
                                                        leave.status
                                                    )}
                                                >
                                                    {getStatusText(
                                                        leave.status
                                                    )}
                                                </Badge>
                                            </td>
                                            <td>
                                                <Button
                                                    variant="outline-primary"
                                                    size="sm"
                                                    onClick={() =>
                                                        handleViewDetail(leave)
                                                    }
                                                >
                                                    <i className="bi bi-eye"></i>
                                                </Button>
                                            </td>
                                        </tr>
                                    ))
                                ) : (
                                    <tr>
                                        <td
                                            colSpan="7"
                                            className="text-center py-4"
                                        >
                                            <i className="bi bi-inbox fs-1 text-muted d-block mb-2"></i>
                                            <span className="text-muted">
                                                Tidak ada data perizinan
                                            </span>
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>

                    {/* Pagination */}
                    {!loading && pagination && pagination.total_pages > 1 && (
                        <div className="d-flex justify-content-between align-items-center p-3 border-top">
                            <div className="text-muted small">
                                Menampilkan {(page - 1) * pagination.limit + 1}{" "}
                                -{" "}
                                {Math.min(
                                    page * pagination.limit,
                                    pagination.total_records
                                )}{" "}
                                dari {pagination.total_records} data
                            </div>
                            <nav>
                                <ul className="pagination mb-0">
                                    <li
                                        className={`page-item ${
                                            !pagination.has_prev
                                                ? "disabled"
                                                : ""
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
                                        {
                                            length: Math.min(
                                                5,
                                                pagination.total_pages
                                            ),
                                        },
                                        (_, i) => {
                                            let pageNum;
                                            if (pagination.total_pages <= 5) {
                                                pageNum = i + 1;
                                            } else if (page <= 3) {
                                                pageNum = i + 1;
                                            } else if (
                                                page >=
                                                pagination.total_pages - 2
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
                                                    className={`page-item ${
                                                        page === pageNum
                                                            ? "active"
                                                            : ""
                                                    }`}
                                                >
                                                    <button
                                                        className="page-link"
                                                        onClick={() =>
                                                            setPage(pageNum)
                                                        }
                                                    >
                                                        {pageNum}
                                                    </button>
                                                </li>
                                            );
                                        }
                                    )}

                                    <li
                                        className={`page-item ${
                                            !pagination.has_next
                                                ? "disabled"
                                                : ""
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

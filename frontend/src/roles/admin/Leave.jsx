import { useState, useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import axiosInstance from "../../utils/axiosInstance";
import toast from "react-hot-toast";
import { Card, Row, Col, Form, Button, Badge, Spinner } from "react-bootstrap";
import { getAvatarUrl, getDefaultAvatarUrl } from "../../utils/Constant";
import {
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
import ConfirmModal from "../../components/common/ConfirmModal";
import AdvancedFilters from "../../components/common/AdvancedFilters";
import FilterBar from "../../components/common/FilterBar";
import HistoryPagination from "../../components/common/HistoryPagination";
import EmptyStateIllustration from "../../components/common/EmptyStateIllustration";

const REJECTION_TEMPLATES = [
    "Lampiran bukti pendukung (surat dokter / keterangan) belum dilampirkan.",
    "Pengajuan izin tidak memenuhi batas waktu minimal pengajuan.",
    "Alasan pengajuan izin masih terlalu singkat, mohon jelaskan lebih rinci.",
    "Tanggal izin bertabrakan dengan jadwal prioritas divisi.",
];

const formatReviewerLabel = (reviewer) => {
    if (!reviewer?.name) return null;
    const roleLabel =
        reviewer.role === "admin"
            ? "Admin"
            : reviewer.role === "supervisor"
                ? "Supervisor"
                : null;
    return roleLabel ? `${reviewer.name} (${roleLabel})` : reviewer.name;
};

const getStatusBadge = (status) => {
    const badges = {
        pending: { bg: "warning", icon: "clock-fill", text: "Menunggu" },
        approved: { bg: "success", icon: "check-circle-fill", text: "Disetujui" },
        rejected: { bg: "danger", icon: "x-circle-fill", text: "Ditolak" },
    };
    return badges[status] || { bg: "secondary", icon: "question-circle", text: status };
};

const getLeaveTypeMeta = (type) => {
    const map = {
        izin_sakit: { bg: "warning", icon: "hospital", text: "Sakit" },
        sakit: { bg: "warning", icon: "hospital", text: "Sakit" },
        sick: { bg: "warning", icon: "hospital", text: "Sakit" },
        izin_keperluan: {
            bg: "info",
            icon: "clipboard-check",
            text: "Izin Keperluan",
        },
        izin: { bg: "info", icon: "clipboard-check", text: "Izin Keperluan" },
        permission: {
            bg: "info",
            icon: "clipboard-check",
            text: "Izin Keperluan",
        },
        cuti_tahunan: { bg: "primary", icon: "calendar-x", text: "Cuti Tahunan" },
        cuti_bersama: { bg: "info", icon: "calendar-heart", text: "Cuti Bersama" },
        keperluan_keluarga: {
            bg: "secondary",
            icon: "house-heart",
            text: "Keperluan Keluarga",
        },
        lainnya: { bg: "secondary", icon: "three-dots", text: "Lainnya" },
    };
    return map[type] || { bg: "secondary", icon: "question-circle", text: type || "-" };
};

const calculateDuration = (startDate, endDate, storedDuration = null) => {
    if (storedDuration && Number(storedDuration) > 0) return Number(storedDuration);
    if (!startDate || !endDate) return 0;
    const start = new Date(startDate);
    const end = new Date(endDate);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;
    const diffTime = Math.abs(end - start);
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
};

const AdminLeave = () => {
    const [searchParams, setSearchParams] = useSearchParams();
    const initialDeepLink = parseModuleDeepLink(searchParams, [
        "pending",
        "approved",
        "rejected",
    ]);
    const openedLeaveRef = useRef(null);
    const fetchReqIdRef = useRef(0);

    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [leaves, setLeaves] = useState([]);
    const [divisions, setDivisions] = useState([]);
    const [users, setUsers] = useState([]);

    // Pagination & search state
    const [page, setPage] = useState(1);
    const [pagination, setPagination] = useState(null);
    const [searchTerm, setSearchTerm] = useState("");
    const debouncedSearch = useDebounce(searchTerm, 320);

    // Default to "Semua" (empty dates) so pending & historical leaves are never hidden on initial load
    const [filters, setFilters] = useState({
        date_from: initialDeepLink.hasDateFilter ? initialDeepLink.dateFrom : "",
        date_to: initialDeepLink.hasDateFilter ? initialDeepLink.dateTo : "",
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
        sick: 0,
        permission: 0,
    });

    // Modals
    const [showDetailModal, setShowDetailModal] = useState(false);
    const [showApproveModal, setShowApproveModal] = useState(false);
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
                    ? { date_from: dl.dateFrom, date_to: dl.dateTo }
                    : dl.status
                        ? { date_from: "", date_to: "" }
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
        const loadMeta = async () => {
            try {
                const [divRes, userRes] = await Promise.allSettled([
                    axiosInstance.get("/admin/divisions"),
                    axiosInstance.get("/admin/users"),
                ]);
                if (divRes.status === "fulfilled") {
                    setDivisions(divRes.value.data?.data || divRes.value.data || []);
                }
                if (userRes.status === "fulfilled") {
                    setUsers(userRes.value.data?.data || userRes.value.data || []);
                }
            } catch (error) {
                console.error("Load metadata error:", error);
            }
        };
        loadMeta();
    }, []);

    useEffect(() => {
        fetchLeaves();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
        filters.date_from,
        filters.date_to,
        filters.division_id,
        filters.status,
        filters.leave_type,
        filters.periode,
        filters.sumber_magang,
        debouncedSearch,
        selectedUserIds,
        page,
    ]);

    const fetchLeaves = async () => {
        const reqId = ++fetchReqIdRef.current;
        try {
            setLoading(true);

            const params = {
                page,
                limit: 20,
            };

            if (filters.date_from) params.date_from = filters.date_from;
            if (filters.date_to) params.date_to = filters.date_to;
            if (filters.division_id) params.division_id = filters.division_id;
            if (filters.status) params.status = filters.status;
            if (filters.leave_type) params.type = filters.leave_type;
            if (filters.periode) params.periode = filters.periode;
            if (filters.sumber_magang) params.sumber_magang = filters.sumber_magang;
            if (debouncedSearch.trim()) params.search = debouncedSearch.trim();
            if (selectedUserIds.length > 0) {
                params.user_ids = selectedUserIds.join(",");
            }

            const response = await axiosInstance.get("/admin/izin", { params });
            if (reqId !== fetchReqIdRef.current) return;

            const data = Array.isArray(response.data?.data)
                ? response.data.data
                : [];
            const pag = response.data?.pagination || null;

            // Auto-recover if current page became out-of-range after an approval/filter change
            if (pag && pag.total_pages > 0 && page > pag.total_pages) {
                setPage(1);
                return;
            }

            setLeaves(data);
            setPagination(pag);

            const apiStats = response.data?.stats;
            if (apiStats) {
                setStats({
                    total: apiStats.total ?? 0,
                    pending: apiStats.pending ?? 0,
                    approved: apiStats.approved ?? 0,
                    rejected: apiStats.rejected ?? 0,
                    sick: apiStats.sick ?? 0,
                    permission: apiStats.permission ?? 0,
                });
            } else {
                setStats({
                    total: pag?.total_records || data.length,
                    pending: data.filter((l) => l.status === "pending").length,
                    approved: data.filter((l) => l.status === "approved").length,
                    rejected: data.filter((l) => l.status === "rejected").length,
                    sick: data.filter(
                        (l) => l.type === "izin_sakit" || l.type === "sick",
                    ).length,
                    permission: data.filter(
                        (l) =>
                            l.type === "izin_keperluan" ||
                            l.type === "permission" ||
                            l.type === "izin",
                    ).length,
                });
            }
        } catch (error) {
            if (reqId !== fetchReqIdRef.current) return;
            console.error("Fetch leave error:", error);
            toast.error(
                error.response?.data?.message || "Gagal memuat data perizinan",
            );
            setLeaves([]);
            setStats({
                total: 0,
                pending: 0,
                approved: 0,
                rejected: 0,
                sick: 0,
                permission: 0,
            });
        } finally {
            if (reqId === fetchReqIdRef.current) {
                setLoading(false);
            }
        }
    };

    const openApproveConfirm = (leaveOrId) => {
        const target =
            typeof leaveOrId === "object"
                ? leaveOrId
                : leaves.find((l) => Number(l.id) === Number(leaveOrId)) ||
                selectedLeave;
        if (!target) return;
        setSelectedLeave(target);
        setShowDetailModal(false);
        setShowApproveModal(true);
    };

    const handleApproveConfirm = async () => {
        if (!selectedLeave || submitting) return;
        try {
            setSubmitting(true);
            await axiosInstance.put(`/admin/izin/${selectedLeave.id}/approve`);
            toast.success("Pengajuan izin berhasil disetujui");
            setShowApproveModal(false);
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
        setShowDetailModal(false);
        setShowRejectModal(true);
    };

    const handleReject = async () => {
        const cleanReason = rejectionReason.trim();
        if (cleanReason.length < 5) {
            toast.error("Alasan penolakan wajib diisi minimal 5 karakter");
            return;
        }
        try {
            setSubmitting(true);
            await axiosInstance.put(`/admin/izin/${selectedLeave.id}/reject`, {
                rejection_reason: cleanReason,
            });
            toast.success("Pengajuan izin berhasil ditolak");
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
        if (field === "date_from" || field === "date_to") {
            setFilters((prev) => {
                const { from, to } = normalizeDateBounds(
                    field === "date_from" ? "from" : "to",
                    value,
                    prev.date_from,
                    prev.date_to,
                );
                return { ...prev, date_from: from, date_to: to };
            });
            setPage(1);
            return;
        }
        setFilters((prev) => ({ ...prev, [field]: value }));
        setPage(1);
    };

    const handleResetFilters = () => {
        setFilters({
            date_from: "",
            date_to: "",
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
                label: `Karyawan: ${selectedUserIds.length} dipilih`,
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
        if (filters.date_from || filters.date_to) {
            chips.push({
                key: "date",
                label: `Tanggal: ${formatShortDateRange(filters.date_from, filters.date_to)}`,
                onRemove: () => handleQuickDate("all"),
            });
        }
        return chips;
    })();

    const handleViewDetail = (leave) => {
        setSelectedLeave(leave);
        setShowDetailModal(true);
    };

    const approveRate =
        stats.total > 0 ? Math.round((stats.approved / stats.total) * 100) : 0;
    const rejectRate =
        stats.total > 0 ? Math.round((stats.rejected / stats.total) * 100) : 0;

    return (
        <div className="admin-leave">
            {/* Header */}
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-4">
                <div>
                    <h1 className="page-title mb-1">
                        <i
                            className="bi bi-calendar-check me-2 text-primary"
                            aria-hidden="true"
                        />
                        Monitoring Izin
                    </h1>
                    <p className="text-muted mb-0">
                        Pantau, audit, dan proses pengajuan izin seluruh karyawan
                    </p>
                </div>
                <button
                    type="button"
                    className="btn btn-outline-primary"
                    onClick={fetchLeaves}
                    disabled={loading}
                >
                    <i
                        className="bi bi-arrow-clockwise me-2"
                        aria-hidden="true"
                    />
                    Refresh
                </button>
            </div>

            {/* Interactive KPI Cards */}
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
                                <div className="kpi-card-meta">
                                    Sakit {stats.sick} • Keperluan {stats.permission}
                                </div>
                            </div>
                            <span className="kpi-card-icon" aria-hidden="true">
                                <i className="bi bi-calendar-x-fill" />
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
                                <div className="kpi-card-meta">
                                    {stats.pending > 0
                                        ? "Perlu persetujuan"
                                        : "Semua sudah diproses"}
                                </div>
                            </div>
                            <span className="kpi-card-icon" aria-hidden="true">
                                <i className="bi bi-clock-history" />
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
                                <div className="kpi-card-meta">
                                    {approveRate}% dari total
                                </div>
                            </div>
                            <span className="kpi-card-icon" aria-hidden="true">
                                <i className="bi bi-check-circle-fill" />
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
                                <div className="kpi-card-meta">
                                    {rejectRate}% dari total
                                </div>
                            </div>
                            <span className="kpi-card-icon" aria-hidden="true">
                                <i className="bi bi-x-circle-fill" />
                            </span>
                        </div>
                    </button>
                </div>
            </div>

            {/* Pending Attention Banner */}
            {stats.pending > 0 && filters.status !== "pending" && (
                <div
                    className="rounded-3 p-3 mb-3 d-flex flex-wrap align-items-center justify-content-between gap-2"
                    style={{
                        backgroundColor: "var(--warning-soft)",
                        border: "1px solid var(--warning-soft-border)",
                        color: "var(--warning-soft-text)",
                    }}
                    role="status"
                >
                    <div className="d-flex align-items-center gap-2 small">
                        <i
                            className="bi bi-exclamation-circle-fill fs-5 flex-shrink-0"
                            aria-hidden="true"
                        />
                        <span>
                            Terdapat <strong>{stats.pending} pengajuan izin</strong>{" "}
                            yang masih menunggu persetujuan.
                        </span>
                    </div>
                    <Button
                        size="sm"
                        variant="warning"
                        className="fw-semibold"
                        onClick={() => handleKpiStatusFilter("pending")}
                    >
                        <i className="bi bi-funnel-fill me-1" aria-hidden="true" />
                        Tampilkan Menunggu
                    </Button>
                </div>
            )}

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
                            placeholder="Nama, NIP, alasan, catatan..."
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
                            value={filters.date_from}
                            onChange={(e) =>
                                handleFilterChange("date_from", e.target.value)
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
                            value={filters.date_to}
                            min={filters.date_from || undefined}
                            onChange={(e) =>
                                handleFilterChange("date_to", e.target.value)
                            }
                        />
                    </Col>
                </Row>
            </FilterBar>

            {/* Leave Table + Mobile Cards */}
            <Card className="border-0 shadow-sm">
                <Card.Header className="border-bottom py-3 px-3 px-md-4 d-flex flex-wrap justify-content-between align-items-center gap-2">
                    <h5 className="mb-0 fs-6 fw-bold">
                        <i
                            className="bi bi-list-ul me-2 text-primary"
                            aria-hidden="true"
                        />
                        Daftar Pengajuan Izin Karyawan
                    </h5>
                    {pagination && (
                        <span className="badge bg-secondary">
                            {pagination.total_records} pengajuan
                        </span>
                    )}
                </Card.Header>
                <Card.Body className="p-0">
                    {loading ? (
                        <div className="text-center py-5">
                            <Spinner animation="border" size="sm" className="me-2" />
                            <span className="text-muted small">
                                Memuat data perizinan...
                            </span>
                        </div>
                    ) : leaves.length === 0 ? (
                        <EmptyStateIllustration
                            variant={filters.status === "pending" ? "done" : "search"}
                            title={
                                filters.status === "pending"
                                    ? "Tidak ada antrean izin menunggu review."
                                    : activeFilterChips.length > 0
                                        ? "Tidak ada pengajuan izin yang sesuai dengan filter."
                                        : "Belum ada data pengajuan izin karyawan."
                            }
                            action={
                                activeFilterChips.length > 0 ? (
                                    <Button
                                        variant="outline-primary"
                                        size="sm"
                                        onClick={handleResetFilters}
                                    >
                                        Reset Filter
                                    </Button>
                                ) : null
                            }
                        />
                    ) : (
                        <>
                            {/* Desktop Table */}
                            <div
                                className="table-responsive d-none d-md-block"
                                style={{ maxHeight: "640px", overflowY: "auto" }}
                            >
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
                                            <th
                                                className="text-center"
                                                style={{ width: "52px" }}
                                            >
                                                No
                                            </th>
                                            <th>Karyawan</th>
                                            <th>Divisi</th>
                                            <th className="col-desc-fixed">Jenis &amp; Alasan</th>
                                            <th>Periode &amp; Durasi</th>
                                            <th>Status &amp; Review</th>
                                            <th
                                                className="text-center"
                                                style={{ width: "145px" }}
                                            >
                                                Aksi
                                            </th>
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
                                                leave.duration,
                                            );
                                            const statusMeta = getStatusBadge(
                                                leave.status,
                                            );
                                            const typeMeta = getLeaveTypeMeta(
                                                leave.type,
                                            );
                                            const reviewerLabel = formatReviewerLabel(
                                                leave.reviewer,
                                            );
                                            const rejectionText =
                                                leave.rejection_reason ||
                                                leave.review_notes ||
                                                "";

                                            return (
                                                <tr
                                                    key={leave.id}
                                                    className="history-clickable-row"
                                                    onClick={() =>
                                                        handleViewDetail(leave)
                                                    }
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
                                                                    leave.user,
                                                                )}
                                                                alt={
                                                                    leave.user?.name ||
                                                                    "Karyawan"
                                                                }
                                                                className="rounded-circle me-2 flex-shrink-0"
                                                                style={{
                                                                    width: "36px",
                                                                    height: "36px",
                                                                    objectFit: "cover",
                                                                }}
                                                                onError={(e) => {
                                                                    e.target.onerror = null;
                                                                    e.target.src =
                                                                        getDefaultAvatarUrl(
                                                                            leave.user
                                                                                ?.name ||
                                                                            "User",
                                                                            128,
                                                                        );
                                                                }}
                                                            />
                                                            <div className="min-w-0">
                                                                <div className="fw-semibold small text-truncate">
                                                                    {leave.user?.name ||
                                                                        "-"}
                                                                </div>
                                                                <div
                                                                    className="text-muted text-truncate"
                                                                    style={{
                                                                        fontSize:
                                                                            "0.75rem",
                                                                    }}
                                                                >
                                                                    {leave.user?.nip ||
                                                                        leave.user
                                                                            ?.email ||
                                                                        "-"}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td className="text-nowrap">
                                                        <span
                                                            className="badge bg-primary bg-opacity-10 text-primary"
                                                            title={
                                                                leave.user?.division
                                                                    ?.name || undefined
                                                            }
                                                        >
                                                            {leave.user?.division
                                                                ?.name || "-"}
                                                        </span>
                                                    </td>
                                                    <td className="col-desc-fixed">
                                                        <div className="d-flex align-items-center gap-1 flex-wrap mb-1">
                                                            <Badge bg={typeMeta.bg}>
                                                                <i
                                                                    className={`bi bi-${typeMeta.icon} me-1`}
                                                                    aria-hidden="true"
                                                                />
                                                                {typeMeta.text}
                                                            </Badge>
                                                            {leave.attachment && (
                                                                <span
                                                                    className="badge bg-secondary bg-opacity-10 text-secondary"
                                                                    title="Memiliki lampiran dokumen"
                                                                >
                                                                    <i
                                                                        className="bi bi-paperclip me-1"
                                                                        aria-hidden="true"
                                                                    />
                                                                    Lampiran
                                                                </span>
                                                            )}
                                                        </div>
                                                        <div
                                                            className="text-clamp-2 small text-muted"
                                                            title={leave.reason}
                                                        >
                                                            {leave.reason || "-"}
                                                        </div>
                                                    </td>
                                                    <td className="text-nowrap">
                                                        <div className="history-date-dmy small">
                                                            <i
                                                                className="bi bi-calendar-range text-primary me-1"
                                                                aria-hidden="true"
                                                            />
                                                            {formatDateRangeDMY(
                                                                leave.start_date,
                                                                leave.end_date,
                                                            )}
                                                        </div>
                                                        <div className="d-flex align-items-center gap-2 mt-1">
                                                            <span className="history-duration-chip">
                                                                {duration} hari
                                                            </span>
                                                            {leave.created_at && (
                                                                <span className="history-date-day">
                                                                    Ajuan:{" "}
                                                                    {formatDateDMY(
                                                                        leave.created_at,
                                                                    )}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td style={{ maxWidth: "230px" }}>
                                                        <Badge bg={statusMeta.bg}>
                                                            <i
                                                                className={`bi bi-${statusMeta.icon} me-1`}
                                                                aria-hidden="true"
                                                            />
                                                            {statusMeta.text}
                                                        </Badge>
                                                        {reviewerLabel &&
                                                            leave.status !==
                                                            "pending" && (
                                                                <div
                                                                    className="text-muted mt-1 text-truncate"
                                                                    style={{
                                                                        fontSize:
                                                                            "0.74rem",
                                                                    }}
                                                                    title={reviewerLabel}
                                                                >
                                                                    Oleh:{" "}
                                                                    {reviewerLabel}
                                                                </div>
                                                            )}
                                                        {leave.status ===
                                                            "rejected" && (
                                                                <div
                                                                    className="small text-danger mt-1 text-clamp-2"
                                                                    title={
                                                                        rejectionText ||
                                                                        "Alasan belum dicantumkan"
                                                                    }
                                                                >
                                                                    <i
                                                                        className="bi bi-chat-left-dots me-1"
                                                                        aria-hidden="true"
                                                                    />
                                                                    {rejectionText ||
                                                                        "Alasan belum dicantumkan"}
                                                                </div>
                                                            )}
                                                    </td>
                                                    <td
                                                        className="text-center text-nowrap"
                                                        onClick={(e) =>
                                                            e.stopPropagation()
                                                        }
                                                    >
                                                        <div className="d-inline-flex gap-1">
                                                            <Button
                                                                variant="outline-primary"
                                                                size="sm"
                                                                onClick={() =>
                                                                    handleViewDetail(
                                                                        leave,
                                                                    )
                                                                }
                                                                title="Lihat detail izin"
                                                                aria-label="Lihat detail izin"
                                                            >
                                                                <i
                                                                    className="bi bi-eye"
                                                                    aria-hidden="true"
                                                                />
                                                            </Button>
                                                            {leave.status ===
                                                                "pending" && (
                                                                    <>
                                                                        <Button
                                                                            variant="outline-success"
                                                                            size="sm"
                                                                            onClick={() =>
                                                                                openApproveConfirm(
                                                                                    leave,
                                                                                )
                                                                            }
                                                                            disabled={
                                                                                submitting
                                                                            }
                                                                            title="Setujui pengajuan izin"
                                                                            aria-label="Setujui pengajuan izin"
                                                                        >
                                                                            <i
                                                                                className="bi bi-check-lg"
                                                                                aria-hidden="true"
                                                                            />
                                                                        </Button>
                                                                        <Button
                                                                            variant="outline-danger"
                                                                            size="sm"
                                                                            onClick={() =>
                                                                                openRejectModal(
                                                                                    leave,
                                                                                )
                                                                            }
                                                                            disabled={
                                                                                submitting
                                                                            }
                                                                            title="Tolak pengajuan izin"
                                                                            aria-label="Tolak pengajuan izin"
                                                                        >
                                                                            <i
                                                                                className="bi bi-x-lg"
                                                                                aria-hidden="true"
                                                                            />
                                                                        </Button>
                                                                    </>
                                                                )}
                                                        </div>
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
                                        leave.duration,
                                    );
                                    const statusMeta = getStatusBadge(leave.status);
                                    const typeMeta = getLeaveTypeMeta(leave.type);
                                    const reviewerLabel = formatReviewerLabel(
                                        leave.reviewer,
                                    );
                                    const rejectionText =
                                        leave.rejection_reason ||
                                        leave.review_notes ||
                                        "";

                                    return (
                                        <div
                                            key={leave.id}
                                            className="attendance-mobile-card is-clickable"
                                            role="button"
                                            tabIndex={0}
                                            onClick={() => handleViewDetail(leave)}
                                            onKeyDown={(e) => {
                                                if (
                                                    e.key === "Enter" ||
                                                    e.key === " "
                                                ) {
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
                                                            {leave.user?.name || "-"}
                                                        </div>
                                                        <div className="history-date-dmy small text-muted">
                                                            {formatDateRangeDMY(
                                                                leave.start_date,
                                                                leave.end_date,
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                                <Badge
                                                    bg={statusMeta.bg}
                                                    className="flex-shrink-0"
                                                >
                                                    {statusMeta.text}
                                                </Badge>
                                            </div>

                                            <div className="d-flex flex-wrap align-items-center gap-2 small mb-2">
                                                <Badge bg={typeMeta.bg}>
                                                    {typeMeta.text}
                                                </Badge>
                                                <span
                                                    className="history-duration-chip"
                                                    style={{ fontSize: "0.72rem" }}
                                                >
                                                    {duration} hari
                                                </span>
                                                {leave.attachment && (
                                                    <span
                                                        className="badge bg-secondary bg-opacity-10 text-secondary"
                                                        style={{ fontSize: "0.7rem" }}
                                                    >
                                                        <i
                                                            className="bi bi-paperclip me-1"
                                                            aria-hidden="true"
                                                        />
                                                        Lampiran
                                                    </span>
                                                )}
                                                {leave.user?.division?.name && (
                                                    <span
                                                        className="badge bg-primary bg-opacity-10 text-primary ms-auto"
                                                        title={leave.user.division.name}
                                                    >
                                                        {leave.user.division.name}
                                                    </span>
                                                )}
                                            </div>

                                            {leave.reason && (
                                                <div className="small text-muted text-clamp-2 mb-2">
                                                    {leave.reason}
                                                </div>
                                            )}

                                            {reviewerLabel &&
                                                leave.status !== "pending" && (
                                                    <div
                                                        className="text-muted mb-1"
                                                        style={{ fontSize: "0.74rem" }}
                                                    >
                                                        Diproses oleh: {reviewerLabel}
                                                    </div>
                                                )}

                                            {leave.status === "rejected" && (
                                                <div
                                                    className="small text-danger rounded-2 px-2 py-1 mt-1"
                                                    style={{
                                                        backgroundColor:
                                                            "var(--danger-soft)",
                                                        border: "1px solid var(--danger-soft-border)",
                                                    }}
                                                >
                                                    <i
                                                        className="bi bi-x-circle-fill me-1"
                                                        aria-hidden="true"
                                                    />
                                                    <strong>Alasan ditolak:</strong>{" "}
                                                    {rejectionText ||
                                                        "Alasan belum dicantumkan"}
                                                </div>
                                            )}

                                            {leave.status === "pending" && (
                                                <div
                                                    className="d-flex gap-2 pt-2 mt-2 border-top"
                                                    onClick={(e) =>
                                                        e.stopPropagation()
                                                    }
                                                >
                                                    <button
                                                        type="button"
                                                        className="btn btn-sm btn-success flex-grow-1"
                                                        style={{ minHeight: "40px" }}
                                                        disabled={submitting}
                                                        onClick={() =>
                                                            openApproveConfirm(leave)
                                                        }
                                                    >
                                                        <i
                                                            className="bi bi-check-circle me-1"
                                                            aria-hidden="true"
                                                        />
                                                        Setujui
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="btn btn-sm btn-outline-danger flex-grow-1"
                                                        style={{ minHeight: "40px" }}
                                                        disabled={submitting}
                                                        onClick={() =>
                                                            openRejectModal(leave)
                                                        }
                                                    >
                                                        <i
                                                            className="bi bi-x-circle me-1"
                                                            aria-hidden="true"
                                                        />
                                                        Tolak
                                                    </button>
                                                </div>
                                            )}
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

            {/* Detail Modal */}
            <LeaveDetailModal
                show={showDetailModal}
                onClose={() => setShowDetailModal(false)}
                leave={selectedLeave}
                onApprove={() => openApproveConfirm(selectedLeave)}
                onReject={openRejectModal}
            />

            {/* Confirm Approve Modal */}
            <ConfirmModal
                show={showApproveModal}
                onClose={() => {
                    if (submitting) return;
                    setShowApproveModal(false);
                }}
                onConfirm={handleApproveConfirm}
                title="Setujui Pengajuan Izin"
                subtitle={selectedLeave?.user?.name || ""}
                message={
                    selectedLeave
                        ? `Setujui pengajuan ${getLeaveTypeMeta(selectedLeave.type).text} untuk ${selectedLeave.user?.name || "karyawan ini"} pada ${formatDateRangeDMY(selectedLeave.start_date, selectedLeave.end_date)} (${calculateDuration(selectedLeave.start_date, selectedLeave.end_date, selectedLeave.duration)} hari)?`
                        : "Setujui pengajuan izin ini?"
                }
                confirmText="Ya, Setujui"
                confirmIcon="bi-check-circle-fill"
                variant="success"
                loading={submitting}
                loadingText="Menyetujui..."
            />

            {/* Admin Reject Modal with Quick Templates */}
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
                preventClose={submitting}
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
                            disabled={
                                submitting || rejectionReason.trim().length < 5
                            }
                        >
                            <i className="bi bi-x-circle" aria-hidden="true" />
                            {submitting ? "Menyimpan..." : "Ya, Tolak Pengajuan"}
                        </button>
                    </>
                }
            >
                {selectedLeave && (
                    <div className="modal-target-box mb-3 small">
                        <div className="fw-semibold">
                            {selectedLeave.user?.name || "-"} •{" "}
                            {getLeaveTypeMeta(selectedLeave.type).text}
                        </div>
                        <div className="text-muted">
                            {formatDateRangeDMY(
                                selectedLeave.start_date,
                                selectedLeave.end_date,
                            )}{" "}
                            (
                            {calculateDuration(
                                selectedLeave.start_date,
                                selectedLeave.end_date,
                                selectedLeave.duration,
                            )}{" "}
                            hari)
                        </div>
                    </div>
                )}

                <div className="mb-3">
                    <div className="small fw-semibold text-muted mb-2">
                        Pilih alasan cepat:
                    </div>
                    <div className="d-flex flex-wrap gap-1">
                        {REJECTION_TEMPLATES.map((tpl) => (
                            <button
                                key={tpl}
                                type="button"
                                className="btn btn-sm btn-outline-secondary text-start"
                                style={{ fontSize: "0.76rem" }}
                                disabled={submitting}
                                onClick={() => setRejectionReason(tpl)}
                            >
                                {tpl}
                            </button>
                        ))}
                    </div>
                </div>

                <Form.Group controlId="admin-leave-reject-reason">
                    <div className="d-flex justify-content-between align-items-center mb-1">
                        <Form.Label className="fw-semibold mb-0">
                            Alasan Penolakan{" "}
                            <span className="text-danger">*</span>
                        </Form.Label>
                        <span
                            className={`small tabular-nums ${rejectionReason.trim().length < 5
                                ? "text-muted"
                                : "text-success fw-semibold"
                                }`}
                        >
                            {rejectionReason.trim().length} karakter (min. 5)
                        </span>
                    </div>
                    <Form.Control
                        as="textarea"
                        rows={4}
                        placeholder="Jelaskan alasan penolakan agar karyawan mengetahui tindak lanjutnya..."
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

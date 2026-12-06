import { useState, useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import axiosInstance from "../../utils/axiosInstance";
import { getAvatarUrl, getImageUrl } from "../../utils/Constant";
import {
    getJakartaDate,
    formatDateDMY,
    formatDateDMYWithDay,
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
import toast from "react-hot-toast";
import { Button, Badge, Form, OverlayTrigger, Tooltip } from "react-bootstrap";
import LeaveDetailModal from "../../components/LeaveDetailModal";
import AppModal from "../../components/common/AppModal";
import AdvancedFilters from "../../components/common/AdvancedFilters";
import FilterBar from "../../components/common/FilterBar";
import HistoryPagination from "../../components/common/HistoryPagination";
import EmptyStateIllustration from "../../components/common/EmptyStateIllustration";

const SupervisorLeave = () => {
    const [loading, setLoading] = useState(true);
    const [leaves, setLeaves] = useState([]);
    const [showDetailModal, setShowDetailModal] = useState(false);
    const [showRejectModal, setShowRejectModal] = useState(false);
    const [selectedLeave, setSelectedLeave] = useState(null);
    const [rejectionReason, setRejectionReason] = useState("");
    const [users, setUsers] = useState([]);

    // Enhanced Filters (supports ?date=, ?date_from=, ?date_to=, ?status=, ?user_id=, ?open=)
    const [searchParams, setSearchParams] = useSearchParams();
    const initialDeepLink = parseModuleDeepLink(searchParams, [
        "pending",
        "approved",
        "rejected",
    ]);
    const openedLeaveRef = useRef(null);
    const [filters, setFilters] = useState({
        status: initialDeepLink.status || "all",
        type: "all",
        date_from: initialDeepLink.dateFrom,
        date_to: initialDeepLink.dateTo,
        periode: "",
        sumber_magang: "",
    });
    const [selectedUserIds, setSelectedUserIds] = useState(
        initialDeepLink.userIds,
    );
    const [searchTerm, setSearchTerm] = useState("");
    const debouncedSearch = useDebounce(searchTerm, 320);

    useEffect(() => {
        const dl = parseModuleDeepLink(searchParams, [
            "pending",
            "approved",
            "rejected",
            "all",
        ]);
        if (dl.hasDateFilter || dl.status) {
            setFilters((prev) => ({
                ...prev,
                ...(dl.hasDateFilter
                    ? { date_from: dl.dateFrom, date_to: dl.dateTo }
                    : dl.status
                        ? { date_from: "", date_to: "" }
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

    // Pagination state
    const [page, setPage] = useState(1);
    const [pagination, setPagination] = useState(null);
    const fetchReqIdRef = useRef(0);

    // Stats
    const [stats, setStats] = useState({
        total: 0,
        pending: 0,
        approved: 0,
        rejected: 0,
        sick: 0,
        permission: 0,
    });



    useEffect(() => {
        fetchUsers();
    }, []);

    useEffect(() => {
        fetchLeaves();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
        filters.status,
        filters.type,
        filters.date_from,
        filters.date_to,
        filters.periode,
        filters.sumber_magang,
        debouncedSearch,
        selectedUserIds,
        page,
    ]);

    const fetchUsers = async () => {
        try {
            const response = await axiosInstance.get("/supervisor/division/members");
            const data = response.data.data || [];
            setUsers(Array.isArray(data) ? data : []);
        } catch (error) {
            console.error("Error fetching division members:", error);
        }
    };

    const fetchLeaves = async () => {
        const reqId = ++fetchReqIdRef.current;
        try {
            setLoading(true);
            const params = {
                page,
                limit: 20,
            };

            if (filters.status !== "all") {
                params.status = filters.status;
            }
            if (filters.type !== "all") {
                params.type = filters.type;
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

            const response = await axiosInstance.get("/supervisor/izin", {
                params,
            });
            if (reqId !== fetchReqIdRef.current) return;
            const data = response.data.data || response.data || [];
            const leavesArray = Array.isArray(data) ? data : [];
            setLeaves(leavesArray);
            setPagination(response.data.pagination);

            const s = response.data.stats;
            if (s) {
                setStats({
                    total: s.total ?? 0,
                    pending: s.pending ?? 0,
                    approved: s.approved ?? 0,
                    rejected: s.rejected ?? 0,
                    sick: s.sick ?? 0,
                    permission: s.permission ?? 0,
                });
            } else {
                setStats({
                    total:
                        response.data.pagination?.total_records ||
                        leavesArray.length,
                    pending: leavesArray.filter((l) => l.status === "pending").length,
                    approved: leavesArray.filter((l) => l.status === "approved").length,
                    rejected: leavesArray.filter((l) => l.status === "rejected").length,
                    sick: leavesArray.filter(
                        (l) => l.type === "sick" || l.type === "izin_sakit",
                    ).length,
                    permission: leavesArray.filter(
                        (l) =>
                            l.type === "permission" ||
                            l.type === "izin_keperluan" ||
                            l.type === "izin",
                    ).length,
                });
            }
        } catch (error) {
            if (reqId !== fetchReqIdRef.current) return;
            console.error("Error fetching leaves:", error);
            toast.error("Gagal memuat data izin");
        } finally {
            if (reqId === fetchReqIdRef.current) {
                setLoading(false);
            }
        }
    };

    const handleApprove = async (id) => {
        try {
            await axiosInstance.put(`/supervisor/izin/${id}/approve`);
            toast.success("Izin berhasil disetujui");
            fetchLeaves();
            setShowDetailModal(false);
        } catch (error) {
            console.error("Error approving leave:", error);
            toast.error(
                error.response?.data?.message || "Gagal menyetujui izin",
            );
        }
    };

    const openRejectModal = (leave) => {
        setSelectedLeave(leave);
        setShowRejectModal(true);
        setRejectionReason("");
    };

    const handleReject = async () => {
        if (!rejectionReason.trim()) {
            toast.error("Alasan penolakan harus diisi");
            return;
        }

        try {
            await axiosInstance.put(
                `/supervisor/izin/${selectedLeave.id}/reject`,
                { rejection_reason: rejectionReason.trim() },
            );
            toast.success("Izin ditolak");
            fetchLeaves();
            setShowRejectModal(false);
            setShowDetailModal(false);
            setRejectionReason("");
            setSelectedLeave(null);
        } catch (error) {
            console.error("Error rejecting leave:", error);
            toast.error(error.response?.data?.message || "Gagal menolak izin");
        }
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
            setPage(1);
        }
    };

    const handleResetFilters = () => {
        setFilters({
            status: "all",
            type: "all",
            date_from: "",
            date_to: "",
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
                return { ...prev, status: "all", type: "all" };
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
        if (filters.type && filters.type !== "all") {
            chips.push({
                key: "type",
                label: `Tipe: ${filters.type === "izin_sakit" ? "Sakit" : "Izin Keperluan"}`,
                onRemove: () => handleFilterChange("type", "all"),
            });
        }
        if (filters.status && filters.status !== "all") {
            const st = {
                pending: "Menunggu",
                approved: "Disetujui",
                rejected: "Ditolak",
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

    const getTypeBadge = (type) => {
        const badges = {
            sick: { bg: "warning", icon: "thermometer-half", text: "Sakit" },
            izin_sakit: {
                bg: "warning",
                icon: "thermometer-half",
                text: "Sakit",
            },
            permission: { bg: "info", icon: "clipboard-check", text: "Izin" },
            izin: { bg: "info", icon: "clipboard-check", text: "Izin" },
            izin_keperluan: {
                bg: "info",
                icon: "clipboard-check",
                text: "Izin",
            },
            leave: { bg: "primary", icon: "calendar-x", text: "Cuti" },
        };
        return (
            badges[type] || { bg: "secondary", icon: "question", text: type }
        );
    };

    const getStatusBadge = (status) => {
        const badges = {
            approved: {
                bg: "success",
                icon: "check-circle-fill",
                text: "Disetujui",
            },
            pending: { bg: "warning", icon: "clock-history", text: "Pending" },
            rejected: { bg: "danger", icon: "x-circle-fill", text: "Ditolak" },
        };
        return (
            badges[status] || {
                bg: "secondary",
                icon: "question",
                text: status,
            }
        );
    };

    const calculateDuration = (startDate, endDate) => {
        const start = new Date(startDate);
        const end = new Date(endDate);
        const diffTime = Math.abs(end - start);
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
        return diffDays;
    };

    const formatDate = (dateString) => formatDateDMYWithDay(dateString);

    const getAttachmentIcon = (attachment) => {
        if (!attachment) return "file-earmark";
        const ext = attachment.split(".").pop().toLowerCase();
        if (["jpg", "jpeg", "png", "gif", "webp"].includes(ext))
            return "file-earmark-image";
        if (ext === "pdf") return "file-earmark-pdf";
        if (["doc", "docx"].includes(ext)) return "file-earmark-word";
        return "file-earmark-text";
    };

    const uniquePeriodes = [...new Set(users.map((u) => u.periode).filter(Boolean))].sort();

    return (
        <div className="container-fluid py-4">
            {/* Header */}
            <div className="d-flex justify-content-between align-items-center mb-4">
                <div>
                    <h1 className="page-title mb-1">
                        <i className="bi bi-calendar-check text-primary me-2"></i>
                        Riwayat Izin &amp; Cuti Tim
                    </h1>
                    <p className="text-muted mb-0">
                        Review dan kelola pengajuan izin/cuti anggota divisi
                        Anda
                    </p>
                </div>
                <Button
                    variant="outline-primary"
                    size="sm"
                    onClick={fetchLeaves}
                    disabled={loading}
                >
                    <i className="bi bi-arrow-clockwise me-2"></i>
                    Refresh
                </Button>
            </div>

            {/* Stats Cards — Highlighted Responsive Grid (Interactive Filter) */}
            <div className="row g-3 mb-4">
                <div className="col-6 col-md-4 col-xl-2">
                    <button
                        type="button"
                        className={`stat-card stat-highlight-blue h-100 ${filters.status === "all" && filters.type === "all" ? "is-active" : ""}`}
                        onClick={() => handleStatCardFilter("reset")}
                        aria-pressed={filters.status === "all" && filters.type === "all"}
                        title="Tampilkan semua pengajuan izin"
                    >
                        <div className="d-flex align-items-center gap-3">
                            <span className="stat-icon-chip" aria-hidden="true">
                                <i className="bi bi-calendar-check"></i>
                            </span>
                            <div>
                                <small className="text-muted d-block">Total Izin</small>
                                <h4 className="mb-0 fw-bold">{stats.total}</h4>
                            </div>
                        </div>
                    </button>
                </div>
                <div className="col-6 col-md-4 col-xl-2">
                    <button
                        type="button"
                        className={`stat-card stat-highlight-orange h-100 ${filters.status === "pending" ? "is-active" : ""}`}
                        onClick={() => handleStatCardFilter("status", "pending")}
                        aria-pressed={filters.status === "pending"}
                        title="Filter status Menunggu"
                    >
                        <div className="d-flex align-items-center gap-3">
                            <span className="stat-icon-chip chip-warning" aria-hidden="true">
                                <i className="bi bi-clock-history"></i>
                            </span>
                            <div>
                                <small className="text-muted d-block">Menunggu</small>
                                <h4 className="mb-0 fw-bold text-warning">{stats.pending}</h4>
                            </div>
                        </div>
                    </button>
                </div>
                <div className="col-6 col-md-4 col-xl-2">
                    <button
                        type="button"
                        className={`stat-card stat-highlight-green h-100 ${filters.status === "approved" ? "is-active" : ""}`}
                        onClick={() => handleStatCardFilter("status", "approved")}
                        aria-pressed={filters.status === "approved"}
                        title="Filter status Disetujui"
                    >
                        <div className="d-flex align-items-center gap-3">
                            <span className="stat-icon-chip chip-success" aria-hidden="true">
                                <i className="bi bi-check-circle-fill"></i>
                            </span>
                            <div>
                                <small className="text-muted d-block">Disetujui</small>
                                <h4 className="mb-0 fw-bold text-success">{stats.approved}</h4>
                            </div>
                        </div>
                    </button>
                </div>
                <div className="col-6 col-md-4 col-xl-2">
                    <button
                        type="button"
                        className={`stat-card stat-highlight-rose h-100 ${filters.status === "rejected" ? "is-active" : ""}`}
                        onClick={() => handleStatCardFilter("status", "rejected")}
                        aria-pressed={filters.status === "rejected"}
                        title="Filter status Ditolak"
                    >
                        <div className="d-flex align-items-center gap-3">
                            <span className="stat-icon-chip chip-danger" aria-hidden="true">
                                <i className="bi bi-x-circle-fill"></i>
                            </span>
                            <div>
                                <small className="text-muted d-block">Ditolak</small>
                                <h4 className="mb-0 fw-bold text-danger">{stats.rejected}</h4>
                            </div>
                        </div>
                    </button>
                </div>
                <div className="col-6 col-md-4 col-xl-2">
                    <button
                        type="button"
                        className={`stat-card stat-highlight-orange h-100 ${filters.type === "izin_sakit" ? "is-active" : ""}`}
                        onClick={() => handleStatCardFilter("type", "izin_sakit")}
                        aria-pressed={filters.type === "izin_sakit"}
                        title="Filter tipe Sakit"
                    >
                        <div className="d-flex align-items-center gap-3">
                            <span className="stat-icon-chip chip-warning" aria-hidden="true">
                                <i className="bi bi-thermometer-half"></i>
                            </span>
                            <div>
                                <small className="text-muted d-block">Sakit</small>
                                <h4 className="mb-0 fw-bold">{stats.sick}</h4>
                            </div>
                        </div>
                    </button>
                </div>
                <div className="col-6 col-md-4 col-xl-2">
                    <button
                        type="button"
                        className={`stat-card stat-highlight-blue h-100 ${filters.type === "izin_keperluan" ? "is-active" : ""}`}
                        onClick={() => handleStatCardFilter("type", "izin_keperluan")}
                        aria-pressed={filters.type === "izin_keperluan"}
                        title="Filter tipe Izin Keperluan"
                    >
                        <div className="d-flex align-items-center gap-3">
                            <span className="stat-icon-chip" aria-hidden="true">
                                <i className="bi bi-clipboard-check"></i>
                            </span>
                            <div>
                                <small className="text-muted d-block">Izin</small>
                                <h4 className="mb-0 fw-bold">{stats.permission}</h4>
                            </div>
                        </div>
                    </button>
                </div>
            </div>

            {/* Pending Approval Priority Banner */}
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
                            Terdapat{" "}
                            <strong>{stats.pending} pengajuan izin tim</strong>{" "}
                            yang menunggu persetujuan Anda.
                        </span>
                    </div>
                    <button
                        type="button"
                        className="btn btn-warning btn-sm fw-semibold"
                        onClick={() => handleStatCardFilter("status", "pending")}
                    >
                        <i className="bi bi-funnel-fill me-1" aria-hidden="true" />
                        Tinjau Menunggu ({stats.pending})
                    </button>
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
                    showDivision={false}
                    showPeriode={true}
                    showUser={true}
                    showSumberMagang={true}
                    role="supervisor"
                    externalUsers={users}
                />

                <div className="row g-2 align-items-end">
                    <div className="col-12 col-md-3">
                        <label
                            htmlFor="sup-leave-search"
                            className="form-label small fw-semibold mb-1"
                        >
                            Cari Anggota / Alasan
                        </label>
                        <Form.Control
                            id="sup-leave-search"
                            size="sm"
                            type="text"
                            placeholder="Nama, NIP, alasan izin..."
                            value={searchTerm}
                            onChange={(e) => {
                                setSearchTerm(e.target.value);
                                setPage(1);
                            }}
                        />
                    </div>
                    <div className="col-6 col-md-2">
                        <label
                            htmlFor="sup-leave-type"
                            className="form-label small fw-semibold mb-1"
                        >
                            Tipe Izin
                        </label>
                        <Form.Select
                            id="sup-leave-type"
                            size="sm"
                            value={filters.type}
                            onChange={(e) =>
                                handleFilterChange("type", e.target.value)
                            }
                        >
                            <option value="all">Semua Tipe</option>
                            <option value="izin_sakit">Sakit</option>
                            <option value="izin_keperluan">
                                Izin Keperluan
                            </option>
                        </Form.Select>
                    </div>
                    <div className="col-6 col-md-2">
                        <label
                            htmlFor="sup-leave-status"
                            className="form-label small fw-semibold mb-1"
                        >
                            Status
                        </label>
                        <Form.Select
                            id="sup-leave-status"
                            size="sm"
                            value={filters.status}
                            onChange={(e) =>
                                handleFilterChange("status", e.target.value)
                            }
                        >
                            <option value="all">Semua Status</option>
                            <option value="pending">Menunggu</option>
                            <option value="approved">Disetujui</option>
                            <option value="rejected">Ditolak</option>
                        </Form.Select>
                    </div>
                    <div className="col-6 col-md-2">
                        <label
                            htmlFor="sup-leave-from"
                            className="form-label small fw-semibold mb-1"
                        >
                            Dari Tanggal
                        </label>
                        <Form.Control
                            id="sup-leave-from"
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
                            htmlFor="sup-leave-to"
                            className="form-label small fw-semibold mb-1"
                        >
                            Sampai Tanggal
                        </label>
                        <Form.Control
                            id="sup-leave-to"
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

            {/* Leaves List */}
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
                                Memuat data izin...
                            </p>
                        </div>
                    ) : leaves.length === 0 ? (
                        <EmptyStateIllustration
                            variant={filters.status === "pending" ? "done" : "search"}
                            title={
                                filters.status === "pending"
                                    ? "Semua pengajuan izin tim sudah ditinjau."
                                    : activeFilterChips.length > 0
                                      ? "Tidak ada pengajuan izin yang sesuai dengan filter."
                                      : "Belum ada data pengajuan izin."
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
                            <div className="table-responsive d-none d-md-block">
                                <table className="table table-hover align-middle mb-0">
                                    <thead className="table-light">
                                        <tr>
                                            <th className="text-center py-3" style={{ width: "54px" }}>No</th>
                                            <th className="px-3 py-3">Karyawan</th>
                                            <th className="py-3">Tipe</th>
                                            <th className="py-3">Periode Tanggal</th>
                                            <th className="py-3">Durasi</th>
                                            <th className="py-3">Tanggal Ajuan</th>
                                            <th className="py-3">Status</th>
                                            <th className="py-3 text-center">Aksi</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {leaves.map((leave, idx) => {
                                            const rowNum = getRowNumber(
                                                page,
                                                pagination?.limit || 20,
                                                idx,
                                            );
                                            const typeBadge = getTypeBadge(leave.type);
                                            const statusBadge = getStatusBadge(leave.status);
                                            const duration = calculateDuration(
                                                leave.start_date,
                                                leave.end_date,
                                            );

                                            return (
                                                <tr
                                                    key={leave.id}
                                                    className="history-clickable-row"
                                                    onClick={() => {
                                                        setSelectedLeave(leave);
                                                        setShowDetailModal(true);
                                                    }}
                                                >
                                                    <td className="text-center py-3">
                                                        <span className="history-row-num">
                                                            {rowNum}
                                                        </span>
                                                    </td>
                                                    <td className="px-3 py-3">
                                                        <div className="d-flex align-items-center">
                                                            <img
                                                                src={getAvatarUrl(leave.user)}
                                                                alt={leave.user?.name}
                                                                className="rounded-circle me-3"
                                                                width="40"
                                                                height="40"
                                                                style={{ objectFit: "cover" }}
                                                                onError={(e) => {
                                                                    e.target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                                                                        leave.user?.name || "User",
                                                                    )}&background=random&color=fff&size=128`;
                                                                }}
                                                            />
                                                            <div>
                                                                <div className="fw-semibold">
                                                                    {leave.user?.name}
                                                                </div>
                                                                <small className="text-muted">
                                                                    {leave.user?.email}
                                                                </small>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td className="py-3 text-nowrap">
                                                        <Badge bg={typeBadge.bg}>
                                                            <i className={`bi bi-${typeBadge.icon} me-1`}></i>
                                                            {typeBadge.text}
                                                        </Badge>
                                                    </td>
                                                    <td className="py-3 text-nowrap">
                                                        <div className="history-date-dmy small">
                                                            <i className="bi bi-calendar-range text-primary me-1" aria-hidden="true"></i>
                                                            {formatDateRangeDMY(
                                                                leave.start_date,
                                                                leave.end_date,
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td className="py-3 text-nowrap">
                                                        <span className="history-duration-chip">
                                                            {duration} hari
                                                        </span>
                                                    </td>
                                                    <td className="py-3 text-nowrap">
                                                        <span className="history-date-dmy small text-muted">
                                                            {formatDateDMY(leave.created_at)}
                                                        </span>
                                                    </td>
                                                    <td className="py-3" style={{ maxWidth: "220px" }}>
                                                        <Badge bg={statusBadge.bg}>
                                                            <i className={`bi bi-${statusBadge.icon} me-1`}></i>
                                                            {statusBadge.text}
                                                        </Badge>
                                                        {leave.status === "rejected" && (
                                                            <div
                                                                className="small text-danger mt-1 text-clamp-2"
                                                                title={
                                                                    leave.rejection_reason ||
                                                                    leave.review_notes ||
                                                                    "Tidak ada alasan penolakan"
                                                                }
                                                            >
                                                                <i
                                                                    className="bi bi-chat-left-dots me-1"
                                                                    aria-hidden="true"
                                                                />
                                                                {leave.rejection_reason ||
                                                                    leave.review_notes ||
                                                                    "Alasan belum dicantumkan"}
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td
                                                        className="py-3 text-center text-nowrap"
                                                        onClick={(e) => e.stopPropagation()}
                                                    >
                                                        <div className="btn-group btn-group-sm">
                                                            <Button
                                                                variant="outline-primary"
                                                                size="sm"
                                                                onClick={() => {
                                                                    setSelectedLeave(leave);
                                                                    setShowDetailModal(true);
                                                                }}
                                                            >
                                                                <i className="bi bi-eye me-1"></i>
                                                                Detail
                                                            </Button>
                                                            {leave.status === "pending" && (
                                                                <>
                                                                    <Button
                                                                        variant="outline-success"
                                                                        size="sm"
                                                                        onClick={() => handleApprove(leave.id)}
                                                                    >
                                                                        <i className="bi bi-check-circle me-1"></i>
                                                                        Setujui
                                                                    </Button>
                                                                    <Button
                                                                        variant="outline-danger"
                                                                        size="sm"
                                                                        onClick={() => openRejectModal(leave)}
                                                                    >
                                                                        <i className="bi bi-x-circle me-1"></i>
                                                                        Tolak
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
                                    const typeBadge = getTypeBadge(leave.type);
                                    const statusBadge = getStatusBadge(leave.status);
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
                                            onClick={() => {
                                                setSelectedLeave(leave);
                                                setShowDetailModal(true);
                                            }}
                                            onKeyDown={(e) => {
                                                if (e.key === "Enter" || e.key === " ") {
                                                    e.preventDefault();
                                                    setSelectedLeave(leave);
                                                    setShowDetailModal(true);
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
                                                <Badge bg={statusBadge.bg} className="flex-shrink-0">
                                                    {statusBadge.text}
                                                </Badge>
                                            </div>
                                            <div className="d-flex flex-wrap align-items-center gap-2 small mb-2">
                                                <Badge bg={typeBadge.bg}>{typeBadge.text}</Badge>
                                                <span className="history-duration-chip" style={{ fontSize: "0.72rem" }}>
                                                    {duration} hari
                                                </span>
                                                <span className="text-muted ms-auto" style={{ fontSize: "0.72rem" }}>
                                                    Ajuan: {formatDateDMY(leave.created_at)}
                                                </span>
                                            </div>
                                            {leave.status === "rejected" && (
                                                <div
                                                    className="small text-danger rounded-2 px-2 py-1 mb-2"
                                                    style={{
                                                        backgroundColor: "var(--danger-soft)",
                                                        border: "1px solid var(--danger-soft-border)",
                                                    }}
                                                >
                                                    <i
                                                        className="bi bi-x-circle-fill me-1"
                                                        aria-hidden="true"
                                                    />
                                                    <strong>Alasan ditolak:</strong>{" "}
                                                    {leave.rejection_reason ||
                                                        leave.review_notes ||
                                                        "Alasan belum dicantumkan"}
                                                </div>
                                            )}
                                            {leave.status === "pending" && (
                                                <div
                                                    className="d-flex gap-2 pt-2 border-top"
                                                    onClick={(e) => e.stopPropagation()}
                                                >
                                                    <button
                                                        type="button"
                                                        className="btn btn-sm btn-success flex-grow-1"
                                                        onClick={() => handleApprove(leave.id)}
                                                    >
                                                        <i className="bi bi-check-circle me-1" aria-hidden="true"></i>
                                                        Setujui
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="btn btn-sm btn-outline-danger flex-grow-1"
                                                        onClick={() => openRejectModal(leave)}
                                                    >
                                                        <i className="bi bi-x-circle me-1" aria-hidden="true"></i>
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
                                    ariaLabel="Navigasi halaman riwayat izin tim"
                                />
                            )}
                        </>
                    )}
                </div>
            </div>

            {/* Detail Modal – shared component */}
            <LeaveDetailModal
                show={showDetailModal}
                onClose={() => setShowDetailModal(false)}
                leave={selectedLeave}
                onApprove={handleApprove}
                onReject={openRejectModal}
            />

            {/* Reject Modal */}
            <AppModal
                show={showRejectModal}
                onClose={() => {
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
                            disabled={!rejectionReason.trim()}
                        >
                            <i className="bi bi-x-circle" aria-hidden="true" />
                            Ya, Tolak Pengajuan
                        </button>
                    </>
                }
            >
                <div className="modal-target-box target-warning mb-3 small">
                    <div className="fw-semibold mb-1">
                        <i
                            className="bi bi-exclamation-triangle-fill me-1"
                            aria-hidden="true"
                        />
                        Anda akan menolak pengajuan izin dari{" "}
                        <strong>{selectedLeave?.user?.name}</strong>
                    </div>
                    {selectedLeave && (
                        <div>
                            Periode: <strong>{formatDate(selectedLeave.start_date)}</strong> –{" "}
                            <strong>{formatDate(selectedLeave.end_date)}</strong>
                        </div>
                    )}
                </div>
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
                        style={{ resize: "none" }}
                    />
                    <Form.Text className="text-muted">
                        Alasan ini akan dikirim ke karyawan yang bersangkutan.
                    </Form.Text>
                </Form.Group>
            </AppModal>
        </div>
    );
};

export default SupervisorLeave;

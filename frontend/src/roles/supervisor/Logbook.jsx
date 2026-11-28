import { useState, useEffect, useCallback, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import axiosInstance from "../../utils/axiosInstance";
import { getAvatarUrl } from "../../utils/Constant";
import { getJakartaDate } from "../../utils/dateUtils";
import { parseModuleDeepLink } from "../../utils/calendarDeepLink";
import toast from "react-hot-toast";
import { Button, Badge, Form } from "react-bootstrap";
import LogbookDetailModal from "../../components/LogbookDetailModal";
import AppModal from "../../components/common/AppModal";
import AdvancedFilters from "../../components/common/AdvancedFilters";

const REJECTION_TEMPLATES = [
    "Deskripsi aktivitas terlalu singkat, mohon jelaskan lebih detail.",
    "Hasil atau output pekerjaan yang dicapai belum dijelaskan.",
    "Mohon lengkapi kendala dan solusi yang diterapkan.",
    "Aktivitas belum sesuai dengan tugas harian divisi.",
];

const parseLocalDate = (dateStr) => {
    if (!dateStr) return null;
    const clean = String(dateStr).slice(0, 10);
    const parts = clean.split("-").map(Number);
    if (parts.length === 3 && !parts.some(Number.isNaN)) {
        return new Date(parts[0], parts[1] - 1, parts[2]);
    }
    const d = new Date(dateStr);
    return Number.isNaN(d.getTime()) ? null : d;
};

const formatDateShort = (dateStr) => {
    const d = parseLocalDate(dateStr);
    if (!d) return "-";
    return d.toLocaleDateString("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric",
    });
};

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
        approved: { bg: "success", icon: "check-circle-fill", text: "Disetujui" },
        pending: { bg: "warning", icon: "clock-fill", text: "Menunggu" },
        rejected: { bg: "danger", icon: "x-circle-fill", text: "Ditolak" },
        not_filled: { bg: "secondary", icon: "dash-circle-fill", text: "Tidak Mengisi" },
    };
    return badges[status] || { bg: "secondary", icon: "question-circle", text: status };
};

const SupervisorLogbook = () => {
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [logbooks, setLogbooks] = useState([]);
    const [showDetailModal, setShowDetailModal] = useState(false);
    const [showRejectModal, setShowRejectModal] = useState(false);
    const [selectedLogbook, setSelectedLogbook] = useState(null);
    const [feedback, setFeedback] = useState("");
    const [showMobileFilters, setShowMobileFilters] = useState(false);

    const [searchParams, setSearchParams] = useSearchParams();
    const initialDeepLink = parseModuleDeepLink(searchParams, [
        "pending",
        "approved",
        "rejected",
        "not_filled",
    ]);
    const openedLogbookRef = useRef(null);
    const [activePreset, setActivePreset] = useState(
        initialDeepLink.hasDateFilter ? "custom" : "all",
    );
    const [filters, setFilters] = useState({
        status: initialDeepLink.status || "all",
        date_from: initialDeepLink.dateFrom,
        date_to: initialDeepLink.dateTo,
        periode: "",
        sumber_magang: "",
    });
    const [selectedUserIds, setSelectedUserIds] = useState(
        initialDeepLink.userIds,
    );

    useEffect(() => {
        const dl = parseModuleDeepLink(searchParams, [
            "pending",
            "approved",
            "rejected",
            "not_filled",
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
            if (dl.hasDateFilter) setActivePreset("custom");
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
            openedLogbookRef.current !== dl.openId &&
            logbooks.length > 0
        ) {
            const match = logbooks.find((l) => Number(l.id) === dl.openId);
            if (match) {
                openedLogbookRef.current = dl.openId;
                setSelectedLogbook(match);
                setShowDetailModal(true);
            }
        }
    }, [logbooks, searchParams]);
    const [searchTerm, setSearchTerm] = useState("");
    const [debouncedSearch, setDebouncedSearch] = useState("");

    const [page, setPage] = useState(1);
    const [pagination, setPagination] = useState(null);
    const [stats, setStats] = useState({
        total: 0,
        pending: 0,
        approved: 0,
        rejected: 0,
        not_filled: 0,
    });

    useEffect(() => {
        const t = setTimeout(() => setDebouncedSearch(searchTerm.trim()), 300);
        return () => clearTimeout(t);
    }, [searchTerm]);

    const fetchLogbooks = useCallback(async () => {
        try {
            setLoading(true);
            const params = { page, limit: 20 };
            if (filters.status !== "all") params.status = filters.status;
            if (filters.date_from) params.date_from = filters.date_from;
            if (filters.date_to) params.date_to = filters.date_to;
            if (filters.periode) params.periode = filters.periode;
            if (filters.sumber_magang) params.sumber_magang = filters.sumber_magang;
            if (selectedUserIds.length > 0) params.user_ids = selectedUserIds.join(",");
            if (debouncedSearch) params.search = debouncedSearch;

            const statsParams = {};
            if (filters.date_from) statsParams.date_from = filters.date_from;
            if (filters.date_to) statsParams.date_to = filters.date_to;
            if (filters.periode) statsParams.periode = filters.periode;
            if (filters.sumber_magang) statsParams.sumber_magang = filters.sumber_magang;
            if (selectedUserIds.length > 0) statsParams.user_ids = selectedUserIds.join(",");
            if (debouncedSearch) statsParams.search = debouncedSearch;

            const [dataRes, statsRes] = await Promise.all([
                axiosInstance.get("/supervisor/logbook", { params }),
                axiosInstance.get("/supervisor/logbook/stats", { params: statsParams }),
            ]);

            const data = dataRes.data.data || [];
            setLogbooks(Array.isArray(data) ? data : []);
            setPagination(dataRes.data.pagination || null);

            const s = statsRes.data.data || {};
            setStats({
                total: s.total ?? 0,
                pending: s.pending ?? 0,
                approved: s.approved ?? 0,
                rejected: s.rejected ?? 0,
                not_filled: s.not_filled ?? 0,
            });
        } catch (error) {
            console.error("Error fetching logbooks:", error);
            toast.error("Gagal memuat logbook tim");
        } finally {
            setLoading(false);
        }
    }, [
        page,
        filters.status,
        filters.date_from,
        filters.date_to,
        filters.periode,
        filters.sumber_magang,
        selectedUserIds,
        debouncedSearch,
    ]);

    useEffect(() => {
        fetchLogbooks();
    }, [fetchLogbooks]);

    const handleApprove = async (id, notes = "") => {
        try {
            setSubmitting(true);
            await axiosInstance.put(`/supervisor/logbook/${id}/approve`, {
                notes: notes || undefined,
            });
            toast.success("Logbook berhasil disetujui");
            setShowDetailModal(false);
            setSelectedLogbook(null);
            fetchLogbooks();
        } catch (error) {
            console.error("Error approving logbook:", error);
            toast.error(
                error.response?.data?.message || "Gagal menyetujui logbook",
            );
        } finally {
            setSubmitting(false);
        }
    };

    const openRejectModal = (logbook) => {
        setSelectedLogbook(logbook);
        setFeedback(logbook?.status === "rejected" ? logbook.review_notes || "" : "");
        setShowRejectModal(true);
    };

    const handleReject = async () => {
        const cleanFeedback = feedback.trim();
        if (cleanFeedback.length < 5) {
            toast.error("Alasan penolakan minimal 5 karakter");
            return;
        }

        try {
            setSubmitting(true);
            await axiosInstance.put(
                `/supervisor/logbook/${selectedLogbook.id}/reject`,
                { feedback: cleanFeedback },
            );
            toast.success(
                "Logbook ditolak. Karyawan dapat melihat catatan dan mengajukan perbaikan.",
            );
            setShowRejectModal(false);
            setShowDetailModal(false);
            setFeedback("");
            setSelectedLogbook(null);
            fetchLogbooks();
        } catch (error) {
            console.error("Error rejecting logbook:", error);
            toast.error(
                error.response?.data?.message || "Gagal menolak logbook",
            );
        } finally {
            setSubmitting(false);
        }
    };

    const handleFilterChange = (key, value) => {
        if (key === "date_from" || key === "date_to") {
            setActivePreset("custom");
        }
        setFilters((prev) => ({ ...prev, [key]: value }));
        setPage(1);
    };

    const handleResetFilters = () => {
        setActivePreset("all");
        setFilters({
            status: "all",
            date_from: "",
            date_to: "",
            periode: "",
            sumber_magang: "",
        });
        setSelectedUserIds([]);
        setSearchTerm("");
        setDebouncedSearch("");
        setPage(1);
        if (searchParams.toString()) {
            setSearchParams({}, { replace: true });
        }
    };

    const handleQuickDate = (type) => {
        const todayStr = getJakartaDate();
        const today = parseLocalDate(todayStr) || new Date();
        setActivePreset(type);

        if (type === "all") {
            setFilters((prev) => ({ ...prev, date_from: "", date_to: "" }));
            setPage(1);
            return;
        }

        let startDate;
        let endDate;
        switch (type) {
            case "today":
                startDate = endDate = today;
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
                endDate = new Date(today.getFullYear(), today.getMonth() + 1, 0);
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
        setPage(1);
    };

    const hasActiveFilter =
        filters.status !== "all" ||
        Boolean(filters.date_from) ||
        Boolean(filters.date_to) ||
        Boolean(filters.periode) ||
        Boolean(filters.sumber_magang) ||
        selectedUserIds.length > 0 ||
        Boolean(searchTerm.trim());

    return (
        <div className="container-fluid py-3 py-md-4 px-3 px-md-4">
            {/* Header */}
            <div className="d-flex flex-column flex-sm-row justify-content-between align-items-sm-center gap-2 mb-4">
                <div>
                    <h2 className="mb-1 fs-4 fs-md-2 fw-bold">
                        <i
                            className="bi bi-journal-check text-primary me-2"
                            aria-hidden="true"
                        />
                        Audit Logbook Tim
                    </h2>
                    <p className="text-muted mb-0 small">
                        Tinjau, setujui, atau berikan catatan perbaikan pada
                        logbook anggota divisi Anda.
                    </p>
                </div>
                <Button
                    variant="outline-primary"
                    size="sm"
                    onClick={fetchLogbooks}
                    disabled={loading}
                    className="align-self-start align-self-sm-auto"
                >
                    <i
                        className="bi bi-arrow-clockwise me-1"
                        aria-hidden="true"
                    />
                    Refresh
                </Button>
            </div>

            {/* Stats Cards */}
            <div className="row g-2 g-md-3 mb-4">
                {[
                    {
                        id: "all",
                        label: "Total",
                        value: stats.total,
                        chip: "",
                        bar: "stat-highlight-blue",
                        icon: "bi-journal-text",
                    },
                    {
                        id: "pending",
                        label: "Menunggu Audit",
                        value: stats.pending,
                        chip: "chip-warning",
                        bar: "stat-highlight-orange",
                        icon: "bi-clock-history",
                    },
                    {
                        id: "approved",
                        label: "Disetujui",
                        value: stats.approved,
                        chip: "chip-success",
                        bar: "stat-highlight-green",
                        icon: "bi-check-circle-fill",
                    },
                    {
                        id: "rejected",
                        label: "Ditolak",
                        value: stats.rejected,
                        chip: "chip-danger",
                        bar: "stat-highlight-rose",
                        icon: "bi-x-circle-fill",
                    },
                    {
                        id: "not_filled",
                        label: "Tidak Mengisi",
                        value: stats.not_filled,
                        chip: "chip-neutral",
                        bar: "stat-highlight-neutral",
                        icon: "bi-dash-circle-fill",
                    },
                ].map((card) => (
                    <div key={card.id} className="col-6 col-md">
                        <button
                            type="button"
                            className={`filter-stat-card ${card.bar} w-100 h-100 text-start ${
                                filters.status === card.id ? "is-active" : ""
                            }`}
                            onClick={() => handleFilterChange("status", card.id)}
                        >
                            <div className="d-flex align-items-center justify-content-between gap-2">
                                <div className="min-w-0">
                                    <small className="text-muted d-block text-truncate">
                                        {card.label}
                                    </small>
                                    <h4 className="mb-0 fw-bold">{card.value}</h4>
                                </div>
                                <span
                                    className={`stat-icon-chip ${card.chip}`}
                                    aria-hidden="true"
                                >
                                    <i className={`bi ${card.icon}`} />
                                </span>
                            </div>
                        </button>
                    </div>
                ))}
            </div>

            {/* Filters Card */}
            <div className="card border-0 shadow-sm mb-4">
                <div className="card-body p-3">
                    <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                        <div className="history-preset-group" role="group" aria-label="Filter tanggal cepat">
                            {[
                                { id: "all", label: "Semua" },
                                { id: "today", label: "Hari Ini" },
                                { id: "thisWeek", label: "Minggu Ini" },
                                { id: "thisMonth", label: "Bulan Ini" },
                                { id: "thisYear", label: "Tahun Ini" },
                            ].map((p) => (
                                <button
                                    key={p.id}
                                    type="button"
                                    className={`history-preset-btn ${
                                        activePreset === p.id ? "active" : ""
                                    }`}
                                    onClick={() => handleQuickDate(p.id)}
                                >
                                    {p.label}
                                </button>
                            ))}
                        </div>

                        <div className="d-flex align-items-center gap-2">
                            <button
                                type="button"
                                className="btn btn-sm btn-outline-secondary d-md-none"
                                onClick={() =>
                                    setShowMobileFilters((prev) => !prev)
                                }
                            >
                                <i
                                    className="bi bi-sliders me-1"
                                    aria-hidden="true"
                                />
                                Filter
                            </button>
                            {hasActiveFilter && (
                                <button
                                    type="button"
                                    className="btn btn-sm btn-outline-danger"
                                    onClick={handleResetFilters}
                                >
                                    <i
                                        className="bi bi-arrow-counterclockwise me-1"
                                        aria-hidden="true"
                                    />
                                    Reset
                                </button>
                            )}
                        </div>
                    </div>

                    <div className={showMobileFilters ? "" : "d-none d-md-block"}>
                        <AdvancedFilters
                            filters={filters}
                            setFilters={(next) => {
                                setFilters(next);
                                setPage(1);
                            }}
                            selectedUserIds={selectedUserIds}
                            setSelectedUserIds={(ids) => {
                                setSelectedUserIds(ids);
                                setPage(1);
                            }}
                            showDivision={false}
                            showPeriode={true}
                            showUser={true}
                            showSumberMagang={true}
                            role="supervisor"
                        />

                        <div className="row g-2 mt-2 align-items-end">
                            <div className="col-12 col-md-4">
                                <label
                                    htmlFor="sup-logbook-search"
                                    className="form-label small fw-semibold mb-1"
                                >
                                    Cari Karyawan / Aktivitas
                                </label>
                                <Form.Control
                                    id="sup-logbook-search"
                                    size="sm"
                                    type="text"
                                    placeholder="Nama, NIP, judul aktivitas, catatan..."
                                    value={searchTerm}
                                    onChange={(e) => {
                                        setSearchTerm(e.target.value);
                                        setPage(1);
                                    }}
                                />
                            </div>
                            <div className="col-6 col-md-2">
                                <label
                                    htmlFor="sup-logbook-status"
                                    className="form-label small fw-semibold mb-1"
                                >
                                    Status
                                </label>
                                <Form.Select
                                    id="sup-logbook-status"
                                    size="sm"
                                    value={filters.status}
                                    onChange={(e) =>
                                        handleFilterChange("status", e.target.value)
                                    }
                                >
                                    <option value="all">Semua</option>
                                    <option value="pending">Menunggu</option>
                                    <option value="approved">Disetujui</option>
                                    <option value="rejected">Ditolak</option>
                                    <option value="not_filled">Tidak Mengisi</option>
                                </Form.Select>
                            </div>
                            <div className="col-6 col-md-3">
                                <label
                                    htmlFor="sup-logbook-from"
                                    className="form-label small fw-semibold mb-1"
                                >
                                    Dari Tanggal
                                </label>
                                <Form.Control
                                    id="sup-logbook-from"
                                    size="sm"
                                    type="date"
                                    value={filters.date_from}
                                    onChange={(e) =>
                                        handleFilterChange(
                                            "date_from",
                                            e.target.value,
                                        )
                                    }
                                />
                            </div>
                            <div className="col-6 col-md-3">
                                <label
                                    htmlFor="sup-logbook-to"
                                    className="form-label small fw-semibold mb-1"
                                >
                                    Sampai Tanggal
                                </label>
                                <Form.Control
                                    id="sup-logbook-to"
                                    size="sm"
                                    type="date"
                                    value={filters.date_to}
                                    min={filters.date_from || undefined}
                                    onChange={(e) =>
                                        handleFilterChange(
                                            "date_to",
                                            e.target.value,
                                        )
                                    }
                                />
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Logbooks List */}
            <div className="card border-0 shadow-sm">
                <div className="card-header border-bottom py-3 px-3 px-md-4 d-flex justify-content-between align-items-center">
                    <h5 className="mb-0 fs-6 fw-bold">
                        <i
                            className="bi bi-list-check me-2 text-primary"
                            aria-hidden="true"
                        />
                        Daftar Logbook Anggota Tim
                    </h5>
                    {pagination && (
                        <span className="badge bg-secondary">
                            {pagination.total_records} entri
                        </span>
                    )}
                </div>
                <div className="card-body p-0">
                    {loading ? (
                        <div className="text-center py-5">
                            <div
                                className="spinner-border text-primary"
                                role="status"
                            >
                                <span className="visually-hidden">
                                    Memuat...
                                </span>
                            </div>
                            <p className="text-muted small mt-2 mb-0">
                                Memuat data logbook tim...
                            </p>
                        </div>
                    ) : logbooks.length === 0 ? (
                        <div className="text-center py-5 px-3">
                            <i
                                className="bi bi-inbox fs-1 text-muted d-block mb-2"
                                aria-hidden="true"
                            />
                            <p className="text-muted mb-2">
                                Tidak ada data logbook sesuai filter.
                            </p>
                            {hasActiveFilter && (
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
                            {/* Desktop Table */}
                            <div className="table-responsive d-none d-md-block">
                                <table className="table table-hover align-middle mb-0">
                                    <thead className="table-light">
                                        <tr>
                                            <th className="px-4 py-3">Karyawan</th>
                                            <th className="py-3">Tanggal</th>
                                            <th className="py-3">
                                                Aktivitas &amp; Deskripsi
                                            </th>
                                            <th className="py-3 text-center">
                                                Status
                                            </th>
                                            <th className="py-3">
                                                Catatan Audit
                                            </th>
                                            <th className="py-3 text-center">
                                                Aksi
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {logbooks.map((logbook) => {
                                            const statusBadge = getStatusBadge(
                                                logbook.status,
                                            );
                                            const isPending =
                                                logbook.status === "pending";
                                            const isNotFilled =
                                                logbook.status === "not_filled" ||
                                                Boolean(logbook.is_system_generated);

                                            return (
                                                <tr
                                                    key={logbook.id}
                                                    style={{ cursor: "pointer" }}
                                                    onClick={() => {
                                                        setSelectedLogbook(
                                                            logbook,
                                                        );
                                                        setShowDetailModal(
                                                            true,
                                                        );
                                                    }}
                                                >
                                                    <td className="px-4 py-3">
                                                        <div className="d-flex align-items-center gap-2">
                                                            <img
                                                                src={getAvatarUrl(
                                                                    logbook.user,
                                                                )}
                                                                alt={
                                                                    logbook.user
                                                                        ?.name ||
                                                                    "User"
                                                                }
                                                                className="rounded-circle flex-shrink-0 border"
                                                                width={38}
                                                                height={38}
                                                                style={{
                                                                    objectFit:
                                                                        "cover",
                                                                }}
                                                                onError={(e) => {
                                                                    e.target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                                                                        logbook
                                                                            .user
                                                                            ?.name ||
                                                                            "User",
                                                                    )}&background=2C8AD6&color=fff&size=128`;
                                                                }}
                                                            />
                                                            <div className="min-w-0">
                                                                <div className="fw-semibold text-break">
                                                                    {logbook.user
                                                                        ?.name ||
                                                                        "-"}
                                                                </div>
                                                                <small className="text-muted text-break d-block">
                                                                    {logbook.user
                                                                        ?.nip ||
                                                                        logbook
                                                                            .user
                                                                            ?.email}
                                                                </small>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td className="py-3 text-nowrap">
                                                        <span className="small fw-semibold">
                                                            {formatDateShort(
                                                                logbook.date,
                                                            )}
                                                        </span>
                                                    </td>
                                                    <td className="py-3" style={{ maxWidth: "280px" }}>
                                                        <div
                                                            className="fw-semibold text-clamp-2"
                                                            title={logbook.activity || ""}
                                                        >
                                                            {logbook.activity ||
                                                                "-"}
                                                        </div>
                                                        <div
                                                            className="text-muted small"
                                                            style={{
                                                                maxWidth: "280px",
                                                                display:
                                                                    "-webkit-box",
                                                                WebkitLineClamp: 2,
                                                                WebkitBoxOrient:
                                                                    "vertical",
                                                                overflow:
                                                                    "hidden",
                                                            }}
                                                        >
                                                            {logbook.description}
                                                        </div>
                                                    </td>
                                                    <td className="py-3 text-center">
                                                        <Badge bg={statusBadge.bg}>
                                                            <i
                                                                className={`bi bi-${statusBadge.icon} me-1`}
                                                                aria-hidden="true"
                                                            />
                                                            {statusBadge.text}
                                                        </Badge>
                                                    </td>
                                                    <td className="py-3">
                                                        {logbook.review_notes ? (
                                                            <div
                                                                className="small"
                                                                style={{
                                                                    maxWidth:
                                                                        "220px",
                                                                }}
                                                            >
                                                                <div
                                                                    className={`text-clamp-2 ${
                                                                        logbook.status ===
                                                                        "rejected"
                                                                            ? "text-danger fw-semibold"
                                                                            : "text-secondary"
                                                                    }`}
                                                                    title={logbook.review_notes || ""}
                                                                >
                                                                    {
                                                                        logbook.review_notes
                                                                    }
                                                                </div>
                                                                {logbook.reviewer
                                                                    ?.name && (
                                                                    <small className="text-muted">
                                                                        {formatReviewerLabel(
                                                                            logbook.reviewer,
                                                                        )}
                                                                    </small>
                                                                )}
                                                            </div>
                                                        ) : (
                                                            <span className="text-muted small">
                                                                {logbook.reviewer
                                                                    ?.name
                                                                    ? `Oleh ${formatReviewerLabel(logbook.reviewer)}`
                                                                    : "-"}
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td
                                                        className="py-3 text-center"
                                                        onClick={(e) =>
                                                            e.stopPropagation()
                                                        }
                                                    >
                                                        <div className="d-inline-flex gap-1">
                                                            <Button
                                                                variant="outline-primary"
                                                                size="sm"
                                                                onClick={() => {
                                                                    setSelectedLogbook(
                                                                        logbook,
                                                                    );
                                                                    setShowDetailModal(
                                                                        true,
                                                                    );
                                                                }}
                                                                title="Lihat detail & audit"
                                                            >
                                                                <i
                                                                    className="bi bi-eye"
                                                                    aria-hidden="true"
                                                                />
                                                            </Button>
                                                            {isPending && (
                                                                <>
                                                                    <Button
                                                                        variant="outline-success"
                                                                        size="sm"
                                                                        disabled={
                                                                            submitting
                                                                        }
                                                                        onClick={() =>
                                                                            handleApprove(
                                                                                logbook.id,
                                                                            )
                                                                        }
                                                                        title="Setujui logbook"
                                                                    >
                                                                        <i
                                                                            className="bi bi-check-lg"
                                                                            aria-hidden="true"
                                                                        />
                                                                    </Button>
                                                                    <Button
                                                                        variant="outline-danger"
                                                                        size="sm"
                                                                        disabled={
                                                                            submitting
                                                                        }
                                                                        onClick={() =>
                                                                            openRejectModal(
                                                                                logbook,
                                                                            )
                                                                        }
                                                                        title="Tolak dengan catatan"
                                                                    >
                                                                        <i
                                                                            className="bi bi-x-lg"
                                                                            aria-hidden="true"
                                                                        />
                                                                    </Button>
                                                                </>
                                                            )}
                                                            {!isPending &&
                                                                !isNotFilled &&
                                                                logbook.status ===
                                                                    "rejected" && (
                                                                    <Button
                                                                        variant="outline-danger"
                                                                        size="sm"
                                                                        onClick={() =>
                                                                            openRejectModal(
                                                                                logbook,
                                                                            )
                                                                        }
                                                                        title="Ubah catatan penolakan"
                                                                    >
                                                                        <i
                                                                            className="bi bi-chat-left-text"
                                                                            aria-hidden="true"
                                                                        />
                                                                    </Button>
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
                                {logbooks.map((logbook) => {
                                    const statusBadge = getStatusBadge(
                                        logbook.status,
                                    );
                                    const isPending = logbook.status === "pending";
                                    return (
                                        <div
                                            key={logbook.id}
                                            className="attendance-mobile-card"
                                            role="button"
                                            tabIndex={0}
                                            onClick={() => {
                                                setSelectedLogbook(logbook);
                                                setShowDetailModal(true);
                                            }}
                                            onKeyDown={(e) => {
                                                if (
                                                    e.key === "Enter" ||
                                                    e.key === " "
                                                ) {
                                                    e.preventDefault();
                                                    setSelectedLogbook(logbook);
                                                    setShowDetailModal(true);
                                                }
                                            }}
                                        >
                                            <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
                                                <div className="d-flex align-items-center gap-2 min-w-0">
                                                    <img
                                                        src={getAvatarUrl(
                                                            logbook.user,
                                                        )}
                                                        alt={
                                                            logbook.user?.name ||
                                                            "User"
                                                        }
                                                        width={34}
                                                        height={34}
                                                        className="rounded-circle flex-shrink-0 border"
                                                        style={{
                                                            objectFit: "cover",
                                                        }}
                                                        onError={(e) => {
                                                            e.target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                                                                logbook.user
                                                                    ?.name ||
                                                                    "User",
                                                            )}&background=2C8AD6&color=fff&size=128`;
                                                        }}
                                                    />
                                                    <div className="min-w-0">
                                                        <div className="fw-bold small text-truncate">
                                                            {logbook.user?.name}
                                                        </div>
                                                        <div
                                                            className="text-muted"
                                                            style={{
                                                                fontSize:
                                                                    "0.75rem",
                                                            }}
                                                        >
                                                            {formatDateShort(
                                                                logbook.date,
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                                <Badge bg={statusBadge.bg}>
                                                    {statusBadge.text}
                                                </Badge>
                                            </div>

                                            <div className="fw-semibold small mb-1">
                                                {logbook.activity}
                                            </div>
                                            <div
                                                className="text-muted small mb-2"
                                                style={{
                                                    display: "-webkit-box",
                                                    WebkitLineClamp: 2,
                                                    WebkitBoxOrient: "vertical",
                                                    overflow: "hidden",
                                                }}
                                            >
                                                {logbook.description}
                                            </div>

                                            {logbook.review_notes && (
                                                <div
                                                    className="rounded-2 p-2 mb-2 small"
                                                    style={{
                                                        backgroundColor:
                                                            logbook.status ===
                                                            "rejected"
                                                                ? "var(--danger-soft)"
                                                                : "var(--success-soft)",
                                                        color:
                                                            logbook.status ===
                                                            "rejected"
                                                                ? "var(--danger-soft-text)"
                                                                : "var(--success-soft-text)",
                                                    }}
                                                >
                                                    <strong>Catatan: </strong>
                                                    {logbook.review_notes}
                                                </div>
                                            )}

                                            {isPending && (
                                                <div
                                                    className="d-flex gap-2 pt-2 border-top"
                                                    onClick={(e) =>
                                                        e.stopPropagation()
                                                    }
                                                >
                                                    <button
                                                        type="button"
                                                        className="btn btn-sm btn-success flex-grow-1"
                                                        disabled={submitting}
                                                        onClick={() =>
                                                            handleApprove(
                                                                logbook.id,
                                                            )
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
                                                        disabled={submitting}
                                                        onClick={() =>
                                                            openRejectModal(
                                                                logbook,
                                                            )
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

                            {/* Pagination */}
                            {pagination && pagination.total_pages > 1 && (
                                <div className="d-flex flex-column flex-sm-row justify-content-between align-items-center gap-2 px-3 px-md-4 py-3 border-top">
                                    <div className="text-muted small">
                                        Menampilkan{" "}
                                        {(page - 1) * pagination.limit + 1} -{" "}
                                        {Math.min(
                                            page * pagination.limit,
                                            pagination.total_records,
                                        )}{" "}
                                        dari {pagination.total_records} data
                                    </div>
                                    <nav aria-label="Paginasi logbook tim">
                                        <ul className="pagination pagination-sm mb-0">
                                            <li
                                                className={`page-item ${
                                                    !pagination.has_prev
                                                        ? "disabled"
                                                        : ""
                                                }`}
                                            >
                                                <button
                                                    type="button"
                                                    className="page-link"
                                                    onClick={() =>
                                                        setPage(page - 1)
                                                    }
                                                    disabled={
                                                        !pagination.has_prev
                                                    }
                                                    aria-label="Halaman sebelumnya"
                                                >
                                                    <i
                                                        className="bi bi-chevron-left"
                                                        aria-hidden="true"
                                                    />
                                                </button>
                                            </li>
                                            {Array.from(
                                                {
                                                    length: Math.min(
                                                        5,
                                                        pagination.total_pages,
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
                                                            className={`page-item ${
                                                                page === pageNum
                                                                    ? "active"
                                                                    : ""
                                                            }`}
                                                        >
                                                            <button
                                                                type="button"
                                                                className="page-link"
                                                                onClick={() =>
                                                                    setPage(
                                                                        pageNum,
                                                                    )
                                                                }
                                                            >
                                                                {pageNum}
                                                            </button>
                                                        </li>
                                                    );
                                                },
                                            )}
                                            <li
                                                className={`page-item ${
                                                    !pagination.has_next
                                                        ? "disabled"
                                                        : ""
                                                }`}
                                            >
                                                <button
                                                    type="button"
                                                    className="page-link"
                                                    onClick={() =>
                                                        setPage(page + 1)
                                                    }
                                                    disabled={
                                                        !pagination.has_next
                                                    }
                                                    aria-label="Halaman berikutnya"
                                                >
                                                    <i
                                                        className="bi bi-chevron-right"
                                                        aria-hidden="true"
                                                    />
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

            <LogbookDetailModal
                show={showDetailModal && Boolean(selectedLogbook)}
                onClose={() => {
                    if (submitting) return;
                    setShowDetailModal(false);
                }}
                logbook={selectedLogbook}
                showUserInfo={true}
                onApprove={handleApprove}
                onReject={openRejectModal}
                submitting={submitting}
            />

            {/* Reject Modal with Quick Audit Templates */}
            <AppModal
                show={showRejectModal}
                onClose={() => {
                    if (submitting) return;
                    setShowRejectModal(false);
                    setFeedback("");
                }}
                title={
                    selectedLogbook?.status === "rejected"
                        ? "Ubah Catatan Penolakan"
                        : "Tolak & Minta Perbaikan Logbook"
                }
                subtitle={selectedLogbook?.user?.name || ""}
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
                                setFeedback("");
                            }}
                        >
                            Batal
                        </button>
                        <button
                            type="button"
                            className="btn btn-danger btn-compact-mobile"
                            onClick={handleReject}
                            disabled={submitting || feedback.trim().length < 5}
                        >
                            {submitting ? (
                                <>
                                    <span
                                        className="spinner-border spinner-border-sm"
                                        aria-hidden="true"
                                    />
                                    Menyimpan...
                                </>
                            ) : (
                                <>
                                    <i
                                        className="bi bi-x-circle"
                                        aria-hidden="true"
                                    />
                                    Tolak Logbook
                                </>
                            )}
                        </button>
                    </>
                }
            >
                {selectedLogbook && (
                    <div className="modal-target-box mb-3 small">
                        <div className="d-flex justify-content-between gap-2 mb-1">
                            <strong>{selectedLogbook.user?.name}</strong>
                            <span className="text-secondary">
                                {formatDateShort(selectedLogbook.date)}
                            </span>
                        </div>
                        <div className="text-secondary text-truncate">
                            {selectedLogbook.activity}
                        </div>
                    </div>
                )}

                <div className="mb-3">
                    <div className="small fw-semibold text-secondary mb-2">
                        Template Alasan Cepat:
                    </div>
                    <div className="d-flex flex-wrap gap-1">
                        {REJECTION_TEMPLATES.map((tpl) => (
                            <button
                                key={tpl}
                                type="button"
                                className="btn btn-sm btn-outline-secondary text-start"
                                style={{ fontSize: "0.75rem" }}
                                onClick={() => setFeedback(tpl)}
                            >
                                + {tpl}
                            </button>
                        ))}
                    </div>
                </div>

                <div>
                    <div className="d-flex justify-content-between align-items-center mb-1">
                        <label
                            htmlFor="sup-reject-feedback"
                            className="form-label fw-semibold mb-0"
                        >
                            Catatan Penolakan{" "}
                            <span className="text-danger">*</span>
                        </label>
                        <small
                            className={
                                feedback.trim().length < 5
                                    ? "text-danger fw-semibold"
                                    : "text-success fw-semibold"
                            }
                        >
                            {feedback.trim().length} karakter (min. 5)
                        </small>
                    </div>
                    <textarea
                        id="sup-reject-feedback"
                        className="form-control"
                        rows={4}
                        maxLength={1000}
                        placeholder="Jelaskan bagian yang perlu diperbaiki agar karyawan dapat merevisi logbooknya..."
                        value={feedback}
                        onChange={(e) => setFeedback(e.target.value)}
                        disabled={submitting}
                    />
                    <div className="form-text">
                        Catatan ini akan langsung ditampilkan ke karyawan agar
                        mereka dapat memperbaiki dan mengajukan ulang logbook.
                    </div>
                </div>
            </AppModal>
        </div>
    );
};

export default SupervisorLogbook;

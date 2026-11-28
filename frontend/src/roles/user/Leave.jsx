import { useState, useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import axiosInstance from "../../utils/axiosInstance";
import toast from "react-hot-toast";
import { parseModuleDeepLink } from "../../utils/calendarDeepLink";
import LeaveDetailModal from "../../components/LeaveDetailModal";
import AppModal from "../../components/common/AppModal";
import ConfirmModal from "../../components/common/ConfirmModal";

const Leave = () => {
    const [searchParams] = useSearchParams();
    const initialDeepLink = parseModuleDeepLink(searchParams, [
        "pending",
        "approved",
        "rejected",
    ]);
    const openedLeaveRef = useRef(null);
    const handledApplyDateRef = useRef(null);

    const [loading, setLoading] = useState(true);
    const [leaves, setLeaves] = useState([]);
    const [filteredLeaves, setFilteredLeaves] = useState([]);
    const [leaveQuota, setLeaveQuota] = useState(null);
    const [stats, setStats] = useState({
        approved: 0,
        pending: 0,
        rejected: 0,
        total: 0,
        used: 0,
        remaining: 0,
    });
    const [systemSettings, setSystemSettings] = useState({
        leave_submission_deadline_hours: 24, // Default H-1
        leave_min_reason_chars: 10, // Default minimum characters
    });
    const [showModal, setShowModal] = useState(false);
    const [showDetailModal, setShowDetailModal] = useState(false);
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [selectedLeave, setSelectedLeave] = useState(null);
    const [leaveToDelete, setLeaveToDelete] = useState(null);
    const [formData, setFormData] = useState({
        start_date: "",
        end_date: "",
        type: "izin",
        reason: "",
        attachment: null,
    });
    const [previewFile, setPreviewFile] = useState(null);

    // Filter states (supports ?date=, ?date_from=, ?date_to=, ?status=, ?open=, ?apply_date=)
    const [filterStatus, setFilterStatus] = useState(
        initialDeepLink.status || "all",
    );
    const [filterDateFrom, setFilterDateFrom] = useState(
        initialDeepLink.dateFrom,
    );
    const [filterDateTo, setFilterDateTo] = useState(initialDeepLink.dateTo);
    const [searchQuery, setSearchQuery] = useState("");

    // Pagination state
    const [page, setPage] = useState(1);
    const [pagination, setPagination] = useState(null);
    const [historyLoading, setHistoryLoading] = useState(false);

    const [user, setUser] = useState(null);

    useEffect(() => {
        fetchUserProfile();
        fetchLeaveQuota();
        fetchSystemSettings();
    }, []);

    const fetchUserProfile = async () => {
        try {
            const response = await axiosInstance.get("/user/profile");
            setUser(response.data.data);
        } catch (error) {
            console.error("Error fetching profile:", error);
        }
    };

    // Sync deep-link filters & apply_date modal trigger
    useEffect(() => {
        const dl = parseModuleDeepLink(searchParams, [
            "pending",
            "approved",
            "rejected",
            "all",
        ]);
        if (dl.hasDateFilter) {
            setFilterDateFrom(dl.dateFrom);
            setFilterDateTo(dl.dateTo);
            setPage(1);
        }
        if (dl.status) {
            setFilterStatus(dl.status);
            setPage(1);
        }
        if (dl.applyDate && handledApplyDateRef.current !== dl.applyDate) {
            handledApplyDateRef.current = dl.applyDate;
            setFormData((prev) => ({
                ...prev,
                start_date: dl.applyDate,
                end_date: dl.applyDate,
            }));
            setShowModal(true);
        }
    }, [searchParams]);

    // Auto-open specific leave detail modal when deep-linked (?open=<id>)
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

    // Fetch history on mount and whenever page or filters change
    useEffect(() => {
        fetchLeaveHistory().finally(() => setLoading(false));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [page, filterStatus, filterDateFrom, filterDateTo, searchQuery]);

    // Recalculate remaining whenever leaveQuota or used days change (including 0 leaves!)
    useEffect(() => {
        if (!leaveQuota) return;
        setStats((prevStats) => {
            const nextRemaining = Math.max(0, leaveQuota.quota - (prevStats.used || 0));
            if (prevStats.remaining !== nextRemaining) {
                return {
                    ...prevStats,
                    remaining: nextRemaining,
                };
            }
            return prevStats;
        });
    }, [leaveQuota, stats.used]);

    // Auto-scroll modal to top when opened
    useEffect(() => {
        if (showModal || showDetailModal) {
            setTimeout(() => {
                const modalBody = document.querySelector(".modal-body");
                if (modalBody) {
                    modalBody.scrollTop = 0;
                }
            }, 100);
        }
    }, [showModal, showDetailModal]);

    const fetchLeaveQuota = async () => {
        try {
            const response = await axiosInstance.get("/user/izin/quota");
            if (response.data.success) {
                setLeaveQuota(response.data.data);
            }
        } catch (error) {
            console.error("Error fetching leave quota:", error);
            // Gracefully handle - app will work without quota (unlimited mode)
            setLeaveQuota(null);
        }
    };

    // Fetch system settings
    const fetchSystemSettings = async () => {
        try {
            const response = await axiosInstance.get("/user/settings");
            if (response.data.success) {
                const settings = response.data.data;
                setSystemSettings({
                    leave_submission_deadline_hours:
                        parseInt(settings.leave_submission_deadline_hours) ||
                        24,
                    leave_min_reason_chars:
                        parseInt(settings.leave_min_reason_chars) || 10,
                });
            }
        } catch (error) {
            console.error("Error fetching system settings:", error);
            // Use default if fetch fails
        }
    };

    const fetchLeaveHistory = async () => {
        try {
            setHistoryLoading(true);
            const params = { page, limit: 20 };

            // Apply filters
            if (filterStatus && filterStatus !== "all") {
                params.status = filterStatus;
            }
            if (filterDateFrom) {
                params.date_from = filterDateFrom;
            }
            if (filterDateTo) {
                params.date_to = filterDateTo;
            }
            if (searchQuery) {
                params.search = searchQuery;
            }

            const response = await axiosInstance.get("/user/izin", { params });
            const rawData = response.data.data || [];
            const data = Array.isArray(rawData) ? rawData : [];
            setLeaves(data);
            setFilteredLeaves(data);
            setPagination(response.data.pagination || null);

            const apiStats = response.data.stats;
            const approvedCount = apiStats
                ? apiStats.approved
                : data.filter((l) => l.status === "approved").length;
            const pendingCount = apiStats
                ? apiStats.pending
                : data.filter((l) => l.status === "pending").length;
            const rejectedCount = apiStats
                ? apiStats.rejected
                : data.filter((l) => l.status === "rejected").length;
            const usedDays = apiStats
                ? apiStats.used
                : data
                      .filter((l) => l.status === "approved")
                      .reduce(
                          (sum, leave) =>
                              sum + calculateDays(leave.start_date, leave.end_date),
                          0,
                      );
            const totalRecords = apiStats
                ? apiStats.total
                : response.data.pagination?.total_records || data.length;

            setStats((prevStats) => ({
                ...prevStats,
                total: totalRecords,
                approved: approvedCount,
                pending: pendingCount,
                rejected: rejectedCount,
                used: usedDays,
                remaining: leaveQuota
                    ? Math.max(0, leaveQuota.quota - usedDays)
                    : prevStats.remaining,
            }));
        } catch (error) {
            console.error("Error fetching leaves:", error);
            toast.error("Gagal memuat data izin");
        } finally {
            setHistoryLoading(false);
        }
    };

    const handleFileChange = (e) => {
        const file = e.target.files[0];
        if (file) {
            if (file.size > 5 * 1024 * 1024) {
                toast.error("Ukuran file maksimal 5MB");
                e.target.value = "";
                return;
            }

            const validTypes = [
                "image/jpeg",
                "image/jpg",
                "image/png",
                "image/gif",
                "application/pdf",
            ];
            if (!validTypes.includes(file.type)) {
                toast.error("Format file harus JPG, PNG, GIF, atau PDF");
                e.target.value = "";
                return;
            }

            setFormData({ ...formData, attachment: file });

            // Preview
            if (file.type.startsWith("image/")) {
                const reader = new FileReader();
                reader.onloadend = () => setPreviewFile(reader.result);
                reader.readAsDataURL(file);
            } else {
                setPreviewFile("pdf");
            }
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        if (!formData.start_date || !formData.end_date || !formData.reason) {
            toast.error("Semua field wajib diisi");
            return;
        }

        const minReasonChars = systemSettings.leave_min_reason_chars || 10;
        if (formData.reason.length < minReasonChars) {
            toast.error(
                `Alasan minimal ${minReasonChars} karakter untuk penjelasan yang jelas`,
                {
                    icon: "✍️",
                    duration: 3000,
                }
            );
            return;
        }

        if (new Date(formData.end_date) < new Date(formData.start_date)) {
            toast.error(
                "Tanggal selesai tidak boleh lebih awal dari tanggal mulai"
            );
            return;
        }

        // Validate deadline for izin type - H-1 means different local day
        if (formData.type === "izin") {
            const today = new Date();
            today.setHours(0, 0, 0, 0);

            const [sy, sm, sd] = String(formData.start_date).split("-").map(Number);
            const startDate = new Date(sy, sm - 1, sd);
            startDate.setHours(0, 0, 0, 0);

            if (startDate <= today) {
                toast.error("Izin harus diajukan minimal H-1 (minimal besok)", {
                    duration: 4000,
                });
                return;
            }
        }

        // Validate file for sakit type
        if (formData.type === "sakit" && !formData.attachment) {
            toast.error("Surat keterangan sakit wajib dilampirkan", {
                icon: "📎",
                duration: 3000,
            });
            return;
        }

        // Check quota
        const requestedDays = calculateDays(
            formData.start_date,
            formData.end_date
        );
        if (leaveQuota && stats.remaining < requestedDays) {
            toast.error(
                `Kuota izin tidak mencukupi. Sisa kuota: ${stats.remaining} hari`
            );
            return;
        }

        try {
            const submitData = new FormData();
            submitData.append("start_date", formData.start_date);
            submitData.append("end_date", formData.end_date);
            submitData.append("type", formData.type);
            submitData.append("reason", formData.reason);
            if (formData.attachment) {
                submitData.append("attachment", formData.attachment);
            }

            await axiosInstance.post("/user/izin", submitData, {
                headers: { "Content-Type": "multipart/form-data" },
            });

            toast.success("Pengajuan izin berhasil dikirim", {
                icon: "📝",
                duration: 3000,
            });
            setShowModal(false);
            setFormData({
                start_date: "",
                end_date: "",
                type: "izin",
                reason: "",
                attachment: null,
            });
            setPreviewFile(null);
            fetchLeaveHistory();
            fetchLeaveQuota();
        } catch (error) {
            console.error("Error submitting leave:", error);
            toast.error(
                error.response?.data?.message || "Gagal mengajukan izin"
            );
        }
    };

    const handleDelete = async (id) => {
        try {
            await axiosInstance.delete(`/user/izin/${id}`);
            toast.success("Pengajuan berhasil dihapus", {
                icon: "🗑️",
                duration: 3000,
            });
            fetchLeaveHistory();
            fetchLeaveQuota();
            setShowDeleteModal(false);
            setLeaveToDelete(null);
        } catch (error) {
            console.error("Error deleting leave:", error);
            toast.error("Gagal menghapus pengajuan");
        }
    };

    const confirmDelete = (leave) => {
        setLeaveToDelete(leave);
        setShowDeleteModal(true);
    };

    const getStatusBadge = (status) => {
        const badges = {
            approved: "success",
            pending: "warning",
            rejected: "danger",
        };
        return badges[status] || "secondary";
    };

    const getTypeBadge = (type) => {
        const badges = {
            izin: "primary",
            sakit: "info",
            izin_keperluan: "primary",
            izin_sakit: "info",
        };
        return badges[type] || "secondary";
    };

    const getTypeLabel = (type) => {
        const labels = {
            izin: "Izin",
            sakit: "Sakit",
            izin_keperluan: "Izin",
            izin_sakit: "Sakit",
        };
        return labels[type] || type;
    };

    const getTypeIcon = (type) => {
        const icons = {
            izin: "bi-person-x",
            sakit: "bi-hospital",
            izin_keperluan: "bi-person-x",
            izin_sakit: "bi-hospital",
        };
        return icons[type] || "bi-question-circle";
    };

    const formatDate = (date) => {
        return new Date(date).toLocaleDateString("id-ID", {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
        });
    };

    const formatDateShort = (date) => {
        return new Date(date).toLocaleDateString("id-ID", {
            day: "numeric",
            month: "short",
            year: "numeric",
        });
    };

    const calculateDays = (start, end) => {
        const diffTime = Math.abs(new Date(end) - new Date(start));
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
        return diffDays;
    };

    if (loading) {
        return (
            <div
                className="d-flex justify-content-center align-items-center"
                style={{ minHeight: "400px" }}
            >
                <div className="spinner-border text-primary" role="status">
                    <span className="visually-hidden">Loading...</span>
                </div>
            </div>
        );
    }

    if (user && !user.division_id) {
        return (
            <div className="user-leave p-4">
                <div className="mb-4">
                    <h2 className="mb-1">
                        <i className="bi bi-calendar-x me-2"></i>
                        Pengajuan Izin
                    </h2>
                </div>
                <div className="card border-0 shadow-sm text-center p-5">
                    <div className="card-body">
                        <div className="mb-4">
                            <i className="bi bi-building-lock text-muted" style={{ fontSize: "4rem" }}></i>
                        </div>
                        <h4 className="fw-bold mb-3">Belum Memiliki Divisi</h4>
                        <p className="text-muted mb-0">
                            Anda belum ditempatkan di divisi mana pun. Pengajuan izin hanya dapat dilakukan setelah Anda dimasukkan ke dalam sebuah divisi oleh Admin.
                        </p>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="user-leave p-4">
            {/* Header */}
            <div className="mb-4">
                <div className="d-flex justify-content-between align-items-center flex-wrap gap-3">
                    <div>
                        <h2 className="mb-1">
                            <i className="bi bi-calendar-x me-2"></i>
                            Pengajuan Izin
                        </h2>
                        <p className="text-muted mb-0">
                            Kelola pengajuan izin magang Anda
                        </p>
                    </div>
                    <button
                        className="btn btn-primary btn-lg shadow-sm"
                        onClick={() => setShowModal(true)}
                    >
                        <i className="bi bi-plus-circle me-2"></i>
                        Ajukan Izin
                    </button>
                </div>
            </div>

            {/* Stats Cards - Interactive Status Filters */}
            <div className="row g-3 mb-4">
                <div className="col-6 col-md-3">
                    <button
                        type="button"
                        className={`kpi-card kpi-blue h-100 ${filterStatus === "all" ? "is-active" : ""}`}
                        onClick={() => {
                            setFilterStatus("all");
                            setPage(1);
                        }}
                        aria-pressed={filterStatus === "all"}
                        title="Tampilkan semua pengajuan izin"
                    >
                        <div className="kpi-card-body">
                            <div>
                                <h2 className="kpi-card-value">{stats.total}</h2>
                                <p className="kpi-card-label">Total Pengajuan</p>
                                <div className="kpi-card-meta">Semua pengajuan</div>
                            </div>
                            <span className="kpi-card-icon" aria-hidden="true">
                                <i className="bi bi-file-text-fill"></i>
                            </span>
                        </div>
                    </button>
                </div>
                <div className="col-6 col-md-3">
                    <button
                        type="button"
                        className={`kpi-card kpi-green h-100 ${filterStatus === "approved" ? "is-active" : ""}`}
                        onClick={() => {
                            setFilterStatus((prev) => (prev === "approved" ? "all" : "approved"));
                            setPage(1);
                        }}
                        aria-pressed={filterStatus === "approved"}
                        title="Filter pengajuan Disetujui"
                    >
                        <div className="kpi-card-body">
                            <div>
                                <h2 className="kpi-card-value">{stats.approved}</h2>
                                <p className="kpi-card-label">Disetujui</p>
                                <div className="kpi-card-meta">{stats.used} hari terpakai</div>
                            </div>
                            <span className="kpi-card-icon" aria-hidden="true">
                                <i className="bi bi-check-circle-fill"></i>
                            </span>
                        </div>
                    </button>
                </div>
                <div className="col-6 col-md-3">
                    <button
                        type="button"
                        className={`kpi-card kpi-orange h-100 ${filterStatus === "pending" ? "is-active" : ""}`}
                        onClick={() => {
                            setFilterStatus((prev) => (prev === "pending" ? "all" : "pending"));
                            setPage(1);
                        }}
                        aria-pressed={filterStatus === "pending"}
                        title="Filter pengajuan Menunggu"
                    >
                        <div className="kpi-card-body">
                            <div>
                                <h2 className="kpi-card-value">{stats.pending}</h2>
                                <p className="kpi-card-label">Menunggu</p>
                                <div className="kpi-card-meta">Menunggu persetujuan</div>
                            </div>
                            <span className="kpi-card-icon" aria-hidden="true">
                                <i className="bi bi-clock-fill"></i>
                            </span>
                        </div>
                    </button>
                </div>
                <div className="col-6 col-md-3">
                    <div className="kpi-card kpi-rose h-100">
                        <div className="kpi-card-body">
                            <div>
                                <h2 className="kpi-card-value">{leaveQuota ? stats.remaining : "-"}</h2>
                                <p className="kpi-card-label">Kuota Tersisa</p>
                                <div className="kpi-card-meta">
                                    {leaveQuota
                                        ? `dari ${leaveQuota.quota} hari`
                                        : "Tidak dibatasi"}
                                </div>
                            </div>
                            <span className="kpi-card-icon" aria-hidden="true">
                                <i className="bi bi-calendar3"></i>
                            </span>
                        </div>
                    </div>
                </div>
            </div>

            {/* Quota Warning Banner */}
            {leaveQuota && stats.remaining <= 3 && stats.remaining > 0 && (
                <div
                    className="alert alert-warning border-0 shadow-sm mb-4"
                    role="alert"
                >
                    <div className="d-flex align-items-center">
                        <i className="bi bi-exclamation-triangle-fill fs-4 me-3"></i>
                        <div>
                            <h6 className="alert-heading mb-1">
                                Kuota Izin Hampir Habis!
                            </h6>
                            <p className="mb-0 small">
                                Kuota izin Anda tersisa{" "}
                                <strong>{stats.remaining} hari</strong> lagi.
                                Gunakan dengan bijak!
                            </p>
                        </div>
                    </div>
                </div>
            )}

            {!leaveQuota && (
                <div
                    className="alert alert-info border-0 shadow-sm mb-4"
                    role="alert"
                >
                    <div className="d-flex align-items-center">
                        <i className="bi bi-info-circle-fill fs-4 me-3"></i>
                        <div>
                            <h6 className="alert-heading mb-1">
                                Informasi Kuota
                            </h6>
                            <p className="mb-0 small">
                                Kuota izin belum diatur oleh admin. Anda dapat
                                mengajukan izin tanpa batasan.
                            </p>
                        </div>
                    </div>
                </div>
            )}

            {/* Filter Section */}
            <div className="card border-0 shadow-sm mb-4">
                <div className="card-body">
                    <h6 className="mb-3">
                        <i className="bi bi-funnel me-2"></i>
                        Filter & Pencarian
                    </h6>
                    <div className="row g-3">
                        <div className="col-md-3">
                            <label className="form-label small text-muted">
                                Status
                            </label>
                            <select
                                className="form-select"
                                value={filterStatus}
                                onChange={(e) => {
                                    setFilterStatus(e.target.value);
                                    setPage(1);
                                }}
                            >
                                <option value="all">Semua Status</option>
                                <option value="pending">Pending</option>
                                <option value="approved">Disetujui</option>
                                <option value="rejected">Ditolak</option>
                            </select>
                        </div>
                        <div className="col-md-3">
                            <label className="form-label small text-muted">
                                Dari Tanggal
                            </label>
                            <input
                                type="date"
                                className="form-control"
                                value={filterDateFrom}
                                onChange={(e) => {
                                    setFilterDateFrom(e.target.value);
                                    setPage(1);
                                }}
                            />
                        </div>
                        <div className="col-md-3">
                            <label className="form-label small text-muted">
                                Sampai Tanggal
                            </label>
                            <input
                                type="date"
                                className="form-control"
                                value={filterDateTo}
                                onChange={(e) => {
                                    setFilterDateTo(e.target.value);
                                    setPage(1);
                                }}
                            />
                        </div>
                        <div className="col-md-3">
                            <label className="form-label small text-muted">
                                Cari Alasan
                            </label>
                            <div className="input-group">
                                <span className="input-group-text bg-white">
                                    <i className="bi bi-search"></i>
                                </span>
                                <input
                                    type="text"
                                    className="form-control"
                                    placeholder="Ketik untuk mencari..."
                                    value={searchQuery}
                                    onChange={(e) => {
                                        setSearchQuery(e.target.value);
                                        setPage(1);
                                    }}
                                />
                            </div>
                        </div>
                    </div>
                    {(filterStatus ||
                        filterDateFrom ||
                        filterDateTo ||
                        searchQuery) && (
                        <div className="mt-3 d-flex justify-content-between align-items-center">
                            <span className="badge bg-primary">
                                <i className="bi bi-funnel-fill me-1"></i>
                                Filter aktif
                            </span>
                            <button
                                className="btn btn-sm btn-outline-secondary"
                                onClick={() => {
                                    setFilterStatus("");
                                    setFilterDateFrom("");
                                    setFilterDateTo("");
                                    setSearchQuery("");
                                    setPage(1);
                                }}
                            >
                                <i className="bi bi-x-circle me-1"></i>
                                Reset Filter
                            </button>
                        </div>
                    )}
                </div>
            </div>

            {/* Leave List */}
            <div className="card border-0 shadow-sm">
                <div className="card-body">
                    <h6 className="mb-3">
                        <i className="bi bi-list-ul me-2"></i>
                        Riwayat Pengajuan Izin
                        {pagination && (
                            <span className="badge bg-primary ms-2">
                                {pagination.total_records}
                            </span>
                        )}
                    </h6>
                    {historyLoading ? (
                        <div className="text-center py-5">
                            <div
                                className="spinner-border text-primary"
                                role="status"
                            >
                                <span className="visually-hidden">
                                    Loading...
                                </span>
                            </div>
                            <div className="mt-2 text-muted">
                                Memuat riwayat izin...
                            </div>
                        </div>
                    ) : (
                        <>
                            <div className="table-responsive">
                                <table className="table table-hover align-middle">
                                    <thead className="table-light">
                                        <tr>
                                            <th style={{ width: "5%" }}>#</th>
                                            <th style={{ width: "20%" }}>
                                                <i className="bi bi-calendar-range me-1"></i>
                                                Periode
                                            </th>
                                            <th style={{ width: "10%" }}>
                                                <i className="bi bi-hourglass me-1"></i>
                                                Durasi
                                            </th>
                                            <th style={{ width: "10%" }}>
                                                <i className="bi bi-tag me-1"></i>
                                                Jenis
                                            </th>
                                            <th style={{ width: "25%" }}>
                                                <i className="bi bi-chat-left-text me-1"></i>
                                                Alasan
                                            </th>
                                            <th style={{ width: "10%" }}>
                                                <i className="bi bi-check-circle me-1"></i>
                                                Status
                                            </th>
                                            <th
                                                style={{ width: "20%" }}
                                                className="text-center"
                                            >
                                                Aksi
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filteredLeaves.length === 0 ? (
                                            <tr>
                                                <td
                                                    colSpan="7"
                                                    className="text-center py-5"
                                                >
                                                    <div className="text-muted">
                                                        <i className="bi bi-inbox fs-1 d-block mb-3 opacity-50"></i>
                                                        <p className="mb-0">
                                                            {searchQuery ||
                                                            (filterStatus && filterStatus !== "all") ||
                                                            filterDateFrom ||
                                                            filterDateTo
                                                                ? "Tidak ada data yang sesuai dengan filter"
                                                                : "Belum ada pengajuan izin"}
                                                        </p>
                                                        {!searchQuery &&
                                                            (!filterStatus || filterStatus === "all") &&
                                                            !filterDateFrom &&
                                                            !filterDateTo && (
                                                                <button
                                                                    className="btn btn-primary btn-sm mt-3"
                                                                    onClick={() =>
                                                                        setShowModal(
                                                                            true
                                                                        )
                                                                    }
                                                                >
                                                                    <i className="bi bi-plus-circle me-2"></i>
                                                                    Ajukan Izin
                                                                    Sekarang
                                                                </button>
                                                            )}
                                                    </div>
                                                </td>
                                            </tr>
                                        ) : (
                                            filteredLeaves.map(
                                                (leave, index) => (
                                                    <tr key={leave.id}>
                                                        <td>{index + 1}</td>
                                                        <td>
                                                            <div className="small text-nowrap">
                                                                <i className="bi bi-calendar-range text-primary me-1"></i>
                                                                {formatDateShort(
                                                                    leave.start_date
                                                                )}{" "}
                                                                -{" "}
                                                                {formatDateShort(
                                                                    leave.end_date
                                                                )}
                                                            </div>
                                                        </td>
                                                        <td>
                                                            <span className="badge bg-secondary bg-opacity-10 text-dark">
                                                                <i className="bi bi-calendar3 me-1"></i>
                                                                {calculateDays(
                                                                    leave.start_date,
                                                                    leave.end_date
                                                                )}{" "}
                                                                hari
                                                            </span>
                                                        </td>
                                                        <td>
                                                            <span
                                                                className={`badge bg-${getTypeBadge(
                                                                    leave.type
                                                                )}`}
                                                            >
                                                                <i
                                                                    className={`bi ${getTypeIcon(
                                                                        leave.type
                                                                    )} me-1`}
                                                                ></i>
                                                                {getTypeLabel(
                                                                    leave.type
                                                                )}
                                                            </span>
                                                        </td>
                                                        <td style={{ maxWidth: "280px" }}>
                                                            <div
                                                                className="text-clamp-2 small"
                                                                title={
                                                                    leave.reason
                                                                }
                                                            >
                                                                {leave.reason}
                                                            </div>
                                                        </td>
                                                        <td>
                                                            <span
                                                                className={`badge bg-${getStatusBadge(
                                                                    leave.status
                                                                )}`}
                                                            >
                                                                {leave.status ===
                                                                    "pending" && (
                                                                    <>
                                                                        <i className="bi bi-clock-fill me-1"></i>
                                                                        Pending
                                                                    </>
                                                                )}
                                                                {leave.status ===
                                                                    "approved" && (
                                                                    <>
                                                                        <i className="bi bi-check-circle-fill me-1"></i>
                                                                        Disetujui
                                                                    </>
                                                                )}
                                                                {leave.status ===
                                                                    "rejected" && (
                                                                    <>
                                                                        <i className="bi bi-x-circle-fill me-1"></i>
                                                                        Ditolak
                                                                    </>
                                                                )}
                                                            </span>
                                                        </td>
                                                        <td className="text-center">
                                                            <button
                                                                className="btn btn-sm btn-outline-primary me-2"
                                                                onClick={() => {
                                                                    setSelectedLeave(
                                                                        leave
                                                                    );
                                                                    setShowDetailModal(
                                                                        true
                                                                    );
                                                                }}
                                                                title="Lihat Detail"
                                                            >
                                                                <i className="bi bi-eye"></i>
                                                            </button>
                                                            {leave.status ===
                                                                "pending" && (
                                                                <button
                                                                    className="btn btn-sm btn-outline-danger"
                                                                    onClick={() =>
                                                                        confirmDelete(
                                                                            leave
                                                                        )
                                                                    }
                                                                    title="Hapus Pengajuan"
                                                                >
                                                                    <i className="bi bi-trash"></i>
                                                                </button>
                                                            )}
                                                        </td>
                                                    </tr>
                                                )
                                            )
                                        )}
                                    </tbody>
                                </table>
                            </div>

                            {/* Pagination */}
                            {!historyLoading &&
                                pagination &&
                                pagination.total_pages > 1 && (
                                    <div className="d-flex justify-content-between align-items-center mt-4 pt-3 border-top">
                                        <div className="text-muted small">
                                            Menampilkan{" "}
                                            {(page - 1) * pagination.limit + 1}{" "}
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
                                                {Array.from(
                                                    {
                                                        length: Math.min(
                                                            pagination.total_pages,
                                                            5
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
                                                            pageNum =
                                                                page - 2 + i;
                                                        }
                                                        return (
                                                            <li
                                                                key={pageNum}
                                                                className={`page-item ${
                                                                    page ===
                                                                    pageNum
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
                                                    className={`page-item ${
                                                        !pagination.has_next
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

            {/* Form Modal — Ajukan Izin */}
            <AppModal
                show={showModal}
                onClose={() => {
                    setShowModal(false);
                    setFormData({
                        start_date: "",
                        end_date: "",
                        type: "izin",
                        reason: "",
                        attachment: null,
                    });
                    setPreviewFile(null);
                }}
                title="Ajukan Izin Magang"
                subtitle="Isi formulir pengajuan izin dengan lengkap dan jelas"
                icon="bi-calendar-plus"
                tone="primary"
                size="lg"
                staticBackdrop
                footer={
                    <>
                        <button
                            type="button"
                            className="btn btn-outline-secondary btn-compact-mobile"
                            onClick={() => {
                                setShowModal(false);
                                setFormData({
                                    start_date: "",
                                    end_date: "",
                                    type: "izin",
                                    reason: "",
                                    attachment: null,
                                });
                                setPreviewFile(null);
                            }}
                        >
                            Batal
                        </button>
                        <button
                            type="submit"
                            form="user-leave-form"
                            className="btn btn-primary btn-compact-mobile"
                            disabled={
                                Boolean(
                                    leaveQuota &&
                                        formData.start_date &&
                                        formData.end_date &&
                                        calculateDays(
                                            formData.start_date,
                                            formData.end_date,
                                        ) > stats.remaining,
                                )
                            }
                        >
                            <i className="bi bi-send" aria-hidden="true" />
                            Ajukan Izin
                        </button>
                    </>
                }
            >
                <form id="user-leave-form" onSubmit={handleSubmit}>
                    {/* Info Alert */}
                    <div className="alert alert-info py-2 px-3 mb-3 small">
                        <div className="d-flex align-items-start gap-2">
                            <i
                                className="bi bi-info-circle-fill mt-1 flex-shrink-0"
                                aria-hidden="true"
                            />
                            <div className="flex-grow-1">
                                <div className="mb-1">
                                    <strong>Izin:</strong> Lampiran{" "}
                                    <span className="badge bg-secondary">Opsional</span>, minimal{" "}
                                    <strong>
                                        {systemSettings.leave_submission_deadline_hours === 24
                                            ? "H-1"
                                            : `${systemSettings.leave_submission_deadline_hours} jam`}
                                    </strong>
                                    , alasan ≥{" "}
                                    <strong>{systemSettings.leave_min_reason_chars} karakter</strong>.
                                </div>
                                <div className={leaveQuota ? "mb-1" : "mb-0"}>
                                    <strong>Sakit:</strong> Surat dokter{" "}
                                    <span className="badge bg-danger">WAJIB</span>, alasan ≥{" "}
                                    <strong>{systemSettings.leave_min_reason_chars} karakter</strong>.
                                </div>
                                {leaveQuota && (
                                    <div>
                                        <strong>Sisa Kuota:</strong>{" "}
                                        <span className="badge bg-warning">
                                            {stats.remaining} / {leaveQuota.quota} hari
                                        </span>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Date Fields */}
                    <div className="row g-3 mb-3">
                        <div className="col-sm-6">
                            <label htmlFor="leave-start-date" className="form-label fw-semibold">
                                Tanggal Mulai <span className="text-danger">*</span>
                            </label>
                            <input
                                id="leave-start-date"
                                type="date"
                                className="form-control"
                                value={formData.start_date}
                                onChange={(e) =>
                                    setFormData({
                                        ...formData,
                                        start_date: e.target.value,
                                    })
                                }
                                required
                            />
                        </div>
                        <div className="col-sm-6">
                            <label htmlFor="leave-end-date" className="form-label fw-semibold">
                                Tanggal Selesai <span className="text-danger">*</span>
                            </label>
                            <input
                                id="leave-end-date"
                                type="date"
                                className="form-control"
                                value={formData.end_date}
                                onChange={(e) =>
                                    setFormData({
                                        ...formData,
                                        end_date: e.target.value,
                                    })
                                }
                                min={formData.start_date}
                                required
                            />
                        </div>
                    </div>

                    {/* Duration Display */}
                    {formData.start_date && formData.end_date && (
                        <div className="modal-target-box py-2 px-3 mb-3 small d-flex flex-wrap align-items-center justify-content-between gap-2">
                            <span>
                                <i className="bi bi-hourglass-split text-primary me-1" aria-hidden="true" />
                                Durasi:{" "}
                                <strong>
                                    {calculateDays(formData.start_date, formData.end_date)} hari
                                </strong>
                            </span>
                            {leaveQuota &&
                                calculateDays(formData.start_date, formData.end_date) >
                                    stats.remaining && (
                                    <span className="text-danger fw-semibold">
                                        <i
                                            className="bi bi-exclamation-triangle-fill me-1"
                                            aria-hidden="true"
                                        />
                                        Melebihi kuota tersisa
                                    </span>
                                )}
                        </div>
                    )}

                    {/* Type Select */}
                    <div className="mb-3">
                        <label htmlFor="leave-type" className="form-label fw-semibold">
                            Jenis Izin <span className="text-danger">*</span>
                        </label>
                        <select
                            id="leave-type"
                            className="form-select"
                            value={formData.type}
                            onChange={(e) =>
                                setFormData({
                                    ...formData,
                                    type: e.target.value,
                                })
                            }
                            required
                        >
                            <option value="izin">Izin</option>
                            <option value="sakit">Sakit</option>
                        </select>
                        {formData.type === "sakit" && (
                            <div className="form-text text-warning">
                                <i className="bi bi-info-circle me-1" aria-hidden="true" />
                                Wajib melampirkan surat keterangan sakit.
                            </div>
                        )}
                    </div>

                    {/* Reason Textarea */}
                    <div className="mb-3">
                        <div className="d-flex justify-content-between align-items-center mb-1">
                            <label htmlFor="leave-reason" className="form-label fw-semibold mb-0">
                                Alasan Izin <span className="text-danger">*</span>
                            </label>
                            <small
                                className={
                                    formData.reason.length > 450
                                        ? "text-danger fw-bold"
                                        : formData.reason.length >=
                                            systemSettings.leave_min_reason_chars
                                          ? "text-success fw-semibold"
                                          : "text-muted"
                                }
                            >
                                {formData.reason.length}/500
                            </small>
                        </div>
                        <textarea
                            id="leave-reason"
                            className={`form-control ${
                                formData.reason.length > 0 &&
                                formData.reason.length <
                                    systemSettings.leave_min_reason_chars
                                    ? "is-invalid"
                                    : formData.reason.length >=
                                        systemSettings.leave_min_reason_chars
                                      ? "is-valid"
                                      : ""
                            }`}
                            rows="4"
                            value={formData.reason}
                            onChange={(e) =>
                                setFormData({
                                    ...formData,
                                    reason: e.target.value,
                                })
                            }
                            placeholder={`Jelaskan alasan pengajuan izin dengan lengkap (minimal ${systemSettings.leave_min_reason_chars} karakter)...`}
                            maxLength="500"
                            style={{ resize: "none" }}
                            required
                        ></textarea>
                        <div className="form-text">
                            {formData.reason.length <
                            systemSettings.leave_min_reason_chars ? (
                                <span className="text-danger">
                                    Minimal {systemSettings.leave_min_reason_chars} karakter.
                                </span>
                            ) : (
                                <span className="text-success">
                                    Alasan sudah memenuhi syarat.
                                </span>
                            )}
                        </div>
                    </div>

                    {/* File Upload */}
                    <div>
                        <label htmlFor="leave-attachment" className="form-label fw-semibold">
                            Lampiran{" "}
                            {formData.type === "izin" ? (
                                <span className="badge bg-secondary ms-1">Opsional</span>
                            ) : (
                                <span className="badge bg-danger ms-1">WAJIB</span>
                            )}
                        </label>
                        <input
                            id="leave-attachment"
                            type="file"
                            className="form-control"
                            accept=".jpg,.jpeg,.png,.gif,.pdf"
                            onChange={handleFileChange}
                            required={formData.type === "sakit"}
                        />
                        <div className="form-text">
                            Format: JPG, PNG, GIF, PDF · Maksimal 5MB.
                        </div>

                        {previewFile && (
                            <div className="modal-target-box mt-2">
                                <div className="d-flex align-items-center gap-2 small">
                                    <i
                                        className="bi bi-check-circle-fill text-success"
                                        aria-hidden="true"
                                    />
                                    <span className="fw-semibold">
                                        {previewFile === "pdf"
                                            ? "File PDF siap diunggah"
                                            : "Gambar siap diunggah"}
                                    </span>
                                </div>
                                {previewFile !== "pdf" && (
                                    <div className="mt-2">
                                        <img
                                            src={previewFile}
                                            alt="Pratinjau lampiran"
                                            className="img-fluid rounded border d-block mx-auto"
                                            style={{
                                                maxHeight: "150px",
                                                objectFit: "contain",
                                            }}
                                        />
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </form>
            </AppModal>

            {/* Detail Modal — shared component */}
            <LeaveDetailModal
                show={showDetailModal}
                onClose={() => {
                    setShowDetailModal(false);
                    setSelectedLeave(null);
                }}
                leave={selectedLeave}
            />

            {/* Delete Confirmation Modal */}
            <ConfirmModal
                show={Boolean(showDeleteModal && leaveToDelete)}
                onClose={() => {
                    setShowDeleteModal(false);
                    setLeaveToDelete(null);
                }}
                onConfirm={() => handleDelete(leaveToDelete.id)}
                title="Hapus Pengajuan Izin"
                subtitle="Data yang dihapus tidak dapat dikembalikan"
                message="Anda yakin ingin menghapus pengajuan izin berikut?"
                confirmText="Ya, Hapus"
                confirmIcon="bi-trash"
                variant="danger"
                size="sm"
            >
                {leaveToDelete && (
                    <div className="modal-target-box small d-flex flex-column gap-1">
                        <div>
                            <span className="text-secondary">Periode: </span>
                            <strong>
                                {formatDateShort(leaveToDelete.start_date)} –{" "}
                                {formatDateShort(leaveToDelete.end_date)}
                            </strong>{" "}
                            ({calculateDays(leaveToDelete.start_date, leaveToDelete.end_date)} hari)
                        </div>
                        <div>
                            <span className="text-secondary">Jenis: </span>
                            <span
                                className={`badge bg-${getTypeBadge(leaveToDelete.type)}`}
                            >
                                {getTypeLabel(leaveToDelete.type)}
                            </span>
                        </div>
                        {leaveToDelete.reason && (
                            <div className="text-muted text-truncate">
                                {leaveToDelete.reason}
                            </div>
                        )}
                    </div>
                )}
            </ConfirmModal>
        </div>
    );
};

export default Leave;

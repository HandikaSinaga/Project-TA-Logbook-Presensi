import { useState, useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import axiosInstance from "../../utils/axiosInstance";
import toast from "react-hot-toast";
import { parseModuleDeepLink } from "../../utils/calendarDeepLink";
import {
    DATE_PRESETS_USER,
    getDatePresetRange,
    detectDatePreset,
    normalizeDateBounds,
    formatShortDateRange,
    useDebounce,
} from "../../utils/filterUtils";
import {
    formatDateDMY,
    formatDateDMYWithDay,
    formatDateRangeDMY,
    getRowNumber,
} from "../../utils/dateUtils";
import LeaveDetailModal from "../../components/LeaveDetailModal";
import AppModal from "../../components/common/AppModal";
import ConfirmModal from "../../components/common/ConfirmModal";
import FilterBar from "../../components/common/FilterBar";
import HistoryPagination from "../../components/common/HistoryPagination";
import EmptyStateIllustration from "../../components/common/EmptyStateIllustration";

const Leave = () => {
    const [searchParams, setSearchParams] = useSearchParams();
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
    const [filterType, setFilterType] = useState("all");
    const [filterDateFrom, setFilterDateFrom] = useState(
        initialDeepLink.dateFrom,
    );
    const [filterDateTo, setFilterDateTo] = useState(initialDeepLink.dateTo);
    const [searchQuery, setSearchQuery] = useState("");
    const debouncedSearch = useDebounce(searchQuery, 320);

    // Pagination state
    const [page, setPage] = useState(1);
    const [pagination, setPagination] = useState(null);
    const [historyLoading, setHistoryLoading] = useState(false);
    const fetchReqIdRef = useRef(0);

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
    }, [page, filterStatus, filterType, filterDateFrom, filterDateTo, debouncedSearch]);

    // Sync remaining & used directly from server-calculated monthly quota
    useEffect(() => {
        if (!leaveQuota) return;
        setStats((prevStats) => {
            const nextRemaining =
                typeof leaveQuota.remaining === "number"
                    ? leaveQuota.remaining
                    : Math.max(0, leaveQuota.quota - (prevStats.used || 0));
            const nextUsed =
                typeof leaveQuota.used === "number"
                    ? leaveQuota.used
                    : prevStats.used;
            if (
                prevStats.remaining !== nextRemaining ||
                prevStats.used !== nextUsed
            ) {
                return {
                    ...prevStats,
                    used: nextUsed,
                    remaining: nextRemaining,
                };
            }
            return prevStats;
        });
    }, [leaveQuota]);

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
        const reqId = ++fetchReqIdRef.current;
        try {
            setHistoryLoading(true);
            const params = { page, limit: 20 };

            // Apply filters
            if (filterStatus && filterStatus !== "all") {
                params.status = filterStatus;
            }
            if (filterType && filterType !== "all") {
                params.type = filterType;
            }
            if (filterDateFrom) {
                params.date_from = filterDateFrom;
            }
            if (filterDateTo) {
                params.date_to = filterDateTo;
            }
            if (debouncedSearch.trim()) {
                params.search = debouncedSearch.trim();
            }

            const response = await axiosInstance.get("/user/izin", { params });
            if (reqId !== fetchReqIdRef.current) return;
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
                used:
                    typeof leaveQuota?.used === "number"
                        ? leaveQuota.used
                        : usedDays,
                remaining:
                    typeof leaveQuota?.remaining === "number"
                        ? leaveQuota.remaining
                        : leaveQuota
                            ? Math.max(0, leaveQuota.quota - usedDays)
                            : prevStats.remaining,
            }));
        } catch (error) {
            if (reqId !== fetchReqIdRef.current) return;
            console.error("Error fetching leaves:", error);
            toast.error("Gagal memuat data izin");
        } finally {
            if (reqId === fetchReqIdRef.current) {
                setHistoryLoading(false);
            }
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

        // Check current-month quota client-side when submission falls in current quota month
        // (Backend authoritatively validates every calendar month including cross-month spans)
        const requestedDays = calculateDays(
            formData.start_date,
            formData.end_date
        );
        const isSameQuotaMonth =
            leaveQuota?.month &&
            String(formData.start_date).startsWith(leaveQuota.month) &&
            String(formData.end_date).startsWith(leaveQuota.month);
        if (leaveQuota && isSameQuotaMonth && stats.remaining < requestedDays) {
            toast.error(
                `Kuota izin bulan ${leaveQuota.month_label || "ini"} tidak mencukupi. Sisa kuota: ${stats.remaining} hari`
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

    const formatDate = (date) => formatDateDMYWithDay(date);

    const formatDateShort = (date) => formatDateDMY(date);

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
                    <h1 className="page-title mb-1">
                        <i className="bi bi-calendar-x me-2"></i>
                        Pengajuan Izin
                    </h1>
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
                        <h1 className="page-title mb-1">
                            <i className="bi bi-calendar-x me-2"></i>
                            Pengajuan Izin
                        </h1>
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
                                <p className="kpi-card-label">Kuota Bulan Ini</p>
                                <div className="kpi-card-meta">
                                    {leaveQuota
                                        ? `dari ${leaveQuota.quota} hari/bulan`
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

            {/* Priority Banner: Rejected Leave Requests */}
            {stats.rejected > 0 && filterStatus !== "rejected" && (
                <div
                    className="rounded-3 p-3 mb-3 d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-3"
                    style={{
                        backgroundColor: "var(--danger-soft)",
                        border: "1px solid var(--danger-soft-border)",
                    }}
                    role="alert"
                >
                    <div className="d-flex align-items-start gap-3">
                        <i
                            className="bi bi-exclamation-octagon-fill fs-4 flex-shrink-0 mt-1"
                            style={{ color: "var(--danger-soft-text)" }}
                            aria-hidden="true"
                        />
                        <div>
                            <div
                                className="fw-bold"
                                style={{ color: "var(--danger-soft-text)" }}
                            >
                                {stats.rejected} Pengajuan Izin Ditolak
                            </div>
                            <div className="small text-secondary">
                                Tinjau catatan penolakan dari supervisor atau admin, lalu ajukan ulang jika diperlukan.
                            </div>
                        </div>
                    </div>
                    <button
                        type="button"
                        className="btn btn-danger btn-sm flex-shrink-0"
                        onClick={() => {
                            setFilterStatus("rejected");
                            setPage(1);
                        }}
                    >
                        <i
                            className="bi bi-funnel-fill me-1"
                            aria-hidden="true"
                        />
                        Lihat Yang Ditolak ({stats.rejected})
                    </button>
                </div>
            )}

            {/* Quota Warning Banner */}
            {leaveQuota && stats.remaining <= 1 && stats.remaining > 0 && (
                <div
                    className="alert alert-warning border-0 shadow-sm mb-4"
                    role="alert"
                >
                    <div className="d-flex align-items-center">
                        <i className="bi bi-exclamation-triangle-fill fs-4 me-3"></i>
                        <div>
                            <h6 className="alert-heading mb-1">
                                Kuota Izin Bulan Ini Hampir Habis!
                            </h6>
                            <p className="mb-0 small">
                                Kuota izin Anda untuk {leaveQuota.month_label || "bulan ini"} tersisa{" "}
                                <strong>{stats.remaining} hari</strong> lagi (dari {leaveQuota.quota} hari/bulan).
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

            {/* Unified Filter Section */}
            <FilterBar
                presets={DATE_PRESETS_USER}
                activePreset={detectDatePreset(
                    filterDateFrom,
                    filterDateTo,
                    DATE_PRESETS_USER,
                )}
                onPresetSelect={(presetId) => {
                    const { from, to } = getDatePresetRange(presetId);
                    setFilterDateFrom(from);
                    setFilterDateTo(to);
                    setPage(1);
                }}
                activeChips={(() => {
                    const chips = [];
                    if (filterStatus && filterStatus !== "all") {
                        const st = {
                            pending: "Menunggu",
                            approved: "Disetujui",
                            rejected: "Ditolak",
                        };
                        chips.push({
                            key: "status",
                            label: `Status: ${st[filterStatus] || filterStatus}`,
                            onRemove: () => {
                                setFilterStatus("all");
                                setPage(1);
                            },
                        });
                    }
                    if (filterType && filterType !== "all") {
                        chips.push({
                            key: "type",
                            label: `Tipe: ${filterType === "izin_sakit" ? "Sakit" : "Izin Keperluan"}`,
                            onRemove: () => {
                                setFilterType("all");
                                setPage(1);
                            },
                        });
                    }
                    if (searchQuery.trim()) {
                        chips.push({
                            key: "search",
                            label: `Cari: "${searchQuery.trim()}"`,
                            onRemove: () => {
                                setSearchQuery("");
                                setPage(1);
                            },
                        });
                    }
                    if (filterDateFrom || filterDateTo) {
                        chips.push({
                            key: "date",
                            label: `Tanggal: ${formatShortDateRange(filterDateFrom, filterDateTo)}`,
                            onRemove: () => {
                                setFilterDateFrom("");
                                setFilterDateTo("");
                                setPage(1);
                            },
                        });
                    }
                    return chips;
                })()}
                onReset={() => {
                    setFilterStatus("all");
                    setFilterType("all");
                    setFilterDateFrom("");
                    setFilterDateTo("");
                    setSearchQuery("");
                    setPage(1);
                    if (searchParams.toString()) {
                        setSearchParams({}, { replace: true });
                    }
                }}
            >
                <div className="row g-2 align-items-end">
                    <div className="col-12 col-md-3">
                        <label
                            htmlFor="user-leave-search"
                            className="form-label small fw-semibold mb-1"
                        >
                            Cari Alasan / Catatan
                        </label>
                        <input
                            id="user-leave-search"
                            type="text"
                            className="form-control form-control-sm"
                            placeholder="Ketik kata kunci..."
                            value={searchQuery}
                            onChange={(e) => {
                                setSearchQuery(e.target.value);
                                setPage(1);
                            }}
                        />
                    </div>
                    <div className="col-6 col-md-2">
                        <label
                            htmlFor="user-leave-type"
                            className="form-label small fw-semibold mb-1"
                        >
                            Tipe Izin
                        </label>
                        <select
                            id="user-leave-type"
                            className="form-select form-select-sm"
                            value={filterType}
                            onChange={(e) => {
                                setFilterType(e.target.value);
                                setPage(1);
                            }}
                        >
                            <option value="all">Semua Tipe</option>
                            <option value="izin_sakit">Sakit</option>
                            <option value="izin_keperluan">Izin Keperluan</option>
                        </select>
                    </div>
                    <div className="col-6 col-md-2">
                        <label
                            htmlFor="user-leave-status"
                            className="form-label small fw-semibold mb-1"
                        >
                            Status
                        </label>
                        <select
                            id="user-leave-status"
                            className="form-select form-select-sm"
                            value={filterStatus}
                            onChange={(e) => {
                                setFilterStatus(e.target.value);
                                setPage(1);
                            }}
                        >
                            <option value="all">Semua Status</option>
                            <option value="pending">Menunggu</option>
                            <option value="approved">Disetujui</option>
                            <option value="rejected">Ditolak</option>
                        </select>
                    </div>
                    <div className="col-6 col-md-2">
                        <label
                            htmlFor="user-leave-from"
                            className="form-label small fw-semibold mb-1"
                        >
                            Dari Tanggal
                        </label>
                        <input
                            id="user-leave-from"
                            type="date"
                            className="form-control form-control-sm"
                            value={filterDateFrom}
                            onChange={(e) => {
                                const { from, to } = normalizeDateBounds(
                                    "from",
                                    e.target.value,
                                    filterDateFrom,
                                    filterDateTo,
                                );
                                setFilterDateFrom(from);
                                setFilterDateTo(to);
                                setPage(1);
                            }}
                        />
                    </div>
                    <div className="col-6 col-md-3">
                        <label
                            htmlFor="user-leave-to"
                            className="form-label small fw-semibold mb-1"
                        >
                            Sampai Tanggal
                        </label>
                        <input
                            id="user-leave-to"
                            type="date"
                            className="form-control form-control-sm"
                            value={filterDateTo}
                            min={filterDateFrom || undefined}
                            onChange={(e) => {
                                const { from, to } = normalizeDateBounds(
                                    "to",
                                    e.target.value,
                                    filterDateFrom,
                                    filterDateTo,
                                );
                                setFilterDateFrom(from);
                                setFilterDateTo(to);
                                setPage(1);
                            }}
                        />
                    </div>
                </div>
            </FilterBar>

            {/* Leave List */}
            <div className="card border-0 shadow-sm">
                <div className="card-header border-bottom py-3 px-3 px-md-4 d-flex justify-content-between align-items-center">
                    <h5 className="mb-0 fs-6 fw-bold">
                        <i className="bi bi-list-ul me-2 text-primary" aria-hidden="true"></i>
                        Riwayat Pengajuan Izin
                    </h5>
                    {pagination && (
                        <span className="badge bg-secondary">
                            {pagination.total_records} pengajuan
                        </span>
                    )}
                </div>
                <div className="card-body p-0">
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
                            <div className="mt-2 text-muted small">
                                Memuat riwayat izin...
                            </div>
                        </div>
                    ) : filteredLeaves.length === 0 ? (
                        <EmptyStateIllustration
                            variant="search"
                            title={
                                searchQuery ||
                                    (filterStatus && filterStatus !== "all") ||
                                    (filterType && filterType !== "all") ||
                                    filterDateFrom ||
                                    filterDateTo
                                    ? "Tidak ada data yang sesuai dengan filter."
                                    : "Belum ada pengajuan izin."
                            }
                            action={
                                !searchQuery &&
                                    (!filterStatus || filterStatus === "all") &&
                                    (!filterType || filterType === "all") &&
                                    !filterDateFrom &&
                                    !filterDateTo ? (
                                    <button
                                        type="button"
                                        className="btn btn-primary btn-sm"
                                        onClick={() => setShowModal(true)}
                                    >
                                        <i className="bi bi-plus-circle me-2" aria-hidden="true"></i>
                                        Ajukan Izin Sekarang
                                    </button>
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
                                            <th className="text-center" style={{ width: "54px" }}>No</th>
                                            <th style={{ minWidth: "200px" }}>Periode Tanggal</th>
                                            <th style={{ width: "105px" }}>Durasi</th>
                                            <th style={{ width: "130px" }}>Jenis</th>
                                            <th className="col-desc-fixed">Alasan</th>
                                            <th style={{ width: "120px" }}>Status</th>
                                            <th style={{ width: "125px" }} className="text-center">Aksi</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filteredLeaves.map((leave, index) => {
                                            const rowNum = getRowNumber(
                                                page,
                                                pagination?.limit || 20,
                                                index,
                                            );
                                            const days = calculateDays(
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
                                                    <td className="text-center">
                                                        <span className="history-row-num">
                                                            {rowNum}
                                                        </span>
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
                                                                Diajukan: {formatDateDMY(leave.created_at)}
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td className="text-nowrap">
                                                        <span className="history-duration-chip">
                                                            {days} hari
                                                        </span>
                                                    </td>
                                                    <td className="text-nowrap">
                                                        <span className={`badge bg-${getTypeBadge(leave.type)}`}>
                                                            <i className={`bi ${getTypeIcon(leave.type)} me-1`} aria-hidden="true"></i>
                                                            {getTypeLabel(leave.type)}
                                                        </span>
                                                    </td>
                                                    <td className="col-desc-fixed">
                                                        <div className="text-clamp-2 small" title={leave.reason}>
                                                            {leave.reason}
                                                        </div>
                                                        {leave.status === "rejected" && (
                                                            <div
                                                                className="mt-1 small text-danger d-flex align-items-start gap-1"
                                                                title={
                                                                    leave.rejection_reason ||
                                                                    leave.review_notes ||
                                                                    "Tidak ada alasan penolakan"
                                                                }
                                                            >
                                                                <i
                                                                    className="bi bi-exclamation-circle-fill flex-shrink-0 mt-1"
                                                                    aria-hidden="true"
                                                                />
                                                                <span className="text-clamp-2">
                                                                    <strong>Ditolak:</strong>{" "}
                                                                    {leave.rejection_reason ||
                                                                        leave.review_notes ||
                                                                        "Tidak ada alasan penolakan yang dicantumkan."}
                                                                </span>
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td className="text-nowrap">
                                                        <span className={`badge bg-${getStatusBadge(leave.status)}`}>
                                                            {leave.status === "pending" && (
                                                                <>
                                                                    <i className="bi bi-clock-fill me-1" aria-hidden="true"></i>
                                                                    Menunggu
                                                                </>
                                                            )}
                                                            {leave.status === "approved" && (
                                                                <>
                                                                    <i className="bi bi-check-circle-fill me-1" aria-hidden="true"></i>
                                                                    Disetujui
                                                                </>
                                                            )}
                                                            {leave.status === "rejected" && (
                                                                <>
                                                                    <i className="bi bi-x-circle-fill me-1" aria-hidden="true"></i>
                                                                    Ditolak
                                                                </>
                                                            )}
                                                        </span>
                                                    </td>
                                                    <td
                                                        className="text-center text-nowrap"
                                                        onClick={(e) => e.stopPropagation()}
                                                    >
                                                        <button
                                                            type="button"
                                                            className="btn btn-sm btn-outline-primary me-1"
                                                            onClick={() => {
                                                                setSelectedLeave(leave);
                                                                setShowDetailModal(true);
                                                            }}
                                                            title="Lihat Detail"
                                                            aria-label="Lihat Detail"
                                                        >
                                                            <i className="bi bi-eye" aria-hidden="true"></i>
                                                        </button>
                                                        {leave.status === "pending" && (
                                                            <button
                                                                type="button"
                                                                className="btn btn-sm btn-outline-danger"
                                                                onClick={() => confirmDelete(leave)}
                                                                title="Hapus Pengajuan"
                                                                aria-label="Hapus Pengajuan"
                                                            >
                                                                <i className="bi bi-trash" aria-hidden="true"></i>
                                                            </button>
                                                        )}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>

                            {/* Mobile Card List */}
                            <div className="d-md-none attendance-mobile-list p-2">
                                {filteredLeaves.map((leave, index) => {
                                    const rowNum = getRowNumber(
                                        page,
                                        pagination?.limit || 20,
                                        index,
                                    );
                                    const days = calculateDays(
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
                                                <div className="d-flex align-items-start gap-2 min-w-0">
                                                    <span className="history-row-num mt-1">
                                                        #{rowNum}
                                                    </span>
                                                    <div className="min-w-0">
                                                        <div className="history-date-dmy small">
                                                            {formatDateRangeDMY(
                                                                leave.start_date,
                                                                leave.end_date,
                                                            )}
                                                        </div>
                                                        <div className="d-flex align-items-center gap-1 mt-1 flex-wrap">
                                                            <span className={`badge history-micro-badge bg-${getTypeBadge(leave.type)}`}>
                                                                {getTypeLabel(leave.type)}
                                                            </span>
                                                            <span className="history-duration-chip" style={{ fontSize: "0.7rem", padding: "0.1rem 0.45rem" }}>
                                                                {days} hari
                                                            </span>
                                                        </div>
                                                    </div>
                                                </div>
                                                <span className={`badge bg-${getStatusBadge(leave.status)} flex-shrink-0`}>
                                                    {leave.status === "pending"
                                                        ? "Menunggu"
                                                        : leave.status === "approved"
                                                            ? "Disetujui"
                                                            : "Ditolak"}
                                                </span>
                                            </div>
                                            <div className="text-muted small text-clamp-2 mb-2">
                                                {leave.reason}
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
                                                        "Tidak ada alasan penolakan yang dicantumkan."}
                                                </div>
                                            )}
                                            {leave.status === "pending" && (
                                                <div
                                                    className="d-flex justify-content-end pt-2 border-top"
                                                    onClick={(e) => e.stopPropagation()}
                                                >
                                                    <button
                                                        type="button"
                                                        className="btn btn-sm btn-outline-danger"
                                                        onClick={() => confirmDelete(leave)}
                                                    >
                                                        <i className="bi bi-trash me-1" aria-hidden="true"></i>
                                                        Batalkan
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
                                    ariaLabel="Navigasi halaman riwayat izin"
                                />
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
                                        <strong>Sisa Kuota ({leaveQuota.month_label || "Bulan Ini"}):</strong>{" "}
                                        <span className="badge bg-warning">
                                            {stats.remaining} / {leaveQuota.quota} hari/bulan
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
                                leaveQuota.month &&
                                String(formData.start_date).startsWith(leaveQuota.month) &&
                                String(formData.end_date).startsWith(leaveQuota.month) &&
                                calculateDays(formData.start_date, formData.end_date) >
                                stats.remaining && (
                                    <span className="text-danger fw-semibold">
                                        <i
                                            className="bi bi-exclamation-triangle-fill me-1"
                                            aria-hidden="true"
                                        />
                                        Melebihi kuota bulan ini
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
                            className={`form-control ${formData.reason.length > 0 &&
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

import { useState, useEffect, useCallback, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import axiosInstance from "../../utils/axiosInstance";
import toast from "react-hot-toast";
import {
    getJakartaDate,
    getJakartaFirstDayOfMonth,
} from "../../utils/dateUtils";
import { formatLeaveTypeLabel } from "../../utils/dailyStatusHelper";
import { parseModuleDeepLink } from "../../utils/calendarDeepLink";
import LogbookDetailModal from "../../components/LogbookDetailModal";
import AppModal from "../../components/common/AppModal";
import ConfirmModal from "../../components/common/ConfirmModal";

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
        day: "numeric",
        month: "short",
        year: "numeric",
    });
};

const formatDateLong = (dateStr) => {
    const d = parseLocalDate(dateStr);
    if (!d) return "-";
    return d.toLocaleDateString("id-ID", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
    });
};

const formatWeekday = (dateStr) => {
    const d = parseLocalDate(dateStr);
    if (!d) return "";
    return d.toLocaleDateString("id-ID", { weekday: "long" });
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

const STATUS_META = {
    approved: {
        badge: "success",
        icon: "bi-check-circle-fill",
        label: "Disetujui",
    },
    pending: {
        badge: "warning",
        icon: "bi-clock-fill",
        label: "Menunggu",
    },
    rejected: {
        badge: "danger",
        icon: "bi-x-circle-fill",
        label: "Ditolak",
    },
    not_filled: {
        badge: "secondary",
        icon: "bi-dash-circle-fill",
        label: "Tidak Mengisi",
    },
};

const Logbook = () => {
    const [initialLoading, setInitialLoading] = useState(true);
    const [historyLoading, setHistoryLoading] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [deleting, setDeleting] = useState(false);

    const [user, setUser] = useState(null);
    const [todayAttendance, setTodayAttendance] = useState(null);
    const [todayLogbook, setTodayLogbook] = useState(null);
    const [dayContext, setDayContext] = useState(null);
    const [logbooks, setLogbooks] = useState([]);
    const [pagination, setPagination] = useState(null);
    const [page, setPage] = useState(1);

    const [stats, setStats] = useState({
        total: 0,
        approved: 0,
        pending: 0,
        rejected: 0,
        not_filled: 0,
        total_rejected_all: 0,
    });

    // Filters (supports ?date=, ?date_from=, ?date_to=, ?status=, ?open=, ?action=create)
    const [searchParams, setSearchParams] = useSearchParams();
    const initialDeepLink = parseModuleDeepLink(searchParams, [
        "pending",
        "approved",
        "rejected",
        "not_filled",
    ]);
    const openedLogbookRef = useRef(null);
    const handledActionRef = useRef(false);
    const [activePreset, setActivePreset] = useState(
        initialDeepLink.hasDateFilter ? "custom" : "all",
    );
    const [filterStatus, setFilterStatus] = useState(
        initialDeepLink.status || "all",
    );
    const [dateFrom, setDateFrom] = useState(initialDeepLink.dateFrom);
    const [dateTo, setDateTo] = useState(initialDeepLink.dateTo);

    useEffect(() => {
        const dl = parseModuleDeepLink(searchParams, [
            "pending",
            "approved",
            "rejected",
            "not_filled",
            "all",
        ]);
        if (dl.status) {
            setFilterStatus(dl.status);
            setPage(1);
        }
        if (dl.hasDateFilter) {
            setDateFrom(dl.dateFrom);
            setDateTo(dl.dateTo);
            setActivePreset("custom");
            setPage(1);
        }
    }, [searchParams]);
    const [searchQuery, setSearchQuery] = useState("");
    const [debouncedSearch, setDebouncedSearch] = useState("");
    const [showMobileFilters, setShowMobileFilters] = useState(false);

    // Modals
    const [showFormModal, setShowFormModal] = useState(false);
    const [editingLogbook, setEditingLogbook] = useState(null);
    const [formData, setFormData] = useState({
        date: getJakartaDate(),
        activity: "",
        description: "",
        location: "",
    });
    const [showDetailModal, setShowDetailModal] = useState(false);
    const [selectedLogbook, setSelectedLogbook] = useState(null);
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [logbookToDelete, setLogbookToDelete] = useState(null);

    // Debounce search input
    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedSearch(searchQuery.trim());
        }, 300);
        return () => clearTimeout(timer);
    }, [searchQuery]);

    const fetchTodayContext = useCallback(async () => {
        try {
            const [profileRes, attRes, todayLogRes] = await Promise.allSettled([
                axiosInstance.get("/user/profile"),
                axiosInstance.get("/user/attendance/today"),
                axiosInstance.get("/user/logbook/today"),
            ]);

            if (profileRes.status === "fulfilled") {
                setUser(profileRes.value.data.data || null);
            }
            if (attRes.status === "fulfilled") {
                setTodayAttendance(attRes.value.data.data || null);
            } else {
                setTodayAttendance(null);
            }
            if (todayLogRes.status === "fulfilled") {
                const rawToday = todayLogRes.value.data.data;
                setTodayLogbook(
                    rawToday && rawToday.status !== "not_filled"
                        ? rawToday
                        : null,
                );
                setDayContext(todayLogRes.value.data.dayContext || null);
            } else {
                setTodayLogbook(null);
                setDayContext(null);
            }
        } catch (error) {
            console.error("Error fetching user context:", error);
        } finally {
            setInitialLoading(false);
        }
    }, []);

    const fetchLogbookHistory = useCallback(async () => {
        try {
            setHistoryLoading(true);
            const params = { page, limit: 15 };
            if (filterStatus && filterStatus !== "all") {
                params.status = filterStatus;
            }
            if (dateFrom) params.date_from = dateFrom;
            if (dateTo) params.date_to = dateTo;
            if (debouncedSearch) params.search = debouncedSearch;

            const response = await axiosInstance.get("/user/logbook", {
                params,
            });
            const data = Array.isArray(response.data.data)
                ? response.data.data
                : [];
            setLogbooks(data);
            setPagination(response.data.pagination || null);
            if (response.data.stats) {
                setStats({
                    total: response.data.stats.total ?? 0,
                    approved: response.data.stats.approved ?? 0,
                    pending: response.data.stats.pending ?? 0,
                    rejected: response.data.stats.rejected ?? 0,
                    not_filled: response.data.stats.not_filled ?? 0,
                    total_rejected_all:
                        response.data.stats.total_rejected_all ??
                        response.data.stats.rejected ??
                        0,
                });
            }
            return data;
        } catch (error) {
            console.error("Error fetching logbooks:", error);
            toast.error("Gagal memuat riwayat logbook");
            return [];
        } finally {
            setHistoryLoading(false);
        }
    }, [page, filterStatus, dateFrom, dateTo, debouncedSearch]);

    useEffect(() => {
        fetchTodayContext();
    }, [fetchTodayContext]);

    useEffect(() => {
        fetchLogbookHistory();
    }, [fetchLogbookHistory]);

    const applyPreset = (preset) => {
        const todayStr = getJakartaDate();
        const now = parseLocalDate(todayStr) || new Date();
        setActivePreset(preset);

        if (preset === "all") {
            setDateFrom("");
            setDateTo("");
        } else if (preset === "7d") {
            const start = new Date(now);
            start.setDate(start.getDate() - 6);
            setDateFrom(getJakartaDate(start));
            setDateTo(todayStr);
        } else if (preset === "thisMonth") {
            setDateFrom(getJakartaFirstDayOfMonth());
            setDateTo(todayStr);
        } else if (preset === "lastMonth") {
            const firstPrev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
            const lastPrev = new Date(now.getFullYear(), now.getMonth(), 0);
            setDateFrom(getJakartaDate(firstPrev));
            setDateTo(getJakartaDate(lastPrev));
        }
        setPage(1);
    };

    // Auto-open specific logbook modal when deep-linked (?open=<id>)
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

    // Auto-open create form when deep-linked (?action=create) on today's workday
    useEffect(() => {
        if (initialLoading || handledActionRef.current) return;
        const dl = parseModuleDeepLink(searchParams);
        if (
            dl.action === "create" &&
            !todayLogbook &&
            todayAttendance &&
            todayAttendance.status !== "absent"
        ) {
            handledActionRef.current = true;
            setEditingLogbook(null);
            setFormData({
                date: getJakartaDate(),
                activity: "",
                description: "",
                location: todayAttendance?.check_in_address || "",
            });
            setShowFormModal(true);
        }
    }, [initialLoading, todayLogbook, todayAttendance, searchParams]);

    const handleResetFilters = () => {
        setActivePreset("all");
        setFilterStatus("all");
        setDateFrom("");
        setDateTo("");
        setSearchQuery("");
        setDebouncedSearch("");
        setPage(1);
        if (searchParams.toString()) {
            setSearchParams({}, { replace: true });
        }
    };

    const openEditModal = (logbook) => {
        if (
            !logbook ||
            (logbook.status !== "pending" && logbook.status !== "rejected")
        ) {
            toast.error("Logbook ini tidak dapat diedit");
            return;
        }
        setEditingLogbook(logbook);
        setFormData({
            date: String(logbook.date).slice(0, 10),
            activity: logbook.activity || "",
            description: logbook.description || "",
            location: logbook.location || "",
        });
        setShowFormModal(true);
    };

    const handlePrimaryAction = async () => {
        // If today already has an editable logbook (pending or rejected), open edit directly
        if (
            todayLogbook &&
            (todayLogbook.status === "pending" ||
                todayLogbook.status === "rejected")
        ) {
            openEditModal(todayLogbook);
            return;
        }

        if (todayLogbook && todayLogbook.status === "approved") {
            toast("Logbook hari ini sudah disetujui supervisor.");
            return;
        }

        if (!todayAttendance || !todayAttendance.check_in_time) {
            toast.error(
                "Anda harus check-in terlebih dahulu sebelum mengisi logbook hari ini.",
            );
            return;
        }

        // Re-check /user/logbook/today to avoid stale state
        try {
            const res = await axiosInstance.get("/user/logbook/today");
            const existing = res.data?.data;
            if (existing && existing.status !== "not_filled") {
                setTodayLogbook(existing);
                if (
                    existing.status === "pending" ||
                    existing.status === "rejected"
                ) {
                    openEditModal(existing);
                } else {
                    toast("Logbook hari ini sudah disetujui.");
                }
                return;
            }
        } catch (err) {
            console.error("Failed checking today logbook:", err);
        }

        setEditingLogbook(null);
        setFormData({
            date: getJakartaDate(),
            activity: "",
            description: "",
            location: "",
        });
        setShowFormModal(true);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        const cleanActivity = formData.activity.trim();
        const cleanDesc = formData.description.trim();

        if (cleanActivity.length < 5) {
            toast.error("Judul aktivitas minimal 5 karakter");
            return;
        }
        if (cleanDesc.length < 20) {
            toast.error(
                "Deskripsi minimal 20 karakter agar penjelasan jelas untuk supervisor",
            );
            return;
        }

        try {
            setSubmitting(true);
            const payload = {
                date: formData.date,
                activity: cleanActivity,
                description: cleanDesc,
                location: formData.location.trim() || null,
            };

            if (editingLogbook) {
                const res = await axiosInstance.put(
                    `/user/logbook/${editingLogbook.id}`,
                    payload,
                );
                toast.success(
                    res.data?.message ||
                        (editingLogbook.status === "rejected"
                            ? "Logbook berhasil diperbaiki dan diajukan ulang"
                            : "Logbook berhasil diperbarui"),
                );
            } else {
                await axiosInstance.post("/user/logbook", payload);
                toast.success("Logbook berhasil ditambahkan");
            }

            setShowFormModal(false);
            setEditingLogbook(null);
            setFormData({
                date: getJakartaDate(),
                activity: "",
                description: "",
                location: "",
            });
            await Promise.all([fetchTodayContext(), fetchLogbookHistory()]);
        } catch (error) {
            console.error("Error saving logbook:", error);
            toast.error(
                error.response?.data?.message || "Gagal menyimpan logbook",
            );
        } finally {
            setSubmitting(false);
        }
    };

    const handleDelete = async (id) => {
        try {
            setDeleting(true);
            await axiosInstance.delete(`/user/logbook/${id}`);
            toast.success("Logbook berhasil dihapus");
            setShowDeleteModal(false);
            setLogbookToDelete(null);
            await Promise.all([fetchTodayContext(), fetchLogbookHistory()]);
        } catch (error) {
            console.error("Error deleting logbook:", error);
            toast.error(
                error.response?.data?.message || "Gagal menghapus logbook",
            );
        } finally {
            setDeleting(false);
        }
    };

    const hasActiveFilter =
        filterStatus !== "all" ||
        Boolean(dateFrom) ||
        Boolean(dateTo) ||
        Boolean(searchQuery.trim());

    const totalRejectedAlert = stats.total_rejected_all || 0;
    const isCheckedIn = Boolean(todayAttendance?.check_in_time);
    const isEditingRejected = editingLogbook?.status === "rejected";
    const isTodayOnLeave = Boolean(dayContext?.isOnLeave);
    const isTodayHoliday = Boolean(dayContext?.isHoliday);
    const isTodayWeekend = Boolean(
        dayContext && !dayContext.isWorkday && !dayContext.isHoliday,
    );
    const isExemptToday =
        !isCheckedIn && (isTodayOnLeave || isTodayHoliday || isTodayWeekend);

    const getPrimaryButtonConfig = () => {
        if (todayLogbook?.status === "rejected") {
            return {
                label: "Perbaiki Logbook Hari Ini",
                icon: "bi-arrow-repeat",
                variant: "btn-danger",
                disabled: false,
            };
        }
        if (todayLogbook?.status === "pending") {
            return {
                label: "Edit Logbook Hari Ini",
                icon: "bi-pencil-square",
                variant: "btn-primary",
                disabled: false,
            };
        }
        if (todayLogbook?.status === "approved") {
            return {
                label: "Logbook Hari Ini Disetujui",
                icon: "bi-check-circle-fill",
                variant: "btn-success",
                disabled: true,
            };
        }
        if (isExemptToday) {
            if (isTodayOnLeave) {
                return {
                    label: "Sedang Izin Hari Ini",
                    icon: "bi-calendar-x",
                    variant: "btn-outline-primary",
                    disabled: true,
                };
            }
            if (isTodayHoliday) {
                return {
                    label: "Hari Libur",
                    icon: "bi-calendar-heart",
                    variant: "btn-outline-danger",
                    disabled: true,
                };
            }
            return {
                label: "Akhir Pekan",
                icon: "bi-calendar2-week",
                variant: "btn-outline-secondary",
                disabled: true,
            };
        }
        return {
            label: "Tambah Logbook",
            icon: "bi-plus-circle",
            variant: "btn-primary",
            disabled: !isCheckedIn,
        };
    };

    const primaryBtn = getPrimaryButtonConfig();

    if (initialLoading) {
        return (
            <div
                className="d-flex justify-content-center align-items-center"
                style={{ minHeight: "360px" }}
            >
                <div className="spinner-border text-primary" role="status">
                    <span className="visually-hidden">Memuat...</span>
                </div>
            </div>
        );
    }

    if (user && !user.division_id) {
        return (
            <div className="user-logbook p-3 p-md-4">
                <div className="mb-4">
                    <h2 className="mb-1">
                        <i
                            className="bi bi-journal-text me-2 text-primary"
                            aria-hidden="true"
                        />
                        Logbook Harian
                    </h2>
                </div>
                <div className="card border-0 shadow-sm text-center p-4 p-md-5">
                    <div className="card-body">
                        <div className="mb-3">
                            <i
                                className="bi bi-journal-x text-muted"
                                style={{ fontSize: "3.5rem" }}
                                aria-hidden="true"
                            />
                        </div>
                        <h4 className="fw-bold mb-2">Belum Memiliki Divisi</h4>
                        <p className="text-muted mb-0">
                            Anda belum ditempatkan di divisi mana pun. Pengisian
                            logbook hanya dapat dilakukan setelah Anda
                            dimasukkan ke dalam sebuah divisi oleh Admin.
                        </p>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="user-logbook p-3 p-md-4">
            {/* Header */}
            <div className="d-flex flex-column flex-sm-row justify-content-between align-items-sm-center gap-3 mb-4">
                <div>
                    <h2 className="mb-1 fs-4 fs-md-2 fw-bold">
                        <i
                            className="bi bi-journal-text me-2 text-primary"
                            aria-hidden="true"
                        />
                        Logbook Harian
                    </h2>
                    <p className="text-muted mb-0 small">
                        Catat aktivitas harian, pantau hasil review supervisor,
                        dan perbaiki jika ada catatan revisi.
                    </p>
                </div>
                <button
                    type="button"
                    className={`btn ${primaryBtn.variant} shadow-sm d-inline-flex align-items-center justify-content-center gap-2`}
                    onClick={handlePrimaryAction}
                    disabled={primaryBtn.disabled}
                >
                    <i className={`bi ${primaryBtn.icon}`} aria-hidden="true" />
                    <span>{primaryBtn.label}</span>
                </button>
            </div>

            {/* Banner Prioritas: Ada Logbook Ditolak yang Perlu Perbaikan */}
            {totalRejectedAlert > 0 && (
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
                                {totalRejectedAlert} Logbook Ditolak &amp; Perlu
                                Perbaikan
                            </div>
                            <div className="small text-secondary">
                                Tinjau catatan penolakan dari supervisor, lalu
                                klik <strong>Perbaiki</strong> agar logbook
                                diajukan ulang untuk review.
                            </div>
                        </div>
                    </div>
                    <button
                        type="button"
                        className="btn btn-danger btn-sm flex-shrink-0"
                        onClick={() => {
                            setActivePreset("all");
                            setDateFrom("");
                            setDateTo("");
                            setSearchQuery("");
                            setDebouncedSearch("");
                            setFilterStatus("rejected");
                            setPage(1);
                        }}
                    >
                        <i
                            className="bi bi-funnel-fill me-1"
                            aria-hidden="true"
                        />
                        Lihat Yang Ditolak ({totalRejectedAlert})
                    </button>
                </div>
            )}

            {/* Daily Context Banner: Approved Leave / Holiday / Weekend vs Check-in Required */}
            {!todayLogbook && isExemptToday && (
                <div
                    className="rounded-3 p-3 mb-3 d-flex align-items-start gap-3"
                    style={{
                        backgroundColor: isTodayOnLeave
                            ? "var(--primary-soft)"
                            : isTodayHoliday
                              ? "var(--danger-soft)"
                              : "var(--neutral-soft)",
                        border: `1px solid ${
                            isTodayOnLeave
                                ? "var(--primary-soft-border)"
                                : isTodayHoliday
                                  ? "var(--danger-soft-border)"
                                  : "var(--neutral-soft-border)"
                        }`,
                    }}
                    role="status"
                >
                    <i
                        className={`bi ${
                            isTodayOnLeave
                                ? "bi-calendar-check-fill"
                                : isTodayHoliday
                                  ? "bi-calendar-heart-fill"
                                  : "bi-calendar2-week-fill"
                        } fs-5 flex-shrink-0 mt-1`}
                        style={{
                            color: isTodayOnLeave
                                ? "var(--primary-soft-text)"
                                : isTodayHoliday
                                  ? "var(--danger-soft-text)"
                                  : "var(--neutral-soft-text)",
                        }}
                        aria-hidden="true"
                    />
                    <div className="small">
                        <div
                            className="fw-bold mb-1"
                            style={{
                                color: isTodayOnLeave
                                    ? "var(--primary-soft-text)"
                                    : isTodayHoliday
                                      ? "var(--danger-soft-text)"
                                      : "var(--neutral-soft-text)",
                            }}
                        >
                            {isTodayOnLeave
                                ? `Sedang Izin (${formatLeaveTypeLabel(
                                      dayContext?.leave?.type,
                                  )}) — Tidak Wajib Mengisi Logbook`
                                : isTodayHoliday
                                  ? `Hari Libur: ${
                                        dayContext?.holiday?.name || "Hari Libur"
                                    }`
                                  : "Akhir Pekan — Tidak Wajib Mengisi Logbook"}
                        </div>
                        <div className="text-secondary">
                            {isTodayOnLeave
                                ? `Izin Anda disetujui (${formatDateShort(
                                      dayContext?.leave?.start_date,
                                  )} – ${formatDateShort(
                                      dayContext?.leave?.end_date,
                                  )}). Pengisian logbook tidak diperlukan selama masa izin.`
                                : isTodayHoliday
                                  ? "Tidak ada kewajiban pengisian logbook pada hari libur."
                                  : "Tidak ada kewajiban pengisian logbook di akhir pekan."}{" "}
                            Anda tetap dapat meninjau riwayat atau memperbaiki
                            logbook sebelumnya yang ditolak.
                        </div>
                    </div>
                </div>
            )}

            {/* Check-in warning banner (ONLY on normal working days when not on leave) */}
            {!isCheckedIn && !todayLogbook && !isExemptToday && (
                <div
                    className="rounded-3 p-3 mb-3 d-flex align-items-start gap-3"
                    style={{
                        backgroundColor: "var(--warning-soft)",
                        border: "1px solid var(--warning-soft-border)",
                    }}
                    role="status"
                >
                    <i
                        className="bi bi-exclamation-triangle-fill fs-5 flex-shrink-0 mt-1"
                        style={{ color: "var(--warning-soft-text)" }}
                        aria-hidden="true"
                    />
                    <div className="small">
                        <div
                            className="fw-bold mb-1"
                            style={{ color: "var(--warning-soft-text)" }}
                        >
                            Check-in Diperlukan untuk Logbook Hari Ini
                        </div>
                        <div className="text-secondary">
                            Silakan lakukan check-in di menu{" "}
                            <strong>Presensi</strong> terlebih dahulu sebelum
                            mengisi logbook hari ini. Anda tetap dapat
                            memperbaiki logbook sebelumnya yang ditolak.
                        </div>
                    </div>
                </div>
            )}

            {/* Today's logbook status card */}
            {todayLogbook && (
                <div
                    className="rounded-3 p-3 mb-4"
                    style={{
                        backgroundColor:
                            todayLogbook.status === "approved"
                                ? "var(--success-soft)"
                                : todayLogbook.status === "rejected"
                                  ? "var(--danger-soft)"
                                  : "var(--primary-soft)",
                        border: `1px solid ${
                            todayLogbook.status === "approved"
                                ? "var(--success-soft-border)"
                                : todayLogbook.status === "rejected"
                                  ? "var(--danger-soft-border)"
                                  : "var(--primary-soft-border)"
                        }`,
                    }}
                >
                    <div className="d-flex flex-column flex-md-row justify-content-between align-items-md-start gap-3">
                        <div className="d-flex align-items-start gap-3 flex-grow-1 min-w-0">
                            <i
                                className={`bi ${
                                    todayLogbook.status === "approved"
                                        ? "bi-check-circle-fill"
                                        : todayLogbook.status === "rejected"
                                          ? "bi-x-circle-fill"
                                          : "bi-clock-fill"
                                } fs-4 flex-shrink-0 mt-1`}
                                style={{
                                    color:
                                        todayLogbook.status === "approved"
                                            ? "var(--success-soft-text)"
                                            : todayLogbook.status === "rejected"
                                              ? "var(--danger-soft-text)"
                                              : "var(--primary-soft-text)",
                                }}
                                aria-hidden="true"
                            />
                            <div className="min-w-0 flex-grow-1">
                                <div
                                    className="fw-bold mb-1"
                                    style={{
                                        color:
                                            todayLogbook.status === "approved"
                                                ? "var(--success-soft-text)"
                                                : todayLogbook.status ===
                                                    "rejected"
                                                  ? "var(--danger-soft-text)"
                                                  : "var(--primary-soft-text)",
                                    }}
                                >
                                    {todayLogbook.status === "approved"
                                        ? "Logbook Hari Ini Disetujui"
                                        : todayLogbook.status === "rejected"
                                          ? "Logbook Hari Ini Ditolak — Perlu Revisi"
                                          : "Logbook Hari Ini Menunggu Review"}
                                </div>
                                <div className="small fw-semibold mb-1">
                                    {todayLogbook.activity}
                                </div>
                                {todayLogbook.status === "rejected" &&
                                    todayLogbook.review_notes && (
                                        <div
                                            className="mt-2 p-2 rounded-2 small"
                                            style={{
                                                backgroundColor:
                                                    "var(--bg-surface)",
                                                border: "1px solid var(--danger-soft-border)",
                                            }}
                                        >
                                            <span className="fw-semibold text-danger">
                                                Catatan{" "}
                                                {formatReviewerLabel(
                                                    todayLogbook.reviewer,
                                                ) || "Supervisor"}
                                                :{" "}
                                            </span>
                                            <span>
                                                {todayLogbook.review_notes}
                                            </span>
                                        </div>
                                    )}
                                {todayLogbook.status === "approved" &&
                                    (todayLogbook.review_notes ||
                                        todayLogbook.reviewer?.name) && (
                                        <div className="small text-secondary mt-1">
                                            {todayLogbook.reviewer?.name && (
                                                <span>
                                                    Disetujui oleh{" "}
                                                    <strong>
                                                        {formatReviewerLabel(
                                                            todayLogbook.reviewer,
                                                        )}
                                                    </strong>
                                                    {todayLogbook.review_notes
                                                        ? " — "
                                                        : ""}
                                                </span>
                                            )}
                                            {todayLogbook.review_notes}
                                        </div>
                                    )}
                                {todayLogbook.status === "pending" && (
                                    <div className="small text-secondary">
                                        Anda masih dapat mengubah logbook ini
                                        sebelum ditinjau supervisor.
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className="d-flex flex-wrap gap-2 flex-shrink-0">
                            <button
                                type="button"
                                className="btn btn-sm btn-outline-secondary"
                                onClick={() => {
                                    setSelectedLogbook(todayLogbook);
                                    setShowDetailModal(true);
                                }}
                            >
                                <i
                                    className="bi bi-eye me-1"
                                    aria-hidden="true"
                                />
                                Detail
                            </button>
                            {(todayLogbook.status === "pending" ||
                                todayLogbook.status === "rejected") && (
                                <button
                                    type="button"
                                    className={`btn btn-sm ${
                                        todayLogbook.status === "rejected"
                                            ? "btn-danger"
                                            : "btn-primary"
                                    }`}
                                    onClick={() => openEditModal(todayLogbook)}
                                >
                                    <i
                                        className={`bi ${
                                            todayLogbook.status === "rejected"
                                                ? "bi-arrow-repeat"
                                                : "bi-pencil-square"
                                        } me-1`}
                                        aria-hidden="true"
                                    />
                                    {todayLogbook.status === "rejected"
                                        ? "Perbaiki & Ajukan Ulang"
                                        : "Edit"}
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Stats Cards — 5 Interactive Filter Tiles */}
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
                        id: "approved",
                        label: "Disetujui",
                        value: stats.approved,
                        chip: "chip-success",
                        bar: "stat-highlight-green",
                        icon: "bi-check-circle-fill",
                    },
                    {
                        id: "pending",
                        label: "Menunggu",
                        value: stats.pending,
                        chip: "chip-warning",
                        bar: "stat-highlight-orange",
                        icon: "bi-clock-fill",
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
                                filterStatus === card.id ? "is-active" : ""
                            }`}
                            onClick={() => {
                                setFilterStatus(card.id);
                                setPage(1);
                            }}
                        >
                            <div className="d-flex align-items-center justify-content-between gap-2">
                                <div className="min-w-0">
                                    <div className="text-muted small text-truncate">
                                        {card.label}
                                    </div>
                                    <div className="fw-bold fs-4">
                                        {card.value}
                                    </div>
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

            {/* Filter & Search Bar */}
            <div className="card border-0 shadow-sm mb-4">
                <div className="card-body p-3">
                    <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
                        <div className="history-preset-group" role="group" aria-label="Filter periode cepat">
                            {[
                                { id: "all", label: "Semua" },
                                { id: "7d", label: "7 Hari" },
                                { id: "thisMonth", label: "Bulan Ini" },
                                { id: "lastMonth", label: "Bulan Lalu" },
                            ].map((p) => (
                                <button
                                    key={p.id}
                                    type="button"
                                    className={`history-preset-btn ${
                                        activePreset === p.id ? "active" : ""
                                    }`}
                                    onClick={() => applyPreset(p.id)}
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

                    <div
                        className={`row g-2 align-items-end ${
                            showMobileFilters ? "" : "d-none d-md-flex"
                        }`}
                    >
                        <div className="col-12 col-md-4">
                            <label
                                htmlFor="user-logbook-search"
                                className="form-label small fw-semibold mb-1"
                            >
                                Cari Aktivitas / Catatan
                            </label>
                            <input
                                id="user-logbook-search"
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
                        <div className="col-6 col-md-3">
                            <label
                                htmlFor="user-logbook-status"
                                className="form-label small fw-semibold mb-1"
                            >
                                Status
                            </label>
                            <select
                                id="user-logbook-status"
                                className="form-select form-select-sm"
                                value={filterStatus}
                                onChange={(e) => {
                                    setFilterStatus(e.target.value);
                                    setPage(1);
                                }}
                            >
                                <option value="all">Semua Status</option>
                                <option value="pending">Menunggu Review</option>
                                <option value="approved">Disetujui</option>
                                <option value="rejected">
                                    Ditolak (Perlu Revisi)
                                </option>
                                <option value="not_filled">
                                    Tidak Mengisi
                                </option>
                            </select>
                        </div>
                        <div className="col-6 col-md-2">
                            <label
                                htmlFor="user-logbook-from"
                                className="form-label small fw-semibold mb-1"
                            >
                                Dari Tanggal
                            </label>
                            <input
                                id="user-logbook-from"
                                type="date"
                                className="form-control form-control-sm"
                                value={dateFrom}
                                onChange={(e) => {
                                    setActivePreset("custom");
                                    setDateFrom(e.target.value);
                                    setPage(1);
                                }}
                            />
                        </div>
                        <div className="col-6 col-md-3">
                            <label
                                htmlFor="user-logbook-to"
                                className="form-label small fw-semibold mb-1"
                            >
                                Sampai Tanggal
                            </label>
                            <input
                                id="user-logbook-to"
                                type="date"
                                className="form-control form-control-sm"
                                value={dateTo}
                                min={dateFrom || undefined}
                                onChange={(e) => {
                                    setActivePreset("custom");
                                    setDateTo(e.target.value);
                                    setPage(1);
                                }}
                            />
                        </div>
                    </div>
                </div>
            </div>

            {/* Logbook History List */}
            <div className="card border-0 shadow-sm">
                <div className="card-header border-bottom py-3 px-3 px-md-4 d-flex justify-content-between align-items-center">
                    <h5 className="mb-0 fs-6 fw-bold">
                        <i
                            className="bi bi-list-ul me-2 text-primary"
                            aria-hidden="true"
                        />
                        Riwayat Logbook
                    </h5>
                    {pagination && (
                        <span className="badge bg-secondary">
                            {pagination.total_records} entri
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
                                    Memuat...
                                </span>
                            </div>
                            <div className="mt-2 text-muted small">
                                Memuat riwayat logbook...
                            </div>
                        </div>
                    ) : logbooks.length === 0 ? (
                        <div className="text-center py-5 px-3">
                            <i
                                className="bi bi-inbox fs-1 text-muted d-block mb-2"
                                aria-hidden="true"
                            />
                            <p className="text-muted mb-2">
                                {hasActiveFilter
                                    ? "Tidak ada logbook yang sesuai dengan filter."
                                    : "Belum ada logbook. Mulai catat aktivitas Anda hari ini!"}
                            </p>
                            {hasActiveFilter && (
                                <button
                                    type="button"
                                    className="btn btn-sm btn-outline-primary"
                                    onClick={handleResetFilters}
                                >
                                    Reset Filter
                                </button>
                            )}
                        </div>
                    ) : (
                        <>
                            {/* Desktop Table */}
                            <div className="table-responsive d-none d-md-block">
                                <table className="table table-hover align-middle mb-0">
                                    <thead className="table-light">
                                        <tr>
                                            <th
                                                className="px-4 py-3"
                                                style={{ minWidth: "165px" }}
                                            >
                                                Tanggal
                                            </th>
                                            <th style={{ minWidth: "260px" }}>
                                                Aktivitas &amp; Deskripsi
                                            </th>
                                            <th
                                                className="text-center"
                                                style={{ minWidth: "130px" }}
                                            >
                                                Status
                                            </th>
                                            <th style={{ minWidth: "230px" }}>
                                                Catatan Review
                                            </th>
                                            <th
                                                className="text-center"
                                                style={{ minWidth: "155px" }}
                                            >
                                                Aksi
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {logbooks.map((logbook) => {
                                            const meta =
                                                STATUS_META[logbook.status] ||
                                                STATUS_META.pending;
                                            const canEdit =
                                                logbook.status === "pending" ||
                                                logbook.status === "rejected";
                                            const isRejected =
                                                logbook.status === "rejected";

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
                                                        <div className="fw-semibold">
                                                            {formatDateShort(
                                                                logbook.date,
                                                            )}
                                                        </div>
                                                        <small className="text-muted">
                                                            {formatWeekday(
                                                                logbook.date,
                                                            )}
                                                        </small>
                                                    </td>
                                                    <td className="py-3">
                                                        <div className="fw-semibold mb-1">
                                                            {logbook.activity}
                                                        </div>
                                                        <div
                                                            className="text-muted small"
                                                            style={{
                                                                maxWidth:
                                                                    "340px",
                                                                display:
                                                                    "-webkit-box",
                                                                WebkitLineClamp: 2,
                                                                WebkitBoxOrient:
                                                                    "vertical",
                                                                overflow:
                                                                    "hidden",
                                                            }}
                                                        >
                                                            {
                                                                logbook.description
                                                            }
                                                        </div>
                                                    </td>
                                                    <td className="text-center py-3">
                                                        <span
                                                            className={`badge bg-${meta.badge} px-2 py-2`}
                                                        >
                                                            <i
                                                                className={`bi ${meta.icon} me-1`}
                                                                aria-hidden="true"
                                                            />
                                                            {meta.label}
                                                        </span>
                                                    </td>
                                                    <td className="py-3">
                                                        {isRejected ? (
                                                            <div
                                                                className="rounded-2 p-2 small"
                                                                style={{
                                                                    backgroundColor:
                                                                        "var(--danger-soft)",
                                                                    border: "1px solid var(--danger-soft-border)",
                                                                    color: "var(--danger-soft-text)",
                                                                    maxWidth:
                                                                        "260px",
                                                                }}
                                                            >
                                                                <div className="fw-semibold text-clamp-2" title={logbook.review_notes || ""}>
                                                                    {logbook.review_notes ||
                                                                        "Perlu perbaikan"}
                                                                </div>
                                                                {logbook
                                                                    .reviewer
                                                                    ?.name && (
                                                                    <div
                                                                        className="text-secondary text-break mt-1"
                                                                        style={{
                                                                            fontSize:
                                                                                "0.72rem",
                                                                        }}
                                                                    >
                                                                        Oleh:{" "}
                                                                        {formatReviewerLabel(
                                                                            logbook.reviewer,
                                                                        )}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        ) : logbook.status ===
                                                          "approved" ? (
                                                            <div
                                                                className="small"
                                                                style={{
                                                                    maxWidth:
                                                                        "260px",
                                                                }}
                                                            >
                                                                <div className="text-clamp-2 text-secondary" title={logbook.review_notes || ""}>
                                                                    {logbook.review_notes || (
                                                                        <span className="fst-italic">
                                                                            Disetujui
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                {logbook
                                                                    .reviewer
                                                                    ?.name && (
                                                                    <small className="text-muted">
                                                                        Oleh:{" "}
                                                                        {formatReviewerLabel(
                                                                            logbook.reviewer,
                                                                        )}
                                                                    </small>
                                                                )}
                                                            </div>
                                                        ) : (
                                                            <span className="text-muted small">
                                                                {logbook.status ===
                                                                "not_filled"
                                                                    ? "Otomatis sistem"
                                                                    : "Menunggu review"}
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td
                                                        className="text-center py-3"
                                                        onClick={(e) =>
                                                            e.stopPropagation()
                                                        }
                                                    >
                                                        <div className="d-inline-flex align-items-center gap-1">
                                                            {isRejected && (
                                                                <button
                                                                    type="button"
                                                                    className="btn btn-sm btn-danger"
                                                                    onClick={() =>
                                                                        openEditModal(
                                                                            logbook,
                                                                        )
                                                                    }
                                                                    title="Perbaiki dan ajukan ulang"
                                                                >
                                                                    <i
                                                                        className="bi bi-arrow-repeat me-1"
                                                                        aria-hidden="true"
                                                                    />
                                                                    Perbaiki
                                                                </button>
                                                            )}
                                                            {logbook.status ===
                                                                "pending" && (
                                                                <button
                                                                    type="button"
                                                                    className="btn btn-sm btn-outline-primary"
                                                                    onClick={() =>
                                                                        openEditModal(
                                                                            logbook,
                                                                        )
                                                                    }
                                                                    title="Edit logbook"
                                                                    aria-label="Edit logbook"
                                                                >
                                                                    <i
                                                                        className="bi bi-pencil"
                                                                        aria-hidden="true"
                                                                    />
                                                                </button>
                                                            )}
                                                            <button
                                                                type="button"
                                                                className="btn btn-sm btn-outline-secondary"
                                                                onClick={() => {
                                                                    setSelectedLogbook(
                                                                        logbook,
                                                                    );
                                                                    setShowDetailModal(
                                                                        true,
                                                                    );
                                                                }}
                                                                title="Lihat detail"
                                                                aria-label="Lihat detail"
                                                            >
                                                                <i
                                                                    className="bi bi-eye"
                                                                    aria-hidden="true"
                                                                />
                                                            </button>
                                                            {canEdit && (
                                                                <button
                                                                    type="button"
                                                                    className="btn btn-sm btn-outline-danger"
                                                                    onClick={() => {
                                                                        setLogbookToDelete(
                                                                            logbook,
                                                                        );
                                                                        setShowDeleteModal(
                                                                            true,
                                                                        );
                                                                    }}
                                                                    title="Hapus logbook"
                                                                    aria-label="Hapus logbook"
                                                                >
                                                                    <i
                                                                        className="bi bi-trash"
                                                                        aria-hidden="true"
                                                                    />
                                                                </button>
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
                                    const meta =
                                        STATUS_META[logbook.status] ||
                                        STATUS_META.pending;
                                    const canEdit =
                                        logbook.status === "pending" ||
                                        logbook.status === "rejected";
                                    const isRejected =
                                        logbook.status === "rejected";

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
                                                <div>
                                                    <div className="fw-bold small">
                                                        {formatDateShort(
                                                            logbook.date,
                                                        )}
                                                    </div>
                                                    <div
                                                        className="text-muted"
                                                        style={{
                                                            fontSize: "0.75rem",
                                                        }}
                                                    >
                                                        {formatWeekday(
                                                            logbook.date,
                                                        )}
                                                    </div>
                                                </div>
                                                <span
                                                    className={`badge bg-${meta.badge}`}
                                                >
                                                    <i
                                                        className={`bi ${meta.icon} me-1`}
                                                        aria-hidden="true"
                                                    />
                                                    {meta.label}
                                                </span>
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

                                            {isRejected &&
                                                (logbook.review_notes ||
                                                    logbook.reviewer?.name) && (
                                                    <div
                                                        className="rounded-2 p-2 mb-2 small"
                                                        style={{
                                                            backgroundColor:
                                                                "var(--danger-soft)",
                                                            border: "1px solid var(--danger-soft-border)",
                                                            color: "var(--danger-soft-text)",
                                                        }}
                                                    >
                                                        <div>
                                                            <strong>
                                                                Alasan Ditolak:{" "}
                                                            </strong>
                                                            {logbook.review_notes ||
                                                                "Perlu perbaikan"}
                                                        </div>
                                                        {logbook.reviewer
                                                            ?.name && (
                                                            <div
                                                                className="text-secondary mt-1"
                                                                style={{
                                                                    fontSize:
                                                                        "0.74rem",
                                                                }}
                                                            >
                                                                Oleh:{" "}
                                                                {formatReviewerLabel(
                                                                    logbook.reviewer,
                                                                )}
                                                            </div>
                                                        )}
                                                    </div>
                                                )}

                                            {logbook.status === "approved" &&
                                                logbook.reviewer?.name && (
                                                    <div
                                                        className="text-muted mb-2"
                                                        style={{
                                                            fontSize: "0.75rem",
                                                        }}
                                                    >
                                                        <i
                                                            className="bi bi-person-check me-1"
                                                            aria-hidden="true"
                                                        />
                                                        Disetujui oleh{" "}
                                                        {formatReviewerLabel(
                                                            logbook.reviewer,
                                                        )}
                                                    </div>
                                                )}

                                            {canEdit && (
                                                <div
                                                    className="d-flex gap-2 pt-2 border-top"
                                                    onClick={(e) =>
                                                        e.stopPropagation()
                                                    }
                                                >
                                                    <button
                                                        type="button"
                                                        className={`btn btn-sm flex-grow-1 ${
                                                            isRejected
                                                                ? "btn-danger"
                                                                : "btn-outline-primary"
                                                        }`}
                                                        onClick={() =>
                                                            openEditModal(
                                                                logbook,
                                                            )
                                                        }
                                                    >
                                                        <i
                                                            className={`bi ${
                                                                isRejected
                                                                    ? "bi-arrow-repeat"
                                                                    : "bi-pencil"
                                                            } me-1`}
                                                            aria-hidden="true"
                                                        />
                                                        {isRejected
                                                            ? "Perbaiki & Ajukan Ulang"
                                                            : "Edit"}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="btn btn-sm btn-outline-danger"
                                                        onClick={() => {
                                                            setLogbookToDelete(
                                                                logbook,
                                                            );
                                                            setShowDeleteModal(
                                                                true,
                                                            );
                                                        }}
                                                        aria-label="Hapus logbook"
                                                    >
                                                        <i
                                                            className="bi bi-trash"
                                                            aria-hidden="true"
                                                        />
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
                                    <nav aria-label="Paginasi logbook">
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
                                                        pagination.total_pages,
                                                        5,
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

            {/* Add / Edit / Resubmit Modal */}
            <AppModal
                show={showFormModal}
                onClose={() => {
                    if (submitting) return;
                    setShowFormModal(false);
                    setEditingLogbook(null);
                }}
                title={
                    isEditingRejected
                        ? "Perbaiki Logbook Ditolak"
                        : editingLogbook
                          ? "Edit Logbook"
                          : "Tambah Logbook Baru"
                }
                subtitle={
                    isEditingRejected
                        ? "Perbaiki sesuai catatan supervisor, lalu ajukan ulang untuk review"
                        : editingLogbook
                          ? "Perbarui informasi aktivitas Anda"
                          : "Catat aktivitas harian Anda dengan lengkap"
                }
                icon={
                    isEditingRejected
                        ? "bi-arrow-repeat"
                        : editingLogbook
                          ? "bi-pencil-square"
                          : "bi-plus-circle"
                }
                tone={
                    isEditingRejected
                        ? "danger"
                        : editingLogbook
                          ? "warning"
                          : "primary"
                }
                size="lg"
                staticBackdrop
                footer={
                    <>
                        <button
                            type="button"
                            className="btn btn-outline-secondary btn-compact-mobile"
                            disabled={submitting}
                            onClick={() => {
                                setShowFormModal(false);
                                setEditingLogbook(null);
                            }}
                        >
                            Batal
                        </button>
                        <button
                            type="submit"
                            form="user-logbook-form"
                            className={`btn btn-compact-mobile ${
                                isEditingRejected
                                    ? "btn-danger"
                                    : editingLogbook
                                      ? "btn-warning"
                                      : "btn-primary"
                            }`}
                            disabled={
                                submitting ||
                                formData.activity.trim().length < 5 ||
                                formData.description.trim().length < 20
                            }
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
                                        className={`bi ${
                                            isEditingRejected
                                                ? "bi-send-check"
                                                : editingLogbook
                                                  ? "bi-check-lg"
                                                  : "bi-save"
                                        }`}
                                        aria-hidden="true"
                                    />
                                    {isEditingRejected
                                        ? "Ajukan Ulang"
                                        : editingLogbook
                                          ? "Simpan Perubahan"
                                          : "Simpan Logbook"}
                                </>
                            )}
                        </button>
                    </>
                }
            >
                <form id="user-logbook-form" onSubmit={handleSubmit}>
                    {/* Reference banner saat memperbaiki logbook yang ditolak */}
                    {isEditingRejected && (
                        <div
                            className="rounded-3 p-3 mb-3 small"
                            style={{
                                backgroundColor: "var(--danger-soft)",
                                border: "1px solid var(--danger-soft-border)",
                                color: "var(--danger-soft-text)",
                            }}
                        >
                            <div className="fw-bold mb-1 d-flex align-items-center gap-2">
                                <i
                                    className="bi bi-exclamation-octagon-fill"
                                    aria-hidden="true"
                                />
                                Catatan Penolakan{" "}
                                {editingLogbook.reviewer?.name
                                    ? `(${formatReviewerLabel(editingLogbook.reviewer)})`
                                    : "(Supervisor)"}
                            </div>
                            <div style={{ whiteSpace: "pre-wrap" }}>
                                {editingLogbook.review_notes ||
                                    "Tidak ada catatan spesifik."}
                            </div>
                            <div className="mt-2 pt-2 border-top text-secondary">
                                Setelah disimpan, status logbook akan kembali
                                menjadi <strong>Menunggu Review</strong> agar
                                dapat ditinjau ulang oleh supervisor.
                            </div>
                        </div>
                    )}

                    {!isEditingRejected && (
                        <div className="modal-target-box mb-3 small d-flex align-items-start gap-2">
                            <i
                                className="bi bi-lightbulb-fill text-primary mt-1 flex-shrink-0"
                                aria-hidden="true"
                            />
                            <div>
                                <strong>Tips:</strong> Jelaskan apa yang
                                dikerjakan, hasil yang dicapai, serta kendala
                                atau solusi secara ringkas dan jelas.
                            </div>
                        </div>
                    )}

                    <div className="row g-3 mb-3">
                        <div className="col-sm-6">
                            <label
                                htmlFor="logbook-date"
                                className="form-label fw-semibold"
                            >
                                Tanggal <span className="text-danger">*</span>
                            </label>
                            <input
                                id="logbook-date"
                                type="date"
                                className="form-control"
                                value={formData.date}
                                disabled
                                required
                            />
                            <div className="form-text">
                                Tanggal terkunci (1 logbook per tanggal).
                            </div>
                        </div>
                        <div className="col-sm-6">
                            <label
                                htmlFor="logbook-location"
                                className="form-label fw-semibold"
                            >
                                Lokasi Kerja{" "}
                                <span className="text-muted fw-normal">
                                    (Opsional)
                                </span>
                            </label>
                            <input
                                id="logbook-location"
                                type="text"
                                className="form-control"
                                placeholder="Contoh: Kantor Pusat, WFH, Site Klien"
                                value={formData.location}
                                onChange={(e) =>
                                    setFormData({
                                        ...formData,
                                        location: e.target.value,
                                    })
                                }
                                maxLength={150}
                            />
                        </div>
                    </div>

                    <div className="mb-3">
                        <div className="d-flex justify-content-between align-items-center mb-1">
                            <label
                                htmlFor="logbook-activity"
                                className="form-label fw-semibold mb-0"
                            >
                                Judul Aktivitas{" "}
                                <span className="text-danger">*</span>
                            </label>
                            <small
                                className={`fw-semibold ${
                                    formData.activity.trim().length < 5
                                        ? "text-danger"
                                        : formData.activity.length > 230
                                          ? "text-warning"
                                          : "text-success"
                                }`}
                            >
                                {formData.activity.length}/255
                            </small>
                        </div>
                        <input
                            id="logbook-activity"
                            type="text"
                            className="form-control"
                            placeholder="Contoh: Pengembangan fitur presensi, Meeting dengan tim..."
                            value={formData.activity}
                            onChange={(e) =>
                                setFormData({
                                    ...formData,
                                    activity: e.target.value,
                                })
                            }
                            required
                            maxLength={255}
                        />
                        <div className="form-text">
                            Minimal 5 karakter.
                        </div>
                    </div>

                    <div>
                        <div className="d-flex justify-content-between align-items-center mb-1">
                            <label
                                htmlFor="logbook-desc"
                                className="form-label fw-semibold mb-0"
                            >
                                Deskripsi Detail{" "}
                                <span className="text-danger">*</span>
                            </label>
                            <small
                                className={`fw-semibold ${
                                    formData.description.trim().length < 20
                                        ? "text-danger"
                                        : formData.description.length > 1800
                                          ? "text-warning"
                                          : "text-success"
                                }`}
                            >
                                {formData.description.length}/2000
                            </small>
                        </div>
                        <textarea
                            id="logbook-desc"
                            className="form-control"
                            rows={6}
                            value={formData.description}
                            onChange={(e) =>
                                setFormData({
                                    ...formData,
                                    description: e.target.value,
                                })
                            }
                            placeholder={
                                "Jelaskan aktivitas secara detail:\n- Apa yang dikerjakan?\n- Hasil / output yang dicapai?\n- Kendala dan solusi yang diterapkan?"
                            }
                            required
                            maxLength={2000}
                            style={{ minHeight: "140px" }}
                        />
                        <div className="form-text">
                            Minimal 20 karakter untuk deskripsi yang lengkap.
                        </div>
                    </div>
                </form>
            </AppModal>

            <LogbookDetailModal
                show={showDetailModal && Boolean(selectedLogbook)}
                onClose={() => {
                    setShowDetailModal(false);
                    setSelectedLogbook(null);
                }}
                logbook={selectedLogbook}
                showUserInfo={false}
                onEdit={openEditModal}
            />

            <ConfirmModal
                show={Boolean(showDeleteModal && logbookToDelete)}
                onClose={() => {
                    if (deleting) return;
                    setShowDeleteModal(false);
                    setLogbookToDelete(null);
                }}
                onConfirm={() => handleDelete(logbookToDelete.id)}
                loading={deleting}
                title="Hapus Logbook"
                subtitle="Tindakan ini tidak dapat dibatalkan"
                message="Apakah Anda yakin ingin menghapus logbook berikut?"
                confirmText="Ya, Hapus"
                confirmIcon="bi-trash"
                variant="danger"
                size="sm"
            >
                {logbookToDelete && (
                    <div className="modal-target-box small d-flex flex-column gap-1">
                        <div>
                            <span className="text-secondary">Tanggal: </span>
                            <strong>
                                {formatDateLong(logbookToDelete.date)}
                            </strong>
                        </div>
                        <div>
                            <span className="text-secondary">Aktivitas: </span>
                            <strong>{logbookToDelete.activity}</strong>
                        </div>
                    </div>
                )}
            </ConfirmModal>
        </div>
    );
};

export default Logbook;

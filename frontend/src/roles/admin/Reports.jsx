import { useState, useEffect, useMemo } from "react";
import axiosInstance from "../../utils/axiosInstance";
import {
    getJakartaDate,
    getJakartaFirstDayOfMonth,
    formatDateDMY,
    getWeekdayLabel,
    parseDateSafe,
} from "../../utils/dateUtils";
import {
    getDatePresetRange,
    detectDatePreset,
    normalizeDateBounds,
} from "../../utils/filterUtils";
import toast from "react-hot-toast";
import { Spinner } from "react-bootstrap";
import AdvancedFilters from "../../components/common/AdvancedFilters";
import AppModal from "../../components/common/AppModal";
import "../../assets/styles/AdminReports.css";
import "../../assets/styles/AdminUsers.css";

const REPORT_DATE_PRESETS = [
    { id: "today", label: "Hari Ini" },
    { id: "thisWeek", label: "Minggu Ini" },
    { id: "thisMonth", label: "Bulan Ini" },
    { id: "lastMonth", label: "Bulan Lalu" },
    { id: "thisYear", label: "Tahun Ini" },
    { id: "all", label: "Semua Periode" },
];

const REPORT_TYPES = [
    {
        id: "attendance",
        label: "Presensi",
        desc: "Kehadiran, lokasi & approval",
        icon: "bi-calendar-check-fill",
        route: "attendance",
        fileLabel: "Presensi",
    },
    {
        id: "logbook",
        label: "Logbook",
        desc: "Aktivitas harian & review",
        icon: "bi-journal-check",
        route: "logbook",
        fileLabel: "Logbook",
    },
    {
        id: "leave",
        label: "Izin / Cuti",
        desc: "Pengajuan izin & persetujuan",
        icon: "bi-calendar2-x-fill",
        route: "izin",
        fileLabel: "Izin_Cuti",
    },
    {
        id: "supervisor",
        label: "Performa Supervisor",
        desc: "Rekap review & antrean tim",
        icon: "bi-person-badge-fill",
        route: "supervisor",
        fileLabel: "Performa_Supervisor",
    },
    {
        id: "division",
        label: "Performa Divisi",
        desc: "Rekap kehadiran per divisi",
        icon: "bi-diagram-3-fill",
        route: "division",
        fileLabel: "Performa_Divisi",
    },
    {
        id: "summary",
        label: "Ringkasan Lengkap",
        desc: "Semua data user & supervisor",
        icon: "bi-layers-fill",
        route: "summary",
        fileLabel: "Ringkasan_Lengkap",
    },
];

const formatDateTimeID = (val) => {
    if (!val) return "-";
    const d = parseDateSafe(val);
    if (!d) return String(val);
    const formatted = d
        .toLocaleString("id-ID", {
            timeZone: "Asia/Jakarta",
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
        })
        .replace(/\./g, ":");
    return `${formatted} WIB`;
};

const renderAttendanceStatusPill = (status) => {
    const map = {
        present: { cls: "is-success", label: "Hadir", icon: "bi-check-circle-fill" },
        late: { cls: "is-warning", label: "Terlambat", icon: "bi-clock-fill" },
        early: { cls: "is-primary", label: "Pulang Cepat", icon: "bi-box-arrow-left" },
        leave: { cls: "is-neutral", label: "Izin", icon: "bi-calendar-event" },
        absent: { cls: "is-danger", label: "Tidak Hadir", icon: "bi-x-circle-fill" },
    };
    const meta = map[status] || { cls: "is-neutral", label: status || "-", icon: "bi-circle" };
    return (
        <span className={`ar-pill ${meta.cls}`}>
            <i className={`bi ${meta.icon}`} aria-hidden="true" />
            {meta.label}
        </span>
    );
};

const renderApprovalPill = (status) => {
    const map = {
        approved: { cls: "is-success", label: "Disetujui", icon: "bi-check-circle-fill" },
        pending: { cls: "is-warning", label: "Menunggu", icon: "bi-hourglass-split" },
        rejected: { cls: "is-danger", label: "Ditolak", icon: "bi-x-circle-fill" },
        not_filled: { cls: "is-neutral", label: "Tidak Mengisi", icon: "bi-dash-circle" },
    };
    const meta = map[status] || { cls: "is-neutral", label: status || "-", icon: "bi-dash-circle" };
    return (
        <span className={`ar-pill ${meta.cls}`}>
            <i className={`bi ${meta.icon}`} aria-hidden="true" />
            {meta.label}
        </span>
    );
};

const renderReviewerCell = (reviewer, reviewedAt) => {
    if (!reviewer?.name) {
        return <span className="text-muted small">Belum direview</span>;
    }
    return (
        <div>
            <div className="fw-semibold small d-flex align-items-center gap-1 flex-wrap">
                <span>{reviewer.name}</span>
                {reviewer.role && (
                    <span
                        className={`ar-pill ${
                            reviewer.role === "admin" ? "is-danger" : "is-primary"
                        }`}
                        style={{ fontSize: "0.66rem", padding: "0.08rem 0.4rem" }}
                    >
                        {reviewer.role === "admin" ? "Admin" : "Supervisor"}
                    </span>
                )}
            </div>
            {reviewedAt && (
                <div className="text-muted" style={{ fontSize: "0.72rem" }}>
                    {formatDateTimeID(reviewedAt)}
                </div>
            )}
        </div>
    );
};

const AdminReports = () => {
    const [loading, setLoading] = useState(false);
    const [exporting, setExporting] = useState(false);
    const [reportType, setReportType] = useState("attendance");
    const [divisions, setDivisions] = useState([]);
    const [users, setUsers] = useState([]);
    const [filters, setFilters] = useState({
        start_date: getJakartaFirstDayOfMonth(),
        end_date: getJakartaDate(),
        division_id: "",
        periode: "",
        sumber_magang: "",
        status: "",
        approval_status: "",
        attendance_approval_status: "",
        work_type: "",
        leave_type: "",
        supervisor_id: "",
    });
    const [selectedUserIds, setSelectedUserIds] = useState([]);
    const [reportData, setReportData] = useState(null);
    const [activeTab, setActiveTab] = useState("attendance");
    const [supervisorSubTab, setSupervisorSubTab] = useState("performance");
    const [tableSearch, setTableSearch] = useState("");
    const [noteModal, setNoteModal] = useState(null); // { title, reviewerName, reviewerRole, reviewedAt, targetUser, summary, note }

    // Pagination & sorting
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(50);
    const [sortConfig, setSortConfig] = useState({ key: null, direction: "asc" });

    useEffect(() => {
        fetchDivisions();
        fetchUsers();
    }, []);

    useEffect(() => {
        setCurrentPage(1);
        setTableSearch("");
    }, [reportData, activeTab, supervisorSubTab]);

    const supervisorsList = useMemo(
        () => users.filter((u) => u.role === "supervisor"),
        [users],
    );

    const activeReportMeta = useMemo(
        () => REPORT_TYPES.find((t) => t.id === reportType) || REPORT_TYPES[0],
        [reportType],
    );

    const detectedQuickDate =
        !filters.start_date && !filters.end_date
            ? "all"
            : detectDatePreset(
                  filters.start_date,
                  filters.end_date,
                  REPORT_DATE_PRESETS.filter((p) => p.id !== "all"),
              );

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

    const buildQueryParams = (activeFilters, targetType = reportType) => {
        const params = new URLSearchParams();
        if (activeFilters.start_date) {
            params.append("start_date", activeFilters.start_date);
        }
        if (activeFilters.end_date) {
            params.append("end_date", activeFilters.end_date);
        }

        if (activeFilters.division_id)
            params.append("division_id", activeFilters.division_id);
        if (activeFilters.periode) params.append("periode", activeFilters.periode);
        if (activeFilters.sumber_magang)
            params.append("sumber_magang", activeFilters.sumber_magang);

        if (
            selectedUserIds.length > 0 &&
            (targetType === "attendance" ||
                targetType === "logbook" ||
                targetType === "leave")
        ) {
            selectedUserIds.forEach((id) => params.append("user_ids", id));
        }

        if (targetType === "attendance") {
            if (activeFilters.status) params.append("status", activeFilters.status);
            if (activeFilters.work_type)
                params.append("work_type", activeFilters.work_type);
        }

        if (
            (targetType === "logbook" || targetType === "leave") &&
            activeFilters.approval_status
        ) {
            params.append("status", activeFilters.approval_status);
        }

        if (targetType === "leave" && activeFilters.leave_type) {
            params.append("type", activeFilters.leave_type);
        }

        if (targetType === "supervisor" && activeFilters.supervisor_id) {
            params.append("supervisor_id", activeFilters.supervisor_id);
        }

        return params;
    };

    const handleQuickDate = (type) => {
        const nextFilters =
            type === "all"
                ? { ...filters, start_date: "", end_date: "" }
                : (() => {
                      const { from, to } = getDatePresetRange(type);
                      return { ...filters, start_date: from, end_date: to };
                  })();
        setFilters(nextFilters);
        if (reportData) {
            generateReport(nextFilters);
        }
    };

    const resetFilters = () => {
        setFilters({
            start_date: getJakartaFirstDayOfMonth(),
            end_date: getJakartaDate(),
            division_id: "",
            periode: "",
            sumber_magang: "",
            status: "",
            approval_status: "",
            attendance_approval_status: "",
            work_type: "",
            leave_type: "",
            supervisor_id: "",
        });
        setSelectedUserIds([]);
        setReportData(null);
        setTableSearch("");
        setCurrentPage(1);
    };

    const generateReport = async (overrideFilters = null, overrideType = null) => {
        const activeFilters =
            overrideFilters &&
            typeof overrideFilters === "object" &&
            "start_date" in overrideFilters
                ? overrideFilters
                : filters;
        const targetType = overrideType || reportType;
        const meta =
            REPORT_TYPES.find((t) => t.id === targetType) || REPORT_TYPES[0];

        setLoading(true);
        const toastId = toast.loading("Menghasilkan laporan...");

        try {
            const params = buildQueryParams(activeFilters, targetType);
            const response = await axiosInstance.get(
                `/admin/reports/${meta.route}?${params}`,
            );
            setReportData(response.data);

            if (targetType === "summary") {
                setActiveTab("attendance");
            }
            if (targetType === "supervisor") {
                setSupervisorSubTab("performance");
            }

            toast.success("Laporan berhasil dihasilkan", { id: toastId });
        } catch (error) {
            console.error("Generate report error:", error);
            toast.error(
                error.response?.data?.message || "Gagal menghasilkan laporan",
                { id: toastId },
            );
        } finally {
            setLoading(false);
        }
    };

    const exportReport = async () => {
        if (exporting) return;
        setExporting(true);
        const toastId = toast.loading("Mengekspor laporan ke Excel...");

        try {
            const params = buildQueryParams(filters);
            const response = await axiosInstance.get(
                `/admin/reports/${activeReportMeta.route}/export?${params}`,
                { responseType: "blob" },
            );

            const blob = new Blob([response.data], {
                type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            });
            const url = window.URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;

            const filterParts = [];
            if (filters.division_id) {
                const division = divisions.find(
                    (d) => d.id === parseInt(filters.division_id, 10),
                );
                if (division) filterParts.push(division.name.replace(/\s+/g, "_"));
            }
            if (filters.periode) filterParts.push(`P${filters.periode}`);
            if (filters.sumber_magang)
                filterParts.push(filters.sumber_magang.replace(/\s+/g, "_"));

            const dateStr =
                filters.start_date && filters.end_date
                    ? `${filters.start_date}_${filters.end_date}`
                    : "Semua_Periode";
            const filterStr =
                filterParts.length > 0 ? `_${filterParts.join("_")}` : "";

            link.download = `Laporan_${activeReportMeta.fileLabel}_${dateStr}${filterStr}.xlsx`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            window.URL.revokeObjectURL(url);

            toast.success("Laporan berhasil diekspor ke Excel", { id: toastId });
        } catch (error) {
            console.error("Export report error:", error);
            toast.error(
                error.response?.data?.message || "Gagal mengekspor laporan",
                { id: toastId },
            );
        } finally {
            setExporting(false);
        }
    };

    const handleSort = (key) => {
        setSortConfig((prev) => ({
            key,
            direction: prev.key === key && prev.direction === "asc" ? "desc" : "asc",
        }));
    };

    const getSortIcon = (key) => {
        if (sortConfig.key !== key) {
            return (
                <i
                    className="bi bi-arrow-down-up text-muted ms-1"
                    style={{ fontSize: "0.72rem" }}
                    aria-hidden="true"
                />
            );
        }
        return sortConfig.direction === "asc" ? (
            <i className="bi bi-sort-up text-primary ms-1" aria-hidden="true" />
        ) : (
            <i className="bi bi-sort-down text-primary ms-1" aria-hidden="true" />
        );
    };

    const filterRowsBySearch = (rows) => {
        if (!Array.isArray(rows)) return [];
        const q = tableSearch.trim().toLowerCase();
        if (!q) return rows;
        return rows.filter((item) => {
            const haystack = [
                item.user?.name,
                item.user?.nip,
                item.user?.division?.name,
                item.approver?.name,
                item.reviewer?.name,
                item.activity,
                item.description,
                item.reason,
                item.notes,
                item.review_notes,
                item.rejection_reason,
                item.check_in_address,
                item.check_out_address,
                item.name,
                item.email,
                item.division_name,
                item.supervisor_name,
                item.reviewer_name,
                item.target_user_name,
                item.module_label,
                item.summary,
            ]
                .filter(Boolean)
                .join(" ")
                .toLowerCase();
            return haystack.includes(q);
        });
    };

    const getSortedAndPaginated = (rows) => {
        const filtered = filterRowsBySearch(rows);
        const sorted = [...filtered];
        if (sortConfig.key) {
            sorted.sort((a, b) => {
                const getVal = (obj, path) =>
                    path.split(".").reduce((acc, k) => acc?.[k], obj);
                const aVal = getVal(a, sortConfig.key);
                const bVal = getVal(b, sortConfig.key);
                if (aVal == null) return 1;
                if (bVal == null) return -1;
                if (aVal < bVal) return sortConfig.direction === "asc" ? -1 : 1;
                if (aVal > bVal) return sortConfig.direction === "asc" ? 1 : -1;
                return 0;
            });
        }
        const start = (currentPage - 1) * itemsPerPage;
        return {
            totalFiltered: sorted.length,
            pageItems: sorted.slice(start, start + itemsPerPage),
        };
    };

    const renderPaginationBar = (totalItems) => {
        if (!totalItems || totalItems <= itemsPerPage) return null;
        const totalPages = Math.ceil(totalItems / itemsPerPage);
        const startIndex = (currentPage - 1) * itemsPerPage + 1;
        const endIndex = Math.min(currentPage * itemsPerPage, totalItems);

        const showPages = 5;
        let startPage = Math.max(1, currentPage - Math.floor(showPages / 2));
        let endPage = Math.min(totalPages, startPage + showPages - 1);
        if (endPage - startPage < showPages - 1) {
            startPage = Math.max(1, endPage - showPages + 1);
        }
        const pageNumbers = [];
        for (let i = startPage; i <= endPage; i++) pageNumbers.push(i);

        return (
            <div className="ar-pagination-bar">
                <span className="text-muted small">
                    Menampilkan <strong>{startIndex}</strong> -{" "}
                    <strong>{endIndex}</strong> dari <strong>{totalItems}</strong> data
                </span>
                <div className="d-flex align-items-center gap-3 flex-wrap">
                    <div className="d-flex align-items-center gap-2">
                        <label
                            htmlFor="ar-per-page"
                            className="text-muted small mb-0"
                        >
                            Per halaman:
                        </label>
                        <select
                            id="ar-per-page"
                            className="form-select form-select-sm"
                            style={{ width: "auto" }}
                            value={itemsPerPage}
                            onChange={(e) => {
                                setItemsPerPage(Number(e.target.value));
                                setCurrentPage(1);
                            }}
                        >
                            <option value={25}>25</option>
                            <option value={50}>50</option>
                            <option value={100}>100</option>
                            <option value={250}>250</option>
                        </select>
                    </div>
                    <nav aria-label="Navigasi halaman laporan">
                        <ul className="pagination pagination-sm mb-0">
                            <li
                                className={`page-item ${
                                    currentPage === 1 ? "disabled" : ""
                                }`}
                            >
                                <button
                                    type="button"
                                    className="page-link"
                                    onClick={() => setCurrentPage(1)}
                                    disabled={currentPage === 1}
                                    aria-label="Halaman pertama"
                                >
                                    <i className="bi bi-chevron-double-left" />
                                </button>
                            </li>
                            <li
                                className={`page-item ${
                                    currentPage === 1 ? "disabled" : ""
                                }`}
                            >
                                <button
                                    type="button"
                                    className="page-link"
                                    onClick={() => setCurrentPage(currentPage - 1)}
                                    disabled={currentPage === 1}
                                    aria-label="Sebelumnya"
                                >
                                    <i className="bi bi-chevron-left" />
                                </button>
                            </li>
                            {pageNumbers.map((num) => (
                                <li
                                    key={num}
                                    className={`page-item ${
                                        currentPage === num ? "active" : ""
                                    }`}
                                >
                                    <button
                                        type="button"
                                        className="page-link"
                                        onClick={() => setCurrentPage(num)}
                                    >
                                        {num}
                                    </button>
                                </li>
                            ))}
                            <li
                                className={`page-item ${
                                    currentPage === totalPages ? "disabled" : ""
                                }`}
                            >
                                <button
                                    type="button"
                                    className="page-link"
                                    onClick={() => setCurrentPage(currentPage + 1)}
                                    disabled={currentPage === totalPages}
                                    aria-label="Berikutnya"
                                >
                                    <i className="bi bi-chevron-right" />
                                </button>
                            </li>
                            <li
                                className={`page-item ${
                                    currentPage === totalPages ? "disabled" : ""
                                }`}
                            >
                                <button
                                    type="button"
                                    className="page-link"
                                    onClick={() => setCurrentPage(totalPages)}
                                    disabled={currentPage === totalPages}
                                    aria-label="Halaman terakhir"
                                >
                                    <i className="bi bi-chevron-double-right" />
                                </button>
                            </li>
                        </ul>
                    </nav>
                </div>
            </div>
        );
    };

    // ---------- KPI Cards Renderer ----------
    const renderKpiCards = () => {
        if (!reportData?.summary) return null;
        const s = reportData.summary;
        let cards = [];

        if (reportType === "attendance") {
            cards = [
                {
                    label: "Total Record",
                    value: s.total ?? 0,
                    sub: "Seluruh presensi periode ini",
                    icon: "bi-calendar-check-fill",
                    tone: "is-primary",
                },
                {
                    label: "Hadir Tepat Waktu",
                    value: s.present ?? 0,
                    sub: `${s.early ?? 0} pulang cepat`,
                    icon: "bi-check-circle-fill",
                    tone: "is-success",
                },
                {
                    label: "Terlambat",
                    value: s.late ?? 0,
                    sub: "Check-in lewat batas jam masuk",
                    icon: "bi-clock-history",
                    tone: "is-warning",
                },
                {
                    label: "Tidak Hadir / Alpha",
                    value: s.absent ?? 0,
                    sub: `${s.leave ?? 0} tercatat izin`,
                    icon: "bi-x-circle-fill",
                    tone: "is-danger",
                },
            ];
        } else if (reportType === "logbook") {
            cards = [
                {
                    label: "Total Logbook",
                    value: s.total ?? 0,
                    sub: `${s.not_filled ?? 0} tidak mengisi`,
                    icon: "bi-journal-text",
                    tone: "is-primary",
                },
                {
                    label: "Disetujui",
                    value: s.approved ?? 0,
                    sub: "Sudah diverifikasi",
                    icon: "bi-check-circle-fill",
                    tone: "is-success",
                },
                {
                    label: "Menunggu Review",
                    value: s.pending ?? 0,
                    sub: "Antrean supervisor",
                    icon: "bi-hourglass-split",
                    tone: "is-warning",
                },
                {
                    label: "Ditolak",
                    value: s.rejected ?? 0,
                    sub: "Lihat alasan pada kolom reviewer",
                    icon: "bi-x-circle-fill",
                    tone: "is-danger",
                },
            ];
        } else if (reportType === "leave") {
            cards = [
                {
                    label: "Total Pengajuan",
                    value: s.total ?? 0,
                    sub: `${s.total_days ?? 0} total hari izin`,
                    icon: "bi-calendar2-event",
                    tone: "is-primary",
                },
                {
                    label: "Disetujui",
                    value: s.approved ?? 0,
                    sub: `${s.izin_sakit ?? 0} sakit, ${s.izin_keperluan ?? 0} keperluan`,
                    icon: "bi-check-circle-fill",
                    tone: "is-success",
                },
                {
                    label: "Menunggu Review",
                    value: s.pending ?? 0,
                    sub: "Belum diputuskan",
                    icon: "bi-hourglass-split",
                    tone: "is-warning",
                },
                {
                    label: "Ditolak",
                    value: s.rejected ?? 0,
                    sub: "Pengajuan ditolak",
                    icon: "bi-x-circle-fill",
                    tone: "is-danger",
                },
            ];
        } else if (reportType === "supervisor") {
            cards = [
                {
                    label: "Total Supervisor",
                    value: s.total_supervisors ?? 0,
                    sub: `${s.assigned_supervisors ?? 0} membina divisi`,
                    icon: "bi-person-badge-fill",
                    tone: "is-primary",
                },
                {
                    label: "Total Review Selesai",
                    value: s.total_reviewed ?? 0,
                    sub: `${s.total_activities ?? 0} log keputusan`,
                    icon: "bi-check2-all",
                    tone: "is-success",
                },
                {
                    label: "Antrean Pending Tim",
                    value: s.total_pending ?? 0,
                    sub: "Logbook & izin/cuti",
                    icon: "bi-hourglass-split",
                    tone: "is-warning",
                },
                {
                    label: "Rata-Rata Penyelesaian",
                    value: `${s.avg_completion_rate ?? 0}%`,
                    sub: "Kecepatan respons review",
                    icon: "bi-speedometer2",
                    tone: "is-primary",
                },
            ];
        } else if (reportType === "division") {
            cards = [
                {
                    label: "Total Divisi",
                    value: s.total_divisions ?? 0,
                    sub: `${s.active_divisions ?? 0} divisi aktif`,
                    icon: "bi-diagram-3-fill",
                    tone: "is-primary",
                },
                {
                    label: "Anggota Aktif",
                    value: s.total_members ?? 0,
                    sub: `${s.total_attended ?? 0} kehadiran periode ini`,
                    icon: "bi-people-fill",
                    tone: "is-success",
                },
                {
                    label: "Logbook & Izin",
                    value: s.total_logbooks ?? 0,
                    sub: `${s.total_leaves ?? 0} pengajuan izin`,
                    icon: "bi-journal-check",
                    tone: "is-warning",
                },
                {
                    label: "Rata-Rata Kehadiran",
                    value: `${s.avg_attendance_rate ?? 0}%`,
                    sub: "Seluruh divisi terfilter",
                    icon: "bi-graph-up-arrow",
                    tone: "is-primary",
                },
            ];
        } else if (reportType === "summary") {
            cards = [
                {
                    label: "Total Presensi",
                    value: s.attendance?.total ?? 0,
                    sub: `${s.attendance?.present ?? 0} hadir, ${s.attendance?.late ?? 0} terlambat`,
                    icon: "bi-calendar-check-fill",
                    tone: "is-primary",
                },
                {
                    label: "Total Logbook",
                    value: s.logbook?.total ?? 0,
                    sub: `${s.logbook?.approved ?? 0} disetujui, ${s.logbook?.pending ?? 0} pending`,
                    icon: "bi-journal-check",
                    tone: "is-success",
                },
                {
                    label: "Total Izin / Cuti",
                    value: s.leave?.total ?? 0,
                    sub: `${s.leave?.total_days ?? 0} hari (${s.leave?.pending ?? 0} pending)`,
                    icon: "bi-calendar2-x-fill",
                    tone: "is-warning",
                },
                {
                    label: "Keputusan Supervisor",
                    value: s.supervisor?.total_activities ?? 0,
                    sub: `${s.supervisor?.total_supervisors ?? 0} supervisor, ${s.supervisor?.total_pending ?? 0} pending`,
                    icon: "bi-person-badge-fill",
                    tone: "is-primary",
                },
            ];
        }

        if (cards.length === 0) return null;

        return (
            <div className="ar-kpi-grid mb-4">
                {cards.map((c) => (
                    <div key={c.label} className="ar-kpi-card">
                        <div className="min-w-0">
                            <div className="ar-kpi-label">{c.label}</div>
                            <div className="ar-kpi-value">{c.value}</div>
                            <div className="ar-kpi-sub text-truncate">{c.sub}</div>
                        </div>
                        <span className={`ar-kpi-icon ${c.tone}`} aria-hidden="true">
                            <i className={`bi ${c.icon}`} />
                        </span>
                    </div>
                ))}
            </div>
        );
    };

    // ---------- Table Renderers (Single Source of Truth, Zero Duplication) ----------
    const renderEmptyState = (msg = "Tidak ada data yang sesuai dengan filter.") => (
        <div className="text-center py-5 px-3 text-muted">
            <i className="bi bi-inbox fs-1 d-block mb-2 opacity-50" aria-hidden="true" />
            <p className="mb-0 small">{msg}</p>
        </div>
    );

    const renderDivisionLabel = (divName) =>
        divName ? (
            <span
                className="badge bg-primary bg-opacity-10 text-primary"
                title={divName}
            >
                {divName}
            </span>
        ) : (
            <span className="text-muted fst-italic small">Tanpa Divisi</span>
        );

    const renderLocationCell = (item, kind) => {
        const isIn = kind === "in";
        const time = isIn ? item.check_in_time : item.check_out_time;
        const addr = isIn ? item.check_in_address : item.check_out_address;
        const lat = isIn ? item.check_in_latitude : item.check_out_latitude;
        const lng = isIn ? item.check_in_longitude : item.check_out_longitude;
        const ip = isIn ? item.check_in_ip : item.check_out_ip;
        const reason = isIn ? item.offsite_reason : item.checkout_offsite_reason;

        if (!time) {
            if (!isIn && item.check_in_time) {
                return <span className="text-muted fst-italic small">Belum Check-Out</span>;
            }
            return <span className="text-muted small">-</span>;
        }

        const hasCoords = lat !== null && lat !== undefined && lng !== null && lng !== undefined && String(lat) !== "" && String(lng) !== "";
        const mapsUrl = hasCoords
            ? `https://www.google.com/maps?q=${parseFloat(lat)},${parseFloat(lng)}`
            : null;

        return (
            <div className="small">
                {addr ? (
                    <div className="text-body">{addr}</div>
                ) : hasCoords ? (
                    <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-decoration-none"
                    >
                        <i className="bi bi-geo-alt-fill text-primary me-1" aria-hidden="true" />
                        {parseFloat(lat).toFixed(5)}, {parseFloat(lng).toFixed(5)}
                    </a>
                ) : ip ? (
                    <span className="text-secondary">
                        <i className="bi bi-wifi text-primary me-1" aria-hidden="true" />
                        {item.work_type === "onsite"
                            ? "Kantor (IP Terverifikasi)"
                            : `IP: ${ip}`}
                    </span>
                ) : (
                    <span className="text-secondary">
                        {item.work_type === "onsite" ? "Area Kantor" : "Lokasi Tercatat"}
                    </span>
                )}
                {addr && hasCoords && (
                    <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="d-inline-block text-muted text-decoration-none"
                        style={{ fontSize: "0.72rem" }}
                    >
                        <i className="bi bi-geo-alt me-1" aria-hidden="true" />
                        Lihat peta
                    </a>
                )}
                {reason && (
                    <div className="text-muted mt-1" style={{ fontSize: "0.72rem" }}>
                        Ket. Offsite: {reason}
                    </div>
                )}
            </div>
        );
    };

    const renderExpandableNote = (noteText, meta, status = null) => {
        const clean = noteText && noteText !== "-" ? String(noteText).trim() : "";
        if (!clean) {
            const fallbackMap = {
                not_filled: "Tidak ada pengisian logbook pada hari ini",
                pending: "Menunggu review supervisor/admin",
                approved: "Disetujui tanpa catatan tambahan",
                rejected: "Ditolak tanpa catatan tambahan",
            };
            const fallback = status ? fallbackMap[status] : null;
            if (!fallback) return null;
            return (
                <div
                    className="text-muted fst-italic mt-1"
                    style={{ fontSize: "0.74rem", maxWidth: "280px" }}
                >
                    {fallback}
                </div>
            );
        }
        const isLong = clean.length > 90;
        return (
            <div className="text-secondary mt-1" style={{ fontSize: "0.75rem", maxWidth: "280px" }}>
                <span>&ldquo;{isLong ? `${clean.slice(0, 90)}...` : clean}&rdquo;</span>
                {isLong && (
                    <button
                        type="button"
                        className="btn btn-link btn-sm p-0 ms-1 align-baseline text-decoration-none fw-semibold"
                        style={{ fontSize: "0.74rem" }}
                        onClick={() => setNoteModal({ ...meta, note: clean })}
                    >
                        Selengkapnya
                    </button>
                )}
            </div>
        );
    };

    const renderAttendanceTable = (rows) => {
        const { totalFiltered, pageItems } = getSortedAndPaginated(rows);
        if (totalFiltered === 0) return renderEmptyState("Tidak ada data presensi.");

        return (
            <>
                <div className="ar-table-wrap">
                    <table className="table table-hover align-middle mb-0">
                        <thead>
                            <tr>
                                <th className="text-center" style={{ width: "56px" }}>No</th>
                                <th className="ar-sortable" onClick={() => handleSort("date")}>
                                    Tanggal {getSortIcon("date")}
                                </th>
                                <th className="ar-sortable" onClick={() => handleSort("user.name")}>
                                    Karyawan {getSortIcon("user.name")}
                                </th>
                                <th>Divisi</th>
                                <th>Status</th>
                                <th>Jam Masuk / Keluar</th>
                                <th>Tipe Kerja</th>
                                <th style={{ minWidth: "180px" }}>Lokasi Check-In</th>
                                <th style={{ minWidth: "180px" }}>Lokasi Check-Out</th>
                            </tr>
                        </thead>
                        <tbody>
                            {pageItems.map((item, idx) => {
                                const globalIdx = (currentPage - 1) * itemsPerPage + idx + 1;
                                return (
                                    <tr key={`att-${item.id || idx}`}>
                                        <td className="text-center">
                                            <span className="history-row-num">{globalIdx}</span>
                                        </td>
                                        <td>
                                            <div className="history-date-dmy small">
                                                {formatDateDMY(item.date)}
                                            </div>
                                            {item.date && (
                                                <div className="history-date-day">
                                                    {getWeekdayLabel(item.date, true)}
                                                </div>
                                            )}
                                        </td>
                                        <td>
                                            <div className="fw-semibold small">
                                                {item.user?.name || "-"}
                                            </div>
                                            <div className="text-muted" style={{ fontSize: "0.74rem" }}>
                                                NIP: {item.user?.nip || "-"}
                                                {item.user?.periode ? ` | ${item.user.periode}` : ""}
                                            </div>
                                        </td>
                                        <td>
                                            {renderDivisionLabel(
                                                item.division?.name ||
                                                    item.user?.division?.name,
                                            )}
                                        </td>
                                        <td>{renderAttendanceStatusPill(item.status)}</td>
                                        <td className="small text-nowrap">
                                            <div>
                                                <i className="bi bi-box-arrow-in-right text-success me-1" />
                                                {item.check_in_time || "-"}
                                            </div>
                                            <div>
                                                <i className="bi bi-box-arrow-right text-danger me-1" />
                                                {item.check_out_time || "-"}
                                            </div>
                                        </td>
                                        <td>
                                            <span
                                                className={`ar-pill ${
                                                    item.work_type === "offsite"
                                                        ? "is-warning"
                                                        : item.work_type === "onsite"
                                                          ? "is-primary"
                                                          : "is-neutral"
                                                }`}
                                            >
                                                {item.work_type
                                                    ? item.work_type.toUpperCase()
                                                    : "-"}
                                            </span>
                                        </td>
                                        <td>{renderLocationCell(item, "in")}</td>
                                        <td>{renderLocationCell(item, "out")}</td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
                {renderPaginationBar(totalFiltered)}
            </>
        );
    };

    const renderLogbookTable = (rows) => {
        const { totalFiltered, pageItems } = getSortedAndPaginated(rows);
        if (totalFiltered === 0) return renderEmptyState("Tidak ada data logbook.");

        return (
            <>
                <div className="ar-table-wrap">
                    <table className="table table-hover align-middle mb-0">
                        <thead>
                            <tr>
                                <th className="text-center" style={{ width: "56px" }}>No</th>
                                <th className="ar-sortable" onClick={() => handleSort("date")}>
                                    Tanggal {getSortIcon("date")}
                                </th>
                                <th className="ar-sortable" onClick={() => handleSort("user.name")}>
                                    Karyawan {getSortIcon("user.name")}
                                </th>
                                <th>Divisi</th>
                                <th>Aktivitas</th>
                                <th className="col-desc-fixed-lg">Deskripsi</th>
                                <th>Status</th>
                                <th>Reviewer &amp; Catatan</th>
                            </tr>
                        </thead>
                        <tbody>
                            {pageItems.map((item, idx) => {
                                const globalIdx = (currentPage - 1) * itemsPerPage + idx + 1;
                                return (
                                    <tr key={`log-${item.id || idx}`}>
                                        <td className="text-center">
                                            <span className="history-row-num">{globalIdx}</span>
                                        </td>
                                        <td>
                                            <div className="history-date-dmy small">
                                                {formatDateDMY(item.date)}
                                            </div>
                                            {item.date && (
                                                <div className="history-date-day">
                                                    {getWeekdayLabel(item.date, true)}
                                                </div>
                                            )}
                                        </td>
                                        <td>
                                            <div className="fw-semibold small">
                                                {item.user?.name || "-"}
                                            </div>
                                            <div className="text-muted" style={{ fontSize: "0.74rem" }}>
                                                NIP: {item.user?.nip || "-"}
                                                {item.user?.periode ? ` | ${item.user.periode}` : ""}
                                            </div>
                                        </td>
                                        <td>
                                            {renderDivisionLabel(item.user?.division?.name)}
                                        </td>
                                        <td className="small fw-semibold">
                                            {item.activity || "-"}
                                        </td>
                                        <td className="col-desc-fixed-lg small text-secondary">
                                            {item.description || "-"}
                                        </td>
                                        <td>{renderApprovalPill(item.status)}</td>
                                        <td>
                                            {item.status === "not_filled" ? (
                                                renderExpandableNote(null, {}, "not_filled")
                                            ) : (
                                                <>
                                                    {renderReviewerCell(
                                                        item.reviewer,
                                                        item.reviewed_at,
                                                    )}
                                                    {renderExpandableNote(
                                                        item.review_notes,
                                                        {
                                                            title:
                                                                item.status === "rejected"
                                                                    ? "Alasan Penolakan Logbook"
                                                                    : "Catatan Review Logbook",
                                                            reviewerName: item.reviewer?.name,
                                                            reviewerRole: item.reviewer?.role,
                                                            reviewedAt: item.reviewed_at,
                                                            targetUser: item.user?.name,
                                                            summary: `${item.activity || "Logbook"} (${formatDateDMY(item.date)})`,
                                                        },
                                                        item.status,
                                                    )}
                                                </>
                                            )}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
                {renderPaginationBar(totalFiltered)}
            </>
        );
    };

    const renderLeaveTable = (rows) => {
        const { totalFiltered, pageItems } = getSortedAndPaginated(rows);
        if (totalFiltered === 0) return renderEmptyState("Tidak ada data izin/cuti.");

        return (
            <>
                <div className="ar-table-wrap">
                    <table className="table table-hover align-middle mb-0">
                        <thead>
                            <tr>
                                <th className="text-center" style={{ width: "56px" }}>No</th>
                                <th className="ar-sortable" onClick={() => handleSort("start_date")}>
                                    Periode Izin {getSortIcon("start_date")}
                                </th>
                                <th className="ar-sortable" onClick={() => handleSort("user.name")}>
                                    Karyawan {getSortIcon("user.name")}
                                </th>
                                <th>Divisi</th>
                                <th>Jenis</th>
                                <th className="col-desc-fixed-lg">Alasan</th>
                                <th className="text-center">Durasi</th>
                                <th>Status</th>
                                <th>Reviewer &amp; Catatan</th>
                            </tr>
                        </thead>
                        <tbody>
                            {pageItems.map((item, idx) => {
                                const globalIdx = (currentPage - 1) * itemsPerPage + idx + 1;
                                return (
                                    <tr key={`lv-${item.id || idx}`}>
                                        <td className="text-center">
                                            <span className="history-row-num">{globalIdx}</span>
                                        </td>
                                        <td>
                                            <div className="history-date-dmy small">
                                                {formatDateDMY(item.start_date)}
                                            </div>
                                            <div className="text-muted" style={{ fontSize: "0.72rem" }}>
                                                s/d {formatDateDMY(item.end_date)}
                                            </div>
                                        </td>
                                        <td>
                                            <div className="fw-semibold small">
                                                {item.user?.name || "-"}
                                            </div>
                                            <div className="text-muted" style={{ fontSize: "0.74rem" }}>
                                                NIP: {item.user?.nip || "-"}
                                            </div>
                                        </td>
                                        <td>
                                            {renderDivisionLabel(item.user?.division?.name)}
                                        </td>
                                        <td>
                                            <span
                                                className={`ar-pill ${
                                                    item.type === "izin_sakit"
                                                        ? "is-danger"
                                                        : "is-warning"
                                                }`}
                                            >
                                                {item.type === "izin_sakit"
                                                    ? "Izin Sakit"
                                                    : "Izin Keperluan"}
                                            </span>
                                        </td>
                                        <td className="col-desc-fixed-lg small text-secondary">
                                            {item.reason || "-"}
                                        </td>
                                        <td className="text-center fw-semibold small">
                                            {item.duration || 1} hari
                                        </td>
                                        <td>{renderApprovalPill(item.status)}</td>
                                        <td>
                                            {renderReviewerCell(item.reviewer, item.reviewed_at)}
                                            {renderExpandableNote(
                                                item.review_notes,
                                                {
                                                    title:
                                                        item.status === "rejected"
                                                            ? "Alasan Penolakan Izin / Cuti"
                                                            : "Catatan Review Izin / Cuti",
                                                    reviewerName: item.reviewer?.name,
                                                    reviewerRole: item.reviewer?.role,
                                                    reviewedAt: item.reviewed_at,
                                                    targetUser: item.user?.name,
                                                    summary: `${
                                                        item.type === "izin_sakit"
                                                            ? "Izin Sakit"
                                                            : "Izin Keperluan"
                                                    } (${formatDateDMY(item.start_date)} s/d ${formatDateDMY(item.end_date)})`,
                                                },
                                                item.status,
                                            )}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
                {renderPaginationBar(totalFiltered)}
            </>
        );
    };

    const renderSupervisorPerformanceTable = (rows) => {
        const { totalFiltered, pageItems } = getSortedAndPaginated(rows);
        if (totalFiltered === 0)
            return renderEmptyState("Tidak ada data supervisor ditemukan.");

        return (
            <>
                <div className="ar-table-wrap">
                    <table className="table table-hover align-middle mb-0">
                        <thead>
                            <tr>
                                <th className="text-center" style={{ width: "56px" }}>No</th>
                                <th className="ar-sortable" onClick={() => handleSort("name")}>
                                    Supervisor {getSortIcon("name")}
                                </th>
                                <th>Divisi Binaan</th>
                                <th className="text-center">Anggota</th>
                                <th className="text-center">Logbook (OK / Tolak)</th>
                                <th className="text-center">Izin (OK / Tolak)</th>
                                <th className="text-center ar-sortable" onClick={() => handleSort("total_reviewed")}>
                                    Total Review {getSortIcon("total_reviewed")}
                                </th>
                                <th className="text-center ar-sortable" onClick={() => handleSort("total_pending")}>
                                    Pending Tim {getSortIcon("total_pending")}
                                </th>
                                <th className="ar-sortable" onClick={() => handleSort("completion_rate")}>
                                    Penyelesaian {getSortIcon("completion_rate")}
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {pageItems.map((sup, idx) => {
                                const globalIdx = (currentPage - 1) * itemsPerPage + idx + 1;
                                const rate = Number(sup.completion_rate || 0);
                                const fillColor =
                                    rate >= 80
                                        ? "var(--success)"
                                        : rate >= 50
                                          ? "var(--warning)"
                                          : "var(--danger)";
                                return (
                                    <tr key={`sup-${sup.supervisor_id || idx}`}>
                                        <td className="text-center">
                                            <span className="history-row-num">{globalIdx}</span>
                                        </td>
                                        <td>
                                            <div className="fw-semibold small">{sup.name}</div>
                                            <div className="text-muted" style={{ fontSize: "0.74rem" }}>
                                                {sup.email}
                                            </div>
                                        </td>
                                        <td>
                                            {sup.division_name ? (
                                                <span className="ar-pill is-primary">
                                                    {sup.division_name}
                                                </span>
                                            ) : (
                                                <span className="ar-pill is-neutral">
                                                    Belum Ditugaskan
                                                </span>
                                            )}
                                        </td>
                                        <td className="text-center fw-semibold small">
                                            {sup.team_members_count ?? 0}
                                        </td>
                                        <td className="text-center small">
                                            <span className="text-success fw-semibold">
                                                {sup.logbook_approved}
                                            </span>
                                            {" / "}
                                            <span className="text-danger fw-semibold">
                                                {sup.logbook_rejected}
                                            </span>
                                        </td>
                                        <td className="text-center small">
                                            <span className="text-success fw-semibold">
                                                {sup.leave_approved}
                                            </span>
                                            {" / "}
                                            <span className="text-danger fw-semibold">
                                                {sup.leave_rejected}
                                            </span>
                                        </td>
                                        <td className="text-center fw-bold small">
                                            {sup.total_reviewed}
                                        </td>
                                        <td className="text-center">
                                            <span
                                                className={`ar-pill ${
                                                    sup.total_pending > 0
                                                        ? "is-warning"
                                                        : "is-success"
                                                }`}
                                            >
                                                {sup.total_pending}
                                            </span>
                                        </td>
                                        <td style={{ minWidth: "130px" }}>
                                            {sup.completion_rate === null ||
                                            sup.completion_rate === undefined ? (
                                                <span className="text-muted small">
                                                    Belum ada antrean
                                                </span>
                                            ) : (
                                                <div className="d-flex align-items-center gap-2">
                                                    <div className="ar-progress flex-grow-1">
                                                        <div
                                                            className="ar-progress-fill"
                                                            style={{
                                                                width: `${Math.min(100, rate)}%`,
                                                                backgroundColor: fillColor,
                                                            }}
                                                        />
                                                    </div>
                                                    <span className="small fw-semibold">
                                                        {rate}%
                                                    </span>
                                                </div>
                                            )}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
                {renderPaginationBar(totalFiltered)}
            </>
        );
    };

    const renderSupervisorActivityLogTable = (rows) => {
        const { totalFiltered, pageItems } = getSortedAndPaginated(rows);
        if (totalFiltered === 0)
            return renderEmptyState("Belum ada log keputusan supervisor pada periode ini.");

        return (
            <>
                <div className="ar-table-wrap">
                    <table className="table table-hover align-middle mb-0">
                        <thead>
                            <tr>
                                <th className="text-center" style={{ width: "56px" }}>No</th>
                                <th className="ar-sortable" onClick={() => handleSort("reviewed_at")}>
                                    Waktu Keputusan {getSortIcon("reviewed_at")}
                                </th>
                                <th>Reviewer</th>
                                <th>Modul</th>
                                <th>Karyawan &amp; Divisi</th>
                                <th>Keputusan</th>
                                <th className="col-desc-fixed-lg">Ringkasan &amp; Catatan</th>
                            </tr>
                        </thead>
                        <tbody>
                            {pageItems.map((act, idx) => {
                                const globalIdx = (currentPage - 1) * itemsPerPage + idx + 1;
                                return (
                                    <tr key={act.id || idx}>
                                        <td className="text-center">
                                            <span className="history-row-num">{globalIdx}</span>
                                        </td>
                                        <td className="small text-nowrap">
                                            {formatDateTimeID(act.reviewed_at)}
                                        </td>
                                        <td>
                                            <div className="fw-semibold small d-flex align-items-center gap-1 flex-wrap">
                                                <span>{act.reviewer_name}</span>
                                                <span
                                                    className={`ar-pill ${
                                                        act.reviewer_role === "admin"
                                                            ? "is-danger"
                                                            : "is-primary"
                                                    }`}
                                                    style={{
                                                        fontSize: "0.66rem",
                                                        padding: "0.08rem 0.4rem",
                                                    }}
                                                >
                                                    {act.reviewer_role === "admin"
                                                        ? "Admin"
                                                        : "Supervisor"}
                                                </span>
                                            </div>
                                        </td>
                                        <td>
                                            <span className="ar-pill is-neutral">
                                                {act.module_label}
                                            </span>
                                        </td>
                                        <td>
                                            <div className="fw-semibold small">
                                                {act.target_user_name}
                                            </div>
                                            <div className="text-muted" style={{ fontSize: "0.74rem" }}>
                                                {act.division_name}
                                            </div>
                                        </td>
                                        <td>{renderApprovalPill(act.decision)}</td>
                                        <td className="col-desc-fixed-lg small">
                                            <div className="fw-semibold">{act.summary}</div>
                                            {renderExpandableNote(act.notes, {
                                                title:
                                                    act.decision === "rejected"
                                                        ? `Alasan Penolakan ${act.module_label}`
                                                        : `Catatan Review ${act.module_label}`,
                                                reviewerName: act.reviewer_name,
                                                reviewerRole: act.reviewer_role,
                                                reviewedAt: act.reviewed_at,
                                                targetUser: act.target_user_name,
                                                summary: act.summary,
                                            })}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
                {renderPaginationBar(totalFiltered)}
            </>
        );
    };

    const renderDivisionTable = (rows) => {
        const { totalFiltered, pageItems } = getSortedAndPaginated(rows);
        if (totalFiltered === 0) return renderEmptyState("Tidak ada data divisi.");

        return (
            <>
                <div className="ar-table-wrap">
                    <table className="table table-hover align-middle mb-0">
                        <thead>
                            <tr>
                                <th className="text-center" style={{ width: "56px" }}>No</th>
                                <th className="ar-sortable" onClick={() => handleSort("division_name")}>
                                    Divisi {getSortIcon("division_name")}
                                </th>
                                <th>Supervisor Pembina</th>
                                <th className="text-center">Anggota</th>
                                <th className="text-center">Hadir Hari Ini</th>
                                <th className="text-center">Hadir / Terlambat / Alpha</th>
                                <th className="text-center">Logbook</th>
                                <th className="text-center">Izin</th>
                                <th className="ar-sortable" onClick={() => handleSort("attendance_rate")}>
                                    Tingkat Kehadiran {getSortIcon("attendance_rate")}
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {pageItems.map((div, idx) => {
                                const globalIdx = (currentPage - 1) * itemsPerPage + idx + 1;
                                const rate = Number(div.attendance_rate || 0);
                                const fillColor =
                                    rate >= 80
                                        ? "var(--success)"
                                        : rate >= 50
                                          ? "var(--warning)"
                                          : "var(--danger)";
                                return (
                                    <tr key={`div-${div.division_id || idx}`}>
                                        <td className="text-center">
                                            <span className="history-row-num">{globalIdx}</span>
                                        </td>
                                        <td>
                                            <div className="fw-semibold small">
                                                {div.division_name}
                                            </div>
                                            {div.periode && (
                                                <div className="text-muted" style={{ fontSize: "0.74rem" }}>
                                                    Periode: {div.periode}
                                                </div>
                                            )}
                                        </td>
                                        <td className="small">
                                            {div.supervisor_name ? (
                                                <>
                                                    <div className="fw-semibold">
                                                        {div.supervisor_name}
                                                    </div>
                                                    <div
                                                        className="text-muted"
                                                        style={{ fontSize: "0.72rem" }}
                                                    >
                                                        {div.supervisor_email}
                                                    </div>
                                                </>
                                            ) : (
                                                <span className="text-muted">Belum ada</span>
                                            )}
                                        </td>
                                        <td className="text-center fw-semibold small">
                                            {div.total_members}
                                        </td>
                                        <td className="text-center small">
                                            <span className="ar-pill is-primary">
                                                {div.today_attendance}
                                            </span>
                                        </td>
                                        <td className="text-center small">
                                            <span className="text-success fw-semibold">
                                                {div.present_count ?? 0}
                                            </span>
                                            {" / "}
                                            <span className="text-warning fw-semibold">
                                                {div.late_count ?? 0}
                                            </span>
                                            {" / "}
                                            <span className="text-danger fw-semibold">
                                                {div.absent_count ?? 0}
                                            </span>
                                        </td>
                                        <td className="text-center small fw-semibold">
                                            {div.logbook_count ?? 0}
                                        </td>
                                        <td className="text-center small fw-semibold">
                                            {div.leave_count ?? 0}
                                        </td>
                                        <td style={{ minWidth: "130px" }}>
                                            <div className="d-flex align-items-center gap-2">
                                                <div className="ar-progress flex-grow-1">
                                                    <div
                                                        className="ar-progress-fill"
                                                        style={{
                                                            width: `${Math.min(100, rate)}%`,
                                                            backgroundColor: fillColor,
                                                        }}
                                                    />
                                                </div>
                                                <span className="small fw-semibold">
                                                    {rate}%
                                                </span>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
                {renderPaginationBar(totalFiltered)}
            </>
        );
    };

    return (
        <div className="admin-reports ar-page">
            {/* Page Header */}
            <div className="mb-4">
                <h1 className="page-title mb-1">
                    <i
                        className="bi bi-bar-chart-line-fill text-primary me-2"
                        aria-hidden="true"
                    />
                    Laporan &amp; Statistik
                </h1>
                <p className="page-desc mb-0">
                    Audit lengkap aktivitas karyawan, performa review supervisor, dan rekap divisi
                </p>
            </div>

            {/* Report Configuration Card */}
            <div className="ar-card mb-4">
                <div className="ar-card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
                    <h5 className="mb-0 fs-6 fw-bold">
                        <i
                            className="bi bi-sliders me-2 text-primary"
                            aria-hidden="true"
                        />
                        Konfigurasi Laporan
                    </h5>
                    <button
                        type="button"
                        className="btn btn-sm btn-outline-danger"
                        onClick={resetFilters}
                    >
                        <i className="bi bi-arrow-counterclockwise me-1" aria-hidden="true" />
                        Reset Filter
                    </button>
                </div>

                <div className="p-3 p-md-4">
                    {/* Visual Report Type Selector */}
                    <div className="mb-3">
                        <div className="small fw-semibold text-secondary mb-2">
                            Pilih Jenis Laporan
                        </div>
                        <div
                            className="ar-type-grid"
                            role="radiogroup"
                            aria-label="Pilih jenis laporan"
                        >
                            {REPORT_TYPES.map((t) => {
                                const active = reportType === t.id;
                                return (
                                    <button
                                        key={t.id}
                                        type="button"
                                        role="radio"
                                        aria-checked={active}
                                        className={`ar-type-card ${
                                            active ? "is-active" : ""
                                        }`}
                                        onClick={() => {
                                            setReportType(t.id);
                                            setSortConfig({ key: null, direction: "asc" });
                                            if (reportData) {
                                                generateReport(filters, t.id);
                                            }
                                        }}
                                    >
                                        <span className="ar-type-icon" aria-hidden="true">
                                            <i className={`bi ${t.icon}`} />
                                        </span>
                                        <span className="ar-type-title">{t.label}</span>
                                        <span className="ar-type-desc">{t.desc}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* Quick Date Presets + Date Pickers */}
                    <div className="row g-3 align-items-end mb-3 pb-3 border-bottom">
                        <div className="col-lg-6">
                            <div className="small fw-semibold text-secondary mb-1">
                                Periode Cepat
                            </div>
                            <div
                                className="history-preset-group"
                                role="group"
                                aria-label="Filter periode cepat laporan"
                            >
                                {REPORT_DATE_PRESETS.map((p) => {
                                    const isActive = detectedQuickDate === p.id;
                                    return (
                                        <button
                                            key={p.id}
                                            type="button"
                                            className={`history-preset-btn ${
                                                isActive ? "is-active" : ""
                                            }`}
                                            aria-pressed={isActive}
                                            onClick={() => handleQuickDate(p.id)}
                                        >
                                            {p.label}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                        <div className="col-6 col-lg-3">
                            <label
                                htmlFor="ar-start-date"
                                className="form-label small fw-semibold mb-1"
                            >
                                Dari Tanggal
                            </label>
                            <input
                                id="ar-start-date"
                                type="date"
                                className="form-control form-control-sm"
                                value={filters.start_date}
                                onChange={(e) =>
                                    setFilters((prev) => {
                                        const { from, to } = normalizeDateBounds(
                                            "from",
                                            e.target.value,
                                            prev.start_date,
                                            prev.end_date,
                                        );
                                        return { ...prev, start_date: from, end_date: to };
                                    })
                                }
                            />
                        </div>
                        <div className="col-6 col-lg-3">
                            <label
                                htmlFor="ar-end-date"
                                className="form-label small fw-semibold mb-1"
                            >
                                Sampai Tanggal
                            </label>
                            <input
                                id="ar-end-date"
                                type="date"
                                className="form-control form-control-sm"
                                value={filters.end_date}
                                min={filters.start_date || undefined}
                                onChange={(e) =>
                                    setFilters((prev) => {
                                        const { from, to } = normalizeDateBounds(
                                            "to",
                                            e.target.value,
                                            prev.start_date,
                                            prev.end_date,
                                        );
                                        return { ...prev, start_date: from, end_date: to };
                                    })
                                }
                            />
                        </div>
                    </div>

                    {/* Advanced Filters (Division / Periode / Sumber / Users) */}
                    {reportType !== "supervisor" && (
                        <AdvancedFilters
                            filters={filters}
                            setFilters={setFilters}
                            selectedUserIds={selectedUserIds}
                            setSelectedUserIds={setSelectedUserIds}
                            showDivision={true}
                            showPeriode={true}
                            showUser={
                                reportType === "attendance" ||
                                reportType === "logbook" ||
                                reportType === "leave"
                            }
                            showSumberMagang={reportType !== "division"}
                            role="admin"
                            externalUsers={users}
                            externalDivisions={divisions}
                        />
                    )}

                    {/* Context-Specific Secondary Filters */}
                    <div className="row g-2 mb-3">
                        {reportType === "attendance" && (
                            <>
                                <div className="col-md-6">
                                    <label
                                        htmlFor="ar-att-status"
                                        className="form-label small fw-semibold mb-1"
                                    >
                                        Status Kehadiran
                                    </label>
                                    <select
                                        id="ar-att-status"
                                        className="form-select form-select-sm"
                                        value={filters.status}
                                        onChange={(e) =>
                                            setFilters({ ...filters, status: e.target.value })
                                        }
                                    >
                                        <option value="">Semua Status</option>
                                        <option value="present">Hadir Tepat Waktu</option>
                                        <option value="late">Terlambat</option>
                                        <option value="early">Pulang Cepat</option>
                                        <option value="absent">Tidak Hadir</option>
                                    </select>
                                </div>
                                <div className="col-md-6">
                                    <label
                                        htmlFor="ar-work-type"
                                        className="form-label small fw-semibold mb-1"
                                    >
                                        Tipe Kerja
                                    </label>
                                    <select
                                        id="ar-work-type"
                                        className="form-select form-select-sm"
                                        value={filters.work_type}
                                        onChange={(e) =>
                                            setFilters({
                                                ...filters,
                                                work_type: e.target.value,
                                            })
                                        }
                                    >
                                        <option value="">Semua Tipe</option>
                                        <option value="onsite">ONSITE</option>
                                        <option value="offsite">OFFSITE</option>
                                    </select>
                                </div>
                            </>
                        )}

                        {(reportType === "logbook" || reportType === "leave") && (
                            <div className="col-md-4">
                                <label
                                    htmlFor="ar-approval-status"
                                    className="form-label small fw-semibold mb-1"
                                >
                                    Status Review
                                </label>
                                <select
                                    id="ar-approval-status"
                                    className="form-select form-select-sm"
                                    value={filters.approval_status}
                                    onChange={(e) =>
                                        setFilters({
                                            ...filters,
                                            approval_status: e.target.value,
                                        })
                                    }
                                >
                                    <option value="">Semua Status</option>
                                    <option value="approved">Disetujui</option>
                                    <option value="pending">Menunggu</option>
                                    <option value="rejected">Ditolak</option>
                                    {reportType === "logbook" && (
                                        <option value="not_filled">Tidak Mengisi</option>
                                    )}
                                </select>
                            </div>
                        )}

                        {reportType === "leave" && (
                            <div className="col-md-4">
                                <label
                                    htmlFor="ar-leave-type"
                                    className="form-label small fw-semibold mb-1"
                                >
                                    Jenis Izin
                                </label>
                                <select
                                    id="ar-leave-type"
                                    className="form-select form-select-sm"
                                    value={filters.leave_type}
                                    onChange={(e) =>
                                        setFilters({
                                            ...filters,
                                            leave_type: e.target.value,
                                        })
                                    }
                                >
                                    <option value="">Semua Jenis</option>
                                    <option value="izin_sakit">Izin Sakit</option>
                                    <option value="izin_keperluan">Izin Keperluan</option>
                                </select>
                            </div>
                        )}

                        {reportType === "supervisor" && (
                            <>
                                <div className="col-md-6">
                                    <label
                                        htmlFor="ar-sup-select"
                                        className="form-label small fw-semibold mb-1"
                                    >
                                        Supervisor
                                    </label>
                                    <select
                                        id="ar-sup-select"
                                        className="form-select form-select-sm"
                                        value={filters.supervisor_id}
                                        onChange={(e) =>
                                            setFilters({
                                                ...filters,
                                                supervisor_id: e.target.value,
                                            })
                                        }
                                    >
                                        <option value="">Semua Supervisor</option>
                                        {supervisorsList.map((s) => (
                                            <option key={s.id} value={s.id}>
                                                {s.name} ({s.email})
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div className="col-md-6">
                                    <label
                                        htmlFor="ar-sup-div"
                                        className="form-label small fw-semibold mb-1"
                                    >
                                        Divisi Binaan
                                    </label>
                                    <select
                                        id="ar-sup-div"
                                        className="form-select form-select-sm"
                                        value={filters.division_id}
                                        onChange={(e) =>
                                            setFilters({
                                                ...filters,
                                                division_id: e.target.value,
                                            })
                                        }
                                    >
                                        <option value="">Semua Divisi</option>
                                        {divisions.map((d) => (
                                            <option key={d.id} value={d.id}>
                                                {d.name}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </>
                        )}
                    </div>

                    {/* Action Bar */}
                    <div className="d-flex flex-wrap justify-content-end gap-2 pt-3 border-top">
                        {reportData && (
                            <button
                                type="button"
                                className="btn btn-success"
                                onClick={exportReport}
                                disabled={exporting || loading}
                            >
                                {exporting ? (
                                    <>
                                        <Spinner
                                            animation="border"
                                            size="sm"
                                            className="me-2"
                                        />
                                        Mengekspor...
                                    </>
                                ) : (
                                    <>
                                        <i
                                            className="bi bi-file-earmark-excel me-2"
                                            aria-hidden="true"
                                        />
                                        Export Excel
                                    </>
                                )}
                            </button>
                        )}
                        <button
                            type="button"
                            className="btn btn-primary px-4"
                            onClick={() => generateReport()}
                            disabled={loading}
                        >
                            {loading ? (
                                <>
                                    <Spinner
                                        animation="border"
                                        size="sm"
                                        className="me-2"
                                    />
                                    Memuat Laporan...
                                </>
                            ) : (
                                <>
                                    <i className="bi bi-search me-2" aria-hidden="true" />
                                    Generate Laporan
                                </>
                            )}
                        </button>
                    </div>
                </div>
            </div>

            {/* Report Results */}
            {reportData ? (
                <>
                    {renderKpiCards()}

                    <div className="ar-card">
                        <div className="ar-card-header d-flex flex-wrap justify-content-between align-items-center gap-3">
                            <div>
                                <h5 className="mb-1 fs-6 fw-bold">
                                    <i
                                        className={`bi ${activeReportMeta.icon} text-primary me-2`}
                                        aria-hidden="true"
                                    />
                                    Hasil Laporan {activeReportMeta.label}
                                </h5>
                                <div className="d-flex flex-wrap gap-2 align-items-center">
                                    <span className="ar-pill is-neutral">
                                        <i className="bi bi-calendar-range" aria-hidden="true" />
                                        {filters.start_date && filters.end_date
                                            ? `${formatDateDMY(filters.start_date)} s/d ${formatDateDMY(filters.end_date)}`
                                            : "Semua Periode"}
                                    </span>
                                    {filters.division_id && (
                                        <span className="ar-pill is-primary">
                                            {divisions.find(
                                                (d) =>
                                                    d.id ===
                                                    parseInt(filters.division_id, 10),
                                            )?.name || "Divisi"}
                                        </span>
                                    )}
                                    {filters.periode && (
                                        <span className="ar-pill is-neutral">
                                            Periode {filters.periode}
                                        </span>
                                    )}
                                </div>
                            </div>

                            <div className="d-flex align-items-center gap-2 flex-wrap">
                                <div className="input-group input-group-sm" style={{ width: "250px" }}>
                                    <span className="input-group-text">
                                        <i className="bi bi-search" aria-hidden="true" />
                                    </span>
                                    <input
                                        type="search"
                                        className="form-control"
                                        placeholder="Cari di hasil tabel..."
                                        value={tableSearch}
                                        onChange={(e) => {
                                            setTableSearch(e.target.value);
                                            setCurrentPage(1);
                                        }}
                                        aria-label="Cari di hasil tabel laporan"
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Sub-tabs for Summary Report (4 Tabs: Presensi, Logbook, Izin, Performa Supervisor) */}
                        {reportType === "summary" && (
                            <div className="px-3 pt-3">
                                <div
                                    className="au-modal-tabs mb-3"
                                    style={{
                                        gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                                    }}
                                    role="tablist"
                                    aria-label="Tab ringkasan laporan"
                                >
                                    <button
                                        type="button"
                                        role="tab"
                                        aria-selected={activeTab === "attendance"}
                                        className={`au-modal-tab ${
                                            activeTab === "attendance" ? "is-active" : ""
                                        }`}
                                        onClick={() => setActiveTab("attendance")}
                                    >
                                        <i className="bi bi-calendar-check" aria-hidden="true" />
                                        <span>
                                            Presensi ({reportData.data?.attendances?.length || 0})
                                        </span>
                                    </button>
                                    <button
                                        type="button"
                                        role="tab"
                                        aria-selected={activeTab === "logbook"}
                                        className={`au-modal-tab ${
                                            activeTab === "logbook" ? "is-active" : ""
                                        }`}
                                        onClick={() => setActiveTab("logbook")}
                                    >
                                        <i className="bi bi-journal-check" aria-hidden="true" />
                                        <span>
                                            Logbook ({reportData.data?.logbooks?.length || 0})
                                        </span>
                                    </button>
                                    <button
                                        type="button"
                                        role="tab"
                                        aria-selected={activeTab === "leave"}
                                        className={`au-modal-tab ${
                                            activeTab === "leave" ? "is-active" : ""
                                        }`}
                                        onClick={() => setActiveTab("leave")}
                                    >
                                        <i className="bi bi-calendar2-x" aria-hidden="true" />
                                        <span>
                                            Izin / Cuti ({reportData.data?.leaves?.length || 0})
                                        </span>
                                    </button>
                                    <button
                                        type="button"
                                        role="tab"
                                        aria-selected={activeTab === "supervisor"}
                                        className={`au-modal-tab ${
                                            activeTab === "supervisor" ? "is-active" : ""
                                        }`}
                                        onClick={() => setActiveTab("supervisor")}
                                    >
                                        <i className="bi bi-person-badge" aria-hidden="true" />
                                        <span>
                                            Performa Supervisor (
                                            {reportData.data?.supervisor_stats?.length || 0})
                                        </span>
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* Body Content */}
                        <div>
                            {reportType === "attendance" &&
                                renderAttendanceTable(reportData.data)}
                            {reportType === "logbook" &&
                                renderLogbookTable(reportData.data)}
                            {reportType === "leave" &&
                                renderLeaveTable(reportData.data)}
                            {reportType === "division" &&
                                renderDivisionTable(reportData.data)}
                            {reportType === "supervisor" &&
                                renderSupervisorPerformanceTable(reportData.data)}
                            {reportType === "summary" && (
                                <>
                                    {activeTab === "attendance" &&
                                        renderAttendanceTable(
                                            reportData.data?.attendances,
                                        )}
                                    {activeTab === "logbook" &&
                                        renderLogbookTable(reportData.data?.logbooks)}
                                    {activeTab === "leave" &&
                                        renderLeaveTable(reportData.data?.leaves)}
                                    {activeTab === "supervisor" &&
                                        renderSupervisorPerformanceTable(
                                            reportData.data?.supervisor_stats,
                                        )}
                                </>
                            )}
                        </div>
                    </div>
                </>
            ) : (
                !loading && (
                    <div className="ar-card text-center py-5 px-3 text-muted">
                        <i
                            className="bi bi-bar-chart-line fs-1 d-block mb-2 opacity-50"
                            aria-hidden="true"
                        />
                        <p className="mb-1 fw-semibold text-body">
                            Siap Menghasilkan Laporan
                        </p>
                        <p className="small mb-0">
                            Pilih jenis laporan dan rentang tanggal di atas, lalu klik{" "}
                            <strong>Generate Laporan</strong>.
                        </p>
                    </div>
                )
            )}

            {/* Full Review / Rejection Note Detail Modal */}
            <AppModal
                show={Boolean(noteModal)}
                onClose={() => setNoteModal(null)}
                title={noteModal?.title || "Detail Catatan Review"}
                subtitle={noteModal?.summary || ""}
                icon="bi-chat-left-text-fill"
                tone="primary"
                size="md"
                footer={
                    <button
                        type="button"
                        className="btn btn-primary btn-compact-mobile"
                        onClick={() => setNoteModal(null)}
                    >
                        Tutup
                    </button>
                }
            >
                {noteModal && (
                    <div className="d-flex flex-column gap-3">
                        <div className="au-surface-box p-3">
                            <div className="row g-2 small">
                                <div className="col-6">
                                    <div className="text-muted">Karyawan</div>
                                    <div className="fw-semibold">
                                        {noteModal.targetUser || "-"}
                                    </div>
                                </div>
                                <div className="col-6">
                                    <div className="text-muted">Reviewer</div>
                                    <div className="fw-semibold">
                                        {noteModal.reviewerName || "-"}{" "}
                                        {noteModal.reviewerRole && (
                                            <span className="text-muted fw-normal">
                                                ({noteModal.reviewerRole === "admin" ? "Admin" : "Supervisor"})
                                            </span>
                                        )}
                                    </div>
                                </div>
                                {noteModal.reviewedAt && (
                                    <div className="col-12">
                                        <div className="text-muted">Waktu Review</div>
                                        <div className="fw-semibold">
                                            {formatDateTimeID(noteModal.reviewedAt)}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                        <div>
                            <div className="small fw-semibold text-secondary mb-1">
                                Isi Catatan / Alasan Lengkap
                            </div>
                            <div
                                className="au-surface-box p-3 small"
                                style={{
                                    whiteSpace: "pre-wrap",
                                    overflowWrap: "anywhere",
                                    lineHeight: 1.6,
                                }}
                            >
                                {noteModal.note}
                            </div>
                        </div>
                    </div>
                )}
            </AppModal>
        </div>
    );
};

export default AdminReports;

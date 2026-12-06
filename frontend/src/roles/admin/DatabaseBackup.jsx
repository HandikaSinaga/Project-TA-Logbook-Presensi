import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
    Card,
    Row,
    Col,
    Table,
    Form,
    InputGroup,
    Spinner,
    Badge,
} from "react-bootstrap";
import toast from "react-hot-toast";
import axiosInstance from "../../utils/axiosInstance";
import { formatDateTimeDMY, formatDateRangeDMY } from "../../utils/dateUtils";
import {
    DATE_PRESETS_ADMIN,
    getDatePresetRange,
    detectDatePreset,
    normalizeDateBounds,
} from "../../utils/filterUtils";
import AppModal from "../../components/common/AppModal";
import FilterBar from "../../components/common/FilterBar";
import HistoryPagination from "../../components/common/HistoryPagination";
import "../../assets/styles/DatabaseBackup.css";

const DAY_OPTIONS = [
    { value: 0, label: "Minggu" },
    { value: 1, label: "Senin" },
    { value: 2, label: "Selasa" },
    { value: 3, label: "Rabu" },
    { value: 4, label: "Kamis" },
    { value: 5, label: "Jumat" },
    { value: 6, label: "Sabtu" },
];

const formatBytes = (bytes) => {
    const num = Number(bytes || 0);
    if (num < 1024) return `${num} B`;
    if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
    if (num < 1024 * 1024 * 1024) return `${(num / (1024 * 1024)).toFixed(2)} MB`;
    return `${(num / (1024 * 1024 * 1024)).toFixed(2)} GB`;
};

const formatDateTime = (iso) => formatDateTimeDMY(iso);

const formatRelativeAge = (iso) => {
    if (!iso) return "Belum ada backup";
    const diffMs = Date.now() - new Date(iso).getTime();
    if (Number.isNaN(diffMs) || diffMs < 0) return "Baru saja";
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return "Baru saja";
    if (mins < 60) return `${mins} menit lalu`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours} jam lalu`;
    const days = Math.floor(hours / 24);
    return `${days} hari lalu`;
};

const stripBackupExt = (filename = "") =>
    String(filename)
        .replace(/\.sql\.gz$/i, "")
        .replace(/\.sql$/i, "");

const getBackupExt = (filename = "") =>
    String(filename).toLowerCase().endsWith(".sql.gz") ? ".sql.gz" : ".sql";

const getTypeMeta = (type) => {
    if (type === "scheduled") {
        return { cls: "bg-primary", label: "Otomatis", icon: "bi-clock-history" };
    }
    if (type === "pre_restore") {
        return { cls: "bg-warning", label: "Pre-Restore", icon: "bi-shield-check" };
    }
    if (type === "uploaded") {
        return { cls: "bg-secondary", label: "Unggahan", icon: "bi-cloud-arrow-up" };
    }
    return { cls: "bg-success", label: "Manual", icon: "bi-person-check" };
};

const AUDIT_ACTION_OPTIONS = [
    { value: "CREATE_BACKUP", label: "Buat Backup" },
    { value: "SCHEDULED_BACKUP", label: "Backup Otomatis" },
    { value: "TEST_SCHEDULED_BACKUP", label: "Uji Jadwal" },
    { value: "DOWNLOAD_BACKUP", label: "Unduh Snapshot" },
    { value: "RENAME_BACKUP", label: "Ubah Nama" },
    { value: "UPLOAD_VAULT", label: "Unggah ke Vault" },
    { value: "VERIFY_INTEGRITY", label: "Verifikasi SHA-256" },
    { value: "RESTORE_SERVER", label: "Restore (Server)" },
    { value: "RESTORE_UPLOAD", label: "Restore (Upload)" },
    { value: "DELETE_BACKUP", label: "Hapus Snapshot" },
    { value: "UPDATE_SCHEDULE", label: "Ubah Jadwal" },
    { value: "BLOCKED_SQL_POLICY", label: "Diblokir Firewall SQL" },
    { value: "BLOCKED_IDENTICAL_RESTORE", label: "Restore Identik Ditolak" },
    { value: "BLOCKED_CORRUPT_BACKUP", label: "File Korup Diblokir" },
    { value: "BLOCKED_DUPLICATE_BACKUP", label: "Duplikat Ditolak" },
    { value: "BLOCKED_UPLOAD_DUPLICATE", label: "Unggahan Duplikat" },
    { value: "FAILED_ADMIN_PASSWORD", label: "Password Admin Salah" },
    { value: "FAILED_AUTH_LOCKOUT", label: "Kunci Brute-Force" },
];

const AUDIT_ACTION_LABELS = Object.fromEntries(
    AUDIT_ACTION_OPTIONS.map((o) => [o.value, o.label]),
);

const TYPE_LABELS = {
    manual: "Manual",
    scheduled: "Otomatis",
    pre_restore: "Pre-Restore",
    uploaded: "Unggahan",
};

const AUDIT_STATUS_LABELS = {
    success: "Berhasil",
    blocked: "Diblokir",
    failed: "Gagal",
};

const getAuditMeta = (action, status) => {
    const tone =
        status === "blocked"
            ? "bg-warning"
            : status === "failed"
              ? "bg-danger"
              : "bg-success";
    const statusLabel = AUDIT_STATUS_LABELS[status] || "Berhasil";
    return {
        label: AUDIT_ACTION_LABELS[action] || action,
        tone,
        statusLabel,
    };
};

const DatabaseBackup = () => {
    const [loading, setLoading] = useState(true);
    const [overview, setOverview] = useState(null);
    const [activeTab, setActiveTab] = useState("backups"); // "backups" | "schedule" | "tables" | "audit"

    // Snapshot List server-side filters & pagination
    const [backups, setBackups] = useState([]);
    const [backupsLoading, setBackupsLoading] = useState(false);
    const [backupPage, setBackupPage] = useState(1);
    const [backupLimit, setBackupLimit] = useState(10);
    const [backupPagination, setBackupPagination] = useState({
        page: 1,
        limit: 10,
        total_records: 0,
        total_pages: 1,
    });
    const [typeFilter, setTypeFilter] = useState("all");
    const [formatFilter, setFormatFilter] = useState("all");
    const [searchQuery, setSearchQuery] = useState("");
    const [debouncedBackupSearch, setDebouncedBackupSearch] = useState("");
    const [backupDateRange, setBackupDateRange] = useState({ from: "", to: "" });

    // Audit Log server-side filters & pagination
    const [auditLogs, setAuditLogs] = useState([]);
    const [auditLoading, setAuditLoading] = useState(false);
    const [auditPage, setAuditPage] = useState(1);
    const [auditLimit, setAuditLimit] = useState(20);
    const [auditPagination, setAuditPagination] = useState({
        page: 1,
        limit: 20,
        total_records: 0,
        total_pages: 1,
    });
    const [auditStatusFilter, setAuditStatusFilter] = useState("all");
    const [auditActionFilter, setAuditActionFilter] = useState("all");
    const [auditSearch, setAuditSearch] = useState("");
    const [debouncedAuditSearch, setDebouncedAuditSearch] = useState("");
    const [auditDateRange, setAuditDateRange] = useState({ from: "", to: "" });

    // Table Inspector search
    const [tableSearch, setTableSearch] = useState("");

    // Per-file verification cache & action states
    const [verifyMap, setVerifyMap] = useState({});
    const [busyAction, setBusyAction] = useState({ type: null, id: null });

    // Create Backup Modal
    const [showCreateModal, setShowCreateModal] = useState(false);
    const [createForm, setCreateForm] = useState({
        custom_name: "",
        format: "sql.gz",
        scope: "full",
        tables: [],
        note: "",
    });
    const [creating, setCreating] = useState(false);

    // Rename Snapshot Modal
    const [renameModal, setRenameModal] = useState({
        show: false,
        backup: null,
        newName: "",
        note: "",
    });
    const [renaming, setRenaming] = useState(false);

    // Table Inspector Selection
    const [pickedTables, setPickedTables] = useState([]);

    // Restore / Upload Modal
    const [restoreModal, setRestoreModal] = useState({
        show: false,
        mode: "server", // "server" | "upload"
        uploadIntent: "vault", // "vault" (save to snapshot list safely) | "restore" (restore immediately)
        backup: null,
    });
    const [restoreConfirmText, setRestoreConfirmText] = useState("");
    const [restorePassword, setRestorePassword] = useState("");
    const [showRestorePwd, setShowRestorePwd] = useState(false);
    const [restoreFile, setRestoreFile] = useState(null);
    const [uploadCustomName, setUploadCustomName] = useState("");
    const [uploadNote, setUploadNote] = useState("");
    const [restoring, setRestoring] = useState(false);
    const fileInputRef = useRef(null);

    // Strict Case-Sensitive Typed Delete Modal + Admin Password Re-Auth
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deleteConfirmText, setDeleteConfirmText] = useState("");
    const [deletePassword, setDeletePassword] = useState("");
    const [showDeletePwd, setShowDeletePwd] = useState(false);

    // Schedule Form
    const [scheduleForm, setScheduleForm] = useState({
        backup_auto_enabled: false,
        backup_schedule_frequency: "daily",
        backup_schedule_time: "02:00",
        backup_schedule_day: 0,
        backup_retention_count: 7,
        backup_compress: true,
    });
    const [savingSchedule, setSavingSchedule] = useState(false);
    const [runningTestSchedule, setRunningTestSchedule] = useState(false);

    useEffect(() => {
        const t = setTimeout(
            () => setDebouncedBackupSearch(searchQuery.trim()),
            300,
        );
        return () => clearTimeout(t);
    }, [searchQuery]);

    useEffect(() => {
        const t = setTimeout(
            () => setDebouncedAuditSearch(auditSearch.trim()),
            300,
        );
        return () => clearTimeout(t);
    }, [auditSearch]);

    const fetchBackups = useCallback(async () => {
        try {
            setBackupsLoading(true);
            const params = {
                page: backupPage,
                limit: backupLimit,
                type: typeFilter,
                format: formatFilter,
            };
            if (debouncedBackupSearch) params.search = debouncedBackupSearch;
            if (backupDateRange.from) params.start_date = backupDateRange.from;
            if (backupDateRange.to) params.end_date = backupDateRange.to;

            const res = await axiosInstance.get("/admin/backups", { params });
            if (res.data?.success) {
                setBackups(res.data.data || []);
                if (res.data.pagination) {
                    setBackupPagination(res.data.pagination);
                }
            }
        } catch (err) {
            toast.error(
                err.response?.data?.message || "Gagal memuat daftar snapshot",
            );
        } finally {
            setBackupsLoading(false);
        }
    }, [
        backupPage,
        backupLimit,
        typeFilter,
        formatFilter,
        debouncedBackupSearch,
        backupDateRange.from,
        backupDateRange.to,
    ]);

    const fetchAuditLogs = useCallback(async () => {
        try {
            setAuditLoading(true);
            const params = {
                page: auditPage,
                limit: auditLimit,
            };
            if (auditStatusFilter && auditStatusFilter !== "all") {
                params.status = auditStatusFilter;
            }
            if (auditActionFilter && auditActionFilter !== "all") {
                params.action = auditActionFilter;
            }
            if (debouncedAuditSearch) params.search = debouncedAuditSearch;
            if (auditDateRange.from) params.start_date = auditDateRange.from;
            if (auditDateRange.to) params.end_date = auditDateRange.to;

            const res = await axiosInstance.get("/admin/backups/audit-logs", {
                params,
            });
            if (res.data?.success) {
                setAuditLogs(res.data.data || []);
                if (res.data.pagination) {
                    setAuditPagination(res.data.pagination);
                }
            }
        } catch (err) {
            toast.error(
                err.response?.data?.message || "Gagal memuat log audit keamanan",
            );
        } finally {
            setAuditLoading(false);
        }
    }, [
        auditPage,
        auditLimit,
        auditStatusFilter,
        auditActionFilter,
        debouncedAuditSearch,
        auditDateRange.from,
        auditDateRange.to,
    ]);

    const fetchOverview = useCallback(
        async (silent = false) => {
            try {
                if (!silent) setLoading(true);
                const res = await axiosInstance.get("/admin/backups/overview");
                if (res.data?.success) {
                    const data = res.data.data;
                    setOverview(data);
                    if (data.schedule) {
                        setScheduleForm(data.schedule);
                    }
                }
            } catch (err) {
                toast.error(
                    err.response?.data?.message ||
                        "Gagal memuat data backup database",
                );
            } finally {
                setLoading(false);
            }
        },
        [],
    );

    const refreshAll = useCallback(async () => {
        await Promise.all([fetchOverview(true), fetchBackups(), fetchAuditLogs()]);
    }, [fetchOverview, fetchBackups, fetchAuditLogs]);

    useEffect(() => {
        fetchOverview();
    }, [fetchOverview]);

    useEffect(() => {
        fetchBackups();
    }, [fetchBackups]);

    useEffect(() => {
        if (activeTab === "audit") {
            fetchAuditLogs();
        }
    }, [activeTab, fetchAuditLogs]);

    const dbStats = overview?.database || {};
    const storageStats = overview?.storage || {};
    const auditSummary = overview?.auditSummary || { total: 0, blockedCount: 0, failedCount: 0 };
    const maxUploadMb = overview?.security?.maxUploadMb || 200;
    const schedule = overview?.schedule || scheduleForm;
    const baseTables = useMemo(
        () =>
            (dbStats.tables || []).filter(
                (t) => t.tableType === "BASE TABLE" || !t.tableType,
            ),
        [dbStats.tables],
    );

    const filteredTables = useMemo(() => {
        const q = tableSearch.trim().toLowerCase();
        if (!q) return baseTables;
        return baseTables.filter(
            (t) =>
                t.name?.toLowerCase().includes(q) ||
                t.engine?.toLowerCase().includes(q),
        );
    }, [baseTables, tableSearch]);

    // FilterBar presets & active chips for Snapshots
    const backupActivePreset = useMemo(
        () =>
            detectDatePreset(
                backupDateRange.from,
                backupDateRange.to,
                DATE_PRESETS_ADMIN,
            ),
        [backupDateRange.from, backupDateRange.to],
    );

    const handleBackupPresetSelect = (presetId) => {
        const range = getDatePresetRange(presetId);
        setBackupDateRange(range);
        setBackupPage(1);
    };

    const handleResetBackupFilters = () => {
        setTypeFilter("all");
        setFormatFilter("all");
        setSearchQuery("");
        setBackupDateRange({ from: "", to: "" });
        setBackupPage(1);
    };

    const backupActiveChips = useMemo(() => {
        const chips = [];
        if (backupDateRange.from || backupDateRange.to) {
            chips.push({
                key: "date",
                label: `Tanggal: ${formatDateRangeDMY(
                    backupDateRange.from,
                    backupDateRange.to,
                )}`,
                onRemove: () => {
                    setBackupDateRange({ from: "", to: "" });
                    setBackupPage(1);
                },
            });
        }
        if (typeFilter !== "all") {
            chips.push({
                key: "type",
                label: `Tipe: ${TYPE_LABELS[typeFilter] || typeFilter}`,
                onRemove: () => {
                    setTypeFilter("all");
                    setBackupPage(1);
                },
            });
        }
        if (formatFilter !== "all") {
            chips.push({
                key: "format",
                label: `Format: ${formatFilter.toUpperCase()}`,
                onRemove: () => {
                    setFormatFilter("all");
                    setBackupPage(1);
                },
            });
        }
        if (searchQuery.trim()) {
            chips.push({
                key: "search",
                label: `Cari: "${searchQuery.trim()}"`,
                onRemove: () => {
                    setSearchQuery("");
                    setBackupPage(1);
                },
            });
        }
        return chips;
    }, [backupDateRange, typeFilter, formatFilter, searchQuery]);

    // FilterBar presets & active chips for Audit Logs
    const auditActivePreset = useMemo(
        () =>
            detectDatePreset(
                auditDateRange.from,
                auditDateRange.to,
                DATE_PRESETS_ADMIN,
            ),
        [auditDateRange.from, auditDateRange.to],
    );

    const handleAuditPresetSelect = (presetId) => {
        const range = getDatePresetRange(presetId);
        setAuditDateRange(range);
        setAuditPage(1);
    };

    const handleResetAuditFilters = () => {
        setAuditStatusFilter("all");
        setAuditActionFilter("all");
        setAuditSearch("");
        setAuditDateRange({ from: "", to: "" });
        setAuditPage(1);
    };

    const auditActiveChips = useMemo(() => {
        const chips = [];
        if (auditDateRange.from || auditDateRange.to) {
            chips.push({
                key: "date",
                label: `Tanggal: ${formatDateRangeDMY(
                    auditDateRange.from,
                    auditDateRange.to,
                )}`,
                onRemove: () => {
                    setAuditDateRange({ from: "", to: "" });
                    setAuditPage(1);
                },
            });
        }
        if (auditStatusFilter !== "all") {
            chips.push({
                key: "status",
                label: `Status: ${
                    AUDIT_STATUS_LABELS[auditStatusFilter] || auditStatusFilter
                }`,
                onRemove: () => {
                    setAuditStatusFilter("all");
                    setAuditPage(1);
                },
            });
        }
        if (auditActionFilter !== "all") {
            chips.push({
                key: "action",
                label: `Aktivitas: ${
                    AUDIT_ACTION_LABELS[auditActionFilter] || auditActionFilter
                }`,
                onRemove: () => {
                    setAuditActionFilter("all");
                    setAuditPage(1);
                },
            });
        }
        if (auditSearch.trim()) {
            chips.push({
                key: "search",
                label: `Cari: "${auditSearch.trim()}"`,
                onRemove: () => {
                    setAuditSearch("");
                    setAuditPage(1);
                },
            });
        }
        return chips;
    }, [auditDateRange, auditStatusFilter, auditActionFilter, auditSearch]);

    const healthStatus = useMemo(() => {
        const last = storageStats.lastBackup;
        if (!last) {
            return {
                healthy: false,
                title: "Belum Ada Snapshot Backup Database",
                desc: "Buat backup pertama sekarang untuk melindungi seluruh data presensi, logbook, dan perijinan.",
            };
        }
        const ageHours =
            (Date.now() - new Date(last.createdAt).getTime()) / 3600000;
        const maxHours =
            schedule.backup_auto_enabled &&
            schedule.backup_schedule_frequency === "weekly"
                ? 24 * 8
                : 24 * 7;

        if (ageHours > maxHours) {
            return {
                healthy: false,
                title: "Disarankan Membuat Backup Baru",
                desc: `Backup terakhir dibuat ${formatRelativeAge(
                    last.createdAt,
                )}. Buat snapshot terbaru atau aktifkan jadwal otomatis.`,
            };
        }

        return {
            healthy: true,
            title: "Perlindungan Backup Database Aktif & Aman",
            desc: `Backup terakhir ${formatRelativeAge(
                last.createdAt,
            )} (${formatDateTime(last.createdAt)} WIB) • ${formatBytes(
                last.sizeBytes,
            )}.`,
        };
    }, [storageStats.lastBackup, schedule]);

    const openCreateModal = (presetTables = []) => {
        setCreateForm({
            custom_name: "",
            format: "sql.gz",
            scope: presetTables.length > 0 ? "custom" : "full",
            tables: presetTables,
            note: "",
        });
        setShowCreateModal(true);
    };

    const handleCreateBackup = async (e) => {
        e.preventDefault();
        if (createForm.scope === "custom" && createForm.tables.length === 0) {
            toast.error("Pilih minimal 1 tabel untuk backup kustom");
            return;
        }
        try {
            setCreating(true);
            const res = await axiosInstance.post("/admin/backups", createForm);
            if (res.data?.success) {
                toast.success(
                    res.data.message ||
                        `Backup berhasil dibuat (${res.data.data.filename})`,
                );
                setShowCreateModal(false);
                setPickedTables([]);
                await refreshAll();
            }
        } catch (err) {
            toast.error(
                err.response?.data?.message || "Gagal membuat backup database",
            );
        } finally {
            setCreating(false);
        }
    };

    const openRenameModal = (backup) => {
        setRenameModal({
            show: true,
            backup,
            newName: stripBackupExt(backup.filename),
            note: backup.note || "",
        });
    };

    const handleRenameSubmit = async (e) => {
        e.preventDefault();
        if (!renameModal.backup) return;
        const clean = renameModal.newName.trim();
        if (!clean) {
            toast.error("Nama file snapshot tidak boleh kosong");
            return;
        }
        try {
            setRenaming(true);
            const res = await axiosInstance.patch(
                `/admin/backups/${encodeURIComponent(
                    renameModal.backup.filename,
                )}/rename`,
                {
                    new_name: clean,
                    note: renameModal.note,
                },
            );
            if (res.data?.success) {
                const oldKey = renameModal.backup.filename;
                const newKey = res.data.data.filename;
                if (oldKey !== newKey) {
                    setVerifyMap((prev) => {
                        if (!prev[oldKey]) return prev;
                        const next = { ...prev, [newKey]: prev[oldKey] };
                        delete next[oldKey];
                        return next;
                    });
                }
                toast.success(res.data.message || "Snapshot berhasil diubah");
                setRenameModal({ show: false, backup: null, newName: "", note: "" });
                await refreshAll();
            }
        } catch (err) {
            toast.error(
                err.response?.data?.message || "Gagal mengubah nama snapshot",
            );
        } finally {
            setRenaming(false);
        }
    };

    const handleDownload = async (filename) => {
        try {
            setBusyAction({ type: "download", id: filename });
            const res = await axiosInstance.get(
                `/admin/backups/${encodeURIComponent(filename)}/download`,
                { responseType: "blob" },
            );
            const blobUrl = window.URL.createObjectURL(new Blob([res.data]));
            const link = document.createElement("a");
            link.href = blobUrl;
            link.setAttribute("download", filename);
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.URL.revokeObjectURL(blobUrl);
            toast.success(`Mengunduh ${filename}`);
        } catch {
            toast.error("Gagal mengunduh file backup");
        } finally {
            setBusyAction({ type: null, id: null });
        }
    };

    const handleVerify = async (filename) => {
        try {
            setBusyAction({ type: "verify", id: filename });
            const res = await axiosInstance.post(
                `/admin/backups/${encodeURIComponent(filename)}/verify`,
            );
            if (res.data?.success) {
                const data = res.data.data;
                setVerifyMap((prev) => ({ ...prev, [filename]: data }));
                if (data.valid) {
                    toast.success(
                        `Integritas valid (${data.statementCount} perintah SQL, SHA-256 cocok)`,
                    );
                } else {
                    toast.error(data.errorReason || "File backup tidak valid");
                }
                await refreshAll();
            }
        } catch (err) {
            toast.error(
                err.response?.data?.message || "Gagal memverifikasi backup",
            );
        } finally {
            setBusyAction({ type: null, id: null });
        }
    };

    const openServerRestore = (backup) => {
        setRestoreConfirmText("");
        setRestorePassword("");
        setShowRestorePwd(false);
        setRestoreFile(null);
        setUploadCustomName("");
        setUploadNote("");
        setRestoreModal({
            show: true,
            mode: "server",
            uploadIntent: "restore",
            backup,
        });
    };

    const openUploadModal = (intent = "vault") => {
        setRestoreConfirmText("");
        setRestorePassword("");
        setShowRestorePwd(false);
        setRestoreFile(null);
        setUploadCustomName("");
        setUploadNote("");
        setRestoreModal({
            show: true,
            mode: "upload",
            uploadIntent: intent,
            backup: null,
        });
    };

    // Strict case-sensitive checks (NO .toUpperCase() bypass)
    const isRestorePhraseExact = restoreConfirmText.trim() === "RESTORE";
    const isRestorePhraseWrongCase =
        restoreConfirmText.trim().length > 0 &&
        restoreConfirmText.trim().toUpperCase() === "RESTORE" &&
        !isRestorePhraseExact;

    const isDeletePhraseExact = deleteConfirmText.trim() === "HAPUS";
    const isDeletePhraseWrongCase =
        deleteConfirmText.trim().length > 0 &&
        deleteConfirmText.trim().toUpperCase() === "HAPUS" &&
        !isDeletePhraseExact;

    const handleRestoreOrUploadSubmit = async (e) => {
        e.preventDefault();

        const needsRestoreConfirm =
            restoreModal.mode === "server" ||
            restoreModal.uploadIntent === "restore";

        if (needsRestoreConfirm && !isRestorePhraseExact) {
            toast.error('Ketik persis "RESTORE" (huruf besar semua, case-sensitive)');
            return;
        }
        if (needsRestoreConfirm && !restorePassword) {
            toast.error("Masukkan password akun Admin untuk verifikasi keamanan");
            return;
        }
        if (restoreModal.mode === "upload" && !restoreFile) {
            toast.error("Pilih file .sql atau .sql.gz terlebih dahulu");
            return;
        }

        try {
            setRestoring(true);
            let res;
            if (restoreModal.mode === "server") {
                res = await axiosInstance.post(
                    `/admin/backups/${encodeURIComponent(
                        restoreModal.backup.filename,
                    )}/restore`,
                    {
                        confirm: restoreConfirmText.trim(),
                        password: restorePassword,
                    },
                );
            } else if (restoreModal.uploadIntent === "vault") {
                const fd = new FormData();
                fd.append("file", restoreFile);
                if (uploadCustomName.trim()) {
                    fd.append("custom_name", uploadCustomName.trim());
                }
                if (uploadNote.trim()) {
                    fd.append("note", uploadNote.trim());
                }
                res = await axiosInstance.post("/admin/backups/upload", fd, {
                    headers: { "Content-Type": "multipart/form-data" },
                });
            } else {
                const fd = new FormData();
                fd.append("file", restoreFile);
                fd.append("confirm", restoreConfirmText.trim());
                fd.append("password", restorePassword);
                res = await axiosInstance.post(
                    "/admin/backups/restore-upload",
                    fd,
                    { headers: { "Content-Type": "multipart/form-data" } },
                );
            }

            if (res.data?.success) {
                toast.success(
                    res.data.message || "Operasi backup berhasil dijalankan",
                    { duration: 5500 },
                );
                setRestoreModal({
                    show: false,
                    mode: "server",
                    uploadIntent: "vault",
                    backup: null,
                });
                setRestoreConfirmText("");
                setRestorePassword("");
                setRestoreFile(null);
                setUploadCustomName("");
                setUploadNote("");
                await refreshAll();
            }
        } catch (err) {
            toast.error(
                err.response?.data?.message || "Gagal memproses operasi backup",
                { duration: 5500 },
            );
        } finally {
            setRestoring(false);
        }
    };

    const openDeleteModal = (backup) => {
        setDeleteConfirmText("");
        setDeletePassword("");
        setShowDeletePwd(false);
        setDeleteTarget(backup);
    };

    const handleConfirmDelete = async (e) => {
        e.preventDefault();
        if (!deleteTarget) return;
        if (!isDeletePhraseExact) {
            toast.error('Ketik persis "HAPUS" (huruf besar semua, case-sensitive)');
            return;
        }
        if (!deletePassword) {
            toast.error("Masukkan password akun Admin untuk verifikasi keamanan");
            return;
        }
        try {
            setBusyAction({ type: "delete", id: deleteTarget.filename });
            const res = await axiosInstance.delete(
                `/admin/backups/${encodeURIComponent(deleteTarget.filename)}`,
                {
                    data: {
                        confirm: deleteConfirmText.trim(),
                        password: deletePassword,
                    },
                },
            );
            toast.success(
                res.data?.message || `Snapshot ${deleteTarget.filename} dihapus`,
            );
            setDeleteTarget(null);
            setDeleteConfirmText("");
            setDeletePassword("");
            await refreshAll();
        } catch (err) {
            toast.error(
                err.response?.data?.message || "Gagal menghapus file backup",
            );
        } finally {
            setBusyAction({ type: null, id: null });
        }
    };

    const handleSaveSchedule = async (e) => {
        e.preventDefault();
        try {
            setSavingSchedule(true);
            const res = await axiosInstance.put(
                "/admin/backups/schedule",
                scheduleForm,
            );
            if (res.data?.success) {
                toast.success(res.data.message);
                await refreshAll();
            }
        } catch (err) {
            toast.error(
                err.response?.data?.message ||
                    "Gagal menyimpan jadwal backup otomatis",
            );
        } finally {
            setSavingSchedule(false);
        }
    };

    const handleRunScheduledNow = async () => {
        try {
            setRunningTestSchedule(true);
            const res = await axiosInstance.post(
                "/admin/backups/run-scheduled-now",
            );
            if (res.data?.success) {
                toast.success(res.data.message);
                await refreshAll();
            }
        } catch (err) {
            toast.error(
                err.response?.data?.message ||
                    "Gagal menjalankan uji backup terjadwal",
            );
        } finally {
            setRunningTestSchedule(false);
        }
    };

    const toggleCreateTable = (tableName) => {
        setCreateForm((prev) => ({
            ...prev,
            tables: prev.tables.includes(tableName)
                ? prev.tables.filter((t) => t !== tableName)
                : [...prev.tables, tableName],
        }));
    };

    const togglePickedTable = (tableName) => {
        setPickedTables((prev) =>
            prev.includes(tableName)
                ? prev.filter((t) => t !== tableName)
                : [...prev, tableName],
        );
    };

    const scheduleSummaryLabel = schedule.backup_auto_enabled
        ? schedule.backup_schedule_frequency === "weekly"
            ? `Mingguan (${
                  DAY_OPTIONS.find(
                      (d) => d.value === schedule.backup_schedule_day,
                  )?.label || "Minggu"
              }, ${schedule.backup_schedule_time} WIB)`
            : `Harian (${schedule.backup_schedule_time} WIB)`
        : "Nonaktif";

    const needsRestoreConfirmation =
        restoreModal.mode === "server" ||
        restoreModal.uploadIntent === "restore";

    return (
        <div className="db-backup-page">
            {/* Page Header */}
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                <div>
                    <h1 className="page-title mb-1">
                        <i
                            className="bi bi-database-down text-primary me-2"
                            aria-hidden="true"
                        />
                        Backup Database
                    </h1>
                    <p className="text-muted small mb-0">
                        Cadangkan, ubah nama, jadwalkan otomatis, verifikasi
                        integritas SHA-256, dan pulihkan database MySQL dengan
                        aman
                    </p>
                </div>
                <div className="d-flex flex-wrap gap-2">
                    <button
                        type="button"
                        className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center gap-1"
                        onClick={() => openUploadModal("vault")}
                    >
                        <i className="bi bi-upload" aria-hidden="true" />
                        <span>Unggah / Restore File</span>
                    </button>
                    <button
                        type="button"
                        className="btn btn-sm btn-primary d-inline-flex align-items-center gap-1"
                        onClick={() => openCreateModal([])}
                    >
                        <i className="bi bi-plus-circle" aria-hidden="true" />
                        <span>Buat Backup Sekarang</span>
                    </button>
                </div>
            </div>

            {loading && !overview ? (
                <div className="text-center py-5">
                    <Spinner animation="border" variant="primary" />
                    <p className="text-muted small mt-2 mb-0">
                        Memuat status database &amp; riwayat backup...
                    </p>
                </div>
            ) : (
                <>
                    {/* Backup Health Banner */}
                    <div
                        className={`db-health-banner ${
                            healthStatus.healthy ? "is-healthy" : "is-warning"
                        }`}
                    >
                        <div className="d-flex align-items-center gap-3 min-w-0">
                            <span className="db-health-icon" aria-hidden="true">
                                <i
                                    className={`bi ${
                                        healthStatus.healthy
                                            ? "bi-shield-fill-check"
                                            : "bi-shield-exclamation"
                                    }`}
                                />
                            </span>
                            <div className="min-w-0">
                                <div className="fw-bold small">
                                    {healthStatus.title}
                                </div>
                                <div className="small opacity-75">
                                    {healthStatus.desc}
                                </div>
                            </div>
                        </div>
                        <div className="d-flex flex-wrap gap-2 align-items-center">
                            <span className="badge bg-dark bg-opacity-10 text-reset">
                                <i
                                    className="bi bi-hdd-network me-1"
                                    aria-hidden="true"
                                />
                                {dbStats.databaseName || "-"}
                            </span>
                            <span className="badge bg-dark bg-opacity-10 text-reset">
                                <i
                                    className="bi bi-clock-history me-1"
                                    aria-hidden="true"
                                />
                                Jadwal: {scheduleSummaryLabel}
                            </span>
                        </div>
                    </div>

                    {/* 4 Unified Solid KPI Summary Cards */}
                    <Row className="g-3 mb-3">
                        <Col xs={6} lg={3}>
                            <div className="kpi-card kpi-blue h-100">
                                <div className="kpi-card-body">
                                    <div className="min-w-0">
                                        <div className="kpi-card-value" style={{ fontSize: "1.3rem" }}>
                                            {storageStats.lastBackup
                                                ? formatRelativeAge(
                                                      storageStats.lastBackup.createdAt,
                                                  )
                                                : "Belum ada"}
                                        </div>
                                        <p className="kpi-card-label">Backup Terakhir</p>
                                        <div className="kpi-card-meta">
                                            {storageStats.lastBackup
                                                ? `${formatDateTime(
                                                      storageStats.lastBackup.createdAt,
                                                  )} WIB`
                                                : "Klik Buat Backup Sekarang"}
                                        </div>
                                    </div>
                                    <span className="kpi-card-icon" aria-hidden="true">
                                        <i className="bi bi-clock-history" />
                                    </span>
                                </div>
                            </div>
                        </Col>

                        <Col xs={6} lg={3}>
                            <div className="kpi-card kpi-slate h-100">
                                <div className="kpi-card-body">
                                    <div className="min-w-0">
                                        <div className="kpi-card-value tabular-nums" style={{ fontSize: "1.3rem" }}>
                                            {storageStats.totalBackups || 0} file
                                        </div>
                                        <p className="kpi-card-label">Total Snapshot</p>
                                        <div className="kpi-card-meta tabular-nums">
                                            Penyimpanan: {formatBytes(storageStats.totalBytes)}
                                        </div>
                                    </div>
                                    <span className="kpi-card-icon" aria-hidden="true">
                                        <i className="bi bi-archive-fill" />
                                    </span>
                                </div>
                            </div>
                        </Col>

                        <Col xs={6} lg={3}>
                            <div className="kpi-card kpi-green h-100">
                                <div className="kpi-card-body">
                                    <div className="min-w-0">
                                        <div className="kpi-card-value tabular-nums" style={{ fontSize: "1.3rem" }}>
                                            {formatBytes(dbStats.totalBytes)}
                                        </div>
                                        <p className="kpi-card-label">Ukuran Database</p>
                                        <div className="kpi-card-meta tabular-nums">
                                            {dbStats.tableCount || 0} tabel •{" "}
                                            {(dbStats.totalRows || 0).toLocaleString("id-ID")} baris
                                        </div>
                                    </div>
                                    <span className="kpi-card-icon" aria-hidden="true">
                                        <i className="bi bi-hdd-stack-fill" />
                                    </span>
                                </div>
                            </div>
                        </Col>

                        <Col xs={6} lg={3}>
                            <div
                                className={`kpi-card ${schedule.backup_auto_enabled ? "kpi-green" : "kpi-orange"} h-100`}
                            >
                                <div className="kpi-card-body">
                                    <div className="min-w-0">
                                        <div className="kpi-card-value" style={{ fontSize: "1.3rem" }}>
                                            {schedule.backup_auto_enabled ? "Aktif" : "Nonaktif"}
                                        </div>
                                        <p className="kpi-card-label">Jadwal Otomatis</p>
                                        <div className="kpi-card-meta">
                                            Retensi: simpan {schedule.backup_retention_count} terakhir
                                        </div>
                                    </div>
                                    <span className="kpi-card-icon" aria-hidden="true">
                                        <i className="bi bi-calendar2-check-fill" />
                                    </span>
                                </div>
                            </div>
                        </Col>
                    </Row>

                    {/* Navigation Tabs */}
                    <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                        <div className="db-tabs" role="tablist">
                            <button
                                type="button"
                                role="tab"
                                aria-selected={activeTab === "backups"}
                                className={`db-tab-btn ${
                                    activeTab === "backups" ? "active" : ""
                                }`}
                                onClick={() => setActiveTab("backups")}
                            >
                                <i
                                    className="bi bi-archive"
                                    aria-hidden="true"
                                />
                                <span>Daftar Snapshot ({storageStats.totalBackups || 0})</span>
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={activeTab === "schedule"}
                                className={`db-tab-btn ${
                                    activeTab === "schedule" ? "active" : ""
                                }`}
                                onClick={() => setActiveTab("schedule")}
                            >
                                <i
                                    className="bi bi-calendar2-check"
                                    aria-hidden="true"
                                />
                                <span>Jadwal &amp; Retensi</span>
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={activeTab === "tables"}
                                className={`db-tab-btn ${
                                    activeTab === "tables" ? "active" : ""
                                }`}
                                onClick={() => setActiveTab("tables")}
                            >
                                <i className="bi bi-table" aria-hidden="true" />
                                <span>
                                    Inspektur Tabel ({dbStats.tableCount || 0})
                                </span>
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={activeTab === "audit"}
                                className={`db-tab-btn ${
                                    activeTab === "audit" ? "active" : ""
                                }`}
                                onClick={() => setActiveTab("audit")}
                            >
                                <i
                                    className="bi bi-shield-lock"
                                    aria-hidden="true"
                                />
                                <span>
                                    Log Audit ({auditSummary.total || 0})
                                </span>
                            </button>
                        </div>

                        <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary"
                            onClick={refreshAll}
                            title="Muat ulang data"
                        >
                            <i
                                className="bi bi-arrow-clockwise me-1"
                                aria-hidden="true"
                            />
                            Refresh
                        </button>
                    </div>

                    {/* ================= TAB 1: SNAPSHOT LIST ================= */}
                    {activeTab === "backups" && (
                        <>
                            <FilterBar
                                presets={DATE_PRESETS_ADMIN}
                                activePreset={backupActivePreset}
                                onPresetSelect={handleBackupPresetSelect}
                                activeChips={backupActiveChips}
                                onReset={handleResetBackupFilters}
                                className="mb-3"
                            >
                                <Row className="g-2 align-items-end">
                                    <Col xs={12} md={4}>
                                        <Form.Label
                                            htmlFor="backup-search-input"
                                            className="small fw-semibold mb-1"
                                        >
                                            Cari Snapshot
                                        </Form.Label>
                                        <Form.Control
                                            id="backup-search-input"
                                            type="search"
                                            size="sm"
                                            placeholder="Nama file, catatan, pembuat, SHA-256..."
                                            value={searchQuery}
                                            onChange={(e) => {
                                                setSearchQuery(e.target.value);
                                                setBackupPage(1);
                                            }}
                                        />
                                    </Col>
                                    <Col xs={6} md={2}>
                                        <Form.Label
                                            htmlFor="backup-type-select"
                                            className="small fw-semibold mb-1"
                                        >
                                            Tipe
                                        </Form.Label>
                                        <Form.Select
                                            id="backup-type-select"
                                            size="sm"
                                            value={typeFilter}
                                            onChange={(e) => {
                                                setTypeFilter(e.target.value);
                                                setBackupPage(1);
                                            }}
                                        >
                                            <option value="all">Semua Tipe</option>
                                            <option value="manual">Manual</option>
                                            <option value="scheduled">Otomatis</option>
                                            <option value="pre_restore">Pre-Restore</option>
                                            <option value="uploaded">Unggahan</option>
                                        </Form.Select>
                                    </Col>
                                    <Col xs={6} md={2}>
                                        <Form.Label
                                            htmlFor="backup-format-select"
                                            className="small fw-semibold mb-1"
                                        >
                                            Format
                                        </Form.Label>
                                        <Form.Select
                                            id="backup-format-select"
                                            size="sm"
                                            value={formatFilter}
                                            onChange={(e) => {
                                                setFormatFilter(e.target.value);
                                                setBackupPage(1);
                                            }}
                                        >
                                            <option value="all">Semua Format</option>
                                            <option value="sql.gz">SQL.GZ</option>
                                            <option value="sql">SQL</option>
                                        </Form.Select>
                                    </Col>
                                    <Col xs={6} md={2}>
                                        <Form.Label
                                            htmlFor="backup-date-from"
                                            className="small fw-semibold mb-1"
                                        >
                                            Dari Tanggal
                                        </Form.Label>
                                        <Form.Control
                                            id="backup-date-from"
                                            type="date"
                                            size="sm"
                                            value={backupDateRange.from}
                                            onChange={(e) => {
                                                setBackupDateRange((prev) =>
                                                    normalizeDateBounds(
                                                        "from",
                                                        e.target.value,
                                                        prev.from,
                                                        prev.to,
                                                    ),
                                                );
                                                setBackupPage(1);
                                            }}
                                        />
                                    </Col>
                                    <Col xs={6} md={2}>
                                        <Form.Label
                                            htmlFor="backup-date-to"
                                            className="small fw-semibold mb-1"
                                        >
                                            Sampai Tanggal
                                        </Form.Label>
                                        <Form.Control
                                            id="backup-date-to"
                                            type="date"
                                            size="sm"
                                            value={backupDateRange.to}
                                            onChange={(e) => {
                                                setBackupDateRange((prev) =>
                                                    normalizeDateBounds(
                                                        "to",
                                                        e.target.value,
                                                        prev.from,
                                                        prev.to,
                                                    ),
                                                );
                                                setBackupPage(1);
                                            }}
                                        />
                                    </Col>
                                </Row>
                            </FilterBar>

                            <Card className="border-0 shadow-sm">
                                <Card.Body className="p-0">
                                    {backupsLoading && backups.length === 0 ? (
                                        <div className="text-center py-5">
                                            <Spinner animation="border" size="sm" variant="primary" />
                                            <p className="text-muted small mt-2 mb-0">
                                                Memuat daftar snapshot...
                                            </p>
                                        </div>
                                    ) : backups.length === 0 ? (
                                        <div className="text-center py-5 px-3">
                                            <i
                                                className="bi bi-database-x fs-1 text-muted opacity-50 d-block mb-2"
                                                aria-hidden="true"
                                            />
                                            <div className="fw-semibold mb-1">
                                                {(storageStats.totalBackups || 0) === 0
                                                    ? "Belum ada file backup"
                                                    : "Tidak ada backup yang cocok dengan filter"}
                                            </div>
                                            <p className="text-muted small mb-3">
                                                {(storageStats.totalBackups || 0) === 0
                                                    ? "Buat snapshot database pertama Anda agar data sistem aman disimpan dan dapat dipulihkan kapan saja."
                                                    : "Coba ubah filter tipe, tanggal, atau kata kunci pencarian."}
                                            </p>
                                            {(storageStats.totalBackups || 0) === 0 ? (
                                                <button
                                                    type="button"
                                                    className="btn btn-sm btn-primary"
                                                    onClick={() => openCreateModal([])}
                                                >
                                                    <i
                                                        className="bi bi-plus-circle me-1"
                                                        aria-hidden="true"
                                                    />
                                                    Buat Backup Pertama
                                                </button>
                                            ) : (
                                                <button
                                                    type="button"
                                                    className="btn btn-sm btn-outline-secondary"
                                                    onClick={handleResetBackupFilters}
                                                >
                                                    <i
                                                        className="bi bi-arrow-counterclockwise me-1"
                                                        aria-hidden="true"
                                                    />
                                                    Reset Filter
                                                </button>
                                            )}
                                        </div>
                                    ) : (
                                        <>
                                            {/* Desktop Table View */}
                                            <div className="d-none d-md-block">
                                                <Table
                                                    responsive
                                                    hover
                                                    className="mb-0 align-middle"
                                                >
                                                    <thead>
                                                        <tr>
                                                            <th>Snapshot &amp; Integritas</th>
                                                            <th>Tipe &amp; Cakupan</th>
                                                            <th>Ukuran</th>
                                                            <th>Waktu &amp; Pembuat</th>
                                                            <th className="text-end">
                                                                Aksi
                                                            </th>
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {backups.map((b) => {
                                                            const tm = getTypeMeta(b.type);
                                                            const vInfo = verifyMap[b.filename];
                                                            const effectiveIntegrity = vInfo
                                                                ? vInfo.valid
                                                                    ? "valid"
                                                                    : "corrupted"
                                                                : b.integrityStatus;
                                                            const verifiedAt =
                                                                vInfo?.verifiedAt ||
                                                                b.lastVerifiedAt;
                                                            const isVerifying =
                                                                busyAction.type === "verify" &&
                                                                busyAction.id === b.filename;
                                                            const isDownloading =
                                                                busyAction.type === "download" &&
                                                                busyAction.id === b.filename;

                                                            return (
                                                                <tr key={b.filename}>
                                                                    <td>
                                                                        <div className="fw-semibold small text-break">
                                                                            {b.filename}
                                                                        </div>
                                                                        {b.note && (
                                                                            <div className="text-secondary small text-break">
                                                                                {b.note}
                                                                            </div>
                                                                        )}
                                                                        <div className="d-flex flex-wrap align-items-center gap-1 mt-1">
                                                                            <Badge
                                                                                bg="secondary"
                                                                                className="bg-opacity-25 text-reset"
                                                                            >
                                                                                {b.format.toUpperCase()}
                                                                            </Badge>
                                                                            {b.checksumSha256 && (
                                                                                <span
                                                                                    className="db-hash-pill"
                                                                                    title={`SHA-256: ${b.checksumSha256}`}
                                                                                >
                                                                                    SHA256:{" "}
                                                                                    {b.checksumSha256.slice(
                                                                                        0,
                                                                                        10,
                                                                                    )}
                                                                                </span>
                                                                            )}
                                                                            {effectiveIntegrity && (
                                                                                <Badge
                                                                                    bg={
                                                                                        effectiveIntegrity ===
                                                                                        "valid"
                                                                                            ? "success"
                                                                                            : "danger"
                                                                                    }
                                                                                    title={
                                                                                        verifiedAt
                                                                                            ? `Terverifikasi terakhir: ${formatDateTime(
                                                                                                  verifiedAt,
                                                                                              )} WIB`
                                                                                            : undefined
                                                                                    }
                                                                                >
                                                                                    <i
                                                                                        className={`bi ${
                                                                                            effectiveIntegrity ===
                                                                                            "valid"
                                                                                                ? "bi-patch-check-fill"
                                                                                                : "bi-exclamation-triangle-fill"
                                                                                        } me-1`}
                                                                                        aria-hidden="true"
                                                                                    />
                                                                                    {effectiveIntegrity ===
                                                                                    "valid"
                                                                                        ? "Terverifikasi"
                                                                                        : "Korup / Diubah"}
                                                                                </Badge>
                                                                            )}
                                                                        </div>
                                                                    </td>
                                                                    <td>
                                                                        <div className="d-flex flex-wrap gap-1 mb-1">
                                                                            <span
                                                                                className={`badge ${tm.cls}`}
                                                                            >
                                                                                <i
                                                                                    className={`bi ${tm.icon} me-1`}
                                                                                    aria-hidden="true"
                                                                                />
                                                                                {tm.label}
                                                                            </span>
                                                                        </div>
                                                                        <div className="text-muted small tabular-nums">
                                                                            {b.scope === "custom"
                                                                                ? "Kustom"
                                                                                : "Penuh"}
                                                                            {b.tablesCount > 0
                                                                                ? ` • ${b.tablesCount} tabel`
                                                                                : ""}
                                                                            {b.rowsCount !== null
                                                                                ? ` • ${b.rowsCount.toLocaleString(
                                                                                      "id-ID",
                                                                                  )} baris`
                                                                                : ""}
                                                                        </div>
                                                                    </td>
                                                                    <td className="tabular-nums small fw-semibold">
                                                                        {formatBytes(b.sizeBytes)}
                                                                        {b.durationMs != null && (
                                                                            <div className="text-muted fw-normal">
                                                                                {(
                                                                                    b.durationMs /
                                                                                    1000
                                                                                ).toFixed(2)}
                                                                                d
                                                                            </div>
                                                                        )}
                                                                    </td>
                                                                    <td className="small">
                                                                        <div className="fw-medium tabular-nums">
                                                                            {formatDateTime(
                                                                                b.createdAt,
                                                                            )}{" "}
                                                                            WIB
                                                                        </div>
                                                                        <div className="text-muted">
                                                                            {b.createdBy?.name ||
                                                                                "Sistem Otomatis"}
                                                                        </div>
                                                                    </td>
                                                                    <td className="text-end">
                                                                        <div className="db-action-group">
                                                                            <button
                                                                                type="button"
                                                                                className="btn btn-sm btn-outline-primary db-icon-btn"
                                                                                onClick={() =>
                                                                                    handleDownload(
                                                                                        b.filename,
                                                                                    )
                                                                                }
                                                                                disabled={
                                                                                    isDownloading
                                                                                }
                                                                                title="Unduh file backup"
                                                                                aria-label={`Unduh ${b.filename}`}
                                                                            >
                                                                                <i
                                                                                    className={`bi ${
                                                                                        isDownloading
                                                                                            ? "bi-hourglass-split"
                                                                                            : "bi-download"
                                                                                    }`}
                                                                                    aria-hidden="true"
                                                                                />
                                                                            </button>
                                                                            <button
                                                                                type="button"
                                                                                className="btn btn-sm btn-outline-secondary db-icon-btn"
                                                                                onClick={() =>
                                                                                    openRenameModal(
                                                                                        b,
                                                                                    )
                                                                                }
                                                                                title="Ubah nama file / catatan"
                                                                                aria-label={`Ubah nama ${b.filename}`}
                                                                            >
                                                                                <i
                                                                                    className="bi bi-pencil"
                                                                                    aria-hidden="true"
                                                                                />
                                                                            </button>
                                                                            <button
                                                                                type="button"
                                                                                className="btn btn-sm btn-outline-success db-icon-btn"
                                                                                onClick={() =>
                                                                                    handleVerify(
                                                                                        b.filename,
                                                                                    )
                                                                                }
                                                                                disabled={
                                                                                    isVerifying
                                                                                }
                                                                                title="Verifikasi integritas SHA-256 & SQL"
                                                                                aria-label={`Verifikasi ${b.filename}`}
                                                                            >
                                                                                <i
                                                                                    className={`bi ${
                                                                                        isVerifying
                                                                                            ? "bi-hourglass-split"
                                                                                            : "bi-shield-check"
                                                                                    }`}
                                                                                    aria-hidden="true"
                                                                                />
                                                                            </button>
                                                                            <button
                                                                                type="button"
                                                                                className="btn btn-sm btn-outline-warning db-icon-btn"
                                                                                onClick={() =>
                                                                                    openServerRestore(
                                                                                        b,
                                                                                    )
                                                                                }
                                                                                title="Pulihkan database dari snapshot ini"
                                                                                aria-label={`Restore ${b.filename}`}
                                                                            >
                                                                                <i
                                                                                    className="bi bi-arrow-counterclockwise"
                                                                                    aria-hidden="true"
                                                                                />
                                                                            </button>
                                                                            <button
                                                                                type="button"
                                                                                className="btn btn-sm btn-outline-danger db-icon-btn"
                                                                                onClick={() =>
                                                                                    openDeleteModal(
                                                                                        b,
                                                                                    )
                                                                                }
                                                                                title="Hapus snapshot (butuh konfirmasi ketik)"
                                                                                aria-label={`Hapus ${b.filename}`}
                                                                            >
                                                                                <i
                                                                                    className="bi bi-trash"
                                                                                    aria-hidden="true"
                                                                                />
                                                                            </button>
                                                                        </div>
                                                                    </td>
                                                                </tr>
                                                            );
                                                        })}
                                                    </tbody>
                                                </Table>
                                            </div>

                                            {/* Mobile Card View */}
                                            <div className="d-md-none p-3 d-flex flex-column gap-2">
                                                {backups.map((b) => {
                                                    const tm = getTypeMeta(b.type);
                                                    const vInfo = verifyMap[b.filename];
                                                    const effectiveIntegrity = vInfo
                                                        ? vInfo.valid
                                                            ? "valid"
                                                            : "corrupted"
                                                        : b.integrityStatus;
                                                    const isVerifying =
                                                        busyAction.type === "verify" &&
                                                        busyAction.id === b.filename;
                                                    const isDownloading =
                                                        busyAction.type === "download" &&
                                                        busyAction.id === b.filename;

                                                    return (
                                                        <div
                                                            key={b.filename}
                                                            className="border rounded-3 p-3"
                                                        >
                                                            <div className="d-flex justify-content-between align-items-start gap-2 mb-1">
                                                                <div className="fw-semibold small text-break">
                                                                    {b.filename}
                                                                </div>
                                                                <span className={`badge ${tm.cls} flex-shrink-0`}>
                                                                    {tm.label}
                                                                </span>
                                                            </div>
                                                            {b.note && (
                                                                <div className="text-secondary small text-break mb-2">
                                                                    {b.note}
                                                                </div>
                                                            )}
                                                            <div className="d-flex flex-wrap gap-1 mb-2">
                                                                <Badge bg="secondary" className="bg-opacity-25 text-reset">
                                                                    {b.format.toUpperCase()}
                                                                </Badge>
                                                                <span className="db-hash-pill tabular-nums">
                                                                    {formatBytes(b.sizeBytes)}
                                                                </span>
                                                                {effectiveIntegrity && (
                                                                    <Badge bg={effectiveIntegrity === "valid" ? "success" : "danger"}>
                                                                        {effectiveIntegrity === "valid" ? "Terverifikasi" : "Korup"}
                                                                    </Badge>
                                                                )}
                                                            </div>
                                                            <div className="text-muted small tabular-nums mb-2">
                                                                {formatDateTime(b.createdAt)} WIB •{" "}
                                                                {b.createdBy?.name || "Sistem Otomatis"}
                                                            </div>
                                                            <div className="d-flex flex-wrap gap-1">
                                                                <button
                                                                    type="button"
                                                                    className="btn btn-sm btn-outline-primary flex-fill"
                                                                    onClick={() => handleDownload(b.filename)}
                                                                    disabled={isDownloading}
                                                                >
                                                                    <i className="bi bi-download me-1" aria-hidden="true" />
                                                                    Unduh
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    className="btn btn-sm btn-outline-success"
                                                                    onClick={() => handleVerify(b.filename)}
                                                                    disabled={isVerifying}
                                                                    aria-label={`Verifikasi ${b.filename}`}
                                                                >
                                                                    <i className="bi bi-shield-check" aria-hidden="true" />
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    className="btn btn-sm btn-outline-secondary"
                                                                    onClick={() => openRenameModal(b)}
                                                                    aria-label={`Ubah nama ${b.filename}`}
                                                                >
                                                                    <i className="bi bi-pencil" aria-hidden="true" />
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    className="btn btn-sm btn-outline-warning"
                                                                    onClick={() => openServerRestore(b)}
                                                                    aria-label={`Restore ${b.filename}`}
                                                                >
                                                                    <i className="bi bi-arrow-counterclockwise" aria-hidden="true" />
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    className="btn btn-sm btn-outline-danger"
                                                                    onClick={() => openDeleteModal(b)}
                                                                    aria-label={`Hapus ${b.filename}`}
                                                                >
                                                                    <i className="bi bi-trash" aria-hidden="true" />
                                                                </button>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </>
                                    )}
                                </Card.Body>
                                {backupPagination.total_records > 0 && (
                                    <Card.Footer className="bg-transparent border-top py-2 px-3">
                                        <HistoryPagination
                                            page={backupPagination.page}
                                            totalPages={backupPagination.total_pages}
                                            totalRecords={backupPagination.total_records}
                                            limit={backupLimit}
                                            onPageChange={(p) => setBackupPage(p)}
                                            onLimitChange={(nextLim) => {
                                                setBackupLimit(nextLim);
                                                setBackupPage(1);
                                            }}
                                            limitOptions={[10, 20, 50]}
                                            itemLabel="snapshot"
                                            ariaLabel="Navigasi halaman daftar snapshot"
                                        />
                                    </Card.Footer>
                                )}
                            </Card>
                        </>
                    )}

                    {/* ================= TAB 2: AUTO SCHEDULE & RETENTION ================= */}
                    {activeTab === "schedule" && (
                        <Row className="g-3">
                            <Col lg={8}>
                                <Card className="border-0 shadow-sm">
                                    <Card.Header className="py-3">
                                        <h6 className="fw-bold mb-0">
                                            <i
                                                className="bi bi-clock-history text-primary me-2"
                                                aria-hidden="true"
                                            />
                                            Konfigurasi Backup Otomatis &amp;
                                            Retensi
                                        </h6>
                                    </Card.Header>
                                    <Card.Body>
                                        <Form onSubmit={handleSaveSchedule}>
                                            <div className="d-flex justify-content-between align-items-center p-3 rounded-3 border mb-3">
                                                <div>
                                                    <div className="fw-semibold">
                                                        Aktifkan Backup Otomatis
                                                        Terjadwal
                                                    </div>
                                                    <div className="text-muted small">
                                                        Server akan membuat full
                                                        snapshot secara otomatis
                                                        sesuai jadwal zona waktu
                                                        WIB.
                                                    </div>
                                                </div>
                                                <Form.Check
                                                    type="switch"
                                                    id="backup-auto-switch"
                                                    checked={
                                                        scheduleForm.backup_auto_enabled
                                                    }
                                                    onChange={(e) =>
                                                        setScheduleForm(
                                                            (prev) => ({
                                                                ...prev,
                                                                backup_auto_enabled:
                                                                    e.target
                                                                        .checked,
                                                            }),
                                                        )
                                                    }
                                                    aria-label="Aktifkan backup otomatis"
                                                />
                                            </div>

                                            <Row className="g-3 mb-3">
                                                <Col md={4}>
                                                    <Form.Label className="small fw-semibold">
                                                        Frekuensi
                                                    </Form.Label>
                                                    <Form.Select
                                                        size="sm"
                                                        value={
                                                            scheduleForm.backup_schedule_frequency
                                                        }
                                                        onChange={(e) =>
                                                            setScheduleForm(
                                                                (prev) => ({
                                                                    ...prev,
                                                                    backup_schedule_frequency:
                                                                        e.target
                                                                            .value,
                                                                }),
                                                            )
                                                        }
                                                    >
                                                        <option value="daily">
                                                            Harian (Setiap Hari)
                                                        </option>
                                                        <option value="weekly">
                                                            Mingguan (1x/Minggu)
                                                        </option>
                                                    </Form.Select>
                                                </Col>

                                                {scheduleForm.backup_schedule_frequency ===
                                                    "weekly" && (
                                                    <Col md={4}>
                                                        <Form.Label className="small fw-semibold">
                                                            Hari Eksekusi
                                                        </Form.Label>
                                                        <Form.Select
                                                            size="sm"
                                                            value={
                                                                scheduleForm.backup_schedule_day
                                                            }
                                                            onChange={(e) =>
                                                                setScheduleForm(
                                                                    (prev) => ({
                                                                        ...prev,
                                                                        backup_schedule_day:
                                                                            Number(
                                                                                e
                                                                                    .target
                                                                                    .value,
                                                                            ),
                                                                    }),
                                                                )
                                                            }
                                                        >
                                                            {DAY_OPTIONS.map(
                                                                (d) => (
                                                                    <option
                                                                        key={
                                                                            d.value
                                                                        }
                                                                        value={
                                                                            d.value
                                                                        }
                                                                    >
                                                                        {
                                                                            d.label
                                                                        }
                                                                    </option>
                                                                ),
                                                            )}
                                                        </Form.Select>
                                                    </Col>
                                                )}

                                                <Col md={4}>
                                                    <Form.Label className="small fw-semibold">
                                                        Jam Eksekusi (WIB)
                                                    </Form.Label>
                                                    <Form.Control
                                                        type="time"
                                                        size="sm"
                                                        value={
                                                            scheduleForm.backup_schedule_time
                                                        }
                                                        onChange={(e) =>
                                                            setScheduleForm(
                                                                (prev) => ({
                                                                    ...prev,
                                                                    backup_schedule_time:
                                                                        e.target
                                                                            .value,
                                                                }),
                                                            )
                                                        }
                                                    />
                                                </Col>
                                            </Row>

                                            <Row className="g-3 mb-3">
                                                <Col md={6}>
                                                    <Form.Label className="small fw-semibold">
                                                        Retensi Snapshot Otomatis
                                                    </Form.Label>
                                                    <Form.Select
                                                        size="sm"
                                                        value={
                                                            scheduleForm.backup_retention_count
                                                        }
                                                        onChange={(e) =>
                                                            setScheduleForm(
                                                                (prev) => ({
                                                                    ...prev,
                                                                    backup_retention_count:
                                                                        Number(
                                                                            e
                                                                                .target
                                                                                .value,
                                                                        ),
                                                                }),
                                                            )
                                                        }
                                                    >
                                                        <option value={3}>
                                                            Simpan 3 snapshot
                                                            terakhir
                                                        </option>
                                                        <option value={7}>
                                                            Simpan 7 snapshot
                                                            terakhir (Rekomendasi)
                                                        </option>
                                                        <option value={14}>
                                                            Simpan 14 snapshot
                                                            terakhir
                                                        </option>
                                                        <option value={30}>
                                                            Simpan 30 snapshot
                                                            terakhir
                                                        </option>
                                                    </Form.Select>
                                                    <div className="form-text">
                                                        Backup manual, unggahan,
                                                        &amp; pre-restore tidak
                                                        pernah dihapus otomatis.
                                                    </div>
                                                </Col>

                                                <Col md={6}>
                                                    <Form.Label className="small fw-semibold">
                                                        Format Kompresi
                                                    </Form.Label>
                                                    <Form.Select
                                                        size="sm"
                                                        value={
                                                            scheduleForm.backup_compress
                                                                ? "gz"
                                                                : "sql"
                                                        }
                                                        onChange={(e) =>
                                                            setScheduleForm(
                                                                (prev) => ({
                                                                    ...prev,
                                                                    backup_compress:
                                                                        e.target
                                                                            .value ===
                                                                        "gz",
                                                                }),
                                                            )
                                                        }
                                                    >
                                                        <option value="gz">
                                                            GZIP (.sql.gz — Hemat
                                                            ~85% ruang)
                                                        </option>
                                                        <option value="sql">
                                                            Plain SQL (.sql)
                                                        </option>
                                                    </Form.Select>
                                                </Col>
                                            </Row>

                                            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                                                <button
                                                    type="button"
                                                    className="btn btn-outline-secondary btn-sm"
                                                    onClick={
                                                        handleRunScheduledNow
                                                    }
                                                    disabled={
                                                        runningTestSchedule
                                                    }
                                                >
                                                    {runningTestSchedule ? (
                                                        <>
                                                            <Spinner
                                                                size="sm"
                                                                className="me-1"
                                                            />
                                                            Menjalankan Uji...
                                                        </>
                                                    ) : (
                                                        <>
                                                            <i
                                                                className="bi bi-play-circle me-1"
                                                                aria-hidden="true"
                                                            />
                                                            Uji Backup Otomatis
                                                            Sekarang
                                                        </>
                                                    )}
                                                </button>

                                                <button
                                                    type="submit"
                                                    className="btn btn-primary btn-sm px-3"
                                                    disabled={savingSchedule}
                                                >
                                                    {savingSchedule ? (
                                                        <>
                                                            <Spinner
                                                                size="sm"
                                                                className="me-2"
                                                            />
                                                            Menyimpan...
                                                        </>
                                                    ) : (
                                                        <>
                                                            <i
                                                                className="bi bi-save me-1"
                                                                aria-hidden="true"
                                                            />
                                                            Simpan Jadwal
                                                        </>
                                                    )}
                                                </button>
                                            </div>
                                        </Form>
                                    </Card.Body>
                                </Card>
                            </Col>

                            <Col lg={4}>
                                <Card className="border-0 shadow-sm h-100">
                                    <Card.Body>
                                        <h6 className="fw-bold mb-3">
                                            <i
                                                className="bi bi-shield-lock text-primary me-2"
                                                aria-hidden="true"
                                            />
                                            Standar Keamanan Backup
                                        </h6>
                                        <ul className="small text-secondary ps-3 mb-0 d-flex flex-column gap-2">
                                            <li>
                                                File disimpan di direktori privat
                                                server (di luar folder publik)
                                                dan hanya bisa diakses Admin
                                                terautentikasi.
                                            </li>
                                            <li>
                                                <strong>SQL Firewall</strong>{" "}
                                                memblokir perintah berbahaya (
                                                <code>INTO OUTFILE</code>,{" "}
                                                <code>LOAD_FILE</code>,{" "}
                                                <code>GRANT</code>,{" "}
                                                <code>CREATE USER</code>,{" "}
                                                <code>USE</code>) serta batas
                                                dekompresi 80 MB (anti
                                                zip-bomb).
                                            </li>
                                            <li>
                                                Aksi <strong>Hapus</strong>{" "}
                                                &amp; <strong>Restore</strong>{" "}
                                                wajib{" "}
                                                <strong>
                                                    Password Admin + ketik
                                                    case-sensitive
                                                </strong>{" "}
                                                (kunci otomatis setelah 5x salah
                                                password).
                                            </li>
                                            <li>
                                                <strong>
                                                    Proteksi Data Identik
                                                </strong>{" "}
                                                menolak timpa/restore jika isi
                                                database identik, plus{" "}
                                                <strong>auto-verify SHA-256</strong>{" "}
                                                &amp; snapshot{" "}
                                                <strong>Pre-Restore</strong>.
                                            </li>
                                        </ul>
                                    </Card.Body>
                                </Card>
                            </Col>
                        </Row>
                    )}

                    {/* ================= TAB 3: DATABASE TABLE INSPECTOR ================= */}
                    {activeTab === "tables" && (
                        <Card className="border-0 shadow-sm">
                            <Card.Header className="py-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
                                <div>
                                    <h6 className="fw-bold mb-0">
                                        Inspektur Tabel —{" "}
                                        <code>{dbStats.databaseName}</code>{" "}
                                        <span className="text-muted fw-normal small">
                                            (MySQL {dbStats.mysqlVersion})
                                        </span>
                                    </h6>
                                    <small className="text-muted">
                                        Centang tabel tertentu untuk membuat
                                        backup parsial dengan cepat
                                    </small>
                                </div>
                                <div className="d-flex flex-wrap align-items-center gap-2">
                                    <Form.Control
                                        type="search"
                                        size="sm"
                                        placeholder="Cari nama tabel..."
                                        value={tableSearch}
                                        onChange={(e) =>
                                            setTableSearch(e.target.value)
                                        }
                                        style={{ maxWidth: "220px" }}
                                        aria-label="Cari tabel database"
                                    />
                                    {pickedTables.length > 0 && (
                                        <button
                                            type="button"
                                            className="btn btn-sm btn-primary"
                                            onClick={() =>
                                                openCreateModal(pickedTables)
                                            }
                                        >
                                            <i
                                                className="bi bi-database-down me-1"
                                                aria-hidden="true"
                                            />
                                            Backup {pickedTables.length} Tabel
                                            Terpilih
                                        </button>
                                    )}
                                </div>
                            </Card.Header>
                            <Card.Body className="p-0">
                                <Table
                                    responsive
                                    hover
                                    className="mb-0 align-middle"
                                >
                                    <thead>
                                        <tr>
                                            <th style={{ width: "42px" }}>
                                                <Form.Check
                                                    type="checkbox"
                                                    checked={
                                                        baseTables.length > 0 &&
                                                        pickedTables.length ===
                                                            baseTables.length
                                                    }
                                                    onChange={(e) =>
                                                        setPickedTables(
                                                            e.target.checked
                                                                ? baseTables.map(
                                                                      (t) =>
                                                                          t.name,
                                                                  )
                                                                : [],
                                                        )
                                                    }
                                                    aria-label="Pilih semua tabel"
                                                />
                                            </th>
                                            <th>Nama Tabel</th>
                                            <th>Engine</th>
                                            <th className="text-end">
                                                Jumlah Baris
                                            </th>
                                            <th className="text-end">Data</th>
                                            <th className="text-end">Indeks</th>
                                            <th className="text-end">Total</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filteredTables.map((t) => (
                                            <tr key={t.name}>
                                                <td>
                                                    <Form.Check
                                                        type="checkbox"
                                                        checked={pickedTables.includes(
                                                            t.name,
                                                        )}
                                                        onChange={() =>
                                                            togglePickedTable(
                                                                t.name,
                                                            )
                                                        }
                                                        aria-label={`Pilih tabel ${t.name}`}
                                                    />
                                                </td>
                                                <td className="fw-semibold small">
                                                    <code>{t.name}</code>
                                                </td>
                                                <td className="small text-muted">
                                                    {t.engine}
                                                </td>
                                                <td
                                                    className="text-end tabular-nums small fw-semibold"
                                                    title={
                                                        t.isApproxRows
                                                            ? "Estimasi cepat information_schema untuk tabel besar (>50.000 baris)"
                                                            : undefined
                                                    }
                                                >
                                                    {t.isApproxRows ? "≈ " : ""}
                                                    {t.rows.toLocaleString(
                                                        "id-ID",
                                                    )}
                                                </td>
                                                <td className="text-end tabular-nums small text-muted">
                                                    {formatBytes(t.dataBytes)}
                                                </td>
                                                <td className="text-end tabular-nums small text-muted">
                                                    {formatBytes(t.indexBytes)}
                                                </td>
                                                <td className="text-end tabular-nums small fw-semibold">
                                                    {formatBytes(t.totalBytes)}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </Table>
                            </Card.Body>
                        </Card>
                    )}
                    {/* ================= TAB 4: SECURITY AUDIT LOG ================= */}
                    {activeTab === "audit" && (
                        <>
                            <FilterBar
                                presets={DATE_PRESETS_ADMIN}
                                activePreset={auditActivePreset}
                                onPresetSelect={handleAuditPresetSelect}
                                activeChips={auditActiveChips}
                                onReset={handleResetAuditFilters}
                                className="mb-3"
                            >
                                <Row className="g-2 align-items-end">
                                    <Col xs={12} md={4}>
                                        <Form.Label
                                            htmlFor="audit-search-input"
                                            className="small fw-semibold mb-1"
                                        >
                                            Cari Log Audit
                                        </Form.Label>
                                        <Form.Control
                                            id="audit-search-input"
                                            type="search"
                                            size="sm"
                                            placeholder="Target, keterangan, admin, IP..."
                                            value={auditSearch}
                                            onChange={(e) => {
                                                setAuditSearch(e.target.value);
                                                setAuditPage(1);
                                            }}
                                        />
                                    </Col>
                                    <Col xs={6} md={2}>
                                        <Form.Label
                                            htmlFor="audit-status-select"
                                            className="small fw-semibold mb-1"
                                        >
                                            Status
                                        </Form.Label>
                                        <Form.Select
                                            id="audit-status-select"
                                            size="sm"
                                            value={auditStatusFilter}
                                            onChange={(e) => {
                                                setAuditStatusFilter(e.target.value);
                                                setAuditPage(1);
                                            }}
                                        >
                                            <option value="all">Semua Status</option>
                                            <option value="success">Berhasil</option>
                                            <option value="blocked">Diblokir</option>
                                            <option value="failed">Gagal</option>
                                        </Form.Select>
                                    </Col>
                                    <Col xs={6} md={2}>
                                        <Form.Label
                                            htmlFor="audit-action-select"
                                            className="small fw-semibold mb-1"
                                        >
                                            Aktivitas
                                        </Form.Label>
                                        <Form.Select
                                            id="audit-action-select"
                                            size="sm"
                                            value={auditActionFilter}
                                            onChange={(e) => {
                                                setAuditActionFilter(e.target.value);
                                                setAuditPage(1);
                                            }}
                                        >
                                            <option value="all">Semua Aktivitas</option>
                                            {AUDIT_ACTION_OPTIONS.map((opt) => (
                                                <option key={opt.value} value={opt.value}>
                                                    {opt.label}
                                                </option>
                                            ))}
                                        </Form.Select>
                                    </Col>
                                    <Col xs={6} md={2}>
                                        <Form.Label
                                            htmlFor="audit-date-from"
                                            className="small fw-semibold mb-1"
                                        >
                                            Dari Tanggal
                                        </Form.Label>
                                        <Form.Control
                                            id="audit-date-from"
                                            type="date"
                                            size="sm"
                                            value={auditDateRange.from}
                                            onChange={(e) => {
                                                setAuditDateRange((prev) =>
                                                    normalizeDateBounds(
                                                        "from",
                                                        e.target.value,
                                                        prev.from,
                                                        prev.to,
                                                    ),
                                                );
                                                setAuditPage(1);
                                            }}
                                        />
                                    </Col>
                                    <Col xs={6} md={2}>
                                        <Form.Label
                                            htmlFor="audit-date-to"
                                            className="small fw-semibold mb-1"
                                        >
                                            Sampai Tanggal
                                        </Form.Label>
                                        <Form.Control
                                            id="audit-date-to"
                                            type="date"
                                            size="sm"
                                            value={auditDateRange.to}
                                            onChange={(e) => {
                                                setAuditDateRange((prev) =>
                                                    normalizeDateBounds(
                                                        "to",
                                                        e.target.value,
                                                        prev.from,
                                                        prev.to,
                                                    ),
                                                );
                                                setAuditPage(1);
                                            }}
                                        />
                                    </Col>
                                </Row>
                            </FilterBar>

                            <Card className="border-0 shadow-sm">
                                <Card.Header className="py-3">
                                    <h6 className="fw-bold mb-0">
                                        <i
                                            className="bi bi-shield-lock text-primary me-2"
                                            aria-hidden="true"
                                        />
                                        Log Audit Keamanan Backup &amp; Restore
                                    </h6>
                                    <small className="text-muted">
                                        Jejak permanen setiap pembuatan, unduhan,
                                        rename, restore, penghapusan, dan percobaan
                                        yang diblokir
                                    </small>
                                </Card.Header>
                                <Card.Body className="p-0">
                                    {auditLoading && auditLogs.length === 0 ? (
                                        <div className="text-center py-5">
                                            <Spinner animation="border" size="sm" variant="primary" />
                                            <p className="text-muted small mt-2 mb-0">
                                                Memuat log audit keamanan...
                                            </p>
                                        </div>
                                    ) : auditLogs.length === 0 ? (
                                        <div className="text-center py-5 px-3 text-muted small">
                                            {(auditSummary.total || 0) === 0
                                                ? "Belum ada catatan aktivitas audit."
                                                : "Tidak ada log audit yang cocok dengan filter."}
                                        </div>
                                    ) : (
                                        <>
                                            {/* Desktop Table View */}
                                            <div className="d-none d-md-block">
                                                <Table
                                                    responsive
                                                    hover
                                                    className="mb-0 align-middle"
                                                >
                                                    <thead>
                                                        <tr>
                                                            <th>Waktu (WIB)</th>
                                                            <th>Aktivitas &amp; Status</th>
                                                            <th>Target &amp; Keterangan</th>
                                                            <th>Admin &amp; IP</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {auditLogs.map((log) => {
                                                            const meta = getAuditMeta(
                                                                log.action,
                                                                log.status,
                                                            );
                                                            return (
                                                                <tr key={log.id}>
                                                                    <td className="small tabular-nums text-nowrap">
                                                                        {formatDateTime(
                                                                            log.timestamp,
                                                                        )}
                                                                    </td>
                                                                    <td>
                                                                        <div className="d-flex flex-wrap gap-1 align-items-center">
                                                                            <span
                                                                                className={`badge ${meta.tone}`}
                                                                            >
                                                                                {meta.statusLabel}
                                                                            </span>
                                                                            <span className="small fw-semibold">
                                                                                {meta.label}
                                                                            </span>
                                                                        </div>
                                                                    </td>
                                                                    <td className="small">
                                                                        {log.target && (
                                                                            <div className="fw-semibold text-break">
                                                                                {log.target}
                                                                            </div>
                                                                        )}
                                                                        {log.detail && (
                                                                            <div className="text-secondary text-break">
                                                                                {log.detail}
                                                                            </div>
                                                                        )}
                                                                    </td>
                                                                    <td className="small">
                                                                        <div className="fw-medium">
                                                                            {log.actor?.name ||
                                                                                "Sistem"}
                                                                        </div>
                                                                        {log.ip && (
                                                                            <div className="text-muted tabular-nums">
                                                                                IP: {log.ip}
                                                                            </div>
                                                                        )}
                                                                    </td>
                                                                </tr>
                                                            );
                                                        })}
                                                    </tbody>
                                                </Table>
                                            </div>

                                            {/* Mobile Card View */}
                                            <div className="d-md-none p-3 d-flex flex-column gap-2">
                                                {auditLogs.map((log) => {
                                                    const meta = getAuditMeta(
                                                        log.action,
                                                        log.status,
                                                    );
                                                    return (
                                                        <div
                                                            key={log.id}
                                                            className="border rounded-3 p-3"
                                                        >
                                                            <div className="d-flex justify-content-between align-items-center gap-2 mb-1">
                                                                <span className="small fw-semibold">
                                                                    {meta.label}
                                                                </span>
                                                                <span className={`badge ${meta.tone}`}>
                                                                    {meta.statusLabel}
                                                                </span>
                                                            </div>
                                                            {log.target && (
                                                                <div className="small fw-semibold text-break">
                                                                    {log.target}
                                                                </div>
                                                            )}
                                                            {log.detail && (
                                                                <div className="small text-secondary text-break mb-1">
                                                                    {log.detail}
                                                                </div>
                                                            )}
                                                            <div className="text-muted small tabular-nums">
                                                                {formatDateTime(log.timestamp)} WIB •{" "}
                                                                {log.actor?.name || "Sistem"}
                                                                {log.ip ? ` (${log.ip})` : ""}
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </>
                                    )}
                                </Card.Body>
                                {auditPagination.total_records > 0 && (
                                    <Card.Footer className="bg-transparent border-top py-2 px-3">
                                        <HistoryPagination
                                            page={auditPagination.page}
                                            totalPages={auditPagination.total_pages}
                                            totalRecords={auditPagination.total_records}
                                            limit={auditLimit}
                                            onPageChange={(p) => setAuditPage(p)}
                                            onLimitChange={(nextLim) => {
                                                setAuditLimit(nextLim);
                                                setAuditPage(1);
                                            }}
                                            limitOptions={[10, 20, 50]}
                                            itemLabel="log audit"
                                            ariaLabel="Navigasi halaman log audit"
                                        />
                                    </Card.Footer>
                                )}
                            </Card>
                        </>
                    )}
                </>
            )}

            {/* ================= CREATE BACKUP MODAL ================= */}
            <AppModal
                show={showCreateModal}
                onClose={() => !creating && setShowCreateModal(false)}
                preventClose={creating}
                title="Buat Backup Database"
                subtitle={`Database: ${dbStats.databaseName || "-"}`}
                icon="bi-database-down"
                tone="primary"
                size="md"
                footer={
                    <>
                        <button
                            type="button"
                            className="btn btn-outline-secondary"
                            onClick={() => setShowCreateModal(false)}
                            disabled={creating}
                        >
                            Batal
                        </button>
                        <button
                            type="submit"
                            form="create-backup-form"
                            className="btn btn-primary"
                            disabled={creating}
                        >
                            {creating ? (
                                <>
                                    <Spinner size="sm" className="me-2" />
                                    Memproses Backup...
                                </>
                            ) : (
                                <>
                                    <i
                                        className="bi bi-database-down me-1"
                                        aria-hidden="true"
                                    />
                                    Mulai Backup
                                </>
                            )}
                        </button>
                    </>
                }
            >
                <Form id="create-backup-form" onSubmit={handleCreateBackup}>
                    <Form.Group className="mb-3">
                        <Form.Label className="small fw-semibold">
                            Nama File Kustom{" "}
                            <span className="text-muted fw-normal">
                                (Opsional — kosongkan untuk nama otomatis)
                            </span>
                        </Form.Label>
                        <InputGroup size="sm">
                            <Form.Control
                                type="text"
                                maxLength={80}
                                placeholder="Contoh: arsip-batch4-nov2026"
                                value={createForm.custom_name}
                                onChange={(e) =>
                                    setCreateForm((p) => ({
                                        ...p,
                                        custom_name: e.target.value,
                                    }))
                                }
                            />
                            <InputGroup.Text>
                                .{createForm.format}
                            </InputGroup.Text>
                        </InputGroup>
                        <div className="form-text">
                            Gunakan huruf, angka, strip (-), atau garis bawah
                            (_). Ekstensi dikunci otomatis demi keamanan.
                        </div>
                    </Form.Group>

                    <Row className="g-3 mb-3">
                        <Col sm={6}>
                            <Form.Label className="small fw-semibold">
                                Format File
                            </Form.Label>
                            <Form.Select
                                size="sm"
                                value={createForm.format}
                                onChange={(e) =>
                                    setCreateForm((p) => ({
                                        ...p,
                                        format: e.target.value,
                                    }))
                                }
                            >
                                <option value="sql.gz">
                                    GZIP Terkompresi (.sql.gz)
                                </option>
                                <option value="sql">Plain SQL (.sql)</option>
                            </Form.Select>
                        </Col>
                        <Col sm={6}>
                            <Form.Label className="small fw-semibold">
                                Cakupan Backup
                            </Form.Label>
                            <Form.Select
                                size="sm"
                                value={createForm.scope}
                                onChange={(e) =>
                                    setCreateForm((p) => ({
                                        ...p,
                                        scope: e.target.value,
                                    }))
                                }
                            >
                                <option value="full">
                                    Seluruh Database ({baseTables.length} tabel)
                                </option>
                                <option value="custom">
                                    Pilih Tabel Spesifik
                                </option>
                            </Form.Select>
                        </Col>
                    </Row>

                    {createForm.scope === "custom" && (
                        <div className="mb-3">
                            <div className="d-flex justify-content-between align-items-center mb-1">
                                <Form.Label className="small fw-semibold mb-0">
                                    Pilih Tabel ({createForm.tables.length}{" "}
                                    dipilih)
                                </Form.Label>
                                <button
                                    type="button"
                                    className="btn btn-link btn-sm p-0 text-decoration-none"
                                    onClick={() =>
                                        setCreateForm((p) => ({
                                            ...p,
                                            tables:
                                                p.tables.length ===
                                                baseTables.length
                                                    ? []
                                                    : baseTables.map(
                                                          (t) => t.name,
                                                      ),
                                        }))
                                    }
                                >
                                    {createForm.tables.length ===
                                    baseTables.length
                                        ? "Batal Semua"
                                        : "Pilih Semua"}
                                </button>
                            </div>
                            <div className="db-table-picker">
                                {baseTables.map((t) => (
                                    <label
                                        key={t.name}
                                        className="db-table-picker-item"
                                    >
                                        <input
                                            type="checkbox"
                                            className="form-check-input mt-0"
                                            checked={createForm.tables.includes(
                                                t.name,
                                            )}
                                            onChange={() =>
                                                toggleCreateTable(t.name)
                                            }
                                        />
                                        <span className="text-truncate flex-grow-1">
                                            {t.name}
                                        </span>
                                        <span className="text-muted small tabular-nums">
                                            {t.rows}
                                        </span>
                                    </label>
                                ))}
                            </div>
                        </div>
                    )}

                    <Form.Group>
                        <Form.Label className="small fw-semibold">
                            Catatan / Label{" "}
                            <span className="text-muted fw-normal">
                                (Opsional)
                            </span>
                        </Form.Label>
                        <Form.Control
                            type="text"
                            size="sm"
                            maxLength={180}
                            placeholder="Contoh: Sebelum tutup periode magang batch 4"
                            value={createForm.note}
                            onChange={(e) =>
                                setCreateForm((p) => ({
                                    ...p,
                                    note: e.target.value,
                                }))
                            }
                        />
                    </Form.Group>
                </Form>
            </AppModal>

            {/* ================= RENAME SNAPSHOT MODAL ================= */}
            <AppModal
                show={renameModal.show}
                onClose={() =>
                    !renaming &&
                    setRenameModal({
                        show: false,
                        backup: null,
                        newName: "",
                        note: "",
                    })
                }
                preventClose={renaming}
                title="Ubah Nama & Catatan Snapshot"
                subtitle="Nama baru digunakan langsung saat Unduh dan Restore"
                icon="bi-pencil-square"
                tone="primary"
                size="md"
                footer={
                    <>
                        <button
                            type="button"
                            className="btn btn-outline-secondary"
                            onClick={() =>
                                setRenameModal({
                                    show: false,
                                    backup: null,
                                    newName: "",
                                    note: "",
                                })
                            }
                            disabled={renaming}
                        >
                            Batal
                        </button>
                        <button
                            type="submit"
                            form="rename-backup-form"
                            className="btn btn-primary"
                            disabled={renaming || !renameModal.newName.trim()}
                        >
                            {renaming ? (
                                <>
                                    <Spinner size="sm" className="me-2" />
                                    Menyimpan...
                                </>
                            ) : (
                                <>
                                    <i
                                        className="bi bi-check2 me-1"
                                        aria-hidden="true"
                                    />
                                    Simpan Perubahan
                                </>
                            )}
                        </button>
                    </>
                }
            >
                <Form id="rename-backup-form" onSubmit={handleRenameSubmit}>
                    <Form.Group className="mb-3">
                        <Form.Label className="small fw-semibold">
                            Nama File Snapshot
                        </Form.Label>
                        <InputGroup size="sm">
                            <Form.Control
                                type="text"
                                maxLength={80}
                                value={renameModal.newName}
                                onChange={(e) =>
                                    setRenameModal((p) => ({
                                        ...p,
                                        newName: e.target.value,
                                    }))
                                }
                                placeholder="Masukkan nama snapshot"
                            />
                            <InputGroup.Text>
                                {getBackupExt(renameModal.backup?.filename)}
                            </InputGroup.Text>
                        </InputGroup>
                        <div className="form-text">
                            Ekstensi file dipertahankan otomatis; hash SHA-256
                            dan riwayat snapshot tetap terjaga.
                        </div>
                    </Form.Group>

                    <Form.Group>
                        <Form.Label className="small fw-semibold">
                            Catatan / Label
                        </Form.Label>
                        <Form.Control
                            type="text"
                            size="sm"
                            maxLength={180}
                            placeholder="Tambahkan catatan singkat..."
                            value={renameModal.note}
                            onChange={(e) =>
                                setRenameModal((p) => ({
                                    ...p,
                                    note: e.target.value,
                                }))
                            }
                        />
                    </Form.Group>
                </Form>
            </AppModal>

            {/* ================= RESTORE / UPLOAD MODAL (STRICT CASE-SENSITIVE) ================= */}
            <AppModal
                show={restoreModal.show}
                onClose={() =>
                    !restoring &&
                    setRestoreModal({
                        show: false,
                        mode: "server",
                        uploadIntent: "vault",
                        backup: null,
                    })
                }
                preventClose={restoring}
                title={
                    restoreModal.mode === "upload"
                        ? "Unggah atau Restore File Backup"
                        : "Pulihkan Database (Restore)"
                }
                subtitle={
                    restoreModal.mode === "upload"
                        ? "Simpan ke daftar snapshot atau langsung restore (.sql / .sql.gz)"
                        : restoreModal.backup?.filename || ""
                }
                icon={
                    needsRestoreConfirmation
                        ? "bi-arrow-counterclockwise"
                        : "bi-cloud-arrow-up"
                }
                tone={needsRestoreConfirmation ? "danger" : "primary"}
                size="md"
                footer={
                    <>
                        <button
                            type="button"
                            className="btn btn-outline-secondary"
                            onClick={() =>
                                setRestoreModal({
                                    show: false,
                                    mode: "server",
                                    uploadIntent: "vault",
                                    backup: null,
                                })
                            }
                            disabled={restoring}
                        >
                            Batal
                        </button>
                        <button
                            type="submit"
                            form="restore-backup-form"
                            className={`btn ${
                                needsRestoreConfirmation
                                    ? "btn-danger"
                                    : "btn-primary"
                            }`}
                            disabled={
                                restoring ||
                                (restoreModal.mode === "upload" &&
                                    !restoreFile) ||
                                (needsRestoreConfirmation &&
                                    (!isRestorePhraseExact || !restorePassword))
                            }
                        >
                            {restoring ? (
                                <>
                                    <Spinner size="sm" className="me-2" />
                                    {needsRestoreConfirmation
                                        ? "Memulihkan Database..."
                                        : "Mengunggah..."}
                                </>
                            ) : needsRestoreConfirmation ? (
                                <>
                                    <i
                                        className="bi bi-arrow-counterclockwise me-1"
                                        aria-hidden="true"
                                    />
                                    Jalankan Restore
                                </>
                            ) : (
                                <>
                                    <i
                                        className="bi bi-cloud-arrow-up me-1"
                                        aria-hidden="true"
                                    />
                                    Simpan ke Daftar Snapshot
                                </>
                            )}
                        </button>
                    </>
                }
            >
                <Form
                    id="restore-backup-form"
                    onSubmit={handleRestoreOrUploadSubmit}
                >
                    {restoreModal.mode === "upload" && (
                        <>
                            <div className="d-flex gap-2 mb-3">
                                <button
                                    type="button"
                                    className={`btn btn-sm flex-fill ${
                                        restoreModal.uploadIntent === "vault"
                                            ? "btn-primary"
                                            : "btn-outline-secondary"
                                    }`}
                                    onClick={() => {
                                        setRestoreModal((p) => ({
                                            ...p,
                                            uploadIntent: "vault",
                                        }));
                                        setRestoreConfirmText("");
                                    }}
                                >
                                    <i
                                        className="bi bi-archive me-1"
                                        aria-hidden="true"
                                    />
                                    Simpan ke Daftar Snapshot
                                </button>
                                <button
                                    type="button"
                                    className={`btn btn-sm flex-fill ${
                                        restoreModal.uploadIntent === "restore"
                                            ? "btn-danger"
                                            : "btn-outline-secondary"
                                    }`}
                                    onClick={() => {
                                        setRestoreModal((p) => ({
                                            ...p,
                                            uploadIntent: "restore",
                                        }));
                                        setRestoreConfirmText("");
                                    }}
                                >
                                    <i
                                        className="bi bi-arrow-counterclockwise me-1"
                                        aria-hidden="true"
                                    />
                                    Restore Langsung
                                </button>
                            </div>

                            <div className="mb-3">
                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    accept=".sql,.gz,.sql.gz"
                                    className="d-none"
                                    onChange={(e) => {
                                        const f = e.target.files?.[0] || null;
                                        if (
                                            f &&
                                            f.size > maxUploadMb * 1024 * 1024
                                        ) {
                                            toast.error(
                                                `Ukuran file maksimal ${maxUploadMb} MB`,
                                            );
                                            return;
                                        }
                                        setRestoreFile(f);
                                        if (f && !uploadCustomName) {
                                            setUploadCustomName(
                                                stripBackupExt(f.name),
                                            );
                                        }
                                    }}
                                />
                                <div
                                    className="db-upload-zone"
                                    role="button"
                                    tabIndex={0}
                                    onClick={() => fileInputRef.current?.click()}
                                    onKeyDown={(e) => {
                                        if (
                                            e.key === "Enter" ||
                                            e.key === " "
                                        ) {
                                            e.preventDefault();
                                            fileInputRef.current?.click();
                                        }
                                    }}
                                >
                                    <i
                                        className="bi bi-file-earmark-arrow-up fs-3 text-primary d-block mb-1"
                                        aria-hidden="true"
                                    />
                                    {restoreFile ? (
                                        <div>
                                            <div className="fw-semibold small text-break">
                                                {restoreFile.name}
                                            </div>
                                            <div className="text-muted small tabular-nums">
                                                {formatBytes(restoreFile.size)}{" "}
                                                — klik untuk ganti file
                                            </div>
                                        </div>
                                    ) : (
                                        <div>
                                            <div className="fw-semibold small">
                                                Pilih file backup (.sql atau
                                                .sql.gz)
                                            </div>
                                            <div className="text-muted small">
                                                Maksimal ukuran file {maxUploadMb} MB (diproses secara streaming)
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>

                            {restoreModal.uploadIntent === "vault" && (
                                <>
                                    <Form.Group className="mb-3">
                                        <Form.Label className="small fw-semibold">
                                            Nama Simpanan di Server{" "}
                                            <span className="text-muted fw-normal">
                                                (Opsional)
                                            </span>
                                        </Form.Label>
                                        <InputGroup size="sm">
                                            <Form.Control
                                                type="text"
                                                maxLength={80}
                                                placeholder="cth. arsip-semester-genap"
                                                value={uploadCustomName}
                                                onChange={(e) =>
                                                    setUploadCustomName(
                                                        e.target.value,
                                                    )
                                                }
                                            />
                                            <InputGroup.Text>
                                                {restoreFile
                                                    ? getBackupExt(
                                                          restoreFile.name,
                                                      )
                                                    : ".sql.gz"}
                                            </InputGroup.Text>
                                        </InputGroup>
                                    </Form.Group>
                                    <Form.Group>
                                        <Form.Label className="small fw-semibold">
                                            Catatan (Opsional)
                                        </Form.Label>
                                        <Form.Control
                                            type="text"
                                            size="sm"
                                            maxLength={180}
                                            placeholder="Catatan sumber file backup..."
                                            value={uploadNote}
                                            onChange={(e) =>
                                                setUploadNote(e.target.value)
                                            }
                                        />
                                    </Form.Group>
                                </>
                            )}
                        </>
                    )}

                    {needsRestoreConfirmation && (
                        <>
                            <div
                                className="rounded-3 p-3 mb-3 small"
                                style={{
                                    backgroundColor: "var(--danger-soft)",
                                    border: "1px solid var(--danger-soft-border)",
                                    color: "var(--danger-soft-text)",
                                }}
                            >
                                <div className="fw-bold mb-1">
                                    <i
                                        className="bi bi-exclamation-triangle-fill me-1"
                                        aria-hidden="true"
                                    />
                                    Tindakan Kritis — Menimpa Data Aktif
                                </div>
                                <ul className="mb-0 ps-3">
                                    <li>
                                        Data tabel yang terdapat dalam file
                                        backup akan{" "}
                                        <strong>menggantikan data aktif</strong>{" "}
                                        saat ini.
                                    </li>
                                    <li>
                                        Sistem otomatis membuat snapshot{" "}
                                        <strong>Pre-Restore</strong> kondisi
                                        database sekarang sebelum mengeksekusi
                                        pemulihan.
                                    </li>
                                </ul>
                            </div>

                            <Form.Group className="mb-3">
                                <Form.Label className="small fw-semibold">
                                    Ketik persis <code>RESTORE</code>{" "}
                                    <span className="text-muted fw-normal">
                                        (huruf besar semua, case-sensitive)
                                    </span>
                                </Form.Label>
                                <Form.Control
                                    type="text"
                                    size="sm"
                                    autoComplete="off"
                                    placeholder="Ketik RESTORE"
                                    value={restoreConfirmText}
                                    onChange={(e) =>
                                        setRestoreConfirmText(e.target.value)
                                    }
                                    isInvalid={isRestorePhraseWrongCase}
                                    isValid={isRestorePhraseExact}
                                />
                                {isRestorePhraseWrongCase && (
                                    <Form.Control.Feedback type="invalid">
                                        Konfirmasi bersifat case-sensitive —
                                        gunakan huruf besar semua:{" "}
                                        <strong>RESTORE</strong>
                                    </Form.Control.Feedback>
                                )}
                            </Form.Group>

                            <Form.Group>
                                <Form.Label className="small fw-semibold">
                                    Verifikasi Password Akun Admin
                                </Form.Label>
                                <InputGroup size="sm">
                                    <Form.Control
                                        type={
                                            showRestorePwd ? "text" : "password"
                                        }
                                        autoComplete="current-password"
                                        placeholder="Masukkan password akun Admin Anda"
                                        value={restorePassword}
                                        onChange={(e) =>
                                            setRestorePassword(e.target.value)
                                        }
                                    />
                                    <button
                                        type="button"
                                        className="btn btn-outline-secondary"
                                        onClick={() =>
                                            setShowRestorePwd((v) => !v)
                                        }
                                        aria-label={
                                            showRestorePwd
                                                ? "Sembunyikan password"
                                                : "Tampilkan password"
                                        }
                                    >
                                        <i
                                            className={`bi ${
                                                showRestorePwd
                                                    ? "bi-eye-slash"
                                                    : "bi-eye"
                                            }`}
                                            aria-hidden="true"
                                        />
                                    </button>
                                </InputGroup>
                            </Form.Group>
                        </>
                    )}
                </Form>
            </AppModal>

            {/* ================= STRICT CASE-SENSITIVE DELETE MODAL ================= */}
            <AppModal
                show={Boolean(deleteTarget)}
                onClose={() => {
                    if (busyAction.type === "delete") return;
                    setDeleteTarget(null);
                    setDeleteConfirmText("");
                }}
                preventClose={busyAction.type === "delete"}
                title="Hapus Snapshot Backup"
                subtitle="Tindakan permanen — tidak dapat dibatalkan"
                icon="bi-trash3-fill"
                tone="danger"
                size="md"
                footer={
                    <>
                        <button
                            type="button"
                            className="btn btn-outline-secondary"
                            onClick={() => {
                                setDeleteTarget(null);
                                setDeleteConfirmText("");
                            }}
                            disabled={busyAction.type === "delete"}
                        >
                            Batal
                        </button>
                        <button
                            type="submit"
                            form="delete-backup-form"
                            className="btn btn-danger"
                            disabled={
                                busyAction.type === "delete" ||
                                !isDeletePhraseExact ||
                                !deletePassword
                            }
                        >
                            {busyAction.type === "delete" ? (
                                <>
                                    <Spinner size="sm" className="me-2" />
                                    Menghapus...
                                </>
                            ) : (
                                <>
                                    <i
                                        className="bi bi-trash me-1"
                                        aria-hidden="true"
                                    />
                                    Hapus Permanen
                                </>
                            )}
                        </button>
                    </>
                }
            >
                <Form id="delete-backup-form" onSubmit={handleConfirmDelete}>
                    <div
                        className="rounded-3 p-3 mb-3 small"
                        style={{
                            backgroundColor: "var(--danger-soft)",
                            border: "1px solid var(--danger-soft-border)",
                            color: "var(--danger-soft-text)",
                        }}
                    >
                        <div className="fw-bold mb-1">
                            <i
                                className="bi bi-exclamation-octagon-fill me-1"
                                aria-hidden="true"
                            />
                            File berikut akan dihapus permanen dari server:
                        </div>
                        <div className="fw-semibold text-break">
                            {deleteTarget?.filename}
                        </div>
                        <div className="opacity-75 mt-1 tabular-nums">
                            {formatBytes(deleteTarget?.sizeBytes)} • Dibuat{" "}
                            {formatDateTime(deleteTarget?.createdAt)} WIB
                        </div>
                    </div>

                    <Form.Group className="mb-3">
                        <Form.Label className="small fw-semibold">
                            Ketik persis <code>HAPUS</code> untuk konfirmasi{" "}
                            <span className="text-muted fw-normal">
                                (huruf besar semua, case-sensitive)
                            </span>
                        </Form.Label>
                        <Form.Control
                            type="text"
                            size="sm"
                            autoComplete="off"
                            placeholder="Ketik HAPUS"
                            value={deleteConfirmText}
                            onChange={(e) =>
                                setDeleteConfirmText(e.target.value)
                            }
                            isInvalid={isDeletePhraseWrongCase}
                            isValid={isDeletePhraseExact}
                        />
                        {isDeletePhraseWrongCase ? (
                            <Form.Control.Feedback type="invalid">
                                Huruf besar/kecil harus persis sama
                                (case-sensitive): ketik <strong>HAPUS</strong>
                            </Form.Control.Feedback>
                        ) : (
                            <div className="form-text">
                                Proteksi ini mencegah penghapusan snapshot
                                secara tidak sengaja.
                            </div>
                        )}
                    </Form.Group>

                    <Form.Group>
                        <Form.Label className="small fw-semibold">
                            Verifikasi Password Akun Admin
                        </Form.Label>
                        <InputGroup size="sm">
                            <Form.Control
                                type={showDeletePwd ? "text" : "password"}
                                autoComplete="current-password"
                                placeholder="Masukkan password akun Admin Anda"
                                value={deletePassword}
                                onChange={(e) =>
                                    setDeletePassword(e.target.value)
                                }
                            />
                            <button
                                type="button"
                                className="btn btn-outline-secondary"
                                onClick={() => setShowDeletePwd((v) => !v)}
                                aria-label={
                                    showDeletePwd
                                        ? "Sembunyikan password"
                                        : "Tampilkan password"
                                }
                            >
                                <i
                                    className={`bi ${
                                        showDeletePwd
                                            ? "bi-eye-slash"
                                            : "bi-eye"
                                    }`}
                                    aria-hidden="true"
                                />
                            </button>
                        </InputGroup>
                    </Form.Group>
                </Form>
            </AppModal>
        </div>
    );
};

export default DatabaseBackup;

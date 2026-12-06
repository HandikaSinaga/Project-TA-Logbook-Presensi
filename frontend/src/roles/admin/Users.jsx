import { useState, useEffect, useRef, useMemo } from "react";
import axiosInstance from "../../utils/axiosInstance";
import { getAvatarUrl, getDefaultAvatarUrl } from "../../utils/Constant";
import { getStorageUser } from "../../utils/storageHelper";
import toast from "react-hot-toast";
import AdvancedFilters from "../../components/common/AdvancedFilters";
import FilterBar from "../../components/common/FilterBar";
import AppModal from "../../components/common/AppModal";
import ConfirmModal from "../../components/common/ConfirmModal";
import StatusBadge from "../../components/common/StatusBadge";
import HistoryPagination from "../../components/common/HistoryPagination";
import {
    SUMBER_MAGANG_OPTIONS,
    SUMBER_MAGANG_LABELS,
    useDebounce,
} from "../../utils/filterUtils";
import { getRowNumber } from "../../utils/dateUtils";
import "../../assets/styles/AdminUsers.css";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const INITIAL_FORM_DATA = {
    name: "",
    email: "",
    nip: "",
    phone: "",
    address: "",
    role: "user",
    division_id: "",
    periode: "",
    sumber_magang: "kampus",
    supervisor_id: "",
    password: "",
    confirmPassword: "",
    is_active: true,
    position: "",
    bio: "",
    linkedin: "",
    instagram: "",
    telegram: "",
    github: "",
    twitter: "",
    facebook: "",
};

const ROLE_OPTIONS = [
    {
        value: "user",
        label: "Karyawan",
        icon: "bi-person-badge-fill",
        badgeCls: "is-user",
        desc: "Presensi harian, logbook, dan pengajuan izin.",
    },
    {
        value: "supervisor",
        label: "Supervisor",
        icon: "bi-star-fill",
        badgeCls: "is-supervisor",
        desc: "Membina divisi serta menyetujui logbook & izin tim.",
    },
    {
        value: "admin",
        label: "Admin",
        icon: "bi-shield-lock-fill",
        badgeCls: "is-admin",
        desc: "Akses penuh pengaturan sistem, divisi, dan pengguna.",
    },
];

const ACTION_BADGE_MAP = {
    create: { cls: "is-create", label: "Tambah", icon: "bi-plus-circle-fill" },
    update: { cls: "is-update", label: "Perbarui", icon: "bi-pencil-fill" },
    unchanged: { cls: "is-unchanged", label: "Sama", icon: "bi-dash-circle" },
    error: { cls: "is-error", label: "Error", icon: "bi-x-circle-fill" },
};

const getRoleMeta = (role) =>
    ROLE_OPTIONS.find((r) => r.value === role) || ROLE_OPTIONS[0];

const evaluatePasswordStrength = (pw) => {
    if (!pw) return { level: 0, label: "", cls: "" };
    let score = 0;
    if (pw.length >= 6) score += 1;
    if (pw.length >= 8) score += 1;
    if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score += 1;
    if (/\d/.test(pw)) score += 1;
    if (/[^A-Za-z0-9]/.test(pw)) score += 1;
    if (pw.length < 6 || score <= 1)
        return { level: 1, label: "Lemah", cls: "is-weak" };
    if (score === 2) return { level: 2, label: "Cukup", cls: "is-fair" };
    if (score === 3) return { level: 3, label: "Kuat", cls: "is-good" };
    return { level: 4, label: "Sangat Kuat", cls: "is-strong" };
};

const generateSecurePassword = (length = 12) => {
    const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
    const lower = "abcdefghijkmnopqrstuvwxyz";
    const digits = "23456789";
    const symbols = "@#$%!*";
    const all = upper + lower + digits + symbols;
    const pick = (chars) => chars[Math.floor(Math.random() * chars.length)];
    const required = [pick(upper), pick(lower), pick(digits), pick(symbols)];
    while (required.length < length) {
        required.push(pick(all));
    }
    for (let i = required.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [required[i], required[j]] = [required[j], required[i]];
    }
    return required.join("");
};

const AdminUsers = () => {
    const currentAdmin = useMemo(() => getStorageUser() || {}, []);
    const fetchReqIdRef = useRef(0);

    const [loading, setLoading] = useState(true);
    const [users, setUsers] = useState([]);
    const [allUsers, setAllUsers] = useState([]);
    const [divisions, setDivisions] = useState([]);

    // Add/Edit User modal states
    const [showModal, setShowModal] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [editingUserObj, setEditingUserObj] = useState(null);
    const [modalTab, setModalTab] = useState("account"); // "account" | "profile"
    const [formData, setFormData] = useState(INITIAL_FORM_DATA);
    const [formErrors, setFormErrors] = useState({});
    const [submitting, setSubmitting] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);

    // Combobox states
    const [divisionSearch, setDivisionSearch] = useState("");
    const [divisionDropdownOpen, setDivisionDropdownOpen] = useState(false);
    const divisionInputRef = useRef(null);

    // Filter states
    const [filters, setFilters] = useState({
        role: "",
        division_id: "",
        periode: "",
        sumber_magang: "",
        is_active: "",
        search: "",
    });
    const debouncedSearch = useDebounce(filters.search, 300);

    // Import/Export states
    const [showImportModal, setShowImportModal] = useState(false);
    const [importFile, setImportFile] = useState(null);
    const [importPreview, setImportPreview] = useState(null);
    const [previewingImport, setPreviewingImport] = useState(false);
    const [importErrors, setImportErrors] = useState([]);
    const [importErrorMsg, setImportErrorMsg] = useState("");
    const [isDragging, setIsDragging] = useState(false);
    const [importing, setImporting] = useState(false);
    const [downloadingTemplate, setDownloadingTemplate] = useState(false);
    const fileInputRef = useRef(null);
    const [showExportModal, setShowExportModal] = useState(false);
    const [exporting, setExporting] = useState(false);

    // Delete & Toggle Status states
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [userToDelete, setUserToDelete] = useState(null);
    const [deleting, setDeleting] = useState(false);
    const [togglingId, setTogglingId] = useState(null);

    // Reset Password states
    const [showResetPasswordModal, setShowResetPasswordModal] = useState(false);
    const [resetPasswordTarget, setResetPasswordTarget] = useState(null);
    const [resetPasswordData, setResetPasswordData] = useState({
        newPassword: "",
        confirmPassword: "",
    });
    const [showResetNewPw, setShowResetNewPw] = useState(false);
    const [showResetConfirmPw, setShowResetConfirmPw] = useState(false);
    const [resettingPassword, setResettingPassword] = useState(false);

    // Pagination
    const [currentPage, setCurrentPage] = useState(1);
    const itemsPerPage = 10;

    useEffect(() => {
        fetchDivisions();
        axiosInstance
            .get("/admin/users")
            .then((res) => {
                const list = res.data?.data || res.data || [];
                setAllUsers(Array.isArray(list) ? list : []);
            })
            .catch(() => {});
    }, []);

    const fetchUsers = async () => {
        const reqId = ++fetchReqIdRef.current;
        try {
            setLoading(true);
            const response = await axiosInstance.get("/admin/users", {
                params: {
                    role: filters.role || undefined,
                    division_id: filters.division_id || undefined,
                    periode: filters.periode || undefined,
                    sumber_magang: filters.sumber_magang || undefined,
                    is_active: filters.is_active || undefined,
                    search: debouncedSearch.trim() || undefined,
                },
            });
            if (reqId !== fetchReqIdRef.current) return;

            const data = response.data?.data || response.data || [];
            const list = Array.isArray(data) ? data : [];
            setUsers(list);

            if (
                !filters.role &&
                !filters.division_id &&
                !filters.periode &&
                !filters.sumber_magang &&
                !filters.is_active &&
                !debouncedSearch.trim()
            ) {
                setAllUsers(list);
            }
        } catch (error) {
            if (reqId !== fetchReqIdRef.current) return;
            console.error("Error fetching users:", error);
            toast.error("Gagal memuat daftar pengguna");
        } finally {
            if (reqId === fetchReqIdRef.current) {
                setLoading(false);
            }
        }
    };

    const fetchDivisions = async () => {
        try {
            const response = await axiosInstance.get("/admin/divisions");
            const data = response.data?.data || response.data || [];
            setDivisions(Array.isArray(data) ? data : []);
        } catch (error) {
            console.error("Error fetching divisions:", error);
        }
    };

    useEffect(() => {
        fetchUsers();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
        filters.role,
        filters.division_id,
        filters.periode,
        filters.sumber_magang,
        filters.is_active,
        debouncedSearch,
    ]);

    const uniquePeriodes = useMemo(() => {
        const src = allUsers.length > 0 ? allUsers : users;
        return [...new Set(src.map((u) => u.periode).filter(Boolean))].sort(
            (a, b) =>
                String(b).localeCompare(String(a), undefined, {
                    numeric: true,
                    sensitivity: "base",
                }),
        );
    }, [allUsers, users]);

    const handleFilterChange = (key, value) => {
        setFilters((prev) => ({ ...prev, [key]: value }));
        setCurrentPage(1);
    };

    const resetFilters = () => {
        setFilters({
            role: "",
            division_id: "",
            periode: "",
            sumber_magang: "",
            is_active: "",
            search: "",
        });
        setCurrentPage(1);
    };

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
        if (filters.role) {
            chips.push({
                key: "role",
                label: `Role: ${getRoleMeta(filters.role).label}`,
                onRemove: () => handleFilterChange("role", ""),
            });
        }
        if (filters.is_active) {
            chips.push({
                key: "is_active",
                label: `Status: ${filters.is_active === "1" ? "Aktif" : "Nonaktif"}`,
                onRemove: () => handleFilterChange("is_active", ""),
            });
        }
        if (filters.search.trim()) {
            chips.push({
                key: "search",
                label: `Cari: "${filters.search.trim()}"`,
                onRemove: () => handleFilterChange("search", ""),
            });
        }
        return chips;
    })();

    // ---------- Modal Open/Close Helpers ----------
    const closeUserModal = () => {
        if (submitting) return;
        setShowModal(false);
        setEditingId(null);
        setEditingUserObj(null);
        setModalTab("account");
        setDivisionSearch("");
        setDivisionDropdownOpen(false);
        setShowPassword(false);
        setShowConfirmPassword(false);
        setFormErrors({});
        setFormData(INITIAL_FORM_DATA);
    };

    const openCreateModal = () => {
        setEditingId(null);
        setEditingUserObj(null);
        setModalTab("account");
        setDivisionSearch("");
        setDivisionDropdownOpen(false);
        setShowPassword(false);
        setShowConfirmPassword(false);
        setFormErrors({});
        setFormData(INITIAL_FORM_DATA);
        setShowModal(true);
    };

    const openEditModal = (user) => {
        setEditingId(user.id);
        setEditingUserObj(user);
        setModalTab("account");
        setDivisionSearch("");
        setDivisionDropdownOpen(false);
        setShowPassword(false);
        setShowConfirmPassword(false);
        setFormErrors({});
        setFormData({
            name: user.name || "",
            email: user.email || "",
            nip: user.nip || "",
            phone: user.phone || "",
            address: user.address || "",
            role: user.role || "user",
            division_id: user.division_id ? String(user.division_id) : "",
            periode: user.periode || "",
            sumber_magang:
                user.role === "user" ? user.sumber_magang || "kampus" : "",
            supervisor_id:
                user.supervisor_id || user.division?.supervisor_id || "",
            password: "",
            confirmPassword: "",
            is_active: user.is_active !== undefined ? Boolean(user.is_active) : true,
            position: user.position || "",
            bio: user.bio || "",
            linkedin: user.linkedin || "",
            instagram: user.instagram || "",
            telegram: user.telegram || "",
            github: user.github || "",
            twitter: user.twitter || "",
            facebook: user.facebook || "",
        });
        setShowModal(true);
    };

    const openResetPasswordModal = (user) => {
        setResetPasswordTarget(user);
        setResetPasswordData({ newPassword: "", confirmPassword: "" });
        setShowResetNewPw(false);
        setShowResetConfirmPw(false);
        setShowResetPasswordModal(true);
    };

    const closeResetPasswordModal = () => {
        if (resettingPassword) return;
        setShowResetPasswordModal(false);
        setResetPasswordTarget(null);
        setResetPasswordData({ newPassword: "", confirmPassword: "" });
        setShowResetNewPw(false);
        setShowResetConfirmPw(false);
    };

    const handleRoleSelect = (newRole) => {
        if (editingId && Number(editingId) === Number(currentAdmin?.id)) {
            return;
        }
        setFormData((prev) => {
            const updates = { role: newRole };
            if (newRole === "admin") {
                updates.division_id = "";
                updates.supervisor_id = "";
                updates.periode = "";
                updates.sumber_magang = "";
                setDivisionSearch("");
            } else if (newRole === "supervisor") {
                updates.supervisor_id = "";
                updates.periode = "";
                updates.sumber_magang = "";
                if (prev.division_id) {
                    const div = divisions.find(
                        (d) => Number(d.id) === Number(prev.division_id),
                    );
                    if (
                        div &&
                        div.supervisor_id &&
                        Number(div.supervisor_id) !== Number(editingId)
                    ) {
                        updates.division_id = "";
                        setDivisionSearch("");
                        toast.error(
                            `Divisi "${div.name}" sudah memiliki supervisor, pilihan divisi direset.`,
                        );
                    }
                }
            } else if (newRole === "user") {
                if (!prev.sumber_magang) {
                    updates.sumber_magang = "kampus";
                }
                if (prev.division_id) {
                    const div = divisions.find(
                        (d) => Number(d.id) === Number(prev.division_id),
                    );
                    updates.supervisor_id = div?.supervisor_id || "";
                }
            }
            return { ...prev, ...updates };
        });
        setFormErrors((prev) => {
            const next = { ...prev };
            delete next.division_id;
            delete next.periode;
            delete next.sumber_magang;
            return next;
        });
    };

    const copyPasswordToClipboard = async (pw) => {
        if (!pw) return;
        try {
            await navigator.clipboard.writeText(pw);
            toast.success("Password berhasil disalin ke clipboard");
        } catch {
            toast.error("Gagal menyalin password");
        }
    };

    const validateUserForm = () => {
        const errors = {};
        const cleanName = formData.name.trim();
        const cleanEmail = formData.email.trim();

        if (!cleanName) {
            errors.name = "Nama lengkap wajib diisi.";
        }
        if (!cleanEmail) {
            errors.email = "Email wajib diisi.";
        } else if (!EMAIL_RE.test(cleanEmail)) {
            errors.email = "Format email tidak valid.";
        }
        if (!formData.nip.trim()) {
            errors.nip = "NIP / Nomor Induk wajib diisi.";
        }
        if (!formData.position.trim()) {
            errors.position = "Posisi / Jabatan wajib diisi.";
        }
        if (!formData.phone.trim()) {
            errors.phone = "Nomor Telepon wajib diisi.";
        }

        if (formData.role === "supervisor" && formData.division_id) {
            const selectedDiv = divisions.find(
                (d) => Number(d.id) === Number(formData.division_id),
            );
            if (
                selectedDiv &&
                selectedDiv.supervisor_id &&
                Number(selectedDiv.supervisor_id) !== Number(editingId)
            ) {
                errors.division_id = `Divisi "${selectedDiv.name}" sudah memiliki supervisor.`;
            }
        }

        if (formData.role === "user") {
            if (!formData.periode.trim()) {
                errors.periode = "Periode/Batch wajib diisi untuk Karyawan.";
            }
            if (!formData.sumber_magang) {
                errors.sumber_magang = "Sumber magang wajib dipilih untuk Karyawan.";
            }
        }

        if (!editingId) {
            if (!formData.password || !formData.password.trim()) {
                errors.password = "Password wajib diisi untuk user baru.";
            } else if (formData.password.length < 6) {
                errors.password = "Password minimal 6 karakter.";
            } else if (formData.password.length > 72) {
                errors.password = "Password maksimal 72 karakter.";
            }

            if (formData.confirmPassword !== formData.password) {
                errors.confirmPassword = "Konfirmasi password tidak cocok.";
            }
        }

        if (formData.bio && formData.bio.trim().length > 500) {
            errors.bio = "Bio maksimal 500 karakter.";
        }

        return errors;
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (submitting) return;

        const errors = validateUserForm();
        setFormErrors(errors);

        if (Object.keys(errors).length > 0) {
            const profileErrorKeys = ["bio", "linkedin", "instagram", "telegram", "github", "twitter", "facebook"];
            const hasAccountError = Object.keys(errors).some(
                (k) => !profileErrorKeys.includes(k),
            );
            setModalTab(hasAccountError ? "account" : "profile");
            toast.error(Object.values(errors)[0]);
            return;
        }

        const isUserRole = formData.role === "user";
        const isAdminRole = formData.role === "admin";
        const selectedDiv = divisions.find(
            (d) => Number(d.id) === Number(formData.division_id),
        );

        const payload = {
            name: formData.name.trim(),
            email: formData.email.trim().toLowerCase(),
            role: formData.role,
            is_active: Boolean(formData.is_active),
            nip: formData.nip.trim() || null,
            phone: formData.phone.trim() || null,
            address: formData.address.trim() || null,
            position: formData.position.trim() || null,
            division_id: isAdminRole
                ? null
                : formData.division_id
                  ? parseInt(formData.division_id, 10)
                  : null,
            supervisor_id:
                isUserRole && selectedDiv?.supervisor_id
                    ? selectedDiv.supervisor_id
                    : null,
            periode: isUserRole ? formData.periode.trim() || null : null,
            sumber_magang: isUserRole ? formData.sumber_magang || null : null,
            bio: formData.bio.trim() || null,
            linkedin: formData.linkedin.trim() || null,
            instagram: formData.instagram.trim() || null,
            telegram: formData.telegram.trim() || null,
            github: formData.github.trim() || null,
            twitter: formData.twitter.trim() || null,
            facebook: formData.facebook.trim() || null,
        };

        if (!editingId) {
            payload.password = formData.password;
        }

        try {
            setSubmitting(true);
            if (editingId) {
                await axiosInstance.put(`/admin/users/${editingId}`, payload);
                toast.success("Data pengguna berhasil diperbarui");
            } else {
                await axiosInstance.post("/admin/users", payload);
                toast.success("Pengguna baru berhasil ditambahkan");
            }

            closeUserModal();
            await Promise.all([fetchUsers(), fetchDivisions()]);
        } catch (error) {
            console.error("Error saving user:", error);
            toast.error(
                error.response?.data?.message || "Gagal menyimpan data pengguna",
            );
        } finally {
            setSubmitting(false);
        }
    };

    const handleToggleUserStatus = async (user) => {
        if (togglingId) return;
        if (Number(user.id) === Number(currentAdmin?.id)) {
            toast.error("Anda tidak dapat menonaktifkan akun Anda sendiri.");
            return;
        }
        try {
            setTogglingId(user.id);
            const res = await axiosInstance.put(
                `/admin/users/${user.id}/toggle-status`,
            );
            toast.success(
                res.data?.message ||
                    `Status ${user.name} berhasil diubah`,
            );
            await fetchUsers();
            if (showDeleteModal && userToDelete?.id === user.id) {
                setShowDeleteModal(false);
                setUserToDelete(null);
            }
        } catch (error) {
            toast.error(
                error.response?.data?.message || "Gagal mengubah status pengguna",
            );
        } finally {
            setTogglingId(null);
        }
    };

    const handleDelete = async () => {
        if (!userToDelete || deleting) return;
        setDeleting(true);
        try {
            await axiosInstance.delete(`/admin/users/${userToDelete.id}`);
            toast.success(`Pengguna "${userToDelete.name}" berhasil dihapus`);
            setShowDeleteModal(false);
            setUserToDelete(null);
            await Promise.all([fetchUsers(), fetchDivisions()]);
        } catch (error) {
            console.error("Error deleting user:", error);
            toast.error(
                error.response?.data?.message || "Gagal menghapus pengguna",
            );
        } finally {
            setDeleting(false);
        }
    };

    const handleResetPassword = async (e) => {
        e.preventDefault();
        if (!resetPasswordTarget || resettingPassword) return;

        if (
            !resetPasswordData.newPassword.trim() ||
            resetPasswordData.newPassword.length < 6
        ) {
            toast.error("Password baru minimal 6 karakter");
            return;
        }
        if (resetPasswordData.newPassword.length > 72) {
            toast.error("Password baru maksimal 72 karakter");
            return;
        }
        if (
            resetPasswordData.newPassword !== resetPasswordData.confirmPassword
        ) {
            toast.error("Password dan konfirmasi password tidak sama");
            return;
        }

        try {
            setResettingPassword(true);
            await axiosInstance.put(
                `/admin/users/${resetPasswordTarget.id}/reset-password`,
                {
                    new_password: resetPasswordData.newPassword,
                },
            );

            toast.success(
                `Password untuk ${resetPasswordTarget.name} berhasil direset`,
            );
            closeResetPasswordModal();
        } catch (error) {
            console.error("Error resetting password:", error);
            toast.error(
                error.response?.data?.message || "Gagal mereset password",
            );
        } finally {
            setResettingPassword(false);
        }
    };

    // ---------- Import / Export Handlers ----------
    const closeImportModal = () => {
        if (importing) return;
        setShowImportModal(false);
        setImportFile(null);
        setImportPreview(null);
        setPreviewingImport(false);
        setImportErrors([]);
        setImportErrorMsg("");
        if (fileInputRef.current) fileInputRef.current.value = "";
    };

    const runImportPreview = async (fileToCheck = importFile) => {
        if (!fileToCheck || importing) return;
        try {
            setPreviewingImport(true);
            setImportErrors([]);
            setImportErrorMsg("");

            const fd = new FormData();
            fd.append("file", fileToCheck);
            fd.append("dry_run", "true");

            const response = await axiosInstance.post("/admin/users/import", fd, {
                headers: { "Content-Type": "multipart/form-data" },
            });

            const resData = response.data || {};
            setImportPreview({
                success: Boolean(resData.success),
                message: resData.message || "",
                summary: resData.data?.summary || {},
                warnings: resData.data?.warnings || [],
                previewRows: resData.data?.previewRows || [],
            });
            if (!resData.success && Array.isArray(resData.errors)) {
                setImportErrorMsg(resData.message || "");
                setImportErrors(resData.errors);
            } else {
                setImportErrors([]);
                setImportErrorMsg("");
            }
        } catch (error) {
            const resp = error.response?.data;
            setImportPreview(null);
            setImportErrorMsg(resp?.message || "Gagal memvalidasi pratinjau file Excel.");
            setImportErrors(Array.isArray(resp?.errors) ? resp.errors : []);
        } finally {
            setPreviewingImport(false);
        }
    };

    const handleDownloadTemplate = async (e) => {
        if (downloadingTemplate) return;
        try {
            if (e) {
                e.preventDefault();
                e.stopPropagation();
            }
            setDownloadingTemplate(true);
            const response = await axiosInstance.get(
                "/admin/users/template/download",
                { responseType: "blob" },
            );
            if (!response.data || response.data.size === 0) {
                throw new Error("Template file kosong");
            }
            const url = window.URL.createObjectURL(new Blob([response.data]));
            const link = document.createElement("a");
            link.href = url;
            link.setAttribute("download", "Template_Import_User.xlsx");
            document.body.appendChild(link);
            link.click();
            setTimeout(() => {
                link.remove();
                window.URL.revokeObjectURL(url);
            }, 100);
            toast.success("Template Excel terbaru berhasil diunduh");
        } catch (error) {
            console.error("Error downloading template:", error);
            toast.error("Gagal mengunduh template Excel");
        } finally {
            setDownloadingTemplate(false);
        }
    };

    const handleExportUsers = async () => {
        if (exporting) return;
        try {
            setExporting(true);
            const params = new URLSearchParams();
            if (filters.periode) params.append("periode", filters.periode);
            if (filters.role) params.append("role", filters.role);
            if (filters.division_id)
                params.append("division_id", filters.division_id);
            if (filters.sumber_magang)
                params.append("sumber_magang", filters.sumber_magang);
            if (filters.is_active)
                params.append("is_active", filters.is_active);
            if (filters.search?.trim())
                params.append("search", filters.search.trim());

            const response = await axiosInstance.get(
                `/admin/users/export?${params.toString()}`,
                { responseType: "blob" },
            );
            const url = window.URL.createObjectURL(new Blob([response.data]));
            const link = document.createElement("a");
            link.href = url;

            const todayStr = new Date().toISOString().slice(0, 10);
            const sanitizeSlug = (val) =>
                String(val)
                    .trim()
                    .replace(/[^a-zA-Z0-9_-]+/g, "_")
                    .replace(/^_+|_+$/g, "")
                    .slice(0, 32);

            let filename = "Export_Users";
            if (filters.periode) filename += `_${sanitizeSlug(filters.periode)}`;
            if (filters.role) filename += `_${sanitizeSlug(filters.role)}`;
            if (filters.sumber_magang)
                filename += `_${sanitizeSlug(filters.sumber_magang)}`;
            filename += `_${todayStr}.xlsx`;

            link.setAttribute("download", filename);
            document.body.appendChild(link);
            link.click();
            setTimeout(() => {
                link.remove();
                window.URL.revokeObjectURL(url);
            }, 100);

            setShowExportModal(false);
            toast.success("Data pengguna berhasil diekspor ke Excel");
        } catch (error) {
            console.error("Error exporting users:", error);
            toast.error("Gagal mengekspor data pengguna");
        } finally {
            setExporting(false);
        }
    };

    const handleDragOver = (e) => {
        e.preventDefault();
        setIsDragging(true);
    };

    const handleDragLeave = (e) => {
        e.preventDefault();
        setIsDragging(false);
    };

    const handleDrop = (e) => {
        e.preventDefault();
        setIsDragging(false);
        const file = e.dataTransfer?.files?.[0];
        if (file) handleFileSelect(file);
    };

    const handleFileSelect = (file) => {
        if (!file) return;
        const lowerName = (file.name || "").toLowerCase();
        if (lowerName.endsWith(".xls") && !lowerName.endsWith(".xlsx")) {
            toast.error(
                "Format lama (.xls) tidak didukung. Simpan ulang file sebagai Excel Workbook (.xlsx).",
            );
            return;
        }
        if (!lowerName.endsWith(".xlsx")) {
            toast.error("File harus berformat Excel modern (.xlsx)");
            return;
        }
        if (file.size > 5 * 1024 * 1024) {
            toast.error("Ukuran file terlalu besar (maksimal 5 MB)");
            return;
        }
        setImportFile(file);
        setImportErrors([]);
        setImportErrorMsg("");
        setImportPreview(null);
        runImportPreview(file);
    };

    const handleImportSubmit = async () => {
        if (!importFile || importing || previewingImport) {
            if (!importFile) toast.error("Pilih file Excel (.xlsx) terlebih dahulu");
            return;
        }
        try {
            setImporting(true);
            setImportErrors([]);
            setImportErrorMsg("");

            const fd = new FormData();
            fd.append("file", importFile);

            const response = await axiosInstance.post("/admin/users/import", fd, {
                headers: { "Content-Type": "multipart/form-data" },
            });

            if (response.data?.success) {
                toast.success(
                    response.data.message ||
                        `Berhasil mengimpor ${response.data.data?.count || 0} pengguna`,
                    { duration: 5000 },
                );
                closeImportModal();
                await Promise.all([fetchUsers(), fetchDivisions()]);
            } else {
                const errs = response.data?.errors || [];
                setImportErrorMsg(response.data?.message || "Import gagal.");
                setImportErrors(Array.isArray(errs) ? errs : []);
                toast.error(response.data?.message || "Validasi import gagal");
            }
        } catch (error) {
            const resp = error.response?.data;
            const errs = resp?.errors || [];
            setImportErrorMsg(resp?.message || "Gagal mengimpor data pengguna.");
            setImportErrors(Array.isArray(errs) ? errs : []);
            toast.error(resp?.message || "Gagal mengimpor data pengguna");
        } finally {
            setImporting(false);
        }
    };

    // ---------- Derived Table Pagination & Form Context ----------
    const filteredUsers = users;
    const totalPages = Math.max(1, Math.ceil(filteredUsers.length / itemsPerPage));
    const safePage = Math.min(currentPage, totalPages);
    const currentUsers = filteredUsers.slice(
        (safePage - 1) * itemsPerPage,
        safePage * itemsPerPage,
    );

    const isEditingSelf =
        Boolean(editingId) && Number(editingId) === Number(currentAdmin?.id);
    const selectedDivisionObj = divisions.find(
        (d) => Number(d.id) === Number(formData.division_id),
    );
    const createPwStrength = useMemo(
        () => evaluatePasswordStrength(formData.password),
        [formData.password],
    );
    const resetPwStrength = useMemo(
        () => evaluatePasswordStrength(resetPasswordData.newPassword),
        [resetPasswordData.newPassword],
    );

    const supervisedDivsForDeleteTarget = useMemo(() => {
        if (!userToDelete) return [];
        return divisions.filter(
            (d) => Number(d.supervisor_id) === Number(userToDelete.id),
        );
    }, [userToDelete, divisions]);

    const filteredModalDivisions = useMemo(() => {
        const q = divisionSearch.trim().toLowerCase();
        return divisions.filter((div) =>
            !q ? true : div.name.toLowerCase().includes(q),
        );
    }, [divisions, divisionSearch]);

    return (
        <div className="container-fluid py-3 au-page">
            {/* Page Header */}
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
                <div>
                    <h1 className="page-title mb-1">
                        <i
                            className="bi bi-people-fill me-2 text-primary"
                            aria-hidden="true"
                        />
                        Manajemen Pengguna
                    </h1>
                    <p className="text-muted mb-0">
                        Kelola akun karyawan, supervisor, admin, serta import &amp;
                        export data Excel
                    </p>
                </div>
                <div className="d-flex flex-wrap gap-2">
                    <button
                        type="button"
                        className="btn btn-primary"
                        onClick={openCreateModal}
                    >
                        <i className="bi bi-person-plus-fill me-2" aria-hidden="true" />
                        Tambah User
                    </button>
                    <button
                        type="button"
                        className="btn btn-success"
                        onClick={() => setShowImportModal(true)}
                    >
                        <i className="bi bi-upload me-2" aria-hidden="true" />
                        Import Excel
                    </button>
                    <button
                        type="button"
                        className="btn btn-outline-primary position-relative"
                        onClick={() => setShowExportModal(true)}
                        title="Export data pengguna ke Excel"
                    >
                        <i className="bi bi-download me-2" aria-hidden="true" />
                        Export Excel
                        {Object.values(filters).some((v) => v) && (
                            <span
                                className="position-absolute top-0 start-100 translate-middle badge rounded-pill bg-warning text-dark"
                                title="Filter sedang aktif"
                            >
                                <i className="bi bi-funnel-fill" aria-hidden="true" />
                            </span>
                        )}
                    </button>
                </div>
            </div>

            {/* Unified Filter Bar */}
            <FilterBar
                title="Filter Pengguna"
                activeChips={activeFilterChips}
                onReset={resetFilters}
                rightActions={
                    <span className="badge text-bg-light border text-body fw-semibold">
                        <i
                            className="bi bi-people-fill me-1 text-primary"
                            aria-hidden="true"
                        />
                        {filteredUsers.length}
                        {allUsers.length > 0 &&
                        allUsers.length !== filteredUsers.length
                            ? ` / ${allUsers.length}`
                            : ""}{" "}
                        pengguna
                    </span>
                }
            >
                <AdvancedFilters
                    filters={filters}
                    setFilters={setFilters}
                    onFilterChange={() => setCurrentPage(1)}
                    selectedUserIds={[]}
                    setSelectedUserIds={() => {}}
                    showDivision={true}
                    showPeriode={true}
                    showUser={false}
                    showSumberMagang={true}
                    role="admin"
                    externalUsers={allUsers.length > 0 ? allUsers : users}
                    externalDivisions={divisions}
                />

                <div className="row g-2 align-items-end">
                    <div className="col-12 col-md-4">
                        <label
                            htmlFor="admin-users-search"
                            className="form-label small fw-semibold mb-1"
                        >
                            Pencarian
                        </label>
                        <input
                            id="admin-users-search"
                            type="text"
                            className="form-control form-control-sm"
                            placeholder="Cari nama, email, NIP, posisi..."
                            value={filters.search}
                            onChange={(e) =>
                                handleFilterChange("search", e.target.value)
                            }
                        />
                    </div>
                    <div className="col-6 col-md-4">
                        <label
                            htmlFor="admin-users-role"
                            className="form-label small fw-semibold mb-1"
                        >
                            Role
                        </label>
                        <select
                            id="admin-users-role"
                            className="form-select form-select-sm"
                            value={filters.role}
                            onChange={(e) =>
                                handleFilterChange("role", e.target.value)
                            }
                        >
                            <option value="">Semua Role</option>
                            <option value="user">Karyawan</option>
                            <option value="supervisor">Supervisor</option>
                            <option value="admin">Admin</option>
                        </select>
                    </div>
                    <div className="col-6 col-md-4">
                        <label
                            htmlFor="admin-users-status"
                            className="form-label small fw-semibold mb-1"
                        >
                            Status Akun
                        </label>
                        <select
                            id="admin-users-status"
                            className="form-select form-select-sm"
                            value={filters.is_active}
                            onChange={(e) =>
                                handleFilterChange("is_active", e.target.value)
                            }
                        >
                            <option value="">Semua Status</option>
                            <option value="1">Aktif</option>
                            <option value="0">Nonaktif</option>
                        </select>
                    </div>
                </div>
            </FilterBar>

            {/* Users Table & Mobile Card View */}
            <div className="card border-0 shadow-sm">
                <div className="card-body p-0">
                    {loading ? (
                        <div className="text-center py-5">
                            <div
                                className="spinner-border text-primary"
                                role="status"
                            >
                                <span className="visually-hidden">
                                    Memuat data pengguna...
                                </span>
                            </div>
                        </div>
                    ) : currentUsers.length === 0 ? (
                        <div className="text-center py-5 px-3 text-muted">
                            <i
                                className="bi bi-people fs-1 d-block mb-2 opacity-50"
                                aria-hidden="true"
                            />
                            <p className="mb-2">
                                {activeFilterChips.length > 0
                                    ? "Tidak ada pengguna yang sesuai dengan filter."
                                    : "Belum ada data pengguna."}
                            </p>
                            {activeFilterChips.length > 0 && (
                                <button
                                    type="button"
                                    className="btn btn-sm btn-outline-primary"
                                    onClick={resetFilters}
                                >
                                    Reset Filter
                                </button>
                            )}
                        </div>
                    ) : (
                        <>
                            {/* Desktop Table */}
                            <div className="table-responsive d-none d-lg-block">
                                <table className="table table-hover align-middle mb-0">
                                    <thead className="table-light">
                                        <tr>
                                            <th
                                                className="text-center"
                                                style={{ width: "52px" }}
                                            >
                                                No
                                            </th>
                                            <th>Pengguna</th>
                                            <th>Email</th>
                                            <th>Role</th>
                                            <th>Divisi</th>
                                            <th>Periode &amp; Sumber</th>
                                            <th>Status</th>
                                            <th
                                                className="text-center"
                                                style={{ width: "145px" }}
                                            >
                                                Aksi
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {currentUsers.map((user, idx) => {
                                            const rowNum = getRowNumber(
                                                safePage,
                                                itemsPerPage,
                                                idx,
                                            );
                                            const roleMeta = getRoleMeta(user.role);
                                            const isSelf =
                                                Number(user.id) ===
                                                Number(currentAdmin?.id);

                                            return (
                                                <tr key={user.id}>
                                                    <td className="text-center">
                                                        <span className="history-row-num">
                                                            {rowNum}
                                                        </span>
                                                    </td>
                                                    <td>
                                                        <div className="d-flex align-items-center gap-2">
                                                            <img
                                                                src={getAvatarUrl(user)}
                                                                alt={user.name}
                                                                className="rounded-circle flex-shrink-0"
                                                                style={{
                                                                    width: "38px",
                                                                    height: "38px",
                                                                    objectFit: "cover",
                                                                }}
                                                                onError={(e) => {
                                                                    e.target.onerror = null;
                                                                    e.target.src =
                                                                        getDefaultAvatarUrl(
                                                                            user.name,
                                                                            128,
                                                                        );
                                                                }}
                                                            />
                                                            <div className="min-w-0">
                                                                <div className="fw-semibold small d-flex align-items-center gap-1">
                                                                    <span className="text-truncate">
                                                                        {user.name}
                                                                    </span>
                                                                    {isSelf && (
                                                                        <span className="badge bg-primary bg-opacity-10 text-primary">
                                                                            Anda
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                <div
                                                                    className="text-muted text-truncate"
                                                                    style={{
                                                                        fontSize:
                                                                            "0.75rem",
                                                                    }}
                                                                >
                                                                    {user.position
                                                                        ? user.position
                                                                        : user.nip
                                                                          ? `NIP: ${user.nip}`
                                                                          : "Tanpa NIP"}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td className="small">
                                                        {user.email}
                                                    </td>
                                                    <td className="text-nowrap">
                                                        <span
                                                            className={`au-role-badge ${roleMeta.badgeCls}`}
                                                        >
                                                            <i
                                                                className={`bi ${roleMeta.icon}`}
                                                                aria-hidden="true"
                                                            />
                                                            {roleMeta.label}
                                                        </span>
                                                    </td>
                                                    <td className="text-nowrap">
                                                        {user.division?.name ? (
                                                            <span className="badge bg-primary bg-opacity-10 text-primary">
                                                                {user.division.name}
                                                            </span>
                                                        ) : (
                                                            <span className="text-muted small">
                                                                -
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="text-nowrap small">
                                                        {user.role === "user" ? (
                                                            <div>
                                                                <div className="fw-medium">
                                                                    {user.periode || "-"}
                                                                </div>
                                                                <div
                                                                    className="text-muted"
                                                                    style={{
                                                                        fontSize:
                                                                            "0.74rem",
                                                                    }}
                                                                >
                                                                    {user.sumber_magang
                                                                        ? SUMBER_MAGANG_LABELS[
                                                                              user
                                                                                  .sumber_magang
                                                                          ] ||
                                                                          user.sumber_magang
                                                                        : "-"}
                                                                </div>
                                                            </div>
                                                        ) : (
                                                            <span className="text-muted">
                                                                -
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="text-nowrap">
                                                        <StatusBadge
                                                            active={user.is_active}
                                                            onClick={
                                                                isSelf
                                                                    ? null
                                                                    : () =>
                                                                          handleToggleUserStatus(
                                                                              user,
                                                                          )
                                                            }
                                                            disabled={
                                                                togglingId ===
                                                                user.id
                                                            }
                                                            title={
                                                                isSelf
                                                                    ? "Akun Anda sedang aktif"
                                                                    : "Klik untuk ubah status aktif/nonaktif"
                                                            }
                                                        />
                                                    </td>
                                                    <td className="text-center text-nowrap">
                                                        <div className="d-inline-flex gap-1">
                                                            <button
                                                                type="button"
                                                                className="btn btn-sm btn-outline-primary"
                                                                onClick={() =>
                                                                    openEditModal(
                                                                        user,
                                                                    )
                                                                }
                                                                title="Edit Pengguna"
                                                                aria-label={`Edit ${user.name}`}
                                                            >
                                                                <i
                                                                    className="bi bi-pencil"
                                                                    aria-hidden="true"
                                                                />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="btn btn-sm btn-outline-warning"
                                                                onClick={() =>
                                                                    openResetPasswordModal(
                                                                        user,
                                                                    )
                                                                }
                                                                title="Reset Password"
                                                                aria-label={`Reset password ${user.name}`}
                                                            >
                                                                <i
                                                                    className="bi bi-key"
                                                                    aria-hidden="true"
                                                                />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="btn btn-sm btn-outline-danger"
                                                                disabled={isSelf}
                                                                onClick={() => {
                                                                    setUserToDelete(
                                                                        user,
                                                                    );
                                                                    setShowDeleteModal(
                                                                        true,
                                                                    );
                                                                }}
                                                                title={
                                                                    isSelf
                                                                        ? "Tidak dapat menghapus akun sendiri"
                                                                        : "Hapus Pengguna"
                                                                }
                                                                aria-label={`Hapus ${user.name}`}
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
                                </table>
                            </div>

                            {/* Mobile & Tablet Card List */}
                            <div className="d-lg-none attendance-mobile-list p-2">
                                {currentUsers.map((user, idx) => {
                                    const rowNum = getRowNumber(
                                        safePage,
                                        itemsPerPage,
                                        idx,
                                    );
                                    const roleMeta = getRoleMeta(user.role);
                                    const isSelf =
                                        Number(user.id) ===
                                        Number(currentAdmin?.id);

                                    return (
                                        <div
                                            key={user.id}
                                            className="attendance-mobile-card"
                                        >
                                            <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
                                                <div className="d-flex align-items-center gap-2 min-w-0">
                                                    <span className="history-row-num">
                                                        #{rowNum}
                                                    </span>
                                                    <img
                                                        src={getAvatarUrl(user)}
                                                        alt={user.name}
                                                        className="rounded-circle flex-shrink-0"
                                                        style={{
                                                            width: "36px",
                                                            height: "36px",
                                                            objectFit: "cover",
                                                        }}
                                                        onError={(e) => {
                                                            e.target.onerror = null;
                                                            e.target.src =
                                                                getDefaultAvatarUrl(
                                                                    user.name,
                                                                    128,
                                                                );
                                                        }}
                                                    />
                                                    <div className="min-w-0">
                                                        <div className="fw-semibold small text-truncate">
                                                            {user.name}
                                                            {isSelf && " (Anda)"}
                                                        </div>
                                                        <div
                                                            className="text-muted text-truncate"
                                                            style={{
                                                                fontSize: "0.75rem",
                                                            }}
                                                        >
                                                            {user.email}
                                                        </div>
                                                    </div>
                                                </div>
                                                <StatusBadge
                                                    active={user.is_active}
                                                    size="sm"
                                                    onClick={
                                                        isSelf
                                                            ? null
                                                            : () =>
                                                                  handleToggleUserStatus(
                                                                      user,
                                                                  )
                                                    }
                                                    disabled={
                                                        togglingId === user.id
                                                    }
                                                />
                                            </div>

                                            <div className="d-flex flex-wrap align-items-center gap-2 small mb-2">
                                                <span
                                                    className={`au-role-badge ${roleMeta.badgeCls}`}
                                                >
                                                    <i
                                                        className={`bi ${roleMeta.icon}`}
                                                        aria-hidden="true"
                                                    />
                                                    {roleMeta.label}
                                                </span>
                                                {user.division?.name && (
                                                    <span className="badge bg-primary bg-opacity-10 text-primary">
                                                        {user.division.name}
                                                    </span>
                                                )}
                                                {user.role === "user" &&
                                                    user.periode && (
                                                        <span className="text-muted small">
                                                            Periode {user.periode}
                                                        </span>
                                                    )}
                                            </div>

                                            <div className="d-flex gap-2 pt-2 border-top">
                                                <button
                                                    type="button"
                                                    className="btn btn-sm btn-outline-primary flex-grow-1"
                                                    style={{ minHeight: "40px" }}
                                                    onClick={() =>
                                                        openEditModal(user)
                                                    }
                                                >
                                                    <i
                                                        className="bi bi-pencil me-1"
                                                        aria-hidden="true"
                                                    />
                                                    Edit
                                                </button>
                                                <button
                                                    type="button"
                                                    className="btn btn-sm btn-outline-warning flex-grow-1"
                                                    style={{ minHeight: "40px" }}
                                                    onClick={() =>
                                                        openResetPasswordModal(
                                                            user,
                                                        )
                                                    }
                                                >
                                                    <i
                                                        className="bi bi-key me-1"
                                                        aria-hidden="true"
                                                    />
                                                    Reset PW
                                                </button>
                                                {!isSelf && (
                                                    <button
                                                        type="button"
                                                        className="btn btn-sm btn-outline-danger"
                                                        style={{
                                                            minHeight: "40px",
                                                            minWidth: "44px",
                                                        }}
                                                        onClick={() => {
                                                            setUserToDelete(user);
                                                            setShowDeleteModal(
                                                                true,
                                                            );
                                                        }}
                                                        aria-label={`Hapus ${user.name}`}
                                                    >
                                                        <i
                                                            className="bi bi-trash"
                                                            aria-hidden="true"
                                                        />
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>

                            {/* Unified Pagination */}
                            {filteredUsers.length > 0 && (
                                <HistoryPagination
                                    page={safePage}
                                    totalPages={totalPages}
                                    totalRecords={filteredUsers.length}
                                    limit={itemsPerPage}
                                    onPageChange={setCurrentPage}
                                    itemLabel="pengguna"
                                    ariaLabel="Navigasi halaman daftar pengguna"
                                />
                            )}
                        </>
                    )}
                </div>
            </div>

            {/* ==============================================================
                ADD / EDIT USER MODAL (Role-Aware, 2-Tab, Zero Broken Labels)
               ============================================================== */}
            <AppModal
                show={showModal}
                onClose={closeUserModal}
                title={editingId ? "Edit Pengguna" : "Tambah Pengguna Baru"}
                subtitle={
                    editingId
                        ? `Perbarui data akun, role, dan penempatan untuk ${editingUserObj?.name || ""}`
                        : "Pilih role terlebih dahulu agar kolom penempatan menyesuaikan otomatis"
                }
                icon={editingId ? "bi-pencil-square" : "bi-person-plus-fill"}
                tone={editingId ? "warning" : "primary"}
                size="lg"
                staticBackdrop
                preventClose={submitting}
                footer={
                    <>
                        <button
                            type="button"
                            className="btn btn-outline-secondary btn-compact-mobile"
                            onClick={closeUserModal}
                            disabled={submitting}
                        >
                            Batal
                        </button>
                        <button
                            type="submit"
                            form="admin-user-form"
                            className="btn btn-primary btn-compact-mobile"
                            disabled={submitting}
                        >
                            {submitting ? (
                                <>
                                    <span
                                        className="spinner-border spinner-border-sm"
                                        role="status"
                                        aria-hidden="true"
                                    />
                                    Menyimpan...
                                </>
                            ) : (
                                <>
                                    <i
                                        className="bi bi-check-lg"
                                        aria-hidden="true"
                                    />
                                    {editingId
                                        ? "Simpan Perubahan"
                                        : "Simpan Pengguna"}
                                </>
                            )}
                        </button>
                    </>
                }
            >
                <form id="admin-user-form" onSubmit={handleSubmit} noValidate>
                    {/* 2-Tab Switcher inside Modal */}
                    <div
                        className="au-modal-tabs"
                        role="tablist"
                        aria-label="Bagian formulir pengguna"
                    >
                        <button
                            type="button"
                            role="tab"
                            aria-selected={modalTab === "account"}
                            className={`au-modal-tab ${modalTab === "account" ? "is-active" : ""}`}
                            onClick={() => setModalTab("account")}
                        >
                            <i className="bi bi-person-vcard-fill" aria-hidden="true" />
                            <span>Akun &amp; Penempatan</span>
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={modalTab === "profile"}
                            className={`au-modal-tab ${modalTab === "profile" ? "is-active" : ""}`}
                            onClick={() => setModalTab("profile")}
                        >
                            <i className="bi bi-share-fill" aria-hidden="true" />
                            <span>Profil &amp; Media Sosial</span>
                        </button>
                    </div>

                    {modalTab === "account" && (
                        <div>
                            {/* Role Selector Cards */}
                            <div className="au-section-card">
                                <div className="au-section-title">
                                    <i
                                        className="bi bi-shield-check text-primary"
                                        aria-hidden="true"
                                    />
                                    <span>
                                        Peran / Role Akun{" "}
                                        <span className="text-danger">*</span>
                                    </span>
                                </div>
                                <div
                                    className="au-role-grid"
                                    role="radiogroup"
                                    aria-label="Pilih role pengguna"
                                >
                                    {ROLE_OPTIONS.map((opt) => {
                                        const selected =
                                            formData.role === opt.value;
                                        return (
                                            <button
                                                key={opt.value}
                                                type="button"
                                                role="radio"
                                                aria-checked={selected}
                                                disabled={
                                                    submitting || isEditingSelf
                                                }
                                                className={`au-role-card ${selected ? "is-selected" : ""}`}
                                                onClick={() =>
                                                    handleRoleSelect(opt.value)
                                                }
                                            >
                                                <div className="au-role-card-head">
                                                    <span className="d-inline-flex align-items-center gap-1">
                                                        <i
                                                            className={`bi ${opt.icon}`}
                                                            aria-hidden="true"
                                                        />
                                                        {opt.label}
                                                    </span>
                                                    {selected && (
                                                        <i
                                                            className="bi bi-check-circle-fill text-primary"
                                                            aria-hidden="true"
                                                        />
                                                    )}
                                                </div>
                                                <div className="au-role-card-desc">
                                                    {opt.desc}
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                                {isEditingSelf && (
                                    <span className="au-field-hint">
                                        <i
                                            className="bi bi-lock-fill me-1"
                                            aria-hidden="true"
                                        />
                                        Role dan status akun Anda sendiri dikunci
                                        untuk mencegah kehilangan akses Admin.
                                    </span>
                                )}
                            </div>

                            {/* Basic Identity */}
                            <div className="au-section-card">
                                <div className="au-section-title">
                                    <i
                                        className="bi bi-person-badge text-primary"
                                        aria-hidden="true"
                                    />
                                    <span>Identitas Utama</span>
                                </div>
                                <div className="row g-3">
                                    <div className="col-md-6">
                                        <label
                                            htmlFor="au-name"
                                            className="au-field-label"
                                        >
                                            <span className="au-field-label-text">
                                                Nama Lengkap{" "}
                                                <span className="text-danger">*</span>
                                            </span>
                                        </label>
                                        <input
                                            id="au-name"
                                            type="text"
                                            className={`form-control ${formErrors.name ? "is-invalid" : ""}`}
                                            placeholder="Masukkan nama lengkap"
                                            value={formData.name}
                                            onChange={(e) => {
                                                setFormData({
                                                    ...formData,
                                                    name: e.target.value,
                                                });
                                                if (formErrors.name) {
                                                    setFormErrors((p) => ({
                                                        ...p,
                                                        name: "",
                                                    }));
                                                }
                                            }}
                                            disabled={submitting}
                                            required
                                        />
                                        {formErrors.name && (
                                            <div className="invalid-feedback">
                                                {formErrors.name}
                                            </div>
                                        )}
                                    </div>

                                    <div className="col-md-6">
                                        <label
                                            htmlFor="au-email"
                                            className="au-field-label"
                                        >
                                            <span className="au-field-label-text">
                                                Email{" "}
                                                <span className="text-danger">*</span>
                                            </span>
                                        </label>
                                        <input
                                            id="au-email"
                                            type="email"
                                            className={`form-control ${formErrors.email ? "is-invalid" : ""}`}
                                            placeholder="nama@perusahaan.com"
                                            value={formData.email}
                                            onChange={(e) => {
                                                setFormData({
                                                    ...formData,
                                                    email: e.target.value,
                                                });
                                                if (formErrors.email) {
                                                    setFormErrors((p) => ({
                                                        ...p,
                                                        email: "",
                                                    }));
                                                }
                                            }}
                                            disabled={submitting}
                                            required
                                        />
                                        {formErrors.email && (
                                            <div className="invalid-feedback">
                                                {formErrors.email}
                                            </div>
                                        )}
                                    </div>

                                    <div className="col-md-6">
                                        <label
                                            htmlFor="au-nip"
                                            className="au-field-label"
                                        >
                                            <span className="au-field-label-text">
                                                NIP / Nomor Induk{" "}
                                                <span className="text-danger">
                                                    *
                                                </span>
                                            </span>
                                        </label>
                                        <input
                                            id="au-nip"
                                            type="text"
                                            className={`form-control ${formErrors.nip ? "is-invalid" : ""}`}
                                            placeholder="Nomor Induk Karyawan"
                                            value={formData.nip}
                                            onChange={(e) => {
                                                setFormData({
                                                    ...formData,
                                                    nip: e.target.value,
                                                });
                                                if (formErrors.nip) {
                                                    setFormErrors((p) => ({
                                                        ...p,
                                                        nip: "",
                                                    }));
                                                }
                                            }}
                                            disabled={submitting}
                                            required
                                        />
                                        {formErrors.nip && (
                                            <div className="invalid-feedback">
                                                {formErrors.nip}
                                            </div>
                                        )}
                                    </div>

                                    <div className="col-md-6">
                                        <label
                                            htmlFor="au-position"
                                            className="au-field-label"
                                        >
                                            <span className="au-field-label-text">
                                                Posisi / Jabatan{" "}
                                                <span className="text-danger">
                                                    *
                                                </span>
                                            </span>
                                        </label>
                                        <input
                                            id="au-position"
                                            type="text"
                                            className={`form-control ${formErrors.position ? "is-invalid" : ""}`}
                                            placeholder={
                                                formData.role === "supervisor"
                                                    ? "Contoh: Lead Engineer"
                                                    : formData.role === "admin"
                                                      ? "Contoh: System Administrator"
                                                      : "Contoh: Web Developer"
                                            }
                                            value={formData.position}
                                            onChange={(e) => {
                                                setFormData({
                                                    ...formData,
                                                    position: e.target.value,
                                                });
                                                if (formErrors.position) {
                                                    setFormErrors((p) => ({
                                                        ...p,
                                                        position: "",
                                                    }));
                                                }
                                            }}
                                            disabled={submitting}
                                            required
                                        />
                                        {formErrors.position && (
                                            <div className="invalid-feedback">
                                                {formErrors.position}
                                            </div>
                                        )}
                                    </div>

                                    <div className="col-md-6">
                                        <label
                                            htmlFor="au-phone"
                                            className="au-field-label"
                                        >
                                            <span className="au-field-label-text">
                                                Nomor Telepon{" "}
                                                <span className="text-danger">
                                                    *
                                                </span>
                                            </span>
                                        </label>
                                        <input
                                            id="au-phone"
                                            type="text"
                                            className={`form-control ${formErrors.phone ? "is-invalid" : ""}`}
                                            placeholder="08xxxxxxxxxx"
                                            value={formData.phone}
                                            onChange={(e) => {
                                                setFormData({
                                                    ...formData,
                                                    phone: e.target.value,
                                                });
                                                if (formErrors.phone) {
                                                    setFormErrors((p) => ({
                                                        ...p,
                                                        phone: "",
                                                    }));
                                                }
                                            }}
                                            disabled={submitting}
                                            required
                                        />
                                        {formErrors.phone && (
                                            <div className="invalid-feedback">
                                                {formErrors.phone}
                                            </div>
                                        )}
                                    </div>

                                    <div className="col-md-6">
                                        <label
                                            htmlFor="au-status"
                                            className="au-field-label"
                                        >
                                            <span className="au-field-label-text">
                                                Status Akun
                                            </span>
                                        </label>
                                        <select
                                            id="au-status"
                                            className="form-select"
                                            value={String(formData.is_active)}
                                            disabled={
                                                submitting || isEditingSelf
                                            }
                                            onChange={(e) =>
                                                setFormData({
                                                    ...formData,
                                                    is_active:
                                                        e.target.value === "true",
                                                })
                                            }
                                        >
                                            <option value="true">Aktif</option>
                                            <option value="false">Nonaktif</option>
                                        </select>
                                    </div>

                                    <div className="col-12">
                                        <label
                                            htmlFor="au-address"
                                            className="au-field-label"
                                        >
                                            <span className="au-field-label-text">
                                                Alamat Domisili
                                            </span>
                                            <span className="au-optional-tag">
                                                Opsional
                                            </span>
                                        </label>
                                        <textarea
                                            id="au-address"
                                            className="form-control"
                                            rows="2"
                                            placeholder="Masukkan alamat domisili lengkap"
                                            value={formData.address}
                                            onChange={(e) =>
                                                setFormData({
                                                    ...formData,
                                                    address: e.target.value,
                                                })
                                            }
                                            disabled={submitting}
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* Division & Placement (Role-Aware) */}
                            {formData.role !== "admin" ? (
                                <div className="au-section-card">
                                    <div className="au-section-title">
                                        <i
                                            className="bi bi-diagram-3-fill text-primary"
                                            aria-hidden="true"
                                        />
                                        <span>
                                            {formData.role === "supervisor"
                                                ? "Penugasan Divisi Binaan"
                                                : "Penempatan Divisi & Periode"}
                                        </span>
                                    </div>
                                    <div className="row g-3">
                                        <div className="col-12">
                                            <label
                                                htmlFor="division-search-input-user"
                                                className="au-field-label"
                                            >
                                                <span className="au-field-label-text">
                                                    {formData.role === "supervisor"
                                                        ? "Divisi yang Dibina"
                                                        : "Divisi"}
                                                </span>
                                                <span className="au-optional-tag">
                                                    Opsional
                                                </span>
                                            </label>
                                            <div
                                                className="position-relative"
                                                onBlur={(e) => {
                                                    if (
                                                        !e.currentTarget.contains(
                                                            e.relatedTarget,
                                                        )
                                                    ) {
                                                        setDivisionDropdownOpen(
                                                            false,
                                                        );
                                                        if (!formData.division_id)
                                                            setDivisionSearch("");
                                                    }
                                                }}
                                                tabIndex={-1}
                                            >
                                                <div
                                                    className={`au-combobox-control ${
                                                        formErrors.division_id
                                                            ? "border-danger"
                                                            : ""
                                                    }`}
                                                    onClick={() => {
                                                        setDivisionDropdownOpen(
                                                            true,
                                                        );
                                                        divisionInputRef.current?.focus();
                                                    }}
                                                >
                                                    {selectedDivisionObj && (
                                                        <span className="badge text-bg-primary d-inline-flex align-items-center gap-1 py-1 px-2">
                                                            <i
                                                                className="bi bi-diagram-3-fill"
                                                                aria-hidden="true"
                                                            />
                                                            {
                                                                selectedDivisionObj.name
                                                            }
                                                            <button
                                                                type="button"
                                                                className="btn-close btn-close-white"
                                                                style={{
                                                                    fontSize:
                                                                        "0.52rem",
                                                                }}
                                                                aria-label="Hapus pilihan divisi"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    setFormData({
                                                                        ...formData,
                                                                        division_id:
                                                                            "",
                                                                        supervisor_id:
                                                                            "",
                                                                    });
                                                                    setDivisionSearch(
                                                                        "",
                                                                    );
                                                                }}
                                                            />
                                                        </span>
                                                    )}
                                                    <input
                                                        ref={divisionInputRef}
                                                        id="division-search-input-user"
                                                        type="text"
                                                        className="au-combobox-input"
                                                        placeholder={
                                                            selectedDivisionObj
                                                                ? ""
                                                                : "Ketik nama divisi..."
                                                        }
                                                        value={divisionSearch}
                                                        disabled={submitting}
                                                        onChange={(e) => {
                                                            setDivisionSearch(
                                                                e.target.value,
                                                            );
                                                            setDivisionDropdownOpen(
                                                                true,
                                                            );
                                                            if (
                                                                formData.division_id
                                                            ) {
                                                                setFormData({
                                                                    ...formData,
                                                                    division_id: "",
                                                                    supervisor_id:
                                                                        "",
                                                                });
                                                            }
                                                        }}
                                                        onFocus={() =>
                                                            setDivisionDropdownOpen(
                                                                true,
                                                            )
                                                        }
                                                    />
                                                </div>

                                                {divisionDropdownOpen && (
                                                    <div className="au-combobox-dropdown">
                                                        <button
                                                            type="button"
                                                            className="au-combobox-item border-bottom text-muted"
                                                            onClick={() => {
                                                                setFormData({
                                                                    ...formData,
                                                                    division_id: "",
                                                                    supervisor_id:
                                                                        "",
                                                                });
                                                                setDivisionSearch(
                                                                    "",
                                                                );
                                                                setDivisionDropdownOpen(
                                                                    false,
                                                                );
                                                            }}
                                                        >
                                                            <i
                                                                className="bi bi-x-circle"
                                                                aria-hidden="true"
                                                            />
                                                            <span>
                                                                Tanpa divisi
                                                            </span>
                                                        </button>

                                                        {filteredModalDivisions.map(
                                                            (div) => {
                                                                const occupiedByOther =
                                                                    formData.role ===
                                                                        "supervisor" &&
                                                                    Boolean(
                                                                        div.supervisor_id,
                                                                    ) &&
                                                                    Number(
                                                                        div.supervisor_id,
                                                                    ) !==
                                                                        Number(
                                                                            editingId,
                                                                        );
                                                                const selected =
                                                                    Number(
                                                                        formData.division_id,
                                                                    ) ===
                                                                    Number(
                                                                        div.id,
                                                                    );
                                                                return (
                                                                    <button
                                                                        key={
                                                                            div.id
                                                                        }
                                                                        type="button"
                                                                        disabled={
                                                                            occupiedByOther
                                                                        }
                                                                        className={`au-combobox-item ${
                                                                            selected
                                                                                ? "is-selected"
                                                                                : ""
                                                                        } ${
                                                                            occupiedByOther
                                                                                ? "is-disabled"
                                                                                : ""
                                                                        }`}
                                                                        onClick={() => {
                                                                            setFormData(
                                                                                {
                                                                                    ...formData,
                                                                                    division_id:
                                                                                        String(
                                                                                            div.id,
                                                                                        ),
                                                                                    supervisor_id:
                                                                                        formData.role ===
                                                                                        "user"
                                                                                            ? div.supervisor_id ||
                                                                                              ""
                                                                                            : "",
                                                                                },
                                                                            );
                                                                            setDivisionSearch(
                                                                                "",
                                                                            );
                                                                            setDivisionDropdownOpen(
                                                                                false,
                                                                            );
                                                                            if (
                                                                                formErrors.division_id
                                                                            ) {
                                                                                setFormErrors(
                                                                                    (
                                                                                        p,
                                                                                    ) => ({
                                                                                        ...p,
                                                                                        division_id:
                                                                                            "",
                                                                                    }),
                                                                                );
                                                                            }
                                                                        }}
                                                                    >
                                                                        <i
                                                                            className="bi bi-diagram-3 text-primary"
                                                                            aria-hidden="true"
                                                                        />
                                                                        <div className="flex-grow-1 min-w-0">
                                                                            <div className="text-truncate">
                                                                                {
                                                                                    div.name
                                                                                }
                                                                            </div>
                                                                            <div
                                                                                className="text-muted"
                                                                                style={{
                                                                                    fontSize:
                                                                                        "0.74rem",
                                                                                }}
                                                                            >
                                                                                {div
                                                                                    .supervisor
                                                                                    ?.name
                                                                                    ? `Supervisor: ${div.supervisor.name}`
                                                                                    : "Belum ada supervisor"}
                                                                                {occupiedByOther
                                                                                    ? " (Sudah terisi)"
                                                                                    : ""}
                                                                            </div>
                                                                        </div>
                                                                        {selected && (
                                                                            <i
                                                                                className="bi bi-check2"
                                                                                aria-hidden="true"
                                                                            />
                                                                        )}
                                                                    </button>
                                                                );
                                                            },
                                                        )}

                                                        {filteredModalDivisions.length ===
                                                            0 && (
                                                            <div className="p-3 text-center text-muted small">
                                                                Divisi &ldquo;
                                                                {divisionSearch}
                                                                &rdquo; tidak
                                                                ditemukan
                                                            </div>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                            {formErrors.division_id && (
                                                <div className="small text-danger mt-1">
                                                    {formErrors.division_id}
                                                </div>
                                            )}
                                            {formData.role === "user" &&
                                                selectedDivisionObj && (
                                                    <span className="au-field-hint">
                                                        <i
                                                            className="bi bi-person-check-fill me-1 text-primary"
                                                            aria-hidden="true"
                                                        />
                                                        Supervisor Pembimbing:{" "}
                                                        <strong>
                                                            {selectedDivisionObj
                                                                .supervisor
                                                                ?.name ||
                                                                "Belum ditunjuk"}
                                                        </strong>
                                                    </span>
                                                )}
                                            {formData.role === "supervisor" && (
                                                <span className="au-field-hint">
                                                    <i
                                                        className="bi bi-info-circle me-1"
                                                        aria-hidden="true"
                                                    />
                                                    Penunjukan divisi akan
                                                    otomatis menyinkronkan
                                                    supervisor pada divisi dan
                                                    anggotanya.
                                                </span>
                                            )}
                                        </div>

                                        {/* Intern-only fields strictly for Karyawan (role: user) */}
                                        {formData.role === "user" && (
                                            <>
                                                <div className="col-md-6">
                                                    <label
                                                        htmlFor="au-periode"
                                                        className="au-field-label"
                                                    >
                                                        <span className="au-field-label-text">
                                                            Periode / Batch{" "}
                                                            <span className="text-danger">
                                                                *
                                                            </span>
                                                        </span>
                                                    </label>
                                                    <input
                                                        id="au-periode"
                                                        type="text"
                                                        list="au-periode-suggestions"
                                                        className={`form-control ${
                                                            formErrors.periode
                                                                ? "is-invalid"
                                                                : ""
                                                        }`}
                                                        placeholder="Contoh: 2026-01 atau Angkatan 1"
                                                        value={formData.periode}
                                                        disabled={submitting}
                                                        onChange={(e) => {
                                                            setFormData({
                                                                ...formData,
                                                                periode:
                                                                    e.target
                                                                        .value,
                                                            });
                                                            if (
                                                                formErrors.periode
                                                            ) {
                                                                setFormErrors(
                                                                    (p) => ({
                                                                        ...p,
                                                                        periode:
                                                                            "",
                                                                    }),
                                                                );
                                                            }
                                                        }}
                                                        required
                                                    />
                                                    <datalist id="au-periode-suggestions">
                                                        {uniquePeriodes.map(
                                                            (p) => (
                                                                <option
                                                                    key={p}
                                                                    value={p}
                                                                />
                                                            ),
                                                        )}
                                                    </datalist>
                                                    {formErrors.periode && (
                                                        <div className="invalid-feedback">
                                                            {formErrors.periode}
                                                        </div>
                                                    )}
                                                </div>

                                                <div className="col-md-6">
                                                    <label
                                                        htmlFor="au-sumber"
                                                        className="au-field-label"
                                                    >
                                                        <span className="au-field-label-text">
                                                            Sumber Magang{" "}
                                                            <span className="text-danger">
                                                                *
                                                            </span>
                                                        </span>
                                                    </label>
                                                    <select
                                                        id="au-sumber"
                                                        className={`form-select ${
                                                            formErrors.sumber_magang
                                                                ? "is-invalid"
                                                                : ""
                                                        }`}
                                                        value={
                                                            formData.sumber_magang
                                                        }
                                                        disabled={submitting}
                                                        onChange={(e) => {
                                                            setFormData({
                                                                ...formData,
                                                                sumber_magang:
                                                                    e.target
                                                                        .value,
                                                            });
                                                            if (
                                                                formErrors.sumber_magang
                                                            ) {
                                                                setFormErrors(
                                                                    (p) => ({
                                                                        ...p,
                                                                        sumber_magang:
                                                                            "",
                                                                    }),
                                                                );
                                                            }
                                                        }}
                                                        required
                                                    >
                                                        <option value="">
                                                            Pilih Sumber
                                                        </option>
                                                        {SUMBER_MAGANG_OPTIONS.map(
                                                            (opt) => (
                                                                <option
                                                                    key={
                                                                        opt.value
                                                                    }
                                                                    value={
                                                                        opt.value
                                                                    }
                                                                >
                                                                    {opt.label}
                                                                </option>
                                                            ),
                                                        )}
                                                    </select>
                                                    {formErrors.sumber_magang && (
                                                        <div className="invalid-feedback">
                                                            {
                                                                formErrors.sumber_magang
                                                            }
                                                        </div>
                                                    )}
                                                </div>
                                            </>
                                        )}
                                    </div>
                                </div>
                            ) : (
                                <div
                                    className="rounded-3 p-3 mb-3 small d-flex align-items-start gap-2"
                                    style={{
                                        backgroundColor: "var(--info-soft)",
                                        border: "1px solid var(--info-soft-border)",
                                        color: "var(--info-soft-text)",
                                    }}
                                >
                                    <i
                                        className="bi bi-shield-lock-fill mt-1 flex-shrink-0"
                                        aria-hidden="true"
                                    />
                                    <span>
                                        Akun <strong>Administrator</strong>{" "}
                                        memiliki akses sistem penuh tanpa terikat
                                        divisi, periode, maupun sumber magang.
                                    </span>
                                </div>
                            )}

                            {/* Password Provisioning (Create) or Reset Shortcut (Edit) */}
                            {!editingId ? (
                                <div className="au-section-card mb-0">
                                    <div className="au-section-title justify-content-between flex-wrap">
                                        <span className="d-inline-flex align-items-center gap-2">
                                            <i
                                                className="bi bi-key-fill text-warning"
                                                aria-hidden="true"
                                            />
                                            <span>Keamanan &amp; Password Awal</span>
                                        </span>
                                        <div className="d-flex gap-1">
                                            <button
                                                type="button"
                                                className="btn btn-sm btn-outline-primary"
                                                disabled={submitting}
                                                onClick={() => {
                                                    const pw =
                                                        generateSecurePassword();
                                                    setFormData((prev) => ({
                                                        ...prev,
                                                        password: pw,
                                                        confirmPassword: pw,
                                                    }));
                                                    setShowPassword(true);
                                                    setShowConfirmPassword(true);
                                                    setFormErrors((p) => ({
                                                        ...p,
                                                        password: "",
                                                        confirmPassword: "",
                                                    }));
                                                    toast.success(
                                                        "Password aman dibuat",
                                                    );
                                                }}
                                            >
                                                <i
                                                    className="bi bi-magic me-1"
                                                    aria-hidden="true"
                                                />
                                                Buat Otomatis
                                            </button>
                                            {formData.password && (
                                                <button
                                                    type="button"
                                                    className="btn btn-sm btn-outline-secondary"
                                                    onClick={() =>
                                                        copyPasswordToClipboard(
                                                            formData.password,
                                                        )
                                                    }
                                                    title="Salin password"
                                                    aria-label="Salin password"
                                                >
                                                    <i
                                                        className="bi bi-clipboard"
                                                        aria-hidden="true"
                                                    />
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    <div className="row g-3">
                                        <div className="col-md-6">
                                            <label
                                                htmlFor="au-password"
                                                className="au-field-label"
                                            >
                                                <span className="au-field-label-text">
                                                    Password{" "}
                                                    <span className="text-danger">
                                                        *
                                                    </span>
                                                </span>
                                            </label>
                                            <div className="input-group">
                                                <input
                                                    id="au-password"
                                                    type={
                                                        showPassword
                                                            ? "text"
                                                            : "password"
                                                    }
                                                    className={`form-control ${
                                                        formErrors.password
                                                            ? "is-invalid"
                                                            : ""
                                                    }`}
                                                    placeholder="Minimal 6 karakter"
                                                    value={formData.password}
                                                    onChange={(e) => {
                                                        setFormData({
                                                            ...formData,
                                                            password:
                                                                e.target.value,
                                                        });
                                                        if (formErrors.password) {
                                                            setFormErrors(
                                                                (p) => ({
                                                                    ...p,
                                                                    password: "",
                                                                }),
                                                            );
                                                        }
                                                    }}
                                                    disabled={submitting}
                                                    autoComplete="new-password"
                                                    required
                                                />
                                                <button
                                                    type="button"
                                                    className="btn btn-outline-secondary"
                                                    onClick={() =>
                                                        setShowPassword((s) => !s)
                                                    }
                                                    aria-label={
                                                        showPassword
                                                            ? "Sembunyikan password"
                                                            : "Tampilkan password"
                                                    }
                                                >
                                                    <i
                                                        className={`bi ${
                                                            showPassword
                                                                ? "bi-eye-slash"
                                                                : "bi-eye"
                                                        }`}
                                                        aria-hidden="true"
                                                    />
                                                </button>
                                            </div>
                                            {formErrors.password && (
                                                <div className="small text-danger mt-1">
                                                    {formErrors.password}
                                                </div>
                                            )}
                                            {formData.password && (
                                                <>
                                                    <div className="au-strength-bars">
                                                        {[1, 2, 3, 4].map((s) => (
                                                            <span
                                                                key={s}
                                                                className={`au-strength-seg ${
                                                                    s <=
                                                                    createPwStrength.level
                                                                        ? createPwStrength.cls
                                                                        : ""
                                                                }`}
                                                            />
                                                        ))}
                                                    </div>
                                                    <span className="au-field-hint mt-0">
                                                        Kekuatan:{" "}
                                                        <strong>
                                                            {
                                                                createPwStrength.label
                                                            }
                                                        </strong>
                                                    </span>
                                                </>
                                            )}
                                        </div>

                                        <div className="col-md-6">
                                            <label
                                                htmlFor="au-confirm-password"
                                                className="au-field-label"
                                            >
                                                <span className="au-field-label-text">
                                                    Konfirmasi Password{" "}
                                                    <span className="text-danger">
                                                        *
                                                    </span>
                                                </span>
                                            </label>
                                            <div className="input-group">
                                                <input
                                                    id="au-confirm-password"
                                                    type={
                                                        showConfirmPassword
                                                            ? "text"
                                                            : "password"
                                                    }
                                                    className={`form-control ${
                                                        formErrors.confirmPassword
                                                            ? "is-invalid"
                                                            : ""
                                                    }`}
                                                    placeholder="Ulangi password"
                                                    value={
                                                        formData.confirmPassword
                                                    }
                                                    onChange={(e) => {
                                                        setFormData({
                                                            ...formData,
                                                            confirmPassword:
                                                                e.target.value,
                                                        });
                                                        if (
                                                            formErrors.confirmPassword
                                                        ) {
                                                            setFormErrors(
                                                                (p) => ({
                                                                    ...p,
                                                                    confirmPassword:
                                                                        "",
                                                                }),
                                                            );
                                                        }
                                                    }}
                                                    disabled={submitting}
                                                    autoComplete="new-password"
                                                    required
                                                />
                                                <button
                                                    type="button"
                                                    className="btn btn-outline-secondary"
                                                    onClick={() =>
                                                        setShowConfirmPassword(
                                                            (s) => !s,
                                                        )
                                                    }
                                                    aria-label={
                                                        showConfirmPassword
                                                            ? "Sembunyikan konfirmasi password"
                                                            : "Tampilkan konfirmasi password"
                                                    }
                                                >
                                                    <i
                                                        className={`bi ${
                                                            showConfirmPassword
                                                                ? "bi-eye-slash"
                                                                : "bi-eye"
                                                        }`}
                                                        aria-hidden="true"
                                                    />
                                                </button>
                                            </div>
                                            {formErrors.confirmPassword && (
                                                <div className="small text-danger mt-1">
                                                    {formErrors.confirmPassword}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            ) : (
                                <div
                                    className="rounded-3 p-3 d-flex flex-wrap align-items-center justify-content-between gap-2 small"
                                    style={{
                                        backgroundColor: "var(--info-soft)",
                                        border: "1px solid var(--info-soft-border)",
                                        color: "var(--info-soft-text)",
                                    }}
                                >
                                    <div className="d-flex align-items-center gap-2">
                                        <i
                                            className="bi bi-key-fill fs-5 flex-shrink-0"
                                            aria-hidden="true"
                                        />
                                        <span>
                                            Perlu mengganti password akun ini?
                                            Gunakan fitur Reset Password.
                                        </span>
                                    </div>
                                    {editingUserObj && (
                                        <button
                                            type="button"
                                            className="btn btn-sm btn-warning fw-semibold"
                                            onClick={() => {
                                                const target = editingUserObj;
                                                closeUserModal();
                                                openResetPasswordModal(target);
                                            }}
                                        >
                                            <i
                                                className="bi bi-key me-1"
                                                aria-hidden="true"
                                            />
                                            Reset Password
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    {/* TAB 2: PROFIL & MEDIA SOSIAL (100% Preserved, Clean Labels) */}
                    {modalTab === "profile" && (
                        <div className="au-section-card mb-0">
                            <div className="au-section-title">
                                <i
                                    className="bi bi-person-lines-fill text-primary"
                                    aria-hidden="true"
                                />
                                <span>Bio &amp; Tautan Media Sosial</span>
                            </div>
                            <div className="row g-3">
                                <div className="col-12">
                                    <label
                                        htmlFor="au-bio"
                                        className="au-field-label"
                                    >
                                        <span className="au-field-label-text">
                                            Bio / Tentang Pengguna
                                        </span>
                                        <span className="au-optional-tag tabular-nums">
                                            {formData.bio.length} / 500
                                        </span>
                                    </label>
                                    <textarea
                                        id="au-bio"
                                        className={`form-control ${formErrors.bio ? "is-invalid" : ""}`}
                                        rows="3"
                                        maxLength={500}
                                        placeholder="Deskripsi singkat keahlian atau peran pengguna..."
                                        value={formData.bio}
                                        onChange={(e) =>
                                            setFormData({
                                                ...formData,
                                                bio: e.target.value,
                                            })
                                        }
                                        disabled={submitting}
                                    />
                                    {formErrors.bio && (
                                        <div className="invalid-feedback">
                                            {formErrors.bio}
                                        </div>
                                    )}
                                </div>

                                {[
                                    {
                                        key: "linkedin",
                                        label: "LinkedIn",
                                        icon: "bi-linkedin text-primary",
                                        placeholder: "linkedin.com/in/username",
                                    },
                                    {
                                        key: "github",
                                        label: "GitHub",
                                        icon: "bi-github",
                                        placeholder: "github.com/username",
                                    },
                                    {
                                        key: "instagram",
                                        label: "Instagram",
                                        icon: "bi-instagram text-danger",
                                        placeholder: "@username",
                                    },
                                    {
                                        key: "telegram",
                                        label: "Telegram",
                                        icon: "bi-telegram text-info",
                                        placeholder: "@username",
                                    },
                                    {
                                        key: "twitter",
                                        label: "Twitter / X",
                                        icon: "bi-twitter-x",
                                        placeholder: "@username",
                                    },
                                    {
                                        key: "facebook",
                                        label: "Facebook",
                                        icon: "bi-facebook text-primary",
                                        placeholder: "facebook.com/username",
                                    },
                                ].map((soc) => (
                                    <div key={soc.key} className="col-md-6">
                                        <label
                                            htmlFor={`au-social-${soc.key}`}
                                            className="au-field-label"
                                        >
                                            <span className="au-field-label-text">
                                                <i
                                                    className={`bi ${soc.icon} me-1`}
                                                    aria-hidden="true"
                                                />
                                                {soc.label}
                                            </span>
                                            <span className="au-optional-tag">
                                                Opsional
                                            </span>
                                        </label>
                                        <input
                                            id={`au-social-${soc.key}`}
                                            type="text"
                                            className="form-control"
                                            placeholder={soc.placeholder}
                                            value={formData[soc.key]}
                                            onChange={(e) =>
                                                setFormData({
                                                    ...formData,
                                                    [soc.key]: e.target.value,
                                                })
                                            }
                                            disabled={submitting}
                                        />
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </form>
            </AppModal>

            {/* ==============================================================
                IMPORT EXCEL MODAL (Top Template Bar + 4 Modes + Dry-Run Preview)
               ============================================================== */}
            <AppModal
                show={showImportModal}
                onClose={closeImportModal}
                title="Import &amp; Edit Massal Pengguna"
                subtitle="Tambah massal dari Template Resmi atau perbarui data langsung dari file Export Excel"
                icon="bi-file-earmark-arrow-up"
                tone="success"
                size="lg"
                staticBackdrop
                preventClose={importing}
                footer={
                    <>
                        <button
                            type="button"
                            className="btn btn-outline-secondary btn-compact-mobile"
                            onClick={closeImportModal}
                            disabled={importing}
                        >
                            Batal
                        </button>
                        {importFile && (
                            <button
                                type="button"
                                className="btn btn-outline-primary btn-compact-mobile"
                                onClick={() => runImportPreview()}
                                disabled={previewingImport || importing}
                            >
                                {previewingImport ? (
                                    <>
                                        <span
                                            className="spinner-border spinner-border-sm"
                                            role="status"
                                            aria-hidden="true"
                                        />
                                        Memeriksa...
                                    </>
                                ) : (
                                    <>
                                        <i
                                            className="bi bi-eye"
                                            aria-hidden="true"
                                        />
                                        Cek Ulang Pratinjau
                                    </>
                                )}
                            </button>
                        )}
                        <button
                            type="button"
                            className="btn btn-success btn-compact-mobile"
                            onClick={handleImportSubmit}
                            disabled={
                                !importFile ||
                                importing ||
                                previewingImport ||
                                importErrors.length > 0
                            }
                        >
                            {importing ? (
                                <>
                                    <span
                                        className="spinner-border spinner-border-sm"
                                        role="status"
                                        aria-hidden="true"
                                    />
                                    Menyimpan...
                                </>
                            ) : (
                                <>
                                    <i
                                        className="bi bi-check-lg"
                                        aria-hidden="true"
                                    />
                                    {importPreview &&
                                    (importPreview.summary?.toCreate || 0) +
                                        (importPreview.summary?.toUpdate || 0) >
                                        0
                                        ? `Jalankan Import (${
                                              (importPreview.summary?.toCreate || 0) +
                                              (importPreview.summary?.toUpdate || 0)
                                          } Perubahan)`
                                        : "Import Sekarang"}
                                </>
                            )}
                        </button>
                    </>
                }
            >
                {/* 1. TOP QUICK-ACTION BAR (Unduh Template di paling atas, tanpa scroll!) */}
                <div className="au-import-toolbar">
                    <div className="small">
                        <div className="fw-bold">
                            <i
                                className="bi bi-file-earmark-spreadsheet-fill text-success me-1"
                                aria-hidden="true"
                            />
                            Mulai Cepat dengan Template Resmi
                        </div>
                        <div className="text-muted">
                            Berisi sheet isian kosong, Contoh Pengisian, dan Panduan lengkap.
                        </div>
                    </div>
                    <button
                        type="button"
                        className="btn btn-sm btn-success flex-shrink-0"
                        onClick={handleDownloadTemplate}
                        disabled={downloadingTemplate || importing}
                    >
                        {downloadingTemplate ? (
                            <>
                                <span
                                    className="spinner-border spinner-border-sm me-1"
                                    role="status"
                                    aria-hidden="true"
                                />
                                Menyiapkan...
                            </>
                        ) : (
                            <>
                                <i
                                    className="bi bi-download me-1"
                                    aria-hidden="true"
                                />
                                Unduh Template (.xlsx)
                            </>
                        )}
                    </button>
                </div>

                {/* 2. PANDUAN LENGKAP & RUNUT (Di bawah tombol Unduh Template) */}
                <details className="au-guide-details mb-3" open>
                    <summary>
                        <span>
                            <i
                                className="bi bi-info-circle-fill text-primary me-2"
                                aria-hidden="true"
                            />
                            Panduan Lengkap &amp; Urutan Langkah (Tambah Baru &amp; Edit Massal)
                        </span>
                        <i
                            className="bi bi-chevron-down text-muted"
                            aria-hidden="true"
                        />
                    </summary>
                    <div className="au-guide-body d-flex flex-column gap-2">
                        <div>
                            <div className="fw-bold mb-1 text-primary">
                                A. Menambah Pengguna Baru Massal
                            </div>
                            <ol className="mb-0 ps-3 d-flex flex-column gap-1">
                                <li>
                                    Jika perlu divisi baru, buat terlebih dahulu
                                    di menu <strong>Manajemen Divisi</strong>{" "}
                                    lalu ketik nama divisinya sesuai daftar di menu tersebut.
                                </li>
                                <li>
                                    Klik <strong>Unduh Template (.xlsx)</strong>{" "}
                                    di atas, lalu isi data pengguna pada sheet{" "}
                                    <em>Template Import User</em> mulai baris ke-2.
                                    Lihat sheet <em>Contoh Pengisian</em> sebagai
                                    acuan (sheet contoh tidak ikut diimpor).
                                </li>
                                <li>
                                    Isi kolom wajib bertanda <code>*</code>:{" "}
                                    <strong>Nama Lengkap</strong>,{" "}
                                    <strong>Email</strong>,{" "}
                                    <strong>Password</strong> (min. 6 karakter),{" "}
                                    <strong>NIP / Nomor Induk</strong>,{" "}
                                    <strong>Posisi / Jabatan</strong>,{" "}
                                    <strong>Nomor Telepon</strong>, dan{" "}
                                    <strong>Role</strong>.
                                </li>
                                <li>
                                    Khusus Role <strong>user</strong> (Karyawan),{" "}
                                    <strong>Periode</strong> dan{" "}
                                    <strong>Sumber Magang</strong> wajib diisi;
                                    kosongkan untuk <strong>supervisor</strong>{" "}
                                    &amp; <strong>admin</strong>. Supervisor baru
                                    dan Karyawan baru pada divisi yang sama
                                    dapat langsung diimpor bersamaan dalam 1
                                    file (urutan baris bebas).
                                </li>
                            </ol>
                        </div>
                        <div
                            className="pt-2 border-top"
                            style={{ borderColor: "var(--border-subtle)" }}
                        >
                            <div className="fw-bold mb-1 text-primary">
                                B. Edit Massal &amp; Penanganan Email Sama
                            </div>
                            <ol className="mb-0 ps-3 d-flex flex-column gap-1">
                                <li>
                                    Gunakan tombol <strong>Export Excel</strong>{" "}
                                    di halaman utama, ubah data pada sheet{" "}
                                    <em>Data Pengguna</em>{" "}
                                    (<strong>jangan ubah kolom Email</strong>),
                                    lalu unggah kembali file tersebut di sini.
                                </li>
                                <li>
                                    <strong>Cara sistem membaca kolom Email:</strong>
                                    <ul className="mb-0 ps-3 mt-1 d-flex flex-column gap-1">
                                        <li>
                                            Email <strong>belum terdaftar</strong>:
                                            data pada baris tersebut{" "}
                                            <strong>ditambahkan</strong> sebagai
                                            pengguna baru.
                                        </li>
                                        <li>
                                            Email <strong>sudah terdaftar</strong>:
                                            data pengguna pemilik email tersebut{" "}
                                            <strong>diperbarui</strong> sesuai isi
                                            baris Excel. Demi privasi, kolom Password
                                            otomatis diabaikan untuk akun lama (gunakan
                                            tombol Reset Password pada tabel pengguna
                                            jika ingin mengganti password).
                                        </li>
                                        <li>
                                            Isi baris <strong>sama persis</strong>{" "}
                                            dengan data di sistem: baris dilewati,
                                            tidak ada perubahan.
                                        </li>
                                    </ul>
                                </li>
                            </ol>
                        </div>
                    </div>
                </details>

                {/* 3. FILE DROPZONE */}
                <div
                    className={`au-dropzone ${isDragging ? "is-dragging" : ""}`}
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                    onClick={() => !importing && fileInputRef.current?.click()}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                        if (!importing && (e.key === "Enter" || e.key === " ")) {
                            e.preventDefault();
                            fileInputRef.current?.click();
                        }
                    }}
                >
                    <i
                        className={`bi bi-cloud-arrow-up ${
                            isDragging ? "text-success" : "text-primary"
                        }`}
                        style={{ fontSize: "2.35rem" }}
                        aria-hidden="true"
                    />
                    <div className="mt-1 fw-semibold">
                        {importFile ? (
                            <span className="text-success">
                                <i
                                    className="bi bi-file-earmark-excel-fill me-2"
                                    aria-hidden="true"
                                />
                                {importFile.name}
                            </span>
                        ) : (
                            <>
                                Seret &amp; lepas file Excel (.xlsx) di sini,
                                atau klik untuk memilih
                            </>
                        )}
                    </div>
                    <div className="small text-muted mt-1">
                        {importFile
                            ? `Ukuran: ${(importFile.size / 1024).toFixed(1)} KB`
                            : "Mendukung file Template Resmi maupun file hasil Export Excel (.xlsx, maks. 5 MB)"}
                    </div>
                    {importFile && !importing && (
                        <button
                            type="button"
                            className="btn btn-sm btn-outline-danger mt-2"
                            onClick={(e) => {
                                e.stopPropagation();
                                setImportFile(null);
                                setImportPreview(null);
                                setImportErrors([]);
                                setImportErrorMsg("");
                                if (fileInputRef.current) {
                                    fileInputRef.current.value = "";
                                }
                            }}
                        >
                            <i className="bi bi-x-lg me-1" aria-hidden="true" />
                            Ganti / Hapus File
                        </button>
                    )}
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                        onChange={(e) => handleFileSelect(e.target.files?.[0])}
                        className="d-none"
                    />
                </div>

                {/* 6. LIVE DRY-RUN PREVIEW & VALIDATION REPORT */}
                {previewingImport && (
                    <div className="au-surface-box mt-3 small text-center">
                        <span
                            className="spinner-border spinner-border-sm text-primary me-2"
                            role="status"
                            aria-hidden="true"
                        />
                        Memvalidasi isi Excel &amp; memeriksa perubahan terhadap database...
                    </div>
                )}

                {!previewingImport && importPreview && (
                    <div className="au-preview-box mt-3">
                        <div className="au-preview-header">
                            <span className="fw-bold small">
                                <i
                                    className="bi bi-clipboard2-check-fill text-primary me-1"
                                    aria-hidden="true"
                                />
                                Pratinjau Perubahan ({importPreview.summary?.total || 0}{" "}
                                baris)
                            </span>
                            <div className="d-flex flex-wrap gap-1">
                                {(importPreview.summary?.toCreate || 0) > 0 && (
                                    <span className="au-action-pill is-create">
                                        +{importPreview.summary.toCreate} Baru
                                    </span>
                                )}
                                {(importPreview.summary?.toUpdate || 0) > 0 && (
                                    <span className="au-action-pill is-update">
                                        ~{importPreview.summary.toUpdate}{" "}
                                        Diperbarui
                                    </span>
                                )}
                                {(importPreview.summary?.unchanged || 0) > 0 && (
                                    <span className="au-action-pill is-unchanged">
                                        {importPreview.summary.unchanged} Sama
                                    </span>
                                )}
                                {(importPreview.summary?.errorsCount || 0) > 0 && (
                                    <span className="au-action-pill is-error">
                                        {importPreview.summary.errorsCount} Error
                                    </span>
                                )}
                            </div>
                        </div>

                        {importPreview.warnings?.length > 0 && (
                            <div
                                className="px-3 py-2 small"
                                style={{
                                    backgroundColor: "var(--warning-soft)",
                                    borderBottom:
                                        "1px solid var(--warning-soft-border)",
                                    color: "var(--warning-soft-text)",
                                }}
                            >
                                <div className="fw-bold mb-1">
                                    <i
                                        className="bi bi-exclamation-triangle-fill me-1"
                                        aria-hidden="true"
                                    />
                                    Peringatan (Non-Blokir):
                                </div>
                                <ul className="mb-0 ps-3">
                                    {importPreview.warnings.map((w, idx) => (
                                        <li key={idx}>{w}</li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        {importPreview.previewRows?.length > 0 && (
                            <div className="au-preview-table-wrap">
                                <table className="au-preview-table">
                                    <thead>
                                        <tr>
                                            <th>Baris</th>
                                            <th>Aksi</th>
                                            <th>Nama &amp; Email</th>
                                            <th>Rincian / Perubahan</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {importPreview.previewRows.map((pRow) => {
                                            const badgeMeta =
                                                ACTION_BADGE_MAP[pRow.action] ||
                                                ACTION_BADGE_MAP.unchanged;
                                            return (
                                                <tr key={`${pRow.row}-${pRow.email}`}>
                                                    <td className="tabular-nums">
                                                        {pRow.row}
                                                    </td>
                                                    <td>
                                                        <span
                                                            className={`au-action-pill ${badgeMeta.cls}`}
                                                        >
                                                            <i
                                                                className={`bi ${badgeMeta.icon}`}
                                                                aria-hidden="true"
                                                            />
                                                            {badgeMeta.label}
                                                        </span>
                                                    </td>
                                                    <td>
                                                        <div className="fw-semibold">
                                                            {pRow.name}
                                                        </div>
                                                        <div className="text-muted">
                                                            {pRow.email}
                                                        </div>
                                                    </td>
                                                    <td>{pRow.detail}</td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                )}

                {/* Inline Row-Level Validation Error Report */}
                {(importErrorMsg || importErrors.length > 0) && (
                    <div
                        className="rounded-3 p-3 mt-3 small"
                        role="alert"
                        style={{
                            backgroundColor: "var(--danger-soft)",
                            border: "1px solid var(--danger-soft-border)",
                            color: "var(--danger-soft-text)",
                        }}
                    >
                        <div className="fw-bold d-flex align-items-center gap-2 mb-1">
                            <i
                                className="bi bi-exclamation-octagon-fill flex-shrink-0"
                                aria-hidden="true"
                            />
                            <span>{importErrorMsg || "Validasi gagal"}</span>
                        </div>
                        {importErrors.length > 0 && (
                            <div
                                className="mt-2 d-flex flex-column gap-2"
                                style={{ maxHeight: "190px", overflowY: "auto" }}
                            >
                                {importErrors.map((errItem, idx) => (
                                    <div
                                        key={`${errItem.row || "err"}-${idx}`}
                                        className="rounded-2 p-2"
                                        style={{
                                            backgroundColor: "var(--bg-surface)",
                                            border: "1px solid var(--danger-soft-border)",
                                            color: "var(--text-primary)",
                                        }}
                                    >
                                        <div className="fw-semibold">
                                            {errItem.row
                                                ? `Baris ${errItem.row}`
                                                : "Kesalahan"}
                                            {errItem.name && errItem.name !== "-"
                                                ? ` • ${errItem.name}`
                                                : ""}
                                            {errItem.email && errItem.email !== "-"
                                                ? ` (${errItem.email})`
                                                : ""}
                                        </div>
                                        <ul className="mb-0 mt-1 ps-3 text-danger">
                                            {(errItem.errors || []).map(
                                                (msg, mIdx) => (
                                                    <li key={mIdx}>{msg}</li>
                                                ),
                                            )}
                                        </ul>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}
            </AppModal>

            {/* ==============================================================
                RESET PASSWORD MODAL (Target User Card + Strength + Generator)
               ============================================================== */}
            <AppModal
                show={Boolean(showResetPasswordModal && resetPasswordTarget)}
                onClose={closeResetPasswordModal}
                title="Reset Password Pengguna"
                subtitle="Tetapkan kata sandi baru secara aman untuk akun terpilih"
                icon="bi-key-fill"
                tone="warning"
                size="md"
                staticBackdrop
                preventClose={resettingPassword}
                footer={
                    <>
                        <button
                            type="button"
                            className="btn btn-outline-secondary btn-compact-mobile"
                            onClick={closeResetPasswordModal}
                            disabled={resettingPassword}
                        >
                            Batal
                        </button>
                        <button
                            type="submit"
                            form="admin-reset-password-form"
                            className="btn btn-warning btn-compact-mobile fw-semibold"
                            disabled={
                                resettingPassword ||
                                resetPasswordData.newPassword.length < 6 ||
                                resetPasswordData.newPassword !==
                                    resetPasswordData.confirmPassword
                            }
                        >
                            {resettingPassword ? (
                                <>
                                    <span
                                        className="spinner-border spinner-border-sm"
                                        role="status"
                                        aria-hidden="true"
                                    />
                                    Menyimpan...
                                </>
                            ) : (
                                <>
                                    <i
                                        className="bi bi-check-lg"
                                        aria-hidden="true"
                                    />
                                    Reset Password
                                </>
                            )}
                        </button>
                    </>
                }
            >
                {resetPasswordTarget && (
                    <form
                        id="admin-reset-password-form"
                        onSubmit={handleResetPassword}
                        noValidate
                    >
                        {/* Target User Card */}
                        <div className="modal-target-box d-flex align-items-center gap-3 mb-3">
                            <img
                                src={getAvatarUrl(resetPasswordTarget)}
                                alt={resetPasswordTarget.name}
                                width={44}
                                height={44}
                                className="rounded-circle flex-shrink-0 border"
                                style={{ objectFit: "cover" }}
                                onError={(e) => {
                                    e.target.onerror = null;
                                    e.target.src = getDefaultAvatarUrl(
                                        resetPasswordTarget.name,
                                        128,
                                    );
                                }}
                            />
                            <div className="min-w-0 flex-grow-1">
                                <div className="fw-bold small text-truncate">
                                    {resetPasswordTarget.name}
                                </div>
                                <div
                                    className="text-muted text-truncate"
                                    style={{ fontSize: "0.78rem" }}
                                >
                                    {resetPasswordTarget.email}
                                </div>
                            </div>
                            <span
                                className={`au-role-badge ${getRoleMeta(resetPasswordTarget.role).badgeCls}`}
                            >
                                {getRoleMeta(resetPasswordTarget.role).label}
                            </span>
                        </div>

                        <div className="d-flex justify-content-end gap-1 mb-2">
                            <button
                                type="button"
                                className="btn btn-sm btn-outline-primary"
                                disabled={resettingPassword}
                                onClick={() => {
                                    const pw = generateSecurePassword();
                                    setResetPasswordData({
                                        newPassword: pw,
                                        confirmPassword: pw,
                                    });
                                    setShowResetNewPw(true);
                                    setShowResetConfirmPw(true);
                                    toast.success("Password aman dibuat");
                                }}
                            >
                                <i className="bi bi-magic me-1" aria-hidden="true" />
                                Buat Password Otomatis
                            </button>
                            {resetPasswordData.newPassword && (
                                <button
                                    type="button"
                                    className="btn btn-sm btn-outline-secondary"
                                    onClick={() =>
                                        copyPasswordToClipboard(
                                            resetPasswordData.newPassword,
                                        )
                                    }
                                    title="Salin password baru"
                                    aria-label="Salin password baru"
                                >
                                    <i
                                        className="bi bi-clipboard"
                                        aria-hidden="true"
                                    />
                                </button>
                            )}
                        </div>

                        <div className="mb-3">
                            <label
                                htmlFor="au-reset-pw"
                                className="au-field-label"
                            >
                                <span className="au-field-label-text">
                                    Password Baru{" "}
                                    <span className="text-danger">*</span>
                                </span>
                            </label>
                            <div className="input-group">
                                <input
                                    id="au-reset-pw"
                                    type={showResetNewPw ? "text" : "password"}
                                    className="form-control"
                                    placeholder="Minimal 6 karakter"
                                    value={resetPasswordData.newPassword}
                                    onChange={(e) =>
                                        setResetPasswordData({
                                            ...resetPasswordData,
                                            newPassword: e.target.value,
                                        })
                                    }
                                    disabled={resettingPassword}
                                    autoComplete="new-password"
                                    required
                                />
                                <button
                                    type="button"
                                    className="btn btn-outline-secondary"
                                    onClick={() => setShowResetNewPw((s) => !s)}
                                    aria-label={
                                        showResetNewPw
                                            ? "Sembunyikan password baru"
                                            : "Tampilkan password baru"
                                    }
                                >
                                    <i
                                        className={`bi ${
                                            showResetNewPw
                                                ? "bi-eye-slash"
                                                : "bi-eye"
                                        }`}
                                        aria-hidden="true"
                                    />
                                </button>
                            </div>
                            {resetPasswordData.newPassword && (
                                <>
                                    <div className="au-strength-bars">
                                        {[1, 2, 3, 4].map((s) => (
                                            <span
                                                key={s}
                                                className={`au-strength-seg ${
                                                    s <= resetPwStrength.level
                                                        ? resetPwStrength.cls
                                                        : ""
                                                }`}
                                            />
                                        ))}
                                    </div>
                                    <span className="au-field-hint mt-0">
                                        Kekuatan:{" "}
                                        <strong>{resetPwStrength.label}</strong>
                                    </span>
                                </>
                            )}
                        </div>

                        <div className="mb-3">
                            <label
                                htmlFor="au-reset-pw-confirm"
                                className="au-field-label"
                            >
                                <span className="au-field-label-text">
                                    Konfirmasi Password Baru{" "}
                                    <span className="text-danger">*</span>
                                </span>
                            </label>
                            <div className="input-group">
                                <input
                                    id="au-reset-pw-confirm"
                                    type={
                                        showResetConfirmPw ? "text" : "password"
                                    }
                                    className="form-control"
                                    placeholder="Ketik ulang password baru"
                                    value={resetPasswordData.confirmPassword}
                                    onChange={(e) =>
                                        setResetPasswordData({
                                            ...resetPasswordData,
                                            confirmPassword: e.target.value,
                                        })
                                    }
                                    disabled={resettingPassword}
                                    autoComplete="new-password"
                                    required
                                />
                                <button
                                    type="button"
                                    className="btn btn-outline-secondary"
                                    onClick={() =>
                                        setShowResetConfirmPw((s) => !s)
                                    }
                                    aria-label={
                                        showResetConfirmPw
                                            ? "Sembunyikan konfirmasi password"
                                            : "Tampilkan konfirmasi password"
                                    }
                                >
                                    <i
                                        className={`bi ${
                                            showResetConfirmPw
                                                ? "bi-eye-slash"
                                                : "bi-eye"
                                        }`}
                                        aria-hidden="true"
                                    />
                                </button>
                            </div>
                            {resetPasswordData.confirmPassword && (
                                <div
                                    className={`small mt-2 fw-semibold ${
                                        resetPasswordData.newPassword ===
                                        resetPasswordData.confirmPassword
                                            ? "text-success"
                                            : "text-danger"
                                    }`}
                                >
                                    <i
                                        className={`bi ${
                                            resetPasswordData.newPassword ===
                                            resetPasswordData.confirmPassword
                                                ? "bi-check-circle-fill"
                                                : "bi-x-circle-fill"
                                        } me-1`}
                                        aria-hidden="true"
                                    />
                                    {resetPasswordData.newPassword ===
                                    resetPasswordData.confirmPassword
                                        ? "Konfirmasi password cocok"
                                        : "Konfirmasi password belum cocok"}
                                </div>
                            )}
                        </div>

                        <div className="au-surface-box small">
                            <i
                                className="bi bi-info-circle-fill text-primary me-1"
                                aria-hidden="true"
                            />
                            Sarankan pengguna segera mengganti password melalui
                            menu <strong>Pengaturan Profil</strong> setelah
                            login.
                        </div>
                    </form>
                )}
            </AppModal>

            {/* ==============================================================
                EXPORT CONFIRMATION MODAL (Dark-Mode Native)
               ============================================================== */}
            <AppModal
                show={showExportModal}
                onClose={() => !exporting && setShowExportModal(false)}
                title="Konfirmasi Export Data"
                subtitle="Unduh daftar pengguna dalam format Excel (.xlsx)"
                icon="bi-file-earmark-excel-fill"
                tone="success"
                size="md"
                preventClose={exporting}
                footer={
                    <>
                        <button
                            type="button"
                            className="btn btn-outline-secondary btn-compact-mobile"
                            onClick={() => setShowExportModal(false)}
                            disabled={exporting}
                        >
                            Batal
                        </button>
                        <button
                            type="button"
                            className="btn btn-success btn-compact-mobile"
                            onClick={handleExportUsers}
                            disabled={exporting}
                        >
                            {exporting ? (
                                <>
                                    <span
                                        className="spinner-border spinner-border-sm"
                                        role="status"
                                        aria-hidden="true"
                                    />
                                    Mengekspor...
                                </>
                            ) : (
                                <>
                                    <i
                                        className="bi bi-download"
                                        aria-hidden="true"
                                    />
                                    Lanjutkan Export
                                </>
                            )}
                        </button>
                    </>
                }
            >
                <p className="mb-3 small">
                    Apakah Anda ingin mengekspor daftar pengguna saat ini ke file
                    Excel?
                </p>

                {activeFilterChips.length > 0 ? (
                    <div
                        className="rounded-3 p-3 mb-3 small"
                        style={{
                            backgroundColor: "var(--warning-soft)",
                            border: "1px solid var(--warning-soft-border)",
                            color: "var(--warning-soft-text)",
                        }}
                    >
                        <div className="fw-bold mb-2">
                            <i
                                className="bi bi-funnel-fill me-1"
                                aria-hidden="true"
                            />
                            Export dengan Filter Aktif ({filteredUsers.length} akun):
                        </div>
                        <div className="d-flex flex-wrap gap-1">
                            {activeFilterChips.map((chip) => (
                                <span
                                    key={chip.key}
                                    className="badge bg-primary"
                                >
                                    {chip.label}
                                </span>
                            ))}
                        </div>
                    </div>
                ) : (
                    <div
                        className="rounded-3 p-3 mb-3 small"
                        style={{
                            backgroundColor: "var(--info-soft)",
                            border: "1px solid var(--info-soft-border)",
                            color: "var(--info-soft-text)",
                        }}
                    >
                        <i
                            className="bi bi-info-circle-fill me-1"
                            aria-hidden="true"
                        />
                        Export mencakup <strong>semua data pengguna</strong>{" "}
                        tanpa filter ({allUsers.length || users.length} akun).
                    </div>
                )}

                <div className="au-surface-box small">
                    <div className="d-flex align-items-start gap-2">
                        <i
                            className="bi bi-file-earmark-spreadsheet-fill text-success fs-5 flex-shrink-0"
                            aria-hidden="true"
                        />
                        <div>
                            <div className="fw-semibold">
                                Format Excel Modern (.xlsx) dengan 2 Sheet Terstruktur
                            </div>
                            <div className="text-muted mt-1">
                                Berisi sheet <strong>Data Pengguna</strong>{" "}
                                (siap diedit &amp; diunggah ulang lewat Smart
                                Import tanpa merusak password) dan sheet{" "}
                                <strong>Ringkasan Export</strong>.
                            </div>
                        </div>
                    </div>
                </div>
            </AppModal>

            {/* ==============================================================
                DELETE USER CONFIRMATION MODAL (Impact Warning + Deactivate Alt)
               ============================================================== */}
            <ConfirmModal
                show={Boolean(showDeleteModal && userToDelete)}
                onClose={() => {
                    if (deleting) return;
                    setShowDeleteModal(false);
                    setUserToDelete(null);
                }}
                onConfirm={handleDelete}
                title="Hapus Pengguna"
                subtitle="Tindakan ini bersifat permanen"
                confirmText="Ya, Hapus Permanen"
                confirmIcon="bi-trash3-fill"
                variant="danger"
                loading={deleting}
                loadingText="Menghapus..."
                size="md"
            >
                {userToDelete && (
                    <div className="d-flex flex-column gap-3">
                        <div className="modal-target-box d-flex align-items-center gap-3">
                            <img
                                src={getAvatarUrl(userToDelete)}
                                alt={userToDelete.name}
                                width={48}
                                height={48}
                                className="rounded-circle flex-shrink-0 border"
                                style={{ objectFit: "cover" }}
                                onError={(e) => {
                                    e.target.onerror = null;
                                    e.target.src = getDefaultAvatarUrl(
                                        userToDelete.name,
                                        128,
                                    );
                                }}
                            />
                            <div className="min-w-0 flex-grow-1">
                                <div className="fw-bold text-truncate">
                                    {userToDelete.name}
                                </div>
                                <div className="small text-secondary text-truncate">
                                    {userToDelete.email}
                                </div>
                                <div className="d-flex flex-wrap align-items-center gap-1 mt-1">
                                    <span
                                        className={`au-role-badge ${getRoleMeta(userToDelete.role).badgeCls}`}
                                    >
                                        {getRoleMeta(userToDelete.role).label}
                                    </span>
                                    <StatusBadge
                                        active={userToDelete.is_active}
                                        size="sm"
                                    />
                                    {userToDelete.division?.name && (
                                        <span className="badge bg-primary bg-opacity-10 text-primary">
                                            {userToDelete.division.name}
                                        </span>
                                    )}
                                </div>
                            </div>
                        </div>

                        {supervisedDivsForDeleteTarget.length > 0 && (
                            <div
                                className="rounded-3 p-3 small d-flex align-items-start gap-2"
                                style={{
                                    backgroundColor: "var(--warning-soft)",
                                    border: "1px solid var(--warning-soft-border)",
                                    color: "var(--warning-soft-text)",
                                }}
                            >
                                <i
                                    className="bi bi-exclamation-triangle-fill fs-5 flex-shrink-0"
                                    aria-hidden="true"
                                />
                                <div>
                                    <strong>Dampak Divisi:</strong> Pengguna ini
                                    adalah Supervisor untuk divisi{" "}
                                    <strong>
                                        {supervisedDivsForDeleteTarget
                                            .map((d) => d.name)
                                            .join(", ")}
                                    </strong>
                                    . Penugasan supervisor pada divisi tersebut
                                    akan dilepas otomatis.
                                </div>
                            </div>
                        )}

                        <div className="modal-target-box target-danger small d-flex align-items-start gap-2">
                            <i
                                className="bi bi-exclamation-octagon-fill fs-5 flex-shrink-0"
                                aria-hidden="true"
                            />
                            <div>
                                <div className="fw-semibold">
                                    Tindakan ini tidak dapat dibatalkan!
                                </div>
                                <div>
                                    Menghapus pengguna akan menghapus akun secara
                                    permanen beserta keterkaitannya. Jika ingin
                                    menyimpan riwayat presensi dan logbook,
                                    pilih <strong>Nonaktifkan Akun</strong>{" "}
                                    sebagai gantinya.
                                </div>
                                {userToDelete.is_active && (
                                    <button
                                        type="button"
                                        className="btn btn-sm btn-outline-secondary mt-2"
                                        disabled={
                                            deleting ||
                                            togglingId === userToDelete.id
                                        }
                                        onClick={() =>
                                            handleToggleUserStatus(userToDelete)
                                        }
                                    >
                                        <i
                                            className="bi bi-pause-circle me-1"
                                            aria-hidden="true"
                                        />
                                        Nonaktifkan Akun Saja
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                )}
            </ConfirmModal>
        </div>
    );
};

export default AdminUsers;

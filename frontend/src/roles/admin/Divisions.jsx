import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { Row, Col, Spinner, Table } from "react-bootstrap";
import toast from "react-hot-toast";
import axiosInstance from "../../utils/axiosInstance";
import { getAvatarUrl } from "../../utils/Constant";
import MemberDetailModal from "../../components/MemberDetailModal";
import DivisionDetailModal from "../../components/division/DivisionDetailModal";
import AppModal from "../../components/common/AppModal";
import ConfirmModal from "../../components/common/ConfirmModal";
import StatusBadge from "../../components/common/StatusBadge";
import "../../assets/styles/Division.css";
import "../../assets/styles/AdminUsers.css";

const ACTION_BADGE_MAP = {
    create: { cls: "is-create", label: "Tambah", icon: "bi-plus-circle-fill" },
    update: { cls: "is-update", label: "Perbarui", icon: "bi-pencil-fill" },
    unchanged: { cls: "is-unchanged", label: "Sama", icon: "bi-dash-circle" },
    error: { cls: "is-error", label: "Error", icon: "bi-x-circle-fill" },
};

const EMPTY_FORM = {
    name: "",
    description: "",
    supervisor_id: "",
    periode: "",
    is_active: true,
    assigned_user_ids: [],
};

const countRegularMembers = (div) => {
    const supId = div.supervisor?.id || div.supervisor_id;
    return (div.members || []).filter(
        (m) => m.role !== "supervisor" && m.id !== supId,
    ).length;
};

const AdminDivisions = () => {
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [togglingId, setTogglingId] = useState(null);

    const [divisions, setDivisions] = useState([]);
    const [allUsers, setAllUsers] = useState([]);

    // Filters
    const [filters, setFilters] = useState({
        search: "",
        is_active: "",
        has_supervisor: "",
        periode: "",
    });

    // Modals state
    const [showFormModal, setShowFormModal] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [activeTab, setActiveTab] = useState("info");
    const [formData, setFormData] = useState(EMPTY_FORM);
    const [formErrors, setFormErrors] = useState({});
    const [supervisorSearch, setSupervisorSearch] = useState("");
    const [userSearch, setUserSearch] = useState("");

    const [detailDivisionId, setDetailDivisionId] = useState(null);
    const [selectedMember, setSelectedMember] = useState(null);
    const [selectedMemberDivision, setSelectedMemberDivision] = useState("");
    const [showMemberModal, setShowMemberModal] = useState(false);

    const [deleteTarget, setDeleteTarget] = useState(null);
    const [memberRemoveTarget, setMemberRemoveTarget] = useState(null); // { divisionId, member }

    // Import / Export Excel states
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

    const fetchAll = useCallback(async () => {
        try {
            setLoading(true);
            const [divRes, usersRes] = await Promise.all([
                axiosInstance.get("/admin/divisions"),
                axiosInstance.get("/admin/users"),
            ]);
            const divList = Array.isArray(divRes.data) ? divRes.data : [];
            const userList = Array.isArray(usersRes.data)
                ? usersRes.data
                : usersRes.data?.data || [];
            setDivisions(divList);
            setAllUsers(userList);
        } catch (err) {
            toast.error(
                err.response?.data?.message || "Gagal memuat data divisi",
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchAll();
    }, [fetchAll]);

    const supervisors = useMemo(
        () => allUsers.filter((u) => u.role === "supervisor" && u.is_active !== false),
        [allUsers],
    );

    const unassignedUsers = useMemo(
        () =>
            allUsers.filter(
                (u) =>
                    u.role === "user" &&
                    u.is_active !== false &&
                    !u.division_id,
            ),
        [allUsers],
    );

    const uniquePeriodes = useMemo(
        () => [...new Set(divisions.map((d) => d.periode).filter(Boolean))],
        [divisions],
    );

    const filteredDivisions = useMemo(() => {
        const q = filters.search.trim().toLowerCase();
        return divisions.filter((div) => {
            if (q) {
                const match =
                    div.name?.toLowerCase().includes(q) ||
                    div.description?.toLowerCase().includes(q) ||
                    div.supervisor?.name?.toLowerCase().includes(q) ||
                    div.periode?.toLowerCase().includes(q);
                if (!match) return false;
            }
            if (filters.is_active !== "") {
                if (div.is_active !== (filters.is_active === "1")) return false;
            }
            if (filters.has_supervisor === "1" && !div.supervisor_id) return false;
            if (filters.has_supervisor === "0" && div.supervisor_id) return false;
            if (filters.periode && div.periode !== filters.periode) return false;
            return true;
        });
    }, [divisions, filters]);

    const kpis = useMemo(() => {
        const total = divisions.length;
        const active = divisions.filter((d) => d.is_active).length;
        const totalMembers = divisions.reduce(
            (sum, d) => sum + countRegularMembers(d),
            0,
        );
        const withoutSup = divisions.filter((d) => !d.supervisor_id).length;
        return { total, active, totalMembers, withoutSup };
    }, [divisions]);

    // Keep DivisionDetailModal automatically synchronized after edits/removals
    const detailDivision = useMemo(
        () => divisions.find((d) => d.id === detailDivisionId) || null,
        [divisions, detailDivisionId],
    );

    const editingDivision = useMemo(
        () => divisions.find((d) => d.id === editingId) || null,
        [divisions, editingId],
    );

    const availableSupervisors = useMemo(() => {
        const originalSupId = editingDivision?.supervisor_id || null;
        const q = supervisorSearch.trim().toLowerCase();
        return supervisors
            .filter((sup) => {
                const leadsOther = divisions.some(
                    (d) => d.supervisor_id === sup.id && d.id !== editingId,
                );
                if (leadsOther && sup.id !== originalSupId) return false;
                if (!q) return true;
                return (
                    sup.name?.toLowerCase().includes(q) ||
                    sup.email?.toLowerCase().includes(q)
                );
            })
            .sort((a, b) => {
                if (a.id === originalSupId) return -1;
                if (b.id === originalSupId) return 1;
                return (a.name || "").localeCompare(b.name || "");
            });
    }, [supervisors, divisions, editingId, editingDivision, supervisorSearch]);

    const filteredUnassigned = useMemo(() => {
        const q = userSearch.trim().toLowerCase();
        if (!q) return unassignedUsers;
        return unassignedUsers.filter(
            (u) =>
                u.name?.toLowerCase().includes(q) ||
                u.email?.toLowerCase().includes(q),
        );
    }, [unassignedUsers, userSearch]);

    const occupiedSupervisorCount = useMemo(() => {
        const originalSupId = editingDivision?.supervisor_id || null;
        return supervisors.filter((sup) => {
            const leadsOther = divisions.some(
                (d) => d.supervisor_id === sup.id && d.id !== editingId,
            );
            return leadsOther && sup.id !== originalSupId;
        }).length;
    }, [supervisors, divisions, editingId, editingDivision]);

    const selectedSupervisorObj = useMemo(() => {
        if (!formData.supervisor_id) return null;
        return (
            supervisors.find((s) => s.id === Number(formData.supervisor_id)) ||
            (editingDivision?.supervisor?.id === Number(formData.supervisor_id)
                ? editingDivision.supervisor
                : null)
        );
    }, [supervisors, formData.supervisor_id, editingDivision]);

    const allFilteredSelected = useMemo(
        () =>
            filteredUnassigned.length > 0 &&
            filteredUnassigned.every((u) =>
                formData.assigned_user_ids.includes(u.id),
            ),
        [filteredUnassigned, formData.assigned_user_ids],
    );

    const handleToggleSelectAllFiltered = () => {
        const filteredIds = filteredUnassigned.map((u) => u.id);
        setFormData((prev) => {
            if (allFilteredSelected) {
                return {
                    ...prev,
                    assigned_user_ids: prev.assigned_user_ids.filter(
                        (id) => !filteredIds.includes(id),
                    ),
                };
            }
            const merged = new Set([...prev.assigned_user_ids, ...filteredIds]);
            return { ...prev, assigned_user_ids: Array.from(merged) };
        });
    };

    const getFallbackAvatar = (name) =>
        `https://ui-avatars.com/api/?name=${encodeURIComponent(
            name || "U",
        )}&background=2563eb&color=fff&size=80`;

    const validateDivisionForm = (data) => {
        const errors = {};
        const cleanName = data.name.trim();
        const cleanPeriode = data.periode.trim();
        const cleanDesc = data.description.trim();

        if (!cleanName) {
            errors.name = "Nama divisi wajib diisi";
        } else if (cleanName.length > 255) {
            errors.name = "Nama divisi maksimal 255 karakter";
        } else {
            const duplicate = divisions.find(
                (d) =>
                    d.id !== editingId &&
                    (d.name || "").trim().toLowerCase() ===
                        cleanName.toLowerCase(),
            );
            if (duplicate) {
                errors.name = `Divisi "${duplicate.name}" sudah terdaftar`;
            }
        }

        if (cleanPeriode.length > 50) {
            errors.periode = "Periode / Batch maksimal 50 karakter";
        }

        if (cleanDesc.length > 1000) {
            errors.description = "Deskripsi maksimal 1000 karakter";
        }

        return errors;
    };

    const handleFieldChange = (field, value) => {
        setFormData((prev) => ({ ...prev, [field]: value }));
        if (formErrors[field]) {
            setFormErrors((prev) => {
                const next = { ...prev };
                delete next[field];
                return next;
            });
        }
    };

    const openCreateModal = () => {
        setEditingId(null);
        setActiveTab("info");
        setSupervisorSearch("");
        setUserSearch("");
        setFormErrors({});
        setFormData(EMPTY_FORM);
        setShowFormModal(true);
    };

    const openEditModal = (division) => {
        setEditingId(division.id);
        setActiveTab("info");
        setSupervisorSearch("");
        setUserSearch("");
        setFormErrors({});
        setFormData({
            name: division.name || "",
            description: division.description || "",
            supervisor_id: division.supervisor_id || division.supervisor?.id || "",
            periode: division.periode || "",
            is_active: division.is_active !== undefined ? division.is_active : true,
            assigned_user_ids: [],
        });
        setShowFormModal(true);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        const errors = validateDivisionForm(formData);
        if (Object.keys(errors).length > 0) {
            setFormErrors(errors);
            setActiveTab("info");
            toast.error(Object.values(errors)[0]);
            return;
        }
        try {
            setSaving(true);
            const payload = {
                name: formData.name.trim(),
                description: formData.description.trim(),
                supervisor_id: formData.supervisor_id,
                periode: formData.periode.trim(),
                is_active: formData.is_active,
            };

            let targetId = editingId;
            if (editingId) {
                await axiosInstance.put(`/admin/divisions/${editingId}`, payload);
            } else {
                const res = await axiosInstance.post("/admin/divisions", payload);
                targetId = res.data?.data?.id;
            }

            if (targetId && formData.assigned_user_ids.length > 0) {
                await axiosInstance.put(
                    `/admin/divisions/${targetId}/assign-users`,
                    { user_ids: formData.assigned_user_ids },
                );
            }

            toast.success(
                editingId
                    ? "Divisi berhasil diperbarui"
                    : "Divisi berhasil ditambahkan",
            );
            setShowFormModal(false);
            setEditingId(null);
            setFormErrors({});
            setFormData(EMPTY_FORM);
            fetchAll();
        } catch (err) {
            const msg = err.response?.data?.message || "Gagal menyimpan divisi";
            if (msg.toLowerCase().includes("nama")) {
                setFormErrors((prev) => ({ ...prev, name: msg }));
                setActiveTab("info");
            }
            toast.error(msg);
        } finally {
            setSaving(false);
        }
    };

    const handleToggleStatus = async (division) => {
        try {
            setTogglingId(division.id);
            await axiosInstance.put(`/admin/divisions/${division.id}/toggle-status`);
            toast.success(
                `Divisi ${division.name} ${
                    division.is_active ? "dinonaktifkan" : "diaktifkan"
                }`,
            );
            fetchAll();
        } catch (err) {
            toast.error(
                err.response?.data?.message || "Gagal mengubah status divisi",
            );
        } finally {
            setTogglingId(null);
        }
    };

    const handleConfirmDelete = async () => {
        if (!deleteTarget) return;
        try {
            setSaving(true);
            await axiosInstance.delete(`/admin/divisions/${deleteTarget.id}`);
            toast.success(`Divisi ${deleteTarget.name} berhasil dihapus`);
            if (detailDivisionId === deleteTarget.id) setDetailDivisionId(null);
            setDeleteTarget(null);
            fetchAll();
        } catch (err) {
            toast.error(
                err.response?.data?.message || "Gagal menghapus divisi",
            );
        } finally {
            setSaving(false);
        }
    };

    const handleConfirmRemoveMember = async () => {
        if (!memberRemoveTarget) return;
        const { divisionId, member } = memberRemoveTarget;
        try {
            setSaving(true);
            await axiosInstance.delete(
                `/admin/divisions/${divisionId}/members/${member.id}`,
            );
            toast.success(`${member.name} dikeluarkan dari divisi`);
            setMemberRemoveTarget(null);
            fetchAll();
        } catch (err) {
            toast.error(
                err.response?.data?.message || "Gagal mengeluarkan anggota",
            );
        } finally {
            setSaving(false);
        }
    };

    const handleViewMember = (member, divName) => {
        setSelectedMember(member);
        setSelectedMemberDivision(divName || "");
        setShowMemberModal(true);
    };

    const toggleAssignUser = (uid) => {
        setFormData((prev) => ({
            ...prev,
            assigned_user_ids: prev.assigned_user_ids.includes(uid)
                ? prev.assigned_user_ids.filter((id) => id !== uid)
                : [...prev.assigned_user_ids, uid],
        }));
    };

    const hasActiveFilter = Object.values(filters).some((v) => v !== "");

    const activeFilterChips = useMemo(() => {
        const chips = [];
        if (filters.search?.trim()) {
            chips.push({ key: "search", label: `Cari: "${filters.search.trim()}"` });
        }
        if (filters.is_active === "1") {
            chips.push({ key: "is_active", label: "Status: Aktif" });
        } else if (filters.is_active === "0") {
            chips.push({ key: "is_active", label: "Status: Nonaktif" });
        }
        if (filters.has_supervisor === "1") {
            chips.push({ key: "has_supervisor", label: "Supervisor: Sudah Ada" });
        } else if (filters.has_supervisor === "0") {
            chips.push({ key: "has_supervisor", label: "Supervisor: Belum Ada" });
        }
        if (filters.periode) {
            chips.push({ key: "periode", label: `Periode: ${filters.periode}` });
        }
        return chips;
    }, [filters]);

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

            const response = await axiosInstance.post("/admin/divisions/import", fd, {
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
                "/admin/divisions/template/download",
                { responseType: "blob" },
            );
            if (!response.data || response.data.size === 0) {
                throw new Error("Template file kosong");
            }
            const url = window.URL.createObjectURL(new Blob([response.data]));
            const link = document.createElement("a");
            link.href = url;
            link.setAttribute("download", "Template_Import_Divisi.xlsx");
            document.body.appendChild(link);
            link.click();
            setTimeout(() => {
                link.remove();
                window.URL.revokeObjectURL(url);
            }, 100);
            toast.success("Template Excel divisi berhasil diunduh");
        } catch (error) {
            console.error("Error downloading division template:", error);
            toast.error("Gagal mengunduh template Excel divisi");
        } finally {
            setDownloadingTemplate(false);
        }
    };

    const handleExportDivisions = async () => {
        if (exporting) return;
        try {
            setExporting(true);
            const params = new URLSearchParams();
            if (filters.periode) params.append("periode", filters.periode);
            if (filters.is_active) params.append("is_active", filters.is_active);
            if (filters.has_supervisor) {
                params.append("has_supervisor", filters.has_supervisor);
            }
            if (filters.search?.trim()) {
                params.append("search", filters.search.trim());
            }

            const response = await axiosInstance.get(
                `/admin/divisions/export?${params.toString()}`,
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

            let filename = "Export_Divisi";
            if (filters.periode) filename += `_${sanitizeSlug(filters.periode)}`;
            filename += `_${todayStr}.xlsx`;

            link.setAttribute("download", filename);
            document.body.appendChild(link);
            link.click();
            setTimeout(() => {
                link.remove();
                window.URL.revokeObjectURL(url);
            }, 100);

            setShowExportModal(false);
            toast.success("Data divisi berhasil diekspor ke Excel");
        } catch (error) {
            console.error("Error exporting divisions:", error);
            toast.error("Gagal mengekspor data divisi");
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

            const response = await axiosInstance.post("/admin/divisions/import", fd, {
                headers: { "Content-Type": "multipart/form-data" },
            });

            if (response.data?.success) {
                toast.success(
                    response.data.message || "Data divisi berhasil diimpor",
                    { duration: 5000 },
                );
                closeImportModal();
                await fetchAll();
            } else {
                const errs = response.data?.errors || [];
                setImportErrorMsg(response.data?.message || "Import gagal.");
                setImportErrors(Array.isArray(errs) ? errs : []);
                toast.error(response.data?.message || "Validasi import gagal");
            }
        } catch (error) {
            const resp = error.response?.data;
            const errs = resp?.errors || [];
            setImportErrorMsg(resp?.message || "Gagal mengimpor data divisi.");
            setImportErrors(Array.isArray(errs) ? errs : []);
            toast.error(resp?.message || "Gagal mengimpor data divisi");
        } finally {
            setImporting(false);
        }
    };

    if (loading && divisions.length === 0) {
        return (
            <div className="div-page text-center py-5">
                <Spinner animation="border" variant="primary" />
                <p className="text-muted small mt-2 mb-0">
                    Memuat manajemen divisi...
                </p>
            </div>
        );
    }

    return (
        <div className="div-page">
            {/* Page Header */}
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                <div>
                    <h1 className="page-title mb-1">
                        <i
                            className="bi bi-diagram-3 text-primary me-2"
                            aria-hidden="true"
                        />
                        Manajemen Divisi
                    </h1>
                    <p className="text-muted small mb-0">
                        Kelola struktur divisi, penugasan supervisor, dan keanggotaan tim
                    </p>
                </div>
                <div className="d-flex flex-wrap gap-2">
                    <button
                        type="button"
                        className="btn btn-primary"
                        onClick={openCreateModal}
                    >
                        <i className="bi bi-plus-lg me-2" aria-hidden="true" />
                        Tambah Divisi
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
                        title="Export data divisi ke Excel"
                    >
                        <i className="bi bi-download me-2" aria-hidden="true" />
                        Export Excel
                        {hasActiveFilter && (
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

            {/* 4 Unified Solid KPI Cards */}
            <Row className="g-3 mb-3">
                <Col xs={6} lg={3}>
                    <div className="kpi-card kpi-blue h-100">
                        <div className="kpi-card-body">
                            <div className="min-w-0">
                                <div className="kpi-card-value div-tabular">
                                    {kpis.total}
                                </div>
                                <p className="kpi-card-label">Total Divisi</p>
                                <div className="kpi-card-meta">Terdaftar</div>
                            </div>
                            <span className="kpi-card-icon" aria-hidden="true">
                                <i className="bi bi-diagram-3-fill" />
                            </span>
                        </div>
                    </div>
                </Col>
                <Col xs={6} lg={3}>
                    <div className="kpi-card kpi-green h-100">
                        <div className="kpi-card-body">
                            <div className="min-w-0">
                                <div className="kpi-card-value div-tabular">
                                    {kpis.active}
                                </div>
                                <p className="kpi-card-label">Divisi Aktif</p>
                                <div className="kpi-card-meta">
                                    {kpis.total - kpis.active} nonaktif
                                </div>
                            </div>
                            <span className="kpi-card-icon" aria-hidden="true">
                                <i className="bi bi-check-circle-fill" />
                            </span>
                        </div>
                    </div>
                </Col>
                <Col xs={6} lg={3}>
                    <div className="kpi-card kpi-slate h-100">
                        <div className="kpi-card-body">
                            <div className="min-w-0">
                                <div className="kpi-card-value div-tabular">
                                    {kpis.totalMembers}
                                </div>
                                <p className="kpi-card-label">Anggota Terdaftar</p>
                                <div className="kpi-card-meta">
                                    {unassignedUsers.length} belum berdivisi
                                </div>
                            </div>
                            <span className="kpi-card-icon" aria-hidden="true">
                                <i className="bi bi-people-fill" />
                            </span>
                        </div>
                    </div>
                </Col>
                <Col xs={6} lg={3}>
                    <div
                        className={`kpi-card ${kpis.withoutSup > 0 ? "kpi-orange" : "kpi-green"} h-100`}
                    >
                        <div className="kpi-card-body">
                            <div className="min-w-0">
                                <div className="kpi-card-value div-tabular">
                                    {kpis.withoutSup}
                                </div>
                                <p className="kpi-card-label">Tanpa Supervisor</p>
                                <div className="kpi-card-meta">
                                    {kpis.withoutSup > 0
                                        ? "Perlu penugasan"
                                        : "Semua terisi"}
                                </div>
                            </div>
                            <span className="kpi-card-icon" aria-hidden="true">
                                <i className="bi bi-person-badge-fill" />
                            </span>
                        </div>
                    </div>
                </Col>
            </Row>

            {/* Always-Visible Compact Filter Bar */}
            <div className="div-surface mb-3">
                <div className="div-toolbar">
                    <div className="flex-grow-1" style={{ minWidth: "200px" }}>
                        <div className="input-group input-group-sm">
                            <span className="input-group-text">
                                <i className="bi bi-search" aria-hidden="true" />
                            </span>
                            <input
                                type="search"
                                className="form-control"
                                placeholder="Cari nama divisi, deskripsi, atau supervisor..."
                                value={filters.search}
                                onChange={(e) =>
                                    setFilters((f) => ({
                                        ...f,
                                        search: e.target.value,
                                    }))
                                }
                                aria-label="Cari divisi"
                            />
                        </div>
                    </div>

                    <select
                        className="form-select form-select-sm"
                        style={{ width: "135px" }}
                        value={filters.is_active}
                        onChange={(e) =>
                            setFilters((f) => ({ ...f, is_active: e.target.value }))
                        }
                        aria-label="Filter status divisi"
                    >
                        <option value="">Semua Status</option>
                        <option value="1">Aktif</option>
                        <option value="0">Nonaktif</option>
                    </select>

                    <select
                        className="form-select form-select-sm"
                        style={{ width: "auto", minWidth: "178px" }}
                        value={filters.has_supervisor}
                        onChange={(e) =>
                            setFilters((f) => ({
                                ...f,
                                has_supervisor: e.target.value,
                            }))
                        }
                        aria-label="Filter ketersediaan supervisor"
                    >
                        <option value="">Semua Supervisor</option>
                        <option value="1">Ada Supervisor</option>
                        <option value="0">Tanpa Supervisor</option>
                    </select>

                    {uniquePeriodes.length > 0 && (
                        <select
                            className="form-select form-select-sm"
                            style={{ width: "145px" }}
                            value={filters.periode}
                            onChange={(e) =>
                                setFilters((f) => ({
                                    ...f,
                                    periode: e.target.value,
                                }))
                            }
                            aria-label="Filter periode"
                        >
                            <option value="">Semua Periode</option>
                            {uniquePeriodes.map((p) => (
                                <option key={p} value={p}>
                                    {p}
                                </option>
                            ))}
                        </select>
                    )}

                    {hasActiveFilter && (
                        <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary"
                            onClick={() =>
                                setFilters({
                                    search: "",
                                    is_active: "",
                                    has_supervisor: "",
                                    periode: "",
                                })
                            }
                        >
                            Reset
                        </button>
                    )}
                </div>
            </div>

            {/* Divisions List — Desktop Table + Mobile Cards */}
            {filteredDivisions.length === 0 ? (
                <div className="div-surface text-center p-5 text-muted">
                    <i
                        className="bi bi-diagram-3 fs-1 d-block mb-2 opacity-50"
                        aria-hidden="true"
                    />
                    <div className="fw-semibold text-body mb-1">
                        {hasActiveFilter
                            ? "Divisi Tidak Ditemukan"
                            : "Belum Ada Divisi"}
                    </div>
                    <p className="small mb-3">
                        {hasActiveFilter
                            ? "Tidak ada divisi yang cocok dengan kriteria filter saat ini."
                            : "Buat divisi pertama untuk mulai mengelompokkan supervisor dan anggota."}
                    </p>
                    {!hasActiveFilter && (
                        <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={openCreateModal}
                        >
                            <i className="bi bi-plus-lg me-1" aria-hidden="true" />
                            Tambah Divisi
                        </button>
                    )}
                </div>
            ) : (
                <>
                    {/* Desktop Table */}
                    <div className="div-surface overflow-hidden d-none d-md-block">
                        <Table responsive hover className="mb-0 align-middle">
                            <thead>
                                <tr>
                                    <th className="col-desc-fixed">Divisi</th>
                                    <th>Supervisor</th>
                                    <th>Periode</th>
                                    <th className="text-center">Anggota</th>
                                    <th className="text-center">Hadir Hari Ini</th>
                                    <th className="text-center">Status</th>
                                    <th className="text-end">Aksi</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredDivisions.map((div) => {
                                    const memberCount = countRegularMembers(div);
                                    const presentToday = div.stats?.presentToday || 0;
                                    return (
                                        <tr key={div.id}>
                                            <td className="col-desc-fixed">
                                                <div className="fw-semibold text-break">
                                                    {div.name}
                                                </div>
                                                {div.description && (
                                                    <div
                                                        className="small text-muted text-clamp-2"
                                                        title={div.description}
                                                    >
                                                        {div.description}
                                                    </div>
                                                )}
                                            </td>
                                            <td>
                                                {div.supervisor ? (
                                                    <button
                                                        type="button"
                                                        className="btn btn-link btn-sm p-0 text-decoration-none d-inline-flex align-items-center gap-2 text-start"
                                                        onClick={() =>
                                                            handleViewMember(
                                                                div.supervisor,
                                                                div.name,
                                                            )
                                                        }
                                                    >
                                                        <img
                                                            src={getAvatarUrl(
                                                                div.supervisor,
                                                            )}
                                                            alt={div.supervisor.name}
                                                            width={28}
                                                            height={28}
                                                            className="div-avatar"
                                                        />
                                                        <span className="small fw-medium">
                                                            {div.supervisor.name}
                                                        </span>
                                                    </button>
                                                ) : (
                                                    <span className="small text-muted">
                                                        Belum diatur
                                                    </span>
                                                )}
                                            </td>
                                            <td className="small">
                                                {div.periode ? (
                                                    <span className="div-status-pill div-status-none">
                                                        {div.periode}
                                                    </span>
                                                ) : (
                                                    <span className="text-muted">—</span>
                                                )}
                                            </td>
                                            <td className="text-center">
                                                <button
                                                    type="button"
                                                    className="btn btn-sm btn-outline-primary py-0 px-2 div-tabular"
                                                    onClick={() =>
                                                        setDetailDivisionId(div.id)
                                                    }
                                                    title="Lihat detail & anggota divisi"
                                                >
                                                    <i
                                                        className="bi bi-people me-1"
                                                        aria-hidden="true"
                                                    />
                                                    {memberCount}
                                                </button>
                                            </td>
                                            <td className="text-center small div-tabular">
                                                <span className="text-success fw-semibold">
                                                    {presentToday}
                                                </span>
                                                <span className="text-muted">
                                                    /{memberCount}
                                                </span>
                                            </td>
                                            <td className="text-center">
                                                <StatusBadge
                                                    active={div.is_active}
                                                    disabled={togglingId === div.id}
                                                    onClick={() =>
                                                        handleToggleStatus(div)
                                                    }
                                                    title="Klik untuk ubah status aktif/nonaktif"
                                                />
                                            </td>
                                            <td className="text-end">
                                                <div className="d-inline-flex gap-1">
                                                    <button
                                                        type="button"
                                                        className="btn btn-sm btn-outline-primary"
                                                        onClick={() =>
                                                            setDetailDivisionId(div.id)
                                                        }
                                                        title="Lihat Detail Divisi"
                                                    >
                                                        <i
                                                            className="bi bi-eye me-1"
                                                            aria-hidden="true"
                                                        />
                                                        Detail
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="btn btn-sm btn-outline-secondary"
                                                        onClick={() =>
                                                            openEditModal(div)
                                                        }
                                                        aria-label={`Edit ${div.name}`}
                                                        title="Edit Divisi"
                                                    >
                                                        <i
                                                            className="bi bi-pencil"
                                                            aria-hidden="true"
                                                        />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="btn btn-sm btn-outline-danger"
                                                        onClick={() =>
                                                            setDeleteTarget(div)
                                                        }
                                                        aria-label={`Hapus ${div.name}`}
                                                        title="Hapus Divisi"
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

                    {/* Mobile Cards */}
                    <div className="d-flex flex-column gap-2 d-md-none">
                        {filteredDivisions.map((div) => {
                            const memberCount = countRegularMembers(div);
                            const presentToday = div.stats?.presentToday || 0;
                            return (
                                <div key={div.id} className="div-member-card">
                                    <div className="d-flex justify-content-between align-items-start gap-2">
                                        <div className="min-w-0">
                                            <div className="fw-bold">{div.name}</div>
                                            {div.periode && (
                                                <div className="small text-muted">
                                                    Periode {div.periode}
                                                </div>
                                            )}
                                        </div>
                                        <StatusBadge
                                            active={div.is_active}
                                            size="sm"
                                        />
                                    </div>
                                    <div className="small text-secondary">
                                        Supervisor:{" "}
                                        <strong>
                                            {div.supervisor?.name || "Belum diatur"}
                                        </strong>{" "}
                                        • Anggota: <strong>{memberCount}</strong> (Hadir{" "}
                                        {presentToday})
                                    </div>
                                    <div className="d-flex gap-2 pt-2 border-top">
                                        <button
                                            type="button"
                                            className="btn btn-sm btn-outline-primary flex-grow-1"
                                            onClick={() => setDetailDivisionId(div.id)}
                                        >
                                            <i className="bi bi-eye me-1" aria-hidden="true" />
                                            Detail
                                        </button>
                                        <button
                                            type="button"
                                            className="btn btn-sm btn-outline-secondary"
                                            onClick={() => openEditModal(div)}
                                            aria-label={`Edit ${div.name}`}
                                        >
                                            <i className="bi bi-pencil" aria-hidden="true" />
                                        </button>
                                        <button
                                            type="button"
                                            className="btn btn-sm btn-outline-danger"
                                            onClick={() => setDeleteTarget(div)}
                                            aria-label={`Hapus ${div.name}`}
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

            {/* Add / Edit Division Modal (Aligned with Tambah Pengguna Baru UI/UX) */}
            <AppModal
                show={showFormModal}
                onClose={() => !saving && setShowFormModal(false)}
                preventClose={saving}
                title={editingId ? "Edit Divisi" : "Tambah Divisi Baru"}
                subtitle={
                    editingId
                        ? `Perbarui informasi dasar, supervisor, dan anggota untuk ${editingDivision?.name || ""}`
                        : "Lengkapi identitas divisi lalu tetapkan supervisor dan anggota"
                }
                icon={editingId ? "bi-pencil-square" : "bi-diagram-3-fill"}
                tone={editingId ? "warning" : "primary"}
                size="lg"
                staticBackdrop
                footer={
                    <>
                        <button
                            type="button"
                            className="btn btn-outline-secondary btn-compact-mobile"
                            disabled={saving}
                            onClick={() => setShowFormModal(false)}
                        >
                            Batal
                        </button>
                        <button
                            type="submit"
                            form="admin-division-form"
                            className="btn btn-primary btn-compact-mobile"
                            disabled={saving}
                        >
                            {saving ? (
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
                                    <i className="bi bi-check-lg" aria-hidden="true" />
                                    {editingId ? "Simpan Perubahan" : "Simpan Divisi"}
                                </>
                            )}
                        </button>
                    </>
                }
            >
                <form id="admin-division-form" onSubmit={handleSubmit} noValidate>
                    {/* 3-Tab Switcher matching Tambah Pengguna Baru */}
                    <div
                        className="au-modal-tabs is-3col"
                        role="tablist"
                        aria-label="Bagian formulir divisi"
                    >
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === "info"}
                            className={`au-modal-tab ${
                                activeTab === "info" ? "is-active" : ""
                            }`}
                            onClick={() => setActiveTab("info")}
                        >
                            <i className="bi bi-building" aria-hidden="true" />
                            <span>Informasi Dasar</span>
                            {Object.keys(formErrors).length > 0 && (
                                <span
                                    className="div-tab-error-dot"
                                    aria-label="Ada kolom yang perlu diperbaiki"
                                />
                            )}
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
                            <i className="bi bi-person-badge-fill" aria-hidden="true" />
                            <span>Supervisor</span>
                            {formData.supervisor_id !== "" && (
                                <span className="au-modal-tab-pill">1</span>
                            )}
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === "members"}
                            className={`au-modal-tab ${
                                activeTab === "members" ? "is-active" : ""
                            }`}
                            onClick={() => setActiveTab("members")}
                        >
                            <i className="bi bi-people-fill" aria-hidden="true" />
                            <span>Anggota</span>
                            {formData.assigned_user_ids.length > 0 && (
                                <span className="au-modal-tab-pill">
                                    +{formData.assigned_user_ids.length}
                                </span>
                            )}
                        </button>
                    </div>

                    {/* Tab 1: Basic Info */}
                    {activeTab === "info" && (
                        <div>
                            <div className="au-section-card">
                                <div className="au-section-title">
                                    <i
                                        className="bi bi-building text-primary"
                                        aria-hidden="true"
                                    />
                                    <span>Identitas Divisi</span>
                                </div>
                                <div className="row g-3">
                                    <div className="col-12">
                                        <label
                                            htmlFor="div-name"
                                            className="au-field-label"
                                        >
                                            <span className="au-field-label-text">
                                                Nama Divisi{" "}
                                                <span className="text-danger">*</span>
                                            </span>
                                        </label>
                                        <input
                                            id="div-name"
                                            type="text"
                                            maxLength={255}
                                            autoFocus
                                            className={`form-control ${
                                                formErrors.name ? "is-invalid" : ""
                                            }`}
                                            placeholder="Contoh: Divisi Pengembangan Web"
                                            value={formData.name}
                                            onChange={(e) =>
                                                handleFieldChange("name", e.target.value)
                                            }
                                            disabled={saving}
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
                                            htmlFor="div-periode"
                                            className="au-field-label"
                                        >
                                            <span className="au-field-label-text">
                                                Periode / Batch
                                            </span>
                                            <span className="au-optional-tag">
                                                Opsional
                                            </span>
                                        </label>
                                        <input
                                            id="div-periode"
                                            type="text"
                                            maxLength={50}
                                            list="div-periode-suggestions"
                                            className={`form-control ${
                                                formErrors.periode ? "is-invalid" : ""
                                            }`}
                                            placeholder="Contoh: 2026-Q1"
                                            value={formData.periode}
                                            onChange={(e) =>
                                                handleFieldChange(
                                                    "periode",
                                                    e.target.value,
                                                )
                                            }
                                            disabled={saving}
                                        />
                                        <datalist id="div-periode-suggestions">
                                            {uniquePeriodes.map((p) => (
                                                <option key={p} value={p} />
                                            ))}
                                        </datalist>
                                        {formErrors.periode && (
                                            <div className="invalid-feedback">
                                                {formErrors.periode}
                                            </div>
                                        )}
                                    </div>

                                    <div className="col-md-6">
                                        <label
                                            htmlFor="div-active"
                                            className="au-field-label"
                                        >
                                            <span className="au-field-label-text">
                                                Status Divisi
                                            </span>
                                        </label>
                                        <select
                                            id="div-active"
                                            className="form-select"
                                            value={String(formData.is_active)}
                                            disabled={saving}
                                            onChange={(e) =>
                                                setFormData((f) => ({
                                                    ...f,
                                                    is_active: e.target.value === "true",
                                                }))
                                            }
                                        >
                                            <option value="true">Aktif</option>
                                            <option value="false">Nonaktif</option>
                                        </select>
                                        <span className="au-field-hint">
                                            Divisi nonaktif membatasi presensi dan logbook
                                            anggota.
                                        </span>
                                    </div>

                                    <div className="col-12">
                                        <div className="d-flex align-items-center justify-content-between mb-1">
                                            <label
                                                htmlFor="div-desc"
                                                className="au-field-label mb-0"
                                            >
                                                <span className="au-field-label-text">
                                                    Deskripsi
                                                </span>
                                                <span className="au-optional-tag">
                                                    Opsional
                                                </span>
                                            </label>
                                            <span
                                                className={`div-char-counter ${
                                                    formData.description.length > 1000
                                                        ? "is-over-limit"
                                                        : formData.description.length > 850
                                                          ? "is-near-limit"
                                                          : ""
                                                }`}
                                            >
                                                {formData.description.length} / 1000
                                            </span>
                                        </div>
                                        <textarea
                                            id="div-desc"
                                            maxLength={1000}
                                            className={`form-control ${
                                                formErrors.description
                                                    ? "is-invalid"
                                                    : ""
                                            }`}
                                            rows={3}
                                            placeholder="Jelaskan ruang lingkup dan tanggung jawab utama divisi ini..."
                                            value={formData.description}
                                            onChange={(e) =>
                                                handleFieldChange(
                                                    "description",
                                                    e.target.value,
                                                )
                                            }
                                            disabled={saving}
                                        />
                                        {formErrors.description && (
                                            <div className="invalid-feedback">
                                                {formErrors.description}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>

                            {/* Placement Quick Overview Card */}
                            <div className="au-section-card mb-0">
                                <div className="au-section-title">
                                    <i
                                        className="bi bi-diagram-3-fill text-primary"
                                        aria-hidden="true"
                                    />
                                    <span>Ringkasan Penempatan</span>
                                </div>
                                <div className="row g-2">
                                    <div className="col-md-6">
                                        <button
                                            type="button"
                                            className={`au-role-card w-100 ${
                                                selectedSupervisorObj ? "is-selected" : ""
                                            }`}
                                            onClick={() => setActiveTab("supervisor")}
                                        >
                                            <div className="au-role-card-head w-100">
                                                <span className="d-inline-flex align-items-center gap-1">
                                                    <i
                                                        className="bi bi-person-badge-fill"
                                                        aria-hidden="true"
                                                    />
                                                    Supervisor
                                                </span>
                                                <i
                                                    className="bi bi-chevron-right text-muted"
                                                    aria-hidden="true"
                                                />
                                            </div>
                                            <div className="au-role-card-desc">
                                                {selectedSupervisorObj
                                                    ? selectedSupervisorObj.name
                                                    : "Belum dipilih (klik untuk memilih)"}
                                            </div>
                                        </button>
                                    </div>
                                    <div className="col-md-6">
                                        <button
                                            type="button"
                                            className={`au-role-card w-100 ${
                                                formData.assigned_user_ids.length > 0 ||
                                                (editingDivision &&
                                                    countRegularMembers(editingDivision) > 0)
                                                    ? "is-selected"
                                                    : ""
                                            }`}
                                            onClick={() => setActiveTab("members")}
                                        >
                                            <div className="au-role-card-head w-100">
                                                <span className="d-inline-flex align-items-center gap-1">
                                                    <i
                                                        className="bi bi-people-fill"
                                                        aria-hidden="true"
                                                    />
                                                    Anggota Divisi
                                                </span>
                                                <i
                                                    className="bi bi-chevron-right text-muted"
                                                    aria-hidden="true"
                                                />
                                            </div>
                                            <div className="au-role-card-desc">
                                                {editingDivision
                                                    ? `${countRegularMembers(editingDivision)} saat ini${
                                                          formData.assigned_user_ids.length > 0
                                                              ? ` (+${formData.assigned_user_ids.length} baru)`
                                                              : ""
                                                      }`
                                                    : formData.assigned_user_ids.length > 0
                                                      ? `${formData.assigned_user_ids.length} karyawan dipilih`
                                                      : "Belum dipilih (klik untuk memilih)"}
                                            </div>
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Tab 2: Supervisor */}
                    {activeTab === "supervisor" && (
                        <div className="au-section-card mb-0">
                            <div className="au-section-title">
                                <i
                                    className="bi bi-person-badge-fill text-primary"
                                    aria-hidden="true"
                                />
                                <span>Penanggung Jawab Divisi</span>
                            </div>

                            <div className="d-flex flex-column gap-3">
                                {selectedSupervisorObj && (
                                    <div className="div-selected-banner">
                                        <div className="d-flex align-items-center gap-2 min-w-0">
                                            <img
                                                src={getAvatarUrl(selectedSupervisorObj)}
                                                onError={(e) => {
                                                    e.currentTarget.src = getFallbackAvatar(
                                                        selectedSupervisorObj.name,
                                                    );
                                                }}
                                                alt={selectedSupervisorObj.name}
                                                width={34}
                                                height={34}
                                                className="div-avatar"
                                            />
                                            <div className="min-w-0">
                                                <div className="fw-semibold small text-truncate">
                                                    Dipilih: {selectedSupervisorObj.name}
                                                </div>
                                                <div
                                                    className="text-truncate"
                                                    style={{
                                                        fontSize: "0.75rem",
                                                        opacity: 0.9,
                                                    }}
                                                >
                                                    {selectedSupervisorObj.email}
                                                </div>
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            className="btn btn-sm btn-outline-secondary flex-shrink-0"
                                            onClick={() =>
                                                setFormData((f) => ({
                                                    ...f,
                                                    supervisor_id: "",
                                                }))
                                            }
                                        >
                                            Hapus Pilihan
                                        </button>
                                    </div>
                                )}

                                <div>
                                    <div className="input-group input-group-sm">
                                        <span className="input-group-text">
                                            <i className="bi bi-search" aria-hidden="true" />
                                        </span>
                                        <input
                                            type="search"
                                            className="form-control"
                                            placeholder="Cari nama atau email supervisor tersedia..."
                                            value={supervisorSearch}
                                            onChange={(e) =>
                                                setSupervisorSearch(e.target.value)
                                            }
                                            aria-label="Cari supervisor"
                                        />
                                    </div>
                                    <span className="au-field-hint">
                                        Menampilkan {availableSupervisors.length} supervisor
                                        tersedia
                                        {occupiedSupervisorCount > 0
                                            ? ` (${occupiedSupervisorCount} lainnya sudah membina divisi lain)`
                                            : ""}
                                        .
                                    </span>
                                </div>

                                <div className="div-scroll-pane" style={{ maxHeight: "290px" }}>
                                    <button
                                        type="button"
                                        aria-pressed={formData.supervisor_id === ""}
                                        className={`div-list-row text-start w-100 ${
                                            formData.supervisor_id === ""
                                                ? "is-selected"
                                                : ""
                                        }`}
                                        onClick={() =>
                                            setFormData((f) => ({
                                                ...f,
                                                supervisor_id: "",
                                            }))
                                        }
                                    >
                                        <div className="d-flex align-items-center gap-2">
                                            <span
                                                className="div-kpi-icon"
                                                style={{
                                                    backgroundColor: "var(--neutral-soft)",
                                                    color: "var(--neutral-soft-text)",
                                                }}
                                                aria-hidden="true"
                                            >
                                                <i className="bi bi-person-dash" />
                                            </span>
                                            <div>
                                                <div className="fw-semibold small">
                                                    Tanpa Supervisor
                                                </div>
                                                <div className="small text-secondary">
                                                    Tetapkan supervisor nanti melalui edit divisi
                                                </div>
                                            </div>
                                        </div>
                                        {formData.supervisor_id === "" && (
                                            <i
                                                className="bi bi-check-circle-fill text-primary fs-5"
                                                aria-hidden="true"
                                            />
                                        )}
                                    </button>

                                    {availableSupervisors.length === 0 ? (
                                        <div className="text-center py-4 text-muted small">
                                            {supervisors.length === 0
                                                ? "Belum ada akun berrole supervisor aktif."
                                                : "Tidak ada supervisor tersedia yang sesuai pencarian."}
                                        </div>
                                    ) : (
                                        availableSupervisors.map((sup) => {
                                            const isSelected =
                                                Number(formData.supervisor_id) === sup.id;
                                            return (
                                                <button
                                                    type="button"
                                                    key={sup.id}
                                                    aria-pressed={isSelected}
                                                    className={`div-list-row text-start w-100 ${
                                                        isSelected ? "is-selected" : ""
                                                    }`}
                                                    onClick={() =>
                                                        setFormData((f) => ({
                                                            ...f,
                                                            supervisor_id: sup.id,
                                                        }))
                                                    }
                                                >
                                                    <div className="d-flex align-items-center gap-2 min-w-0">
                                                        <img
                                                            src={getAvatarUrl(sup)}
                                                            onError={(e) => {
                                                                e.currentTarget.src =
                                                                    getFallbackAvatar(sup.name);
                                                            }}
                                                            alt={sup.name}
                                                            width={38}
                                                            height={38}
                                                            className="div-avatar"
                                                        />
                                                        <div className="min-w-0">
                                                            <div className="fw-semibold small text-truncate">
                                                                {sup.name}
                                                                {editingDivision?.supervisor_id ===
                                                                    sup.id && (
                                                                    <span className="badge bg-primary ms-2">
                                                                        Saat Ini
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <div className="small text-secondary text-truncate">
                                                                {sup.email}
                                                            </div>
                                                        </div>
                                                    </div>
                                                    {isSelected && (
                                                        <i
                                                            className="bi bi-check-circle-fill text-primary fs-5"
                                                            aria-hidden="true"
                                                        />
                                                    )}
                                                </button>
                                            );
                                        })
                                    )}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Tab 3: Members */}
                    {activeTab === "members" && (
                        <div>
                            {editingDivision && (
                                <div className="au-section-card">
                                    <div className="au-section-title">
                                        <i
                                            className="bi bi-people-fill text-primary"
                                            aria-hidden="true"
                                        />
                                        <span>
                                            Anggota Saat Ini (
                                            {countRegularMembers(editingDivision)})
                                        </span>
                                    </div>
                                    {countRegularMembers(editingDivision) === 0 ? (
                                        <div className="modal-target-box text-center py-3 text-muted small">
                                            Belum ada anggota terdaftar di divisi ini.
                                        </div>
                                    ) : (
                                        <div
                                            className="div-scroll-pane"
                                            style={{ maxHeight: "180px" }}
                                        >
                                            {(editingDivision.members || [])
                                                .filter(
                                                    (m) =>
                                                        m.role !== "supervisor" &&
                                                        m.id !==
                                                            editingDivision.supervisor_id,
                                                )
                                                .map((m) => (
                                                    <div
                                                        key={m.id}
                                                        className="div-list-row"
                                                    >
                                                        <div className="d-flex align-items-center gap-2 min-w-0">
                                                            <img
                                                                src={getAvatarUrl(m)}
                                                                onError={(e) => {
                                                                    e.currentTarget.src =
                                                                        getFallbackAvatar(
                                                                            m.name,
                                                                        );
                                                                }}
                                                                alt={m.name}
                                                                width={34}
                                                                height={34}
                                                                className="div-avatar"
                                                            />
                                                            <div className="min-w-0">
                                                                <div className="fw-semibold small text-truncate">
                                                                    {m.name}
                                                                </div>
                                                                <div
                                                                    className="text-secondary text-truncate"
                                                                    style={{
                                                                        fontSize: "0.75rem",
                                                                    }}
                                                                >
                                                                    {m.email}
                                                                </div>
                                                            </div>
                                                        </div>
                                                        <div className="d-flex gap-1">
                                                            <button
                                                                type="button"
                                                                className="btn btn-sm btn-outline-primary"
                                                                onClick={() =>
                                                                    handleViewMember(
                                                                        m,
                                                                        editingDivision.name,
                                                                    )
                                                                }
                                                                aria-label={`Lihat profil ${m.name}`}
                                                            >
                                                                <i
                                                                    className="bi bi-eye"
                                                                    aria-hidden="true"
                                                                />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="btn btn-sm btn-outline-danger"
                                                                onClick={() =>
                                                                    setMemberRemoveTarget({
                                                                        divisionId:
                                                                            editingDivision.id,
                                                                        member: m,
                                                                    })
                                                                }
                                                                aria-label={`Keluarkan ${m.name}`}
                                                            >
                                                                <i
                                                                    className="bi bi-person-dash"
                                                                    aria-hidden="true"
                                                                />
                                                            </button>
                                                        </div>
                                                    </div>
                                                ))}
                                        </div>
                                    )}
                                </div>
                            )}

                            <div className="au-section-card mb-0">
                                <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
                                    <div className="au-section-title mb-0">
                                        <i
                                            className="bi bi-person-plus-fill text-primary"
                                            aria-hidden="true"
                                        />
                                        <span>
                                            Tambahkan Anggota Baru ({unassignedUsers.length}{" "}
                                            tersedia)
                                        </span>
                                    </div>
                                    {filteredUnassigned.length > 0 && (
                                        <button
                                            type="button"
                                            className="btn btn-sm btn-outline-primary py-0 px-2"
                                            style={{ fontSize: "0.75rem" }}
                                            onClick={handleToggleSelectAllFiltered}
                                        >
                                            {allFilteredSelected
                                                ? "Batal Semua"
                                                : `Pilih Semua (${filteredUnassigned.length})`}
                                        </button>
                                    )}
                                </div>
                                <div className="input-group input-group-sm mb-2">
                                    <span className="input-group-text">
                                        <i className="bi bi-search" aria-hidden="true" />
                                    </span>
                                    <input
                                        type="search"
                                        className="form-control"
                                        placeholder="Cari karyawan yang belum memiliki divisi..."
                                        value={userSearch}
                                        onChange={(e) =>
                                            setUserSearch(e.target.value)
                                        }
                                        aria-label="Cari karyawan belum berdivisi"
                                    />
                                </div>

                                {filteredUnassigned.length === 0 ? (
                                    <div className="modal-target-box text-center py-4 text-muted small">
                                        {unassignedUsers.length === 0
                                            ? "Semua karyawan aktif sudah tergabung di divisi."
                                            : "Tidak ada karyawan yang cocok dengan pencarian."}
                                    </div>
                                ) : (
                                    <div
                                        className="div-scroll-pane"
                                        style={{ maxHeight: "230px" }}
                                    >
                                        {filteredUnassigned.map((u) => {
                                            const checked =
                                                formData.assigned_user_ids.includes(
                                                    u.id,
                                                );
                                            return (
                                                <label
                                                    key={u.id}
                                                    className={`div-list-row mb-0 ${
                                                        checked ? "is-selected" : ""
                                                    }`}
                                                    style={{ cursor: "pointer" }}
                                                >
                                                    <div className="d-flex align-items-center gap-2 min-w-0">
                                                        <input
                                                            type="checkbox"
                                                            className="form-check-input m-0"
                                                            checked={checked}
                                                            onChange={() =>
                                                                toggleAssignUser(u.id)
                                                            }
                                                        />
                                                        <img
                                                            src={getAvatarUrl(u)}
                                                            onError={(e) => {
                                                                e.currentTarget.src =
                                                                    getFallbackAvatar(
                                                                        u.name,
                                                                    );
                                                            }}
                                                            alt={u.name}
                                                            width={34}
                                                            height={34}
                                                            className="div-avatar"
                                                        />
                                                        <div className="min-w-0">
                                                            <div className="fw-semibold small text-truncate">
                                                                {u.name}
                                                            </div>
                                                            <div
                                                                className="text-secondary text-truncate"
                                                                style={{
                                                                    fontSize: "0.75rem",
                                                                }}
                                                            >
                                                                {u.email}
                                                            </div>
                                                        </div>
                                                    </div>
                                                </label>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </form>
            </AppModal>

            {/* Rich Division Detail Modal */}
            <DivisionDetailModal
                show={Boolean(detailDivision)}
                onClose={() => setDetailDivisionId(null)}
                division={detailDivision}
                onViewMember={handleViewMember}
                onEditDivision={openEditModal}
                onRemoveMember={(divId, member) =>
                    setMemberRemoveTarget({ divisionId: divId, member })
                }
            />

            {/* Delete Division Confirmation */}
            <ConfirmModal
                show={Boolean(deleteTarget)}
                onClose={() => !saving && setDeleteTarget(null)}
                onConfirm={handleConfirmDelete}
                loading={saving}
                title="Hapus Divisi"
                subtitle="Tindakan ini tidak dapat dibatalkan"
                message={
                    deleteTarget
                        ? `Apakah Anda yakin ingin menghapus divisi "${deleteTarget.name}"?`
                        : ""
                }
                confirmText="Ya, Hapus"
                confirmIcon="bi-trash"
                variant="danger"
                size="sm"
            >
                {deleteTarget && countRegularMembers(deleteTarget) > 0 && (
                    <div className="modal-target-box target-danger small">
                        <i
                            className="bi bi-exclamation-circle-fill me-1"
                            aria-hidden="true"
                        />
                        Divisi ini masih memiliki{" "}
                        <strong>{countRegularMembers(deleteTarget)}</strong> anggota
                        aktif. Keluarkan atau pindahkan anggota terlebih dahulu sebelum
                        menghapus divisi.
                    </div>
                )}
            </ConfirmModal>

            {/* Remove Member Confirmation (works nested above Detail or Edit modals) */}
            <ConfirmModal
                show={Boolean(memberRemoveTarget)}
                onClose={() => !saving && setMemberRemoveTarget(null)}
                onConfirm={handleConfirmRemoveMember}
                loading={saving}
                title="Keluarkan Anggota"
                message={
                    memberRemoveTarget
                        ? `Keluarkan ${memberRemoveTarget.member.name} dari divisi ini?`
                        : ""
                }
                confirmText="Ya, Keluarkan"
                confirmIcon="bi-person-dash"
                variant="danger"
                size="sm"
                zIndex={1066}
            />

            {/* Member Detail Modal (topmost layer zIndex=1068) */}
            <MemberDetailModal
                show={showMemberModal}
                onClose={() => setShowMemberModal(false)}
                member={selectedMember}
                divisionName={selectedMemberDivision}
                canViewPerformance={true}
            />

            {/* ==============================================================
                IMPORT DIVISI EXCEL MODAL (Top Template Bar + Panduan + Dry-Run Preview)
               ============================================================== */}
            <AppModal
                show={showImportModal}
                onClose={closeImportModal}
                title="Import &amp; Edit Massal Divisi"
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
                                        <i className="bi bi-eye" aria-hidden="true" />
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
                                    <i className="bi bi-check-lg" aria-hidden="true" />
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
                                <i className="bi bi-download me-1" aria-hidden="true" />
                                Unduh Template (.xlsx)
                            </>
                        )}
                    </button>
                </div>

                {/* 2. PANDUAN LENGKAP & RUNUT */}
                <details className="au-guide-details mb-3" open>
                    <summary>
                        <span>
                            <i
                                className="bi bi-info-circle-fill text-primary me-2"
                                aria-hidden="true"
                            />
                            Panduan Lengkap &amp; Urutan Langkah (Tambah Baru &amp; Edit Massal)
                        </span>
                        <i className="bi bi-chevron-down text-muted" aria-hidden="true" />
                    </summary>
                    <div className="au-guide-body d-flex flex-column gap-2">
                        <div>
                            <div className="fw-bold mb-1 text-primary">
                                A. Menambah Divisi Baru Massal
                            </div>
                            <ol className="mb-0 ps-3 d-flex flex-column gap-1">
                                <li>
                                    Klik <strong>Unduh Template (.xlsx)</strong>{" "}
                                    di atas, lalu isi data divisi pada sheet{" "}
                                    <em>Template Import Divisi</em> mulai baris
                                    ke-2. Lihat sheet <em>Contoh Pengisian</em>{" "}
                                    sebagai acuan (sheet contoh tidak ikut
                                    diimpor).
                                </li>
                                <li>
                                    Kolom wajib bertanda <code>*</code>:{" "}
                                    <strong>Nama Divisi</strong> (harus unik).
                                    Kolom <strong>Deskripsi</strong>,{" "}
                                    <strong>Email Supervisor</strong>,{" "}
                                    <strong>Periode</strong>, dan{" "}
                                    <strong>Status Divisi</strong> bersifat
                                    opsional.
                                </li>
                                <li>
                                    Jika mengisi <strong>Email Supervisor</strong>,
                                    pastikan akun tersebut ber-role{" "}
                                    <strong>supervisor</strong>, aktif, dan belum
                                    membina divisi lain (1 supervisor hanya
                                    membina 1 divisi).
                                </li>
                            </ol>
                        </div>
                        <div
                            className="pt-2 border-top"
                            style={{ borderColor: "var(--border-subtle)" }}
                        >
                            <div className="fw-bold mb-1 text-primary">
                                B. Edit Massal &amp; Cara Membaca Nama Divisi
                            </div>
                            <ol className="mb-0 ps-3 d-flex flex-column gap-1">
                                <li>
                                    Gunakan tombol <strong>Export Excel</strong>{" "}
                                    di halaman utama, ubah data pada sheet{" "}
                                    <em>Data Divisi</em>{" "}
                                    (<strong>jangan ubah kolom Nama Divisi</strong>),
                                    lalu unggah kembali file tersebut di sini.
                                </li>
                                <li>
                                    <strong>Cara sistem membaca kolom Nama Divisi:</strong>
                                    <ul className="mb-0 ps-3 mt-1 d-flex flex-column gap-1">
                                        <li>
                                            Nama Divisi <strong>belum terdaftar</strong>:
                                            data pada baris tersebut{" "}
                                            <strong>ditambahkan</strong> sebagai
                                            divisi baru.
                                        </li>
                                        <li>
                                            Nama Divisi <strong>sudah terdaftar</strong>:
                                            data divisi tersebut{" "}
                                            <strong>diperbarui</strong> sesuai isi
                                            baris Excel (relasi Supervisor &amp;
                                            anggota ikut tersinkron otomatis).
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

                {/* 4. LIVE DRY-RUN PREVIEW & VALIDATION REPORT */}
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
                                        ~{importPreview.summary.toUpdate} Diperbarui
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

                        {importPreview.previewRows?.length > 0 && (
                            <div className="au-preview-table-wrap">
                                <table className="au-preview-table">
                                    <thead>
                                        <tr>
                                            <th>Baris</th>
                                            <th>Aksi</th>
                                            <th>Divisi &amp; Supervisor</th>
                                            <th>Rincian / Perubahan</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {importPreview.previewRows.map((pRow) => {
                                            const badgeMeta =
                                                ACTION_BADGE_MAP[pRow.action] ||
                                                ACTION_BADGE_MAP.unchanged;
                                            return (
                                                <tr key={`${pRow.row}-${pRow.name}`}>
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
                EXPORT DIVISI CONFIRMATION MODAL
               ============================================================== */}
            <AppModal
                show={showExportModal}
                onClose={() => !exporting && setShowExportModal(false)}
                title="Konfirmasi Export Data Divisi"
                subtitle="Unduh daftar divisi dalam format Excel (.xlsx)"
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
                            onClick={handleExportDivisions}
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
                                    <i className="bi bi-download" aria-hidden="true" />
                                    Lanjutkan Export
                                </>
                            )}
                        </button>
                    </>
                }
            >
                <p className="mb-3 small">
                    Apakah Anda ingin mengekspor daftar divisi saat ini ke file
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
                            <i className="bi bi-funnel-fill me-1" aria-hidden="true" />
                            Export dengan Filter Aktif ({filteredDivisions.length} divisi):
                        </div>
                        <div className="d-flex flex-wrap gap-1">
                            {activeFilterChips.map((chip) => (
                                <span key={chip.key} className="badge bg-primary">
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
                        <i className="bi bi-info-circle-fill me-1" aria-hidden="true" />
                        Export mencakup <strong>semua data divisi</strong>{" "}
                        tanpa filter ({divisions.length} divisi).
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
                                Berisi sheet <strong>Data Divisi</strong> (siap
                                diedit &amp; diunggah ulang lewat Import Excel)
                                dan sheet <strong>Ringkasan Export</strong>.
                            </div>
                        </div>
                    </div>
                </div>
            </AppModal>
        </div>
    );
};

export default AdminDivisions;

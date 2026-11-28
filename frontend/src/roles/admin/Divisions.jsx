import { useState, useEffect, useCallback, useMemo } from "react";
import { Row, Col, Spinner, Table } from "react-bootstrap";
import toast from "react-hot-toast";
import axiosInstance from "../../utils/axiosInstance";
import { getAvatarUrl } from "../../utils/Constant";
import MemberDetailModal from "../../components/MemberDetailModal";
import DivisionDetailModal from "../../components/division/DivisionDetailModal";
import AppModal from "../../components/common/AppModal";
import ConfirmModal from "../../components/common/ConfirmModal";
import "../../assets/styles/Division.css";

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
    const [supervisorSearch, setSupervisorSearch] = useState("");
    const [userSearch, setUserSearch] = useState("");

    const [detailDivisionId, setDetailDivisionId] = useState(null);
    const [selectedMember, setSelectedMember] = useState(null);
    const [selectedMemberDivision, setSelectedMemberDivision] = useState("");
    const [showMemberModal, setShowMemberModal] = useState(false);

    const [deleteTarget, setDeleteTarget] = useState(null);
    const [memberRemoveTarget, setMemberRemoveTarget] = useState(null); // { divisionId, member }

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

    const openCreateModal = () => {
        setEditingId(null);
        setActiveTab("info");
        setSupervisorSearch("");
        setUserSearch("");
        setFormData(EMPTY_FORM);
        setShowFormModal(true);
    };

    const openEditModal = (division) => {
        setEditingId(division.id);
        setActiveTab("info");
        setSupervisorSearch("");
        setUserSearch("");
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
        if (!formData.name.trim()) {
            toast.error("Nama divisi wajib diisi");
            setActiveTab("info");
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
            setFormData(EMPTY_FORM);
            fetchAll();
        } catch (err) {
            toast.error(
                err.response?.data?.message || "Gagal menyimpan divisi",
            );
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
                    <h4 className="fw-bold mb-1">
                        <i
                            className="bi bi-diagram-3 text-primary me-2"
                            aria-hidden="true"
                        />
                        Manajemen Divisi
                    </h4>
                    <p className="text-muted small mb-0">
                        Kelola struktur divisi, penugasan supervisor, dan keanggotaan tim
                    </p>
                </div>
                <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={openCreateModal}
                >
                    <i className="bi bi-plus-lg me-1" aria-hidden="true" />
                    Tambah Divisi
                </button>
            </div>

            {/* 4 Theme-Native KPI Cards */}
            <Row className="g-3 mb-3">
                <Col xs={6} lg={3}>
                    <div className="div-kpi-card">
                        <div>
                            <div className="text-muted small fw-medium">
                                Total Divisi
                            </div>
                            <div className="fs-4 fw-bold text-primary div-tabular">
                                {kpis.total}
                            </div>
                            <div className="text-muted small">Terdaftar</div>
                        </div>
                        <span
                            className="div-kpi-icon"
                            style={{
                                backgroundColor: "var(--primary-soft)",
                                color: "var(--primary-soft-text)",
                            }}
                            aria-hidden="true"
                        >
                            <i className="bi bi-diagram-3-fill" />
                        </span>
                    </div>
                </Col>
                <Col xs={6} lg={3}>
                    <div className="div-kpi-card">
                        <div>
                            <div className="text-muted small fw-medium">
                                Divisi Aktif
                            </div>
                            <div className="fs-4 fw-bold text-success div-tabular">
                                {kpis.active}
                            </div>
                            <div className="text-muted small">
                                {kpis.total - kpis.active} nonaktif
                            </div>
                        </div>
                        <span
                            className="div-kpi-icon"
                            style={{
                                backgroundColor: "var(--success-soft)",
                                color: "var(--success-soft-text)",
                            }}
                            aria-hidden="true"
                        >
                            <i className="bi bi-check-circle-fill" />
                        </span>
                    </div>
                </Col>
                <Col xs={6} lg={3}>
                    <div className="div-kpi-card">
                        <div>
                            <div className="text-muted small fw-medium">
                                Anggota Terdaftar
                            </div>
                            <div className="fs-4 fw-bold div-tabular">
                                {kpis.totalMembers}
                            </div>
                            <div className="text-muted small">
                                {unassignedUsers.length} belum berdivisi
                            </div>
                        </div>
                        <span
                            className="div-kpi-icon"
                            style={{
                                backgroundColor: "var(--neutral-soft)",
                                color: "var(--neutral-soft-text)",
                            }}
                            aria-hidden="true"
                        >
                            <i className="bi bi-people-fill" />
                        </span>
                    </div>
                </Col>
                <Col xs={6} lg={3}>
                    <div className="div-kpi-card">
                        <div>
                            <div className="text-muted small fw-medium">
                                Tanpa Supervisor
                            </div>
                            <div
                                className={`fs-4 fw-bold div-tabular ${
                                    kpis.withoutSup > 0 ? "text-warning" : "text-success"
                                }`}
                            >
                                {kpis.withoutSup}
                            </div>
                            <div className="text-muted small">
                                {kpis.withoutSup > 0
                                    ? "Perlu penugasan"
                                    : "Semua terisi"}
                            </div>
                        </div>
                        <span
                            className="div-kpi-icon"
                            style={{
                                backgroundColor: "var(--warning-soft)",
                                color: "var(--warning-soft-text)",
                            }}
                            aria-hidden="true"
                        >
                            <i className="bi bi-person-badge-fill" />
                        </span>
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
                        style={{ width: "155px" }}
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
                                    <th>Divisi</th>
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
                                            <td style={{ maxWidth: "300px" }}>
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
                                                <button
                                                    type="button"
                                                    disabled={togglingId === div.id}
                                                    onClick={() =>
                                                        handleToggleStatus(div)
                                                    }
                                                    className={`div-status-pill ${
                                                        div.is_active
                                                            ? "div-status-present"
                                                            : "div-status-inactive"
                                                    }`}
                                                    style={{ cursor: "pointer" }}
                                                    title="Klik untuk ubah status aktif/nonaktif"
                                                >
                                                    <i
                                                        className={`bi ${
                                                            div.is_active
                                                                ? "bi-check-circle-fill"
                                                                : "bi-x-circle-fill"
                                                        }`}
                                                        aria-hidden="true"
                                                    />
                                                    {div.is_active
                                                        ? "Aktif"
                                                        : "Nonaktif"}
                                                </button>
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
                                        <span
                                            className={`div-status-pill ${
                                                div.is_active
                                                    ? "div-status-present"
                                                    : "div-status-inactive"
                                            }`}
                                        >
                                            {div.is_active ? "Aktif" : "Nonaktif"}
                                        </span>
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

            {/* Add / Edit Division Modal */}
            <AppModal
                show={showFormModal}
                onClose={() => !saving && setShowFormModal(false)}
                title={editingId ? "Edit Divisi" : "Tambah Divisi Baru"}
                subtitle={
                    editingId
                        ? "Perbarui informasi dasar, supervisor, dan anggota divisi"
                        : "Buat divisi baru dan tetapkan supervisor serta anggota"
                }
                icon={editingId ? "bi-pencil-square" : "bi-diagram-3-fill"}
                tone={editingId ? "warning" : "primary"}
                size="lg"
                staticBackdrop
                bodyPadding={false}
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
                                        className="spinner-border spinner-border-sm me-1"
                                        role="status"
                                        aria-hidden="true"
                                    />
                                    Menyimpan...
                                </>
                            ) : (
                                <>
                                    <i className="bi bi-check-lg me-1" aria-hidden="true" />
                                    Simpan Divisi
                                </>
                            )}
                        </button>
                    </>
                }
            >
                <form id="admin-division-form" onSubmit={handleSubmit}>
                    {/* Segmented Tabs */}
                    <div className="px-3 px-md-4 py-2 border-bottom">
                        <div className="div-segmented" role="tablist">
                            <button
                                type="button"
                                role="tab"
                                aria-selected={activeTab === "info"}
                                className={`div-segmented-btn ${
                                    activeTab === "info" ? "is-active" : ""
                                }`}
                                onClick={() => setActiveTab("info")}
                            >
                                <i className="bi bi-info-circle" aria-hidden="true" />
                                Informasi Dasar
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={activeTab === "supervisor"}
                                className={`div-segmented-btn ${
                                    activeTab === "supervisor" ? "is-active" : ""
                                }`}
                                onClick={() => setActiveTab("supervisor")}
                            >
                                <i className="bi bi-person-badge" aria-hidden="true" />
                                Supervisor
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={activeTab === "members"}
                                className={`div-segmented-btn ${
                                    activeTab === "members" ? "is-active" : ""
                                }`}
                                onClick={() => setActiveTab("members")}
                            >
                                <i className="bi bi-people" aria-hidden="true" />
                                Anggota
                                {formData.assigned_user_ids.length > 0 && (
                                    <span className="badge bg-primary rounded-pill">
                                        +{formData.assigned_user_ids.length}
                                    </span>
                                )}
                            </button>
                        </div>
                    </div>

                    <div className="p-3 p-md-4">
                        {/* Tab 1: Basic Info */}
                        {activeTab === "info" && (
                            <Row className="g-3">
                                <Col md={7}>
                                    <label
                                        htmlFor="div-name"
                                        className="form-label small fw-semibold"
                                    >
                                        Nama Divisi <span className="text-danger">*</span>
                                    </label>
                                    <input
                                        id="div-name"
                                        type="text"
                                        className="form-control"
                                        placeholder="Contoh: Divisi Pengembangan Web"
                                        value={formData.name}
                                        onChange={(e) =>
                                            setFormData((f) => ({
                                                ...f,
                                                name: e.target.value,
                                            }))
                                        }
                                        required
                                    />
                                </Col>
                                <Col md={5}>
                                    <label
                                        htmlFor="div-periode"
                                        className="form-label small fw-semibold"
                                    >
                                        Periode / Batch
                                    </label>
                                    <input
                                        id="div-periode"
                                        type="text"
                                        className="form-control"
                                        placeholder="Contoh: 2026-Q1"
                                        value={formData.periode}
                                        onChange={(e) =>
                                            setFormData((f) => ({
                                                ...f,
                                                periode: e.target.value,
                                            }))
                                        }
                                    />
                                </Col>
                                <Col xs={12}>
                                    <label
                                        htmlFor="div-desc"
                                        className="form-label small fw-semibold"
                                    >
                                        Deskripsi
                                    </label>
                                    <textarea
                                        id="div-desc"
                                        className="form-control"
                                        rows={3}
                                        placeholder="Jelaskan tanggung jawab utama divisi ini..."
                                        value={formData.description}
                                        onChange={(e) =>
                                            setFormData((f) => ({
                                                ...f,
                                                description: e.target.value,
                                            }))
                                        }
                                    />
                                </Col>
                                <Col xs={12}>
                                    <div className="modal-info-box p-3 d-flex justify-content-between align-items-center">
                                        <div>
                                            <div className="fw-semibold small">
                                                Status Divisi Aktif
                                            </div>
                                            <div className="small text-secondary">
                                                Divisi nonaktif membatasi presensi &amp; logbook anggota
                                            </div>
                                        </div>
                                        <div className="form-check form-switch mb-0 fs-5">
                                            <input
                                                id="div-active"
                                                className="form-check-input"
                                                type="checkbox"
                                                role="switch"
                                                checked={formData.is_active}
                                                onChange={(e) =>
                                                    setFormData((f) => ({
                                                        ...f,
                                                        is_active: e.target.checked,
                                                    }))
                                                }
                                                aria-label="Aktifkan divisi"
                                            />
                                        </div>
                                    </div>
                                </Col>
                            </Row>
                        )}

                        {/* Tab 2: Supervisor */}
                        {activeTab === "supervisor" && (
                            <div className="d-flex flex-column gap-3">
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

                                <div className="div-scroll-pane" style={{ maxHeight: "300px" }}>
                                    <button
                                        type="button"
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
                                                    Kosongkan penanggung jawab divisi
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
                                            Tidak ada supervisor tersedia yang sesuai pencarian.
                                        </div>
                                    ) : (
                                        availableSupervisors.map((sup) => {
                                            const isSelected =
                                                Number(formData.supervisor_id) === sup.id;
                                            return (
                                                <button
                                                    type="button"
                                                    key={sup.id}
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
                        )}

                        {/* Tab 3: Members */}
                        {activeTab === "members" && (
                            <div className="d-flex flex-column gap-3">
                                {editingDivision && (
                                    <div>
                                        <div className="modal-section-title">
                                            <i
                                                className="bi bi-people-fill text-primary"
                                                aria-hidden="true"
                                            />
                                            Anggota Saat Ini (
                                            {countRegularMembers(editingDivision)})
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

                                <div>
                                    <div className="modal-section-title">
                                        <i
                                            className="bi bi-person-plus-fill text-primary"
                                            aria-hidden="true"
                                        />
                                        Tambahkan Anggota Baru ({unassignedUsers.length}{" "}
                                        tersedia)
                                    </div>
                                    <div className="input-group input-group-sm mb-2">
                                        <span className="input-group-text">
                                            <i className="bi bi-search" aria-hidden="true" />
                                        </span>
                                        <input
                                            type="search"
                                            className="form-control"
                                            placeholder="Cari user yang belum memiliki divisi..."
                                            value={userSearch}
                                            onChange={(e) =>
                                                setUserSearch(e.target.value)
                                            }
                                            aria-label="Cari user belum berdivisi"
                                        />
                                    </div>

                                    {filteredUnassigned.length === 0 ? (
                                        <div className="modal-target-box text-center py-4 text-muted small">
                                            {unassignedUsers.length === 0
                                                ? "Semua user aktif sudah masuk ke divisi."
                                                : "Tidak ada user yang cocok dengan pencarian."}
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
                    </div>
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
        </div>
    );
};

export default AdminDivisions;

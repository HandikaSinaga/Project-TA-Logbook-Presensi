import React, { useState, useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { Card, Button, Table, Badge, Form, InputGroup, Spinner } from "react-bootstrap";
import toast from "react-hot-toast";
import axiosInstance from "../../utils/axiosInstance";
import { parseModuleDeepLink } from "../../utils/calendarDeepLink";
import { formatDateDMY, getWeekdayLabel } from "../../utils/dateUtils";
import AppModal from "../../components/common/AppModal";
import ConfirmModal from "../../components/common/ConfirmModal";

const Holidays = () => {
    const [searchParams] = useSearchParams();
    const initialDeepLink = parseModuleDeepLink(searchParams);
    const handledAddDateRef = useRef(null);
    const initialYear =
        searchParams.get("year") ||
        (initialDeepLink.addDate ? initialDeepLink.addDate.slice(0, 4) : "") ||
        (initialDeepLink.exactDate ? initialDeepLink.exactDate.slice(0, 4) : "") ||
        new Date().getFullYear().toString();

    const [holidays, setHolidays] = useState([]);
    const [loading, setLoading] = useState(true);
    const [yearFilter, setYearFilter] = useState(initialYear);
    
    // Modal states
    const [showModal, setShowModal] = useState(false);
    const [modalMode, setModalMode] = useState("add"); // "add" or "edit"
    const [editingId, setEditingId] = useState(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isSyncing, setIsSyncing] = useState(false);
    const [showSyncConfirm, setShowSyncConfirm] = useState(false);
    const [deleteItem, setDeleteItem] = useState(null);
    
    const [formData, setFormData] = useState({
        name: "",
        date: "",
        type: "company",
        description: "",
        is_national: false,
        is_active: true
    });

    const typeOptions = [
        { value: "national", label: "Nasional" },
        { value: "religious", label: "Keagamaan" },
        { value: "company", label: "Perusahaan" },
        { value: "regional", label: "Daerah" }
    ];

    const fetchHolidays = async () => {
        try {
            setLoading(true);
            // Default load 100 limit just to be safe, filter by year
            const response = await axiosInstance.get("/admin/holidays", {
                params: { year: yearFilter, limit: 100, is_active: undefined } 
            });
            if (response.data.success) {
                setHolidays(response.data.data.holidays || []);
            }
        } catch (error) {
            console.error("Error fetching holidays:", error);
            toast.error("Gagal memuat data hari libur");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchHolidays();
    }, [yearFilter]);

    useEffect(() => {
        const dl = parseModuleDeepLink(searchParams);
        if (dl.addDate && handledAddDateRef.current !== dl.addDate) {
            handledAddDateRef.current = dl.addDate;
            setYearFilter(dl.addDate.slice(0, 4));
            setModalMode("add");
            setEditingId(null);
            setFormData({
                name: "",
                date: dl.addDate,
                type: "company",
                description: "",
                is_national: false,
                is_active: true,
            });
            setShowModal(true);
        }
    }, [searchParams]);

    const handleCloseModal = () => {
        setShowModal(false);
        setTimeout(() => {
            setFormData({
                name: "",
                date: "",
                type: "company",
                description: "",
                is_national: false,
                is_active: true
            });
            setEditingId(null);
        }, 200);
    };

    const handleShowAddModal = () => {
        setModalMode("add");
        setShowModal(true);
    };

    const handleShowEditModal = (holiday) => {
        setModalMode("edit");
        setEditingId(holiday.id);
        setFormData({
            name: holiday.name,
            date: holiday.date,
            type: holiday.type,
            description: holiday.description || "",
            is_national: holiday.is_national,
            is_active: holiday.is_active
        });
        setShowModal(true);
    };

    const handleChange = (e) => {
        const { name, value, type, checked } = e.target;
        setFormData(prev => ({
            ...prev,
            [name]: type === "checkbox" ? checked : value
        }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        
        if (!formData.name || !formData.date || !formData.type) {
            toast.error("Silakan isi nama, tanggal, dan tipe libur.");
            return;
        }

        try {
            setIsSubmitting(true);
            if (modalMode === "add") {
                await axiosInstance.post("/admin/holidays", formData);
                toast.success("Hari libur berhasil ditambahkan");
            } else {
                await axiosInstance.put(`/admin/holidays/${editingId}`, formData);
                toast.success("Hari libur berhasil diperbarui");
            }
            handleCloseModal();
            fetchHolidays();
        } catch (error) {
            console.error("Error saving holiday:", error);
            toast.error(error.response?.data?.message || "Gagal menyimpan data hari libur");
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleDelete = (id, isNational, createdBy) => {
        if (isNational && createdBy === null) {
            toast.error("Hari libur nasional hasil sinkronisasi otomatis tidak dapat dihapus.");
            return;
        }
        
        setDeleteItem(id);
    };

    const confirmDelete = async () => {
        if (!deleteItem) return;
        try {
            await axiosInstance.delete(`/admin/holidays/${deleteItem}`);
            toast.success("Hari libur berhasil dihapus");
            fetchHolidays();
        } catch (error) {
            console.error("Error deleting holiday:", error);
            toast.error("Gagal menghapus hari libur");
        } finally {
            setDeleteItem(null);
        }
    };

    const handleToggleStatus = async (id, currentStatus) => {
        try {
            await axiosInstance.patch(`/admin/holidays/${id}/toggle`);
            toast.success(`Hari libur berhasil ${currentStatus ? 'dinonaktifkan' : 'diaktifkan'}`);
            fetchHolidays();
        } catch (error) {
            console.error("Error toggling status:", error);
            toast.error("Gagal mengubah status hari libur");
        }
    };

    const handleSyncNationalHolidays = () => {
        setShowSyncConfirm(true);
    };

    const confirmSyncNationalHolidays = async () => {
        setShowSyncConfirm(false);

        try {
            setIsSyncing(true);
            toast.loading("Menarik data libur nasional...", { id: "sync-toast" });
            
            // Panggil endpoint backend yang sudah dilengkapi Cron Job & Fallback
            const response = await axiosInstance.post("/admin/holidays/sync-now", { year: yearFilter });
            
            if (response.data.success) {
                toast.success(response.data.message || `Sinkronisasi berhasil!`, { id: "sync-toast" });
                fetchHolidays();
            } else {
                throw new Error(response.data.message || "Gagal sinkronisasi");
            }
        } catch (error) {
            console.error("Sync error:", error);
            toast.error(error.response?.data?.message || "Gagal melakukan sinkronisasi libur nasional", { id: "sync-toast" });
        } finally {
            setIsSyncing(false);
        }
    };

    return (
        <div className="container-fluid p-4">
            <div className="d-flex justify-content-between align-items-center mb-4">
                <div>
                    <h1 className="page-title mb-1">
                        <i className="bi bi-calendar2-event text-danger me-2"></i>
                        Manajemen Hari Libur
                    </h1>
                    <p className="text-muted mb-0">
                        Kelola hari libur nasional dan kustom perusahaan yang akan terintegrasi ke seluruh kalender.
                    </p>
                </div>
                <div className="d-flex gap-2">
                    <Button 
                        variant="outline-success" 
                        onClick={handleSyncNationalHolidays} 
                        disabled={isSyncing}
                        className="rounded-3 shadow-sm px-4"
                    >
                        {isSyncing ? (
                            <><Spinner size="sm" className="me-2"/> Menyinkronkan...</>
                        ) : (
                            <><i className="bi bi-arrow-repeat me-2"></i> Sync Libur Nasional</>
                        )}
                    </Button>
                    <Button variant="primary" onClick={handleShowAddModal} className="rounded-3 shadow-sm px-4">
                        <i className="bi bi-plus-lg me-2"></i>
                        Tambah Libur
                    </Button>
                </div>
            </div>

            <Card className="border-0 shadow-sm rounded-4 overflow-hidden">
                <Card.Header className="bg-white border-bottom py-3">
                    <div className="d-flex align-items-center gap-3">
                        <i className="bi bi-filter-circle text-primary fs-5"></i>
                        <h6 className="mb-0 fw-bold">Filter Tahun</h6>
                        <Form.Select 
                            size="sm" 
                            style={{ width: "120px" }}
                            value={yearFilter}
                            onChange={(e) => setYearFilter(e.target.value)}
                        >
                            {[...Array(4)].map((_, i) => {
                                const y = new Date().getFullYear() - i;
                                return <option key={y} value={y}>{y}</option>;
                            })}
                        </Form.Select>
                    </div>
                </Card.Header>
                <Card.Body className="p-0">
                    {loading ? (
                        <div className="text-center p-5">
                            <Spinner animation="border" variant="primary" />
                            <div className="mt-2 text-muted">Memuat data...</div>
                        </div>
                    ) : holidays.length === 0 ? (
                        <div className="text-center p-5 text-muted">
                            <i className="bi bi-calendar-x display-1 d-block mb-3 opacity-25"></i>
                            <p>Tidak ada hari libur ditemukan pada tahun {yearFilter}</p>
                        </div>
                    ) : (
                        <div className="table-responsive">
                            <Table hover className="mb-0 align-middle">
                                <thead className="table-light">
                                    <tr>
                                        <th className="text-center py-3" style={{ width: "56px" }}>No</th>
                                        <th className="px-3 py-3">Tanggal</th>
                                        <th className="py-3 col-desc-fixed">Nama Libur</th>
                                        <th className="py-3">Tipe</th>
                                        <th className="py-3 text-center">Nasional</th>
                                        <th className="px-4 py-3 text-end">Aksi</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {holidays.map((h, idx) => (
                                        <tr key={h.id}>
                                            <td className="text-center">
                                                <span className="history-row-num">
                                                    {idx + 1}
                                                </span>
                                            </td>
                                            <td className="px-3 text-nowrap">
                                                <div className="history-date-dmy">
                                                    {formatDateDMY(h.date)}
                                                </div>
                                                {h.date && (
                                                    <div className="history-date-day">
                                                        {getWeekdayLabel(h.date)}
                                                    </div>
                                                )}
                                            </td>
                                            <td className="col-desc-fixed">
                                                <div className="fw-semibold text-break">{h.name}</div>
                                                {h.description && (
                                                    <small className="text-muted text-clamp-2 d-block" title={h.description}>
                                                        {h.description}
                                                    </small>
                                                )}
                                            </td>
                                            <td>
                                                <Badge bg={
                                                    h.type === "national" ? "danger" : 
                                                    h.type === "company" ? "primary" : 
                                                    h.type === "religious" ? "success" : "info"
                                                } className="px-3 rounded-pill">
                                                    {typeOptions.find(t => t.value === h.type)?.label || h.type}
                                                </Badge>
                                            </td>
                                            <td className="text-center">
                                                {h.is_national ? (
                                                    <i className="bi bi-check-circle-fill text-success fs-5"></i>
                                                ) : (
                                                    <i className="bi bi-dash-circle text-muted"></i>
                                                )}
                                            </td>
                                            <td className="px-4 text-end">
                                                <div className="d-flex justify-content-end gap-2">
                                                    <Button 
                                                        variant="outline-primary" 
                                                        size="sm"
                                                        className="rounded-circle btn-icon"
                                                        onClick={() => handleShowEditModal(h)}
                                                    >
                                                        <i className="bi bi-pencil"></i>
                                                    </Button>
                                                    {(!h.is_national || h.created_by !== null) && (
                                                        <Button 
                                                            variant="outline-danger" 
                                                            size="sm"
                                                            className="rounded-circle btn-icon"
                                                            onClick={() => handleDelete(h.id, h.is_national, h.created_by)}
                                                        >
                                                            <i className="bi bi-trash"></i>
                                                        </Button>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </Table>
                        </div>
                    )}
                </Card.Body>
            </Card>

            {/* Modal Add/Edit */}
            <AppModal
                show={showModal}
                onClose={handleCloseModal}
                title={modalMode === "add" ? "Tambah Hari Libur" : "Edit Hari Libur"}
                subtitle="Atur tanggal libur nasional atau cuti bersama perusahaan"
                icon={modalMode === "add" ? "bi-calendar-plus" : "bi-pencil-square"}
                tone={modalMode === "add" ? "primary" : "warning"}
                size="md"
                staticBackdrop
                preventClose={isSubmitting}
                footer={
                    <>
                        <button
                            type="button"
                            className="btn btn-outline-secondary btn-compact-mobile"
                            onClick={handleCloseModal}
                            disabled={isSubmitting}
                        >
                            Batal
                        </button>
                        <button
                            type="submit"
                            form="admin-holiday-form"
                            className="btn btn-primary btn-compact-mobile"
                            disabled={isSubmitting}
                        >
                            {isSubmitting ? (
                                <>
                                    <Spinner size="sm" />
                                    Menyimpan...
                                </>
                            ) : (
                                <>
                                    <i className="bi bi-check-lg" aria-hidden="true" />
                                    Simpan
                                </>
                            )}
                        </button>
                    </>
                }
            >
                <Form id="admin-holiday-form" onSubmit={handleSubmit}>
                    <Form.Group className="mb-3">
                        <Form.Label className="fw-semibold">
                            Nama Hari Libur <span className="text-danger">*</span>
                        </Form.Label>
                        <Form.Control
                            type="text"
                            name="name"
                            value={formData.name}
                            onChange={handleChange}
                            placeholder="Contoh: Hari Raya Idul Fitri"
                            required
                        />
                    </Form.Group>

                    <div className="row g-3 mb-3">
                        <div className="col-sm-6">
                            <Form.Group>
                                <Form.Label className="fw-semibold">
                                    Tanggal <span className="text-danger">*</span>
                                </Form.Label>
                                <Form.Control
                                    type="date"
                                    name="date"
                                    value={formData.date}
                                    onChange={handleChange}
                                    required
                                />
                            </Form.Group>
                        </div>
                        <div className="col-sm-6">
                            <Form.Group>
                                <Form.Label className="fw-semibold">
                                    Tipe Libur <span className="text-danger">*</span>
                                </Form.Label>
                                <Form.Select
                                    name="type"
                                    value={formData.type}
                                    onChange={handleChange}
                                    required
                                >
                                    {typeOptions.map((opt) => (
                                        <option key={opt.value} value={opt.value}>
                                            {opt.label}
                                        </option>
                                    ))}
                                </Form.Select>
                            </Form.Group>
                        </div>
                    </div>

                    <Form.Group className="mb-3">
                        <Form.Label className="fw-semibold">
                            Deskripsi Tambahan
                        </Form.Label>
                        <Form.Control
                            as="textarea"
                            rows={2}
                            name="description"
                            value={formData.description}
                            onChange={handleChange}
                            placeholder="Opsional: Keterangan tambahan mengenai hari libur"
                            style={{ resize: "none" }}
                        />
                    </Form.Group>

                    <div className="modal-target-box">
                        <Form.Check
                            type="switch"
                            id="is_national_switch"
                            label="Libur Nasional Resmi"
                            name="is_national"
                            checked={formData.is_national}
                            onChange={handleChange}
                        />
                    </div>
                </Form>
            </AppModal>

            {/* Sync Confirm Modal */}
            <ConfirmModal
                show={showSyncConfirm}
                onClose={() => setShowSyncConfirm(false)}
                onConfirm={confirmSyncNationalHolidays}
                title="Sinkronisasi Libur Nasional"
                message={`Sistem akan menarik data libur nasional dan cuti bersama tahun ${yearFilter} secara otomatis dari server publik. Lanjutkan?`}
                confirmText="Ya, Sinkronkan"
                confirmIcon="bi-arrow-repeat"
                icon="bi-arrow-repeat"
                variant="primary"
                loading={isSyncing}
                loadingText="Menyinkronkan..."
            />

            {/* Delete Confirm Modal */}
            <ConfirmModal
                show={Boolean(deleteItem)}
                onClose={() => setDeleteItem(null)}
                onConfirm={confirmDelete}
                title="Hapus Hari Libur"
                subtitle="Tindakan ini tidak dapat dibatalkan"
                message="Apakah Anda yakin ingin menghapus hari libur ini?"
                confirmText="Ya, Hapus"
                confirmIcon="bi-trash"
                variant="danger"
            />
        </div>
    );
};

export default Holidays;

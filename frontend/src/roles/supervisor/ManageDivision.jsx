import { useState, useEffect, useCallback, useMemo } from "react";
import { Link } from "react-router-dom";
import { Row, Col, Spinner, Alert } from "react-bootstrap";
import toast from "react-hot-toast";
import axiosInstance from "../../utils/axiosInstance";
import { getAvatarUrl } from "../../utils/Constant";
import { getAttendanceTodayMeta } from "../../utils/dailyStatusHelper";
import MemberDetailModal from "../../components/MemberDetailModal";
import ConfirmModal from "../../components/common/ConfirmModal";
import "../../assets/styles/Division.css";

const ManageDivision = () => {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [division, setDivision] = useState(null);
    const [members, setMembers] = useState([]);
    const [availableUsers, setAvailableUsers] = useState([]);
    const [stats, setStats] = useState({
        totalMembers: 0,
        presentToday: 0,
        leaveToday: 0,
    });

    const [searchMembers, setSearchMembers] = useState("");
    const [searchAvailable, setSearchAvailable] = useState("");
    const [submitting, setSubmitting] = useState(false);

    const [userToAdd, setUserToAdd] = useState(null);
    const [userToRemove, setUserToRemove] = useState(null);
    const [detailUser, setDetailUser] = useState(null);
    const [showDetailModal, setShowDetailModal] = useState(false);

    const fetchData = useCallback(async () => {
        try {
            setLoading(true);
            setError(null);
            const [divisionRes, membersRes, availableRes] = await Promise.all([
                axiosInstance.get("/supervisor/division"),
                axiosInstance.get("/supervisor/division/members"),
                axiosInstance.get("/supervisor/division/available-users"),
            ]);

            const divObj = divisionRes.data?.division || null;
            const memberList = membersRes.data?.data || [];
            const availList = availableRes.data?.data || [];
            const liveStats = membersRes.data?.stats || {
                totalMembers: memberList.length,
                presentToday: memberList.filter(
                    (u) => u.today_status === "present" || u.today_status === "late",
                ).length,
                leaveToday: memberList.filter((u) => u.today_status === "leave").length,
            };

            setDivision(divObj);
            setMembers(memberList);
            setAvailableUsers(availList);
            setStats(liveStats);
        } catch (err) {
            const msg =
                err.response?.data?.message || "Gagal memuat data kelola divisi";
            setError(msg);
            toast.error(msg);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    const handleConfirmAdd = async () => {
        if (!userToAdd) return;
        try {
            setSubmitting(true);
            await axiosInstance.post("/supervisor/division/assign", {
                user_id: userToAdd.id,
            });
            toast.success(`${userToAdd.name} berhasil ditambahkan ke divisi`);
            setUserToAdd(null);
            fetchData();
        } catch (err) {
            toast.error(
                err.response?.data?.message || "Gagal menambahkan anggota",
            );
        } finally {
            setSubmitting(false);
        }
    };

    const handleConfirmRemove = async () => {
        if (!userToRemove) return;
        try {
            setSubmitting(true);
            await axiosInstance.post("/supervisor/division/remove", {
                user_id: userToRemove.id,
            });
            toast.success(`${userToRemove.name} berhasil dikeluarkan dari divisi`);
            setUserToRemove(null);
            fetchData();
        } catch (err) {
            toast.error(
                err.response?.data?.message || "Gagal mengeluarkan anggota",
            );
        } finally {
            setSubmitting(false);
        }
    };

    const filteredMembers = useMemo(() => {
        const q = searchMembers.trim().toLowerCase();
        if (!q) return members;
        return members.filter(
            (u) =>
                u.name?.toLowerCase().includes(q) ||
                u.email?.toLowerCase().includes(q) ||
                u.position?.toLowerCase().includes(q) ||
                u.nip?.toLowerCase().includes(q),
        );
    }, [members, searchMembers]);

    const filteredAvailable = useMemo(() => {
        const q = searchAvailable.trim().toLowerCase();
        if (!q) return availableUsers;
        return availableUsers.filter(
            (u) =>
                u.name?.toLowerCase().includes(q) ||
                u.email?.toLowerCase().includes(q) ||
                u.position?.toLowerCase().includes(q) ||
                u.nip?.toLowerCase().includes(q),
        );
    }, [availableUsers, searchAvailable]);

    if (loading) {
        return (
            <div className="div-page text-center py-5">
                <Spinner animation="border" variant="primary" />
                <p className="text-muted small mt-2 mb-0">
                    Memuat data keanggotaan divisi...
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
                            className="bi bi-people-fill text-primary me-2"
                            aria-hidden="true"
                        />
                        Kelola Anggota Divisi
                    </h4>
                    <p className="text-muted small mb-0">
                        {division
                            ? `${division.name}${
                                  division.periode
                                      ? ` • Periode ${division.periode}`
                                      : ""
                              }`
                            : "Tambahkan atau keluarkan anggota yang berada di bawah pengawasan Anda"}
                    </p>
                </div>
                <Link
                    to="/supervisor/division"
                    className="btn btn-sm btn-outline-secondary"
                >
                    <i className="bi bi-arrow-left me-1" aria-hidden="true" />
                    Kembali ke Direktori
                </Link>
            </div>

            {error && (
                <Alert variant="danger" className="mb-3">
                    <i
                        className="bi bi-exclamation-triangle-fill me-2"
                        aria-hidden="true"
                    />
                    {error}
                </Alert>
            )}

            {!division ? (
                <div className="div-surface text-center p-5">
                    <i
                        className="bi bi-diagram-3 fs-1 text-primary opacity-75 d-block mb-3"
                        aria-hidden="true"
                    />
                    <h5 className="fw-bold mb-2">Belum Ditugaskan ke Divisi</h5>
                    <p className="text-muted small mx-auto mb-0" style={{ maxWidth: "460px" }}>
                        Anda belum memimpin divisi mana pun. Hubungi administrator untuk
                        penempatan divisi sebelum mengelola anggota.
                    </p>
                </div>
            ) : (
                <>
                    {/* Live KPI Cards */}
                    <Row className="g-3 mb-4">
                        <Col xs={6} lg={3}>
                            <div className="div-kpi-card">
                                <div>
                                    <div className="text-muted small fw-medium">
                                        Total Anggota
                                    </div>
                                    <div className="fs-4 fw-bold text-primary div-tabular">
                                        {stats.totalMembers}
                                    </div>
                                    <div className="text-muted small">Aktif di divisi</div>
                                </div>
                                <span
                                    className="div-kpi-icon"
                                    style={{
                                        backgroundColor: "var(--primary-soft)",
                                        color: "var(--primary-soft-text)",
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
                                        Hadir Hari Ini
                                    </div>
                                    <div className="fs-4 fw-bold text-success div-tabular">
                                        {stats.presentToday}
                                    </div>
                                    <div className="text-muted small">
                                        {stats.lateToday > 0
                                            ? `${stats.lateToday} terlambat`
                                            : "Sudah presensi"}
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
                                    <i className="bi bi-calendar-check-fill" />
                                </span>
                            </div>
                        </Col>

                        <Col xs={6} lg={3}>
                            <div className="div-kpi-card">
                                <div>
                                    <div className="text-muted small fw-medium">
                                        Izin Hari Ini
                                    </div>
                                    <div className="fs-4 fw-bold text-warning div-tabular">
                                        {stats.leaveToday}
                                    </div>
                                    <div className="text-muted small">Izin disetujui</div>
                                </div>
                                <span
                                    className="div-kpi-icon"
                                    style={{
                                        backgroundColor: "var(--warning-soft)",
                                        color: "var(--warning-soft-text)",
                                    }}
                                    aria-hidden="true"
                                >
                                    <i className="bi bi-calendar-x-fill" />
                                </span>
                            </div>
                        </Col>

                        <Col xs={6} lg={3}>
                            <div className="div-kpi-card">
                                <div>
                                    <div className="text-muted small fw-medium">
                                        User Tersedia
                                    </div>
                                    <div className="fs-4 fw-bold div-tabular">
                                        {availableUsers.length}
                                    </div>
                                    <div className="text-muted small">Belum berdivisi</div>
                                </div>
                                <span
                                    className="div-kpi-icon"
                                    style={{
                                        backgroundColor: "var(--neutral-soft)",
                                        color: "var(--neutral-soft-text)",
                                    }}
                                    aria-hidden="true"
                                >
                                    <i className="bi bi-person-plus-fill" />
                                </span>
                            </div>
                        </Col>
                    </Row>

                    {/* Dual-Pane Workbench */}
                    <Row className="g-3">
                        {/* Current Division Members */}
                        <Col lg={6}>
                            <div className="div-surface p-3 h-100 d-flex flex-column">
                                <div className="d-flex justify-content-between align-items-center pb-2 mb-3 border-bottom">
                                    <h6 className="fw-bold mb-0">
                                        <i
                                            className="bi bi-people-fill text-success me-2"
                                            aria-hidden="true"
                                        />
                                        Anggota Divisi ({members.length})
                                    </h6>
                                </div>

                                <div className="input-group input-group-sm mb-3">
                                    <span className="input-group-text">
                                        <i className="bi bi-search" aria-hidden="true" />
                                    </span>
                                    <input
                                        type="search"
                                        className="form-control"
                                        placeholder="Cari anggota divisi..."
                                        value={searchMembers}
                                        onChange={(e) =>
                                            setSearchMembers(e.target.value)
                                        }
                                        aria-label="Cari anggota divisi"
                                    />
                                </div>

                                {filteredMembers.length === 0 ? (
                                    <div className="text-center py-5 text-muted small my-auto">
                                        <i
                                            className="bi bi-people fs-2 d-block mb-2 opacity-50"
                                            aria-hidden="true"
                                        />
                                        {members.length === 0
                                            ? "Belum ada anggota di divisi ini. Tambahkan dari daftar user tersedia di sebelah kanan."
                                            : "Tidak ada anggota yang sesuai pencarian."}
                                    </div>
                                ) : (
                                    <div className="div-scroll-pane">
                                        {filteredMembers.map((user) => {
                                            const tMeta = getAttendanceTodayMeta(user);
                                            return (
                                                <div
                                                    key={user.id}
                                                    className="div-list-row"
                                                >
                                                    <div className="d-flex align-items-center gap-2 min-w-0 flex-grow-1">
                                                        <img
                                                            src={getAvatarUrl(user)}
                                                            alt={user.name}
                                                            width={40}
                                                            height={40}
                                                            className="div-avatar"
                                                            onError={(e) => {
                                                                e.target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                                                                    user.name || "U",
                                                                )}&background=2C8AD6&color=fff&size=80&bold=true`;
                                                            }}
                                                        />
                                                        <div className="min-w-0 flex-grow-1">
                                                            <div className="d-flex flex-wrap align-items-center gap-2">
                                                                <span className="fw-semibold small text-break">
                                                                    {user.name}
                                                                </span>
                                                                <span
                                                                    className={`div-status-pill ${tMeta.cls}`}
                                                                    title={tMeta.detail}
                                                                >
                                                                    <i
                                                                        className={`bi ${tMeta.icon}`}
                                                                        aria-hidden="true"
                                                                    />
                                                                    {tMeta.shortLabel}
                                                                </span>
                                                            </div>
                                                            <div
                                                                className="text-secondary text-break"
                                                                style={{ fontSize: "0.76rem" }}
                                                            >
                                                                {user.position || user.email}
                                                            </div>
                                                        </div>
                                                    </div>

                                                    <div className="d-flex align-items-center gap-1 flex-shrink-0">
                                                        <button
                                                            type="button"
                                                            className="btn btn-sm btn-outline-primary"
                                                            onClick={() => {
                                                                setDetailUser(user);
                                                                setShowDetailModal(true);
                                                            }}
                                                            aria-label={`Lihat profil ${user.name}`}
                                                            title="Lihat Detail"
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
                                                                setUserToRemove(user)
                                                            }
                                                            aria-label={`Keluarkan ${user.name} dari divisi`}
                                                            title="Keluarkan dari divisi"
                                                        >
                                                            <i
                                                                className="bi bi-person-dash me-1"
                                                                aria-hidden="true"
                                                            />
                                                            <span className="d-none d-sm-inline">
                                                                Keluarkan
                                                            </span>
                                                        </button>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        </Col>

                        {/* Available Users Pool */}
                        <Col lg={6}>
                            <div className="div-surface p-3 h-100 d-flex flex-column">
                                <div className="d-flex justify-content-between align-items-center pb-2 mb-3 border-bottom">
                                    <h6 className="fw-bold mb-0">
                                        <i
                                            className="bi bi-person-plus-fill text-primary me-2"
                                            aria-hidden="true"
                                        />
                                        User Tersedia ({availableUsers.length})
                                    </h6>
                                </div>

                                <div className="input-group input-group-sm mb-3">
                                    <span className="input-group-text">
                                        <i className="bi bi-search" aria-hidden="true" />
                                    </span>
                                    <input
                                        type="search"
                                        className="form-control"
                                        placeholder="Cari user yang belum memiliki divisi..."
                                        value={searchAvailable}
                                        onChange={(e) =>
                                            setSearchAvailable(e.target.value)
                                        }
                                        aria-label="Cari user tersedia"
                                    />
                                </div>

                                {filteredAvailable.length === 0 ? (
                                    <div className="text-center py-5 text-muted small my-auto">
                                        <i
                                            className="bi bi-check2-circle fs-2 d-block mb-2 opacity-50"
                                            aria-hidden="true"
                                        />
                                        {availableUsers.length === 0
                                            ? "Semua user aktif saat ini sudah tergabung dalam divisi."
                                            : "Tidak ada user tersedia yang cocok dengan pencarian."}
                                    </div>
                                ) : (
                                    <div className="div-scroll-pane">
                                        {filteredAvailable.map((user) => (
                                            <div key={user.id} className="div-list-row">
                                                <div className="d-flex align-items-center gap-2 min-w-0 flex-grow-1">
                                                    <img
                                                        src={getAvatarUrl(user)}
                                                        alt={user.name}
                                                        width={40}
                                                        height={40}
                                                        className="div-avatar"
                                                        onError={(e) => {
                                                            e.target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                                                                user.name || "U",
                                                            )}&background=2C8AD6&color=fff&size=80&bold=true`;
                                                        }}
                                                    />
                                                    <div className="min-w-0 flex-grow-1">
                                                        <div className="fw-semibold small text-break">
                                                            {user.name}
                                                        </div>
                                                        <div
                                                            className="text-secondary text-break"
                                                            style={{ fontSize: "0.76rem" }}
                                                        >
                                                            {user.email}
                                                            {user.position
                                                                ? ` • ${user.position}`
                                                                : ""}
                                                        </div>
                                                    </div>
                                                </div>

                                                <div className="d-flex align-items-center gap-1 flex-shrink-0">
                                                    <button
                                                        type="button"
                                                        className="btn btn-sm btn-outline-secondary"
                                                        onClick={() => {
                                                            setDetailUser(user);
                                                            setShowDetailModal(true);
                                                        }}
                                                        aria-label={`Lihat profil ${user.name}`}
                                                        title="Lihat Detail"
                                                    >
                                                        <i
                                                            className="bi bi-eye"
                                                            aria-hidden="true"
                                                        />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="btn btn-sm btn-primary"
                                                        onClick={() => setUserToAdd(user)}
                                                    >
                                                        <i
                                                            className="bi bi-plus-lg me-1"
                                                            aria-hidden="true"
                                                        />
                                                        Tambah
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </Col>
                    </Row>
                </>
            )}

            {/* Confirm Add Modal */}
            <ConfirmModal
                show={Boolean(userToAdd)}
                onClose={() => !submitting && setUserToAdd(null)}
                onConfirm={handleConfirmAdd}
                loading={submitting}
                title="Tambahkan Anggota ke Divisi"
                subtitle={division?.name || ""}
                message={
                    userToAdd
                        ? `Tambahkan ${userToAdd.name} (${userToAdd.email}) ke dalam pengawasan divisi Anda?`
                        : ""
                }
                confirmText="Ya, Tambahkan"
                confirmIcon="bi-person-plus-fill"
                icon="bi-person-plus-fill"
                variant="primary"
                size="sm"
            />

            {/* Confirm Remove Modal */}
            <ConfirmModal
                show={Boolean(userToRemove)}
                onClose={() => !submitting && setUserToRemove(null)}
                onConfirm={handleConfirmRemove}
                loading={submitting}
                title="Keluarkan Anggota"
                subtitle="Riwayat presensi & logbook tetap tersimpan"
                message={
                    userToRemove
                        ? `Keluarkan ${userToRemove.name} dari divisi ${division?.name || ""}?`
                        : ""
                }
                confirmText="Ya, Keluarkan"
                confirmIcon="bi-person-dash"
                variant="danger"
                size="sm"
            />

            {/* Member Profile Modal */}
            <MemberDetailModal
                show={showDetailModal}
                onClose={() => setShowDetailModal(false)}
                member={detailUser}
                divisionName={detailUser?.division_id ? division?.name : "Belum Ada Divisi"}
                canViewPerformance={true}
            />
        </div>
    );
};

export default ManageDivision;

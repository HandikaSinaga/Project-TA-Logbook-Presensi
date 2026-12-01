import { useState, useMemo } from "react";
import { Row, Col, Alert, Spinner, Table } from "react-bootstrap";
import { getAvatarUrl } from "../../utils/Constant";
import {
    getAttendanceTodayMeta,
    getLogbookTodayMeta,
} from "../../utils/dailyStatusHelper";
import MemberDetailModal from "../MemberDetailModal";
import StatusBadge from "../common/StatusBadge";
import "../../assets/styles/Division.css";

const getWhatsAppLink = (phone) => {
    if (!phone) return null;
    const clean = String(phone).replace(/\D/g, "");
    if (!clean) return null;
    const withCode = clean.startsWith("62")
        ? clean
        : `62${clean.startsWith("0") ? clean.slice(1) : clean}`;
    return `https://wa.me/${withCode}`;
};

const DivisionDirectory = ({
    role = "user", // "user" | "supervisor"
    division,
    members = [],
    loading = false,
    error = null,
    onRetry,
    headerAction = null,
}) => {
    const [searchQuery, setSearchQuery] = useState("");
    const [todayFilter, setTodayFilter] = useState("all");
    const [sortBy, setSortBy] = useState("name_asc");
    const [viewMode, setViewMode] = useState("grid"); // "grid" | "list"
    const [selectedMember, setSelectedMember] = useState(null);
    const [showModal, setShowModal] = useState(false);

    const isSupervisorRole = role === "supervisor";

    const supervisorUser = useMemo(() => {
        if (division?.supervisor) return division.supervisor;
        return members.find((m) => m.role === "supervisor") || null;
    }, [division, members]);

    // Separate regular team members from supervisor so supervisor isn't duplicated
    const regularMembers = useMemo(() => {
        const supId = supervisorUser?.id;
        return members.filter((m) => m.role !== "supervisor" && m.id !== supId);
    }, [members, supervisorUser]);

    const filteredMembers = useMemo(() => {
        let list = [...regularMembers];

        if (isSupervisorRole && todayFilter !== "all") {
            if (todayFilter === "present") {
                list = list.filter(
                    (m) => m.today_status === "present" || m.today_status === "late",
                );
            } else {
                list = list.filter((m) => m.today_status === todayFilter);
            }
        }

        const q = searchQuery.trim().toLowerCase();
        if (q) {
            list = list.filter(
                (m) =>
                    m.name?.toLowerCase().includes(q) ||
                    m.email?.toLowerCase().includes(q) ||
                    m.position?.toLowerCase().includes(q) ||
                    m.nip?.toLowerCase().includes(q) ||
                    m.sumber_magang?.toLowerCase().includes(q),
            );
        }

        list.sort((a, b) => {
            if (sortBy === "name_asc") return (a.name || "").localeCompare(b.name || "");
            if (sortBy === "name_desc") return (b.name || "").localeCompare(a.name || "");
            if (sortBy === "position") {
                return (a.position || "").localeCompare(b.position || "");
            }
            if (sortBy === "attendance_desc") {
                return (b.attendance_count || 0) - (a.attendance_count || 0);
            }
            return 0;
        });

        return list;
    }, [regularMembers, searchQuery, todayFilter, sortBy, isSupervisorRole]);

    const stats = useMemo(() => {
        if (division?.stats) return division.stats;
        const presentToday = regularMembers.filter(
            (m) => m.today_status === "present" || m.today_status === "late",
        ).length;
        const leaveToday = regularMembers.filter(
            (m) => m.today_status === "leave",
        ).length;
        return {
            totalMembers: regularMembers.length,
            presentToday,
            leaveToday,
        };
    }, [division, regularMembers]);

    const handleOpenDetail = (member) => {
        setSelectedMember(member);
        setShowModal(true);
    };

    if (loading) {
        return (
            <div className="div-page text-center py-5">
                <Spinner animation="border" variant="primary" />
                <p className="text-muted small mt-2 mb-0">
                    Memuat informasi divisi...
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
                        {isSupervisorRole ? "Divisi & Anggota Tim" : "Kelompok Divisi"}
                    </h1>
                    <p className="text-muted small mb-0">
                        {isSupervisorRole
                            ? "Direktori anggota, status kehadiran harian, dan profil tim di divisi Anda"
                            : "Informasi divisi, supervisor pembimbing, dan direktori rekan kerja Anda"}
                    </p>
                </div>
                {headerAction}
            </div>

            {error && (
                <Alert variant="danger" className="d-flex justify-content-between align-items-center mb-3">
                    <span>
                        <i className="bi bi-exclamation-triangle-fill me-2" aria-hidden="true" />
                        {error}
                    </span>
                    {onRetry && (
                        <button
                            type="button"
                            className="btn btn-sm btn-outline-danger"
                            onClick={onRetry}
                        >
                            Coba Lagi
                        </button>
                    )}
                </Alert>
            )}

            {!division ? (
                <div className="div-surface text-center p-5">
                    <i
                        className="bi bi-diagram-3 fs-1 text-primary opacity-75 d-block mb-3"
                        aria-hidden="true"
                    />
                    <h5 className="fw-bold mb-2">
                        {isSupervisorRole
                            ? "Belum Ditugaskan Memimpin Divisi"
                            : "Belum Ditempatkan ke Divisi"}
                    </h5>
                    <p
                        className="text-muted small mx-auto mb-3"
                        style={{ maxWidth: "460px", lineHeight: 1.6 }}
                    >
                        {isSupervisorRole
                            ? "Akun supervisor Anda belum terhubung ke divisi mana pun. Hubungi administrator untuk penugasan divisi."
                            : "Akun Anda saat ini belum tergabung di divisi kerja mana pun. Direktori tim akan tampil setelah penempatan oleh Admin atau Supervisor."}
                    </p>
                    {onRetry && (
                        <button
                            type="button"
                            onClick={onRetry}
                            className="btn btn-sm btn-outline-primary"
                        >
                            <i className="bi bi-arrow-clockwise me-1" aria-hidden="true" />
                            Muat Ulang
                        </button>
                    )}
                </div>
            ) : (
                <>
                    {/* Division Hero + Supervisor Spotlight */}
                    <div className="div-hero mb-4">
                        <Row className="g-4 align-items-center">
                            <Col lg={7}>
                                <div className="div-hero-meta">
                                    <StatusBadge
                                        active={division.is_active !== false}
                                        activeLabel="Divisi Aktif"
                                        inactiveLabel="Divisi Nonaktif"
                                        variant="hero"
                                    />
                                    {division.periode && (
                                        <span className="div-hero-chip">
                                            <i className="bi bi-calendar3" aria-hidden="true" />
                                            Periode {division.periode}
                                        </span>
                                    )}
                                    {stats.todayContext && !stats.todayContext.isWorkday && (
                                        <span className="div-hero-chip">
                                            <i
                                                className={`bi ${
                                                    stats.todayContext.isHoliday
                                                        ? "bi-calendar-heart-fill"
                                                        : "bi-calendar2-week"
                                                }`}
                                                aria-hidden="true"
                                            />
                                            {stats.todayContext.isHoliday
                                                ? stats.todayContext.holiday?.name || "Hari Libur"
                                                : "Akhir Pekan"}
                                        </span>
                                    )}
                                </div>

                                <h3 className="fw-bold text-white mb-2">
                                    {division.name}
                                </h3>
                                <p className="div-hero-desc">
                                    {division.description ||
                                        "Kolaborasi tim dan koordinasi kegiatan harian di bawah naungan divisi ini."}
                                </p>

                                <div className="div-hero-metrics">
                                    <div>
                                        <div className="div-hero-metric-val">
                                            {stats.totalMembers}
                                        </div>
                                        <div className="div-hero-metric-lbl">
                                            Anggota Tim
                                        </div>
                                    </div>
                                    {isSupervisorRole ? (
                                        <>
                                            <div>
                                                <div className="div-hero-metric-val">
                                                    {stats.presentToday}
                                                </div>
                                                <div className="div-hero-metric-lbl">
                                                    Hadir Hari Ini
                                                </div>
                                            </div>
                                            <div>
                                                <div className="div-hero-metric-val">
                                                    {stats.leaveToday}
                                                </div>
                                                <div className="div-hero-metric-lbl">
                                                    Izin Hari Ini
                                                </div>
                                            </div>
                                        </>
                                    ) : (
                                        <>
                                            <div>
                                                <div className="div-hero-metric-val">
                                                    {supervisorUser ? 1 : 0}
                                                </div>
                                                <div className="div-hero-metric-lbl">
                                                    Supervisor
                                                </div>
                                            </div>
                                            <div>
                                                <div className="div-hero-metric-val fs-5 pt-1">
                                                    {stats.todayContext?.isHoliday
                                                        ? "Hari Libur"
                                                        : stats.todayContext &&
                                                            !stats.todayContext.isWorkday
                                                          ? "Akhir Pekan"
                                                          : "Hari Kerja"}
                                                </div>
                                                <div className="div-hero-metric-lbl">
                                                    Status Hari Ini
                                                </div>
                                            </div>
                                        </>
                                    )}
                                </div>
                            </Col>

                            <Col lg={5}>
                                <div className="div-sup-card">
                                    {supervisorUser ? (
                                        <>
                                            <div className="d-flex justify-content-between align-items-center">
                                                <span className="div-status-pill div-status-late">
                                                    <i className="bi bi-star-fill" aria-hidden="true" />
                                                    Supervisor Pembimbing
                                                </span>
                                            </div>
                                            <div className="d-flex align-items-center gap-3 min-w-0">
                                                <img
                                                    src={getAvatarUrl(supervisorUser)}
                                                    alt={supervisorUser.name}
                                                    width={56}
                                                    height={56}
                                                    className="div-avatar"
                                                    onError={(e) => {
                                                        e.target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                                                            supervisorUser.name || "S",
                                                        )}&background=2C8AD6&color=fff&size=120&bold=true`;
                                                    }}
                                                />
                                                <div className="min-w-0 flex-grow-1">
                                                    <div className="fw-bold text-break">
                                                        {supervisorUser.name}
                                                    </div>
                                                    <div className="small text-secondary text-break">
                                                        {supervisorUser.position || "Supervisor Divisi"}
                                                    </div>
                                                    <div className="small text-muted text-break">
                                                        {supervisorUser.email}
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="d-flex gap-2 pt-2 border-top">
                                                <button
                                                    type="button"
                                                    className="btn btn-sm btn-primary flex-grow-1"
                                                    onClick={() => handleOpenDetail(supervisorUser)}
                                                >
                                                    <i className="bi bi-eye me-1" aria-hidden="true" />
                                                    Lihat Profil
                                                </button>
                                                {supervisorUser.phone && (
                                                    <a
                                                        href={getWhatsAppLink(supervisorUser.phone)}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="btn btn-sm btn-success"
                                                        aria-label={`Chat WhatsApp ${supervisorUser.name}`}
                                                        title="WhatsApp Supervisor"
                                                    >
                                                        <i className="bi bi-whatsapp" aria-hidden="true" />
                                                    </a>
                                                )}
                                                <a
                                                    href={`mailto:${supervisorUser.email}`}
                                                    className="btn btn-sm btn-outline-secondary"
                                                    aria-label={`Kirim email ke ${supervisorUser.name}`}
                                                    title="Kirim Email"
                                                >
                                                    <i className="bi bi-envelope" aria-hidden="true" />
                                                </a>
                                            </div>
                                        </>
                                    ) : (
                                        <div className="text-center py-3 text-muted small">
                                            <i
                                                className="bi bi-person-exclamation fs-2 d-block mb-2 opacity-50"
                                                aria-hidden="true"
                                            />
                                            <div className="fw-semibold text-body mb-1">
                                                Belum Ada Supervisor
                                            </div>
                                            Supervisor untuk divisi ini belum ditetapkan oleh Admin.
                                        </div>
                                    )}
                                </div>
                            </Col>
                        </Row>
                    </div>

                    {/* Directory Toolbar */}
                    <div className="div-surface mb-3">
                        <div className="div-toolbar">
                            <div className="flex-grow-1" style={{ minWidth: "220px" }}>
                                <div className="input-group input-group-sm">
                                    <span className="input-group-text">
                                        <i className="bi bi-search" aria-hidden="true" />
                                    </span>
                                    <input
                                        type="search"
                                        className="form-control"
                                        placeholder="Cari nama, email, posisi, NIP, atau asal kampus..."
                                        value={searchQuery}
                                        onChange={(e) => setSearchQuery(e.target.value)}
                                        aria-label="Cari anggota divisi"
                                    />
                                </div>
                            </div>

                            {isSupervisorRole && (
                                <select
                                    className="form-select form-select-sm"
                                    style={{ width: "155px" }}
                                    value={todayFilter}
                                    onChange={(e) => setTodayFilter(e.target.value)}
                                    aria-label="Filter kehadiran hari ini"
                                >
                                    <option value="all">Semua Hari Ini</option>
                                    <option value="present">Hadir Hari Ini</option>
                                    <option value="leave">Sedang Izin</option>
                                    <option value="none">Belum Absen</option>
                                </select>
                            )}

                            <select
                                className="form-select form-select-sm"
                                style={{ width: "165px" }}
                                value={sortBy}
                                onChange={(e) => setSortBy(e.target.value)}
                                aria-label="Urutkan anggota"
                            >
                                <option value="name_asc">Nama (A – Z)</option>
                                <option value="name_desc">Nama (Z – A)</option>
                                <option value="position">Jabatan / Posisi</option>
                                {isSupervisorRole && (
                                    <option value="attendance_desc">Kehadiran Tertinggi</option>
                                )}
                            </select>

                            <div className="div-segmented" role="group" aria-label="Mode tampilan">
                                <button
                                    type="button"
                                    className={`div-segmented-btn ${
                                        viewMode === "grid" ? "is-active" : ""
                                    }`}
                                    onClick={() => setViewMode("grid")}
                                    aria-label="Tampilan kartu"
                                    title="Tampilan kartu"
                                >
                                    <i className="bi bi-grid" aria-hidden="true" />
                                </button>
                                <button
                                    type="button"
                                    className={`div-segmented-btn ${
                                        viewMode === "list" ? "is-active" : ""
                                    }`}
                                    onClick={() => setViewMode("list")}
                                    aria-label="Tampilan daftar"
                                    title="Tampilan daftar"
                                >
                                    <i className="bi bi-list-ul" aria-hidden="true" />
                                </button>
                            </div>
                        </div>

                        {(searchQuery || todayFilter !== "all") && (
                            <div className="px-3 pb-2 d-flex justify-content-between align-items-center small text-muted">
                                <span>
                                    Menampilkan <strong>{filteredMembers.length}</strong> dari{" "}
                                    {regularMembers.length} anggota
                                </span>
                                <button
                                    type="button"
                                    className="btn btn-link btn-sm p-0 text-decoration-none"
                                    onClick={() => {
                                        setSearchQuery("");
                                        setTodayFilter("all");
                                    }}
                                >
                                    Reset filter
                                </button>
                            </div>
                        )}
                    </div>

                    {/* Members Directory Content */}
                    {regularMembers.length === 0 ? (
                        <div className="div-surface text-center p-5 text-muted">
                            <i
                                className="bi bi-people fs-1 d-block mb-2 opacity-50"
                                aria-hidden="true"
                            />
                            <div className="fw-semibold text-body mb-1">
                                Belum Ada Anggota di Divisi Ini
                            </div>
                            <p className="small mb-0">
                                {isSupervisorRole
                                    ? "Gunakan halaman Kelola Anggota untuk menambahkan anggota ke divisi Anda."
                                    : "Anggota lain yang tergabung di divisi ini akan tampil di sini."}
                            </p>
                        </div>
                    ) : filteredMembers.length === 0 ? (
                        <div className="div-surface text-center p-5 text-muted">
                            <i
                                className="bi bi-search fs-2 d-block mb-2 opacity-50"
                                aria-hidden="true"
                            />
                            <div className="fw-semibold text-body mb-1">
                                Anggota Tidak Ditemukan
                            </div>
                            <p className="small mb-3">
                                Tidak ada anggota yang sesuai dengan kata kunci atau filter status.
                            </p>
                            <button
                                type="button"
                                className="btn btn-sm btn-outline-primary"
                                onClick={() => {
                                    setSearchQuery("");
                                    setTodayFilter("all");
                                }}
                            >
                                Reset Filter
                            </button>
                        </div>
                    ) : viewMode === "grid" ? (
                        <Row className="g-3">
                            {filteredMembers.map((member) => {
                                const tMeta = getAttendanceTodayMeta(member);
                                const lbMeta = getLogbookTodayMeta(member);
                                const showLbPill =
                                    isSupervisorRole &&
                                    member.today_logbook_status &&
                                    !["holiday", "weekend", "leave"].includes(
                                        member.today_logbook_status,
                                    );
                                const waHref = getWhatsAppLink(member.phone);

                                return (
                                    <Col key={member.id} xs={12} md={6} lg={4}>
                                        <div className="div-member-card">
                                            <button
                                                type="button"
                                                className="div-member-trigger"
                                                onClick={() => handleOpenDetail(member)}
                                                aria-label={`Lihat profil ${member.name}`}
                                            >
                                                <div className="d-flex align-items-center gap-3">
                                                    <img
                                                        src={getAvatarUrl(member)}
                                                        alt={member.name}
                                                        width={54}
                                                        height={54}
                                                        className="div-avatar"
                                                        onError={(e) => {
                                                            e.target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                                                                member.name || "U",
                                                            )}&background=2C8AD6&color=fff&size=120&bold=true`;
                                                        }}
                                                    />
                                                    <div className="min-w-0 flex-grow-1">
                                                        <div className="fw-bold text-break">
                                                            {member.name}
                                                        </div>
                                                        <div className="small text-secondary text-break mb-1">
                                                            {member.position || "Anggota Divisi"}
                                                        </div>
                                                        {isSupervisorRole && (
                                                            <div className="d-flex flex-wrap gap-1">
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
                                                                {showLbPill && (
                                                                    <span
                                                                        className={`div-status-pill ${lbMeta.cls}`}
                                                                        title={lbMeta.detail}
                                                                    >
                                                                        <i
                                                                            className={`bi ${lbMeta.icon}`}
                                                                            aria-hidden="true"
                                                                        />
                                                                        {lbMeta.shortLabel}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            </button>

                                            <div className="d-flex flex-column gap-1 flex-grow-1">
                                                <div className="div-info-line">
                                                    <i
                                                        className="bi bi-envelope text-primary flex-shrink-0"
                                                        aria-hidden="true"
                                                    />
                                                    <span title={member.email}>
                                                        {member.email}
                                                    </span>
                                                </div>
                                                {member.phone && (
                                                    <div className="div-info-line">
                                                        <i
                                                            className="bi bi-telephone text-success flex-shrink-0"
                                                            aria-hidden="true"
                                                        />
                                                        <span>{member.phone}</span>
                                                    </div>
                                                )}
                                                {(member.nip || member.sumber_magang) && (
                                                    <div className="div-info-line">
                                                        <i
                                                            className={`bi ${
                                                                member.nip
                                                                    ? "bi-person-vcard"
                                                                    : "bi-building"
                                                            } text-secondary flex-shrink-0`}
                                                            aria-hidden="true"
                                                        />
                                                        <span className="text-capitalize">
                                                            {member.nip || member.sumber_magang}
                                                        </span>
                                                    </div>
                                                )}
                                            </div>

                                            {isSupervisorRole && (
                                                <div className="div-stat-strip">
                                                    <div>
                                                        <strong className="text-success">
                                                            {member.attendance_count || 0}
                                                        </strong>
                                                        <small>Total Hadir</small>
                                                    </div>
                                                    <div>
                                                        <strong className="text-primary">
                                                            {member.logbook_count || 0}
                                                        </strong>
                                                        <small>Logbook</small>
                                                    </div>
                                                </div>
                                            )}

                                            <div className="d-flex gap-2 pt-2 border-top mt-auto">
                                                <button
                                                    type="button"
                                                    className="btn btn-sm btn-outline-primary flex-grow-1"
                                                    onClick={() => handleOpenDetail(member)}
                                                >
                                                    <i className="bi bi-eye me-1" aria-hidden="true" />
                                                    Lihat Detail
                                                </button>
                                                {waHref && (
                                                    <a
                                                        href={waHref}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="btn btn-sm btn-success"
                                                        aria-label={`WhatsApp ${member.name}`}
                                                        title="WhatsApp"
                                                    >
                                                        <i className="bi bi-whatsapp" aria-hidden="true" />
                                                    </a>
                                                )}
                                                <a
                                                    href={`mailto:${member.email}`}
                                                    className="btn btn-sm btn-outline-secondary"
                                                    aria-label={`Email ${member.name}`}
                                                    title="Email"
                                                >
                                                    <i className="bi bi-envelope" aria-hidden="true" />
                                                </a>
                                            </div>
                                        </div>
                                    </Col>
                                );
                            })}
                        </Row>
                    ) : (
                        /* Compact List / Table View */
                        <div className="div-surface overflow-hidden">
                            <Table responsive hover className="mb-0 align-middle">
                                <thead>
                                    <tr>
                                        <th>Anggota</th>
                                        <th>Kontak</th>
                                        <th>Instansi / NIP</th>
                                        {isSupervisorRole && <th>Hari Ini</th>}
                                        {isSupervisorRole && (
                                            <th className="text-center">Hadir / Logbook</th>
                                        )}
                                        <th className="text-end">Aksi</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredMembers.map((member) => {
                                        const tMeta = getAttendanceTodayMeta(member);
                                        const lbMeta = getLogbookTodayMeta(member);
                                        const showLbPill =
                                            isSupervisorRole &&
                                            member.today_logbook_status &&
                                            !["holiday", "weekend", "leave"].includes(
                                                member.today_logbook_status,
                                            );
                                        const waHref = getWhatsAppLink(member.phone);
                                        return (
                                            <tr key={member.id}>
                                                <td>
                                                    <div className="d-flex align-items-center gap-2">
                                                        <img
                                                            src={getAvatarUrl(member)}
                                                            alt={member.name}
                                                            width={36}
                                                            height={36}
                                                            className="div-avatar"
                                                        />
                                                        <div>
                                                            <div className="fw-semibold small">
                                                                {member.name}
                                                            </div>
                                                            <div className="text-muted small">
                                                                {member.position || "Anggota Divisi"}
                                                            </div>
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="small">
                                                    <div>{member.email}</div>
                                                    {member.phone && (
                                                        <div className="text-muted">
                                                            {member.phone}
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="small text-secondary">
                                                    {member.nip || member.sumber_magang || "—"}
                                                </td>
                                                {isSupervisorRole && (
                                                    <td>
                                                        <div className="d-flex flex-wrap gap-1">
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
                                                            {showLbPill && (
                                                                <span
                                                                    className={`div-status-pill ${lbMeta.cls}`}
                                                                    title={lbMeta.detail}
                                                                >
                                                                    <i
                                                                        className={`bi ${lbMeta.icon}`}
                                                                        aria-hidden="true"
                                                                    />
                                                                    {lbMeta.shortLabel}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </td>
                                                )}
                                                {isSupervisorRole && (
                                                    <td className="text-center small div-tabular">
                                                        <span className="text-success fw-semibold">
                                                            {member.attendance_count || 0}
                                                        </span>{" "}
                                                        /{" "}
                                                        <span className="text-primary fw-semibold">
                                                            {member.logbook_count || 0}
                                                        </span>
                                                    </td>
                                                )}
                                                <td className="text-end">
                                                    <div className="d-inline-flex gap-1">
                                                        <button
                                                            type="button"
                                                            className="btn btn-sm btn-outline-primary"
                                                            onClick={() =>
                                                                handleOpenDetail(member)
                                                            }
                                                        >
                                                            Detail
                                                        </button>
                                                        {waHref && (
                                                            <a
                                                                href={waHref}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                className="btn btn-sm btn-outline-success"
                                                                aria-label={`WhatsApp ${member.name}`}
                                                            >
                                                                <i
                                                                    className="bi bi-whatsapp"
                                                                    aria-hidden="true"
                                                                />
                                                            </a>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </Table>
                        </div>
                    )}
                </>
            )}

            <MemberDetailModal
                show={showModal}
                onClose={() => setShowModal(false)}
                member={selectedMember}
                divisionName={division?.name}
                canViewPerformance={isSupervisorRole}
            />
        </div>
    );
};

export default DivisionDirectory;

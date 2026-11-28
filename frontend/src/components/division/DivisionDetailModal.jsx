import { useState, useMemo, useEffect } from "react";
import { getAvatarUrl } from "../../utils/Constant";
import {
    getAttendanceTodayMeta,
    getLogbookTodayMeta,
} from "../../utils/dailyStatusHelper";
import AppModal from "../common/AppModal";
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

/**
 * DivisionDetailModal — Rich enterprise detail view of a division for Admin.
 * Displays division overview, live daily KPIs, Supervisor card, and searchable member list
 * with direct profile inspection and removal triggers.
 */
const DivisionDetailModal = ({
    show,
    onClose,
    division,
    onViewMember,
    onEditDivision,
    onRemoveMember,
}) => {
    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState("all");

    useEffect(() => {
        if (show) {
            setSearch("");
            setStatusFilter("all");
        }
    }, [show, division?.id]);

    // Separate regular members from supervisor so supervisor is not duplicated
    const regularMembers = useMemo(() => {
        if (!division?.members) return [];
        const supId = division.supervisor?.id || division.supervisor_id;
        return division.members.filter(
            (m) => m.role !== "supervisor" && m.id !== supId,
        );
    }, [division]);

    const filteredMembers = useMemo(() => {
        const q = search.trim().toLowerCase();
        return regularMembers.filter((m) => {
            if (statusFilter === "present" && m.today_status !== "present" && m.today_status !== "late") {
                return false;
            }
            if (statusFilter === "leave" && m.today_status !== "leave") {
                return false;
            }
            if (statusFilter === "none" && m.today_status !== "none") {
                return false;
            }
            if (!q) return true;
            return (
                m.name?.toLowerCase().includes(q) ||
                m.email?.toLowerCase().includes(q) ||
                m.position?.toLowerCase().includes(q) ||
                m.nip?.toLowerCase().includes(q)
            );
        });
    }, [regularMembers, search, statusFilter]);

    if (!show || !division) return null;

    const stats = division.stats || {
        totalMembers: regularMembers.length,
        presentToday: regularMembers.filter(
            (m) => m.today_status === "present" || m.today_status === "late",
        ).length,
        leaveToday: regularMembers.filter((m) => m.today_status === "leave").length,
        totalLogbooks: regularMembers.reduce(
            (s, m) => s + (m.logbook_count || 0),
            0,
        ),
    };

    const sup = division.supervisor;
    const supWa = sup ? getWhatsAppLink(sup.phone) : null;

    return (
        <AppModal
            show={show}
            onClose={onClose}
            title={division.name}
            subtitle={
                division.periode
                    ? `Periode ${division.periode} • ${
                          division.is_active ? "Divisi Aktif" : "Divisi Nonaktif"
                      }`
                    : division.is_active
                      ? "Divisi Aktif"
                      : "Divisi Nonaktif"
            }
            icon="bi-diagram-3-fill"
            tone="hero"
            size="lg"
            footer={
                <>
                    {onEditDivision && (
                        <button
                            type="button"
                            className="btn btn-primary btn-compact-mobile me-auto"
                            onClick={() => {
                                onClose();
                                onEditDivision(division);
                            }}
                        >
                            <i className="bi bi-pencil-square me-1" aria-hidden="true" />
                            Edit Divisi
                        </button>
                    )}
                    <button
                        type="button"
                        className="btn btn-outline-secondary btn-compact-mobile"
                        onClick={onClose}
                    >
                        Tutup
                    </button>
                </>
            }
        >
            <div className="d-flex flex-column gap-3">
                {/* Description & Status Badges */}
                <div className="d-flex flex-wrap align-items-center gap-2">
                    <span
                        className={`div-status-pill ${
                            division.is_active
                                ? "div-status-present"
                                : "div-status-inactive"
                        }`}
                    >
                        <i
                            className={`bi ${
                                division.is_active
                                    ? "bi-check-circle-fill"
                                    : "bi-x-circle-fill"
                            }`}
                            aria-hidden="true"
                        />
                        {division.is_active ? "Aktif" : "Nonaktif"}
                    </span>
                    {division.periode && (
                        <span className="div-status-pill div-status-leave">
                            <i className="bi bi-calendar3" aria-hidden="true" />
                            Periode {division.periode}
                        </span>
                    )}
                    {stats.todayContext && !stats.todayContext.isWorkday && (
                        <span
                            className={`div-status-pill ${
                                stats.todayContext.isHoliday
                                    ? "div-status-holiday"
                                    : "div-status-none"
                            }`}
                        >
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

                {division.description && (
                    <p className="small text-secondary mb-0" style={{ lineHeight: 1.55 }}>
                        {division.description}
                    </p>
                )}

                {/* 4 Live KPI Tiles */}
                <div className="div-detail-grid-4">
                    <div className="div-detail-tile">
                        <strong className="text-primary">{stats.totalMembers}</strong>
                        <span>Total Anggota</span>
                    </div>
                    <div className="div-detail-tile">
                        <strong className="text-success">{stats.presentToday}</strong>
                        <span>Hadir Hari Ini</span>
                    </div>
                    <div className="div-detail-tile">
                        <strong className="text-warning">{stats.leaveToday}</strong>
                        <span>Izin Hari Ini</span>
                    </div>
                    <div className="div-detail-tile">
                        <strong>{stats.totalLogbooks}</strong>
                        <span>Total Logbook</span>
                    </div>
                </div>

                {/* Supervisor Spotlight */}
                <div>
                    <div className="modal-section-title">
                        <i className="bi bi-person-badge text-primary" aria-hidden="true" />
                        Supervisor Pembimbing
                    </div>
                    {sup ? (
                        <div className="div-list-row">
                            <div className="d-flex align-items-center gap-3 min-w-0">
                                <img
                                    src={getAvatarUrl(sup)}
                                    alt={sup.name}
                                    width={44}
                                    height={44}
                                    className="div-avatar"
                                    onError={(e) => {
                                        e.target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                                            sup.name || "S",
                                        )}&background=2C8AD6&color=fff&size=96&bold=true`;
                                    }}
                                />
                                <div className="min-w-0">
                                    <div className="fw-bold small text-break">
                                        {sup.name}
                                    </div>
                                    <div className="small text-secondary text-break">
                                        {sup.email}
                                        {sup.position ? ` • ${sup.position}` : ""}
                                    </div>
                                </div>
                            </div>
                            <div className="d-flex align-items-center gap-1 flex-shrink-0">
                                {supWa && (
                                    <a
                                        href={supWa}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="btn btn-sm btn-outline-success"
                                        aria-label={`Hubungi ${sup.name} via WhatsApp`}
                                        title="WhatsApp"
                                    >
                                        <i className="bi bi-whatsapp" aria-hidden="true" />
                                    </a>
                                )}
                                <button
                                    type="button"
                                    className="btn btn-sm btn-outline-primary"
                                    onClick={() => onViewMember(sup, division.name)}
                                >
                                    <i className="bi bi-eye me-1" aria-hidden="true" />
                                    Profil
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div className="modal-target-box small text-muted text-center py-3">
                            Belum ada supervisor yang ditugaskan untuk divisi ini.
                        </div>
                    )}
                </div>

                {/* Searchable Members List */}
                <div>
                    <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                        <div className="modal-section-title mb-0">
                            <i className="bi bi-people text-primary" aria-hidden="true" />
                            Daftar Anggota ({regularMembers.length})
                        </div>
                        {regularMembers.length > 0 && (
                            <div className="d-flex flex-wrap gap-2 align-items-center">
                                <select
                                    className="form-select form-select-sm"
                                    style={{ width: "130px" }}
                                    value={statusFilter}
                                    onChange={(e) => setStatusFilter(e.target.value)}
                                    aria-label="Filter status hari ini"
                                >
                                    <option value="all">Semua Status</option>
                                    <option value="present">Hadir Hari Ini</option>
                                    <option value="leave">Sedang Izin</option>
                                    <option value="none">Belum Absen</option>
                                </select>
                                <input
                                    type="search"
                                    className="form-control form-control-sm"
                                    style={{ width: "185px" }}
                                    placeholder="Cari anggota..."
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    aria-label="Cari anggota divisi"
                                />
                            </div>
                        )}
                    </div>

                    {regularMembers.length === 0 ? (
                        <div className="modal-target-box text-center py-4 text-muted small">
                            <i
                                className="bi bi-people fs-3 d-block mb-1 opacity-50"
                                aria-hidden="true"
                            />
                            Belum ada anggota terdaftar di divisi ini. Gunakan tombol Edit
                            Divisi untuk menambahkan anggota.
                        </div>
                    ) : filteredMembers.length === 0 ? (
                        <div className="modal-target-box text-center py-3 text-muted small">
                            Tidak ada anggota yang cocok dengan filter saat ini.
                        </div>
                    ) : (
                        <div className="div-scroll-pane" style={{ maxHeight: "300px" }}>
                            {filteredMembers.map((member) => {
                                const tMeta = getAttendanceTodayMeta(member);
                                const lbMeta = getLogbookTodayMeta(member);
                                const showLbPill =
                                    member.today_logbook_status &&
                                    !["holiday", "weekend", "leave"].includes(
                                        member.today_logbook_status,
                                    );
                                return (
                                    <div key={member.id} className="div-list-row">
                                        <div className="d-flex align-items-center gap-2 min-w-0 flex-grow-1">
                                            <img
                                                src={getAvatarUrl(member)}
                                                alt={member.name}
                                                width={38}
                                                height={38}
                                                className="div-avatar"
                                                onError={(e) => {
                                                    e.target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                                                        member.name || "U",
                                                    )}&background=2C8AD6&color=fff&size=80&bold=true`;
                                                }}
                                            />
                                            <div className="min-w-0 flex-grow-1">
                                                <div className="d-flex flex-wrap align-items-center gap-1">
                                                    <span className="fw-semibold small text-break me-1">
                                                        {member.name}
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
                                                <div
                                                    className="text-secondary text-break"
                                                    style={{ fontSize: "0.75rem" }}
                                                >
                                                    {member.position || member.email} •{" "}
                                                    <span className="div-tabular">
                                                        Hadir {member.attendance_count || 0} •
                                                        Logbook {member.logbook_count || 0}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="d-flex align-items-center gap-1 flex-shrink-0">
                                            <button
                                                type="button"
                                                className="btn btn-sm btn-outline-primary"
                                                onClick={() =>
                                                    onViewMember(member, division.name)
                                                }
                                            >
                                                <i className="bi bi-eye me-1" aria-hidden="true" />
                                                Detail
                                            </button>
                                            {onRemoveMember && (
                                                <button
                                                    type="button"
                                                    className="btn btn-sm btn-outline-danger"
                                                    onClick={() =>
                                                        onRemoveMember(division.id, member)
                                                    }
                                                    aria-label={`Keluarkan ${member.name} dari divisi`}
                                                    title="Keluarkan dari divisi"
                                                >
                                                    <i
                                                        className="bi bi-person-dash"
                                                        aria-hidden="true"
                                                    />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>
        </AppModal>
    );
};

export default DivisionDetailModal;

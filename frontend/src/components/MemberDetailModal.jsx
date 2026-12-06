import { useState, useEffect } from "react";
import toast from "react-hot-toast";
import { getAvatarUrl } from "../utils/Constant";
import {
    getAttendanceTodayMeta,
    getLogbookTodayMeta,
} from "../utils/dailyStatusHelper";
import AppModal from "./common/AppModal";
import "../assets/styles/Division.css";

const getWhatsAppLink = (phone) => {
    if (!phone) return null;
    const clean = String(phone).replace(/\D/g, "");
    if (!clean) return null;
    const withCode = clean.startsWith("62")
        ? clean
        : `62${clean.startsWith("0") ? clean.slice(1) : clean}`;
    return `https://wa.me/${withCode}`;
};

const formatDateID = (dateVal) => {
    if (!dateVal) return null;
    const d = new Date(dateVal);
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleDateString("id-ID", {
        timeZone: "Asia/Jakarta",
        day: "numeric",
        month: "long",
        year: "numeric",
    });
};

/**
 * MemberDetailModal — Enterprise profile & performance modal for User, Supervisor, and Admin.
 * Uses AppModal with high zIndex so it layers safely above DivisionDetailModal or ManageDivision modals.
 */
const MemberDetailModal = ({
    show,
    onClose,
    member,
    divisionName,
    canViewPerformance = false,
    extraFooterActions = null,
}) => {
    const [activeTab, setActiveTab] = useState("profile");

    useEffect(() => {
        if (show) {
            setActiveTab("profile");
        }
    }, [show, member?.id]);

    if (!show || !member) return null;

    const isSupervisor = member.role === "supervisor";
    const isAdmin = member.role === "admin";
    const roleLabel = isSupervisor
        ? "Supervisor Pembimbing"
        : isAdmin
          ? "Administrator"
          : "Anggota Divisi";

    const hasStats =
        canViewPerformance &&
        !isSupervisor &&
        !isAdmin &&
        (member.attendance_count !== undefined ||
            member.logbook_count !== undefined);

    const todayMeta =
        canViewPerformance && !isSupervisor && !isAdmin && member.today_status
            ? getAttendanceTodayMeta(member)
            : null;

    const todayLogbookMeta =
        canViewPerformance &&
        !isSupervisor &&
        !isAdmin &&
        member.today_logbook_status
            ? getLogbookTodayMeta(member)
            : null;

    const waHref = getWhatsAppLink(member.phone);

    const copyToClipboard = async (text, label) => {
        if (!text) return;
        try {
            await navigator.clipboard.writeText(text);
            toast.success(`${label} disalin`, { id: `copy-${label}` });
        } catch {
            toast.error(`Gagal menyalin ${label}`);
        }
    };

    const copyAllContacts = () => {
        const lines = [
            `Nama: ${member.name}`,
            `Peran: ${roleLabel}`,
            divisionName || member.division?.name
                ? `Divisi: ${divisionName || member.division?.name}`
                : null,
            `Email: ${member.email}`,
            member.phone ? `WhatsApp: ${member.phone}` : null,
            member.nip ? `NIP/NIM: ${member.nip}` : null,
            member.position ? `Posisi: ${member.position}` : null,
        ].filter(Boolean);
        copyToClipboard(lines.join("\n"), "Kontak lengkap");
    };

    const socialLinks = [
        member.linkedin && {
            key: "linkedin",
            label: "LinkedIn",
            icon: "bi-linkedin text-primary",
            href: member.linkedin.startsWith("http")
                ? member.linkedin
                : `https://linkedin.com/in/${member.linkedin.replace(/^@/, "")}`,
        },
        member.github && {
            key: "github",
            label: "GitHub",
            icon: "bi-github",
            href: member.github.startsWith("http")
                ? member.github
                : `https://github.com/${member.github.replace(/^@/, "")}`,
        },
        member.instagram && {
            key: "instagram",
            label: "Instagram",
            icon: "bi-instagram text-danger",
            href: member.instagram.startsWith("http")
                ? member.instagram
                : `https://instagram.com/${member.instagram.replace(/^@/, "")}`,
        },
        member.twitter && {
            key: "twitter",
            label: "X / Twitter",
            icon: "bi-twitter-x",
            href: member.twitter.startsWith("http")
                ? member.twitter
                : `https://twitter.com/${member.twitter.replace(/^@/, "")}`,
        },
        member.telegram && {
            key: "telegram",
            label: "Telegram",
            icon: "bi-telegram text-primary",
            href: member.telegram.startsWith("http")
                ? member.telegram
                : `https://t.me/${member.telegram.replace(/^@/, "")}`,
        },
        member.facebook && {
            key: "facebook",
            label: "Facebook",
            icon: "bi-facebook text-primary",
            href: member.facebook.startsWith("http")
                ? member.facebook
                : `https://facebook.com/${member.facebook}`,
        },
    ].filter(Boolean);

    const totalAtt = Number(member.attendance_count) || 0;
    const onTimeAtt = Number(member.on_time_count) || 0;
    const lateAtt = Number(member.late_count) || 0;
    const onTimeRate =
        totalAtt > 0 ? Math.round((onTimeAtt / totalAtt) * 100) : 0;

    const totalLb = Number(member.logbook_count) || 0;
    const approvedLb = Number(member.approved_logbook_count) || 0;
    const pendingLb = Number(member.pending_logbook_count) || 0;
    const lbApprovedRate =
        totalLb > 0 ? Math.round((approvedLb / totalLb) * 100) : 0;

    const joinedDate = formatDateID(
        member.division_assigned_at || member.created_at,
    );

    const customHeader = (
        <div
            className="app-modal-header-hero"
            style={{ padding: "1.25rem 1.35rem", color: "#ffffff" }}
        >
            <div className="d-flex justify-content-between align-items-center gap-2 mb-3">
                <div className="d-flex flex-wrap gap-2 align-items-center">
                    <span className="div-hero-chip">
                        <i className="bi bi-diagram-3-fill" aria-hidden="true" />
                        {divisionName || member.division?.name || "Belum Ada Divisi"}
                    </span>
                    <span className="div-hero-chip">
                        <i
                            className={`bi ${
                                isSupervisor
                                    ? "bi-star-fill"
                                    : isAdmin
                                      ? "bi-shield-lock-fill"
                                      : "bi-person-badge-fill"
                            }`}
                            aria-hidden="true"
                        />
                        {roleLabel}
                    </span>
                </div>
                <button
                    type="button"
                    className="app-modal-close app-modal-close-hero"
                    onClick={onClose}
                    aria-label="Tutup modal detail anggota"
                >
                    <i className="bi bi-x-lg" aria-hidden="true" />
                </button>
            </div>

            <div className="d-flex flex-column flex-sm-row align-items-center align-items-sm-start gap-3">
                <img
                    src={getAvatarUrl(member)}
                    alt={member.name}
                    width={76}
                    height={76}
                    className="rounded-circle flex-shrink-0"
                    style={{
                        objectFit: "cover",
                        border: "3px solid rgba(255,255,255,0.92)",
                        backgroundColor: "#ffffff",
                    }}
                    onError={(e) => {
                        e.target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                            member.name || "User",
                        )}&background=2C8AD6&color=fff&size=160&bold=true`;
                    }}
                />
                <div className="text-center text-sm-start flex-grow-1 min-w-0">
                    <h4 className="fw-bold mb-1 text-white h5 text-break">
                        {member.name}
                    </h4>
                    <div
                        className="small mb-2 text-break"
                        style={{ color: "rgba(255,255,255,0.92)" }}
                    >
                        {member.position || roleLabel}
                        {member.nip ? ` • ${member.nip}` : ""}
                    </div>
                    <div
                        className="d-flex flex-wrap gap-3 justify-content-center justify-content-sm-start small"
                        style={{ color: "rgba(255,255,255,0.88)" }}
                    >
                        <span className="text-break">
                            <i className="bi bi-envelope me-1" aria-hidden="true" />
                            {member.email}
                        </span>
                        {member.phone && (
                            <span>
                                <i className="bi bi-whatsapp me-1" aria-hidden="true" />
                                {member.phone}
                            </span>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );

    return (
        <AppModal
            show={show}
            onClose={onClose}
            title={member.name}
            size="lg"
            zIndex={1068}
            customHeader={customHeader}
            bodyPadding={false}
            footer={
                <>
                    <div className="me-auto d-flex flex-wrap align-items-center gap-2">
                        {todayMeta && (
                            <span className={`div-status-pill ${todayMeta.cls}`}>
                                <i
                                    className={`bi ${todayMeta.icon}`}
                                    aria-hidden="true"
                                />
                                {todayMeta.label}
                                {member.today_check_in
                                    ? ` (${String(member.today_check_in).slice(0, 5)})`
                                    : ""}
                            </span>
                        )}
                        {todayLogbookMeta &&
                            !["holiday", "weekend", "leave"].includes(
                                member.today_logbook_status,
                            ) && (
                                <span
                                    className={`div-status-pill ${todayLogbookMeta.cls}`}
                                >
                                    <i
                                        className={`bi ${todayLogbookMeta.icon}`}
                                        aria-hidden="true"
                                    />
                                    {todayLogbookMeta.shortLabel}
                                </span>
                            )}
                    </div>
                    {extraFooterActions}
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
            {/* Tabs & Quick Outreach Bar */}
            <div className="px-3 px-md-4 py-2 border-bottom d-flex flex-wrap justify-content-between align-items-center gap-2">
                <div className="div-segmented" role="tablist" aria-label="Bagian profil anggota">
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === "profile"}
                        onClick={() => setActiveTab("profile")}
                        className={`div-segmented-btn ${
                            activeTab === "profile" ? "is-active" : ""
                        }`}
                    >
                        <i className="bi bi-person-vcard" aria-hidden="true" />
                        Profil
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === "social"}
                        onClick={() => setActiveTab("social")}
                        className={`div-segmented-btn ${
                            activeTab === "social" ? "is-active" : ""
                        }`}
                    >
                        <i className="bi bi-telephone" aria-hidden="true" />
                        Kontak &amp; Sosial
                    </button>
                    {hasStats && (
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === "performance"}
                            onClick={() => setActiveTab("performance")}
                            className={`div-segmented-btn ${
                                activeTab === "performance" ? "is-active" : ""
                            }`}
                        >
                            <i className="bi bi-bar-chart" aria-hidden="true" />
                            Kinerja
                        </button>
                    )}
                </div>

                <div className="d-flex align-items-center gap-1">
                    {waHref && (
                        <a
                            href={waHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-sm btn-success btn-compact-mobile"
                        >
                            <i className="bi bi-whatsapp" aria-hidden="true" />
                            <span className="d-none d-sm-inline ms-1">WhatsApp</span>
                        </a>
                    )}
                    <a
                        href={`mailto:${member.email}`}
                        className="btn btn-sm btn-outline-primary btn-compact-mobile"
                    >
                        <i className="bi bi-envelope" aria-hidden="true" />
                        <span className="d-none d-sm-inline ms-1">Email</span>
                    </a>
                    <button
                        type="button"
                        onClick={copyAllContacts}
                        className="btn btn-sm btn-outline-secondary btn-compact-mobile"
                        aria-label="Salin kontak lengkap"
                        title="Salin kontak lengkap"
                    >
                        <i className="bi bi-clipboard" aria-hidden="true" />
                    </button>
                </div>
            </div>

            {/* Tab Content */}
            <div className="p-3 p-md-4">
                {activeTab === "profile" && (
                    <div className="d-flex flex-column gap-3">
                        {member.bio && (
                            <div className="modal-target-box">
                                <div className="modal-section-title mb-1">
                                    <i
                                        className="bi bi-chat-left-quote text-primary"
                                        aria-hidden="true"
                                    />
                                    Tentang
                                </div>
                                <p
                                    className="mb-0 text-secondary small"
                                    style={{ lineHeight: 1.6 }}
                                >
                                    {member.bio}
                                </p>
                            </div>
                        )}

                        <div>
                            <div className="modal-section-title">
                                <i
                                    className="bi bi-briefcase text-primary"
                                    aria-hidden="true"
                                />
                                Informasi Penempatan &amp; Identitas
                            </div>
                            <div className="modal-grid-2">
                                <div className="modal-info-box p-3">
                                    <small className="text-secondary d-block mb-1">
                                        Jabatan / Posisi
                                    </small>
                                    <div className="fw-semibold small">
                                        {member.position || roleLabel}
                                    </div>
                                </div>

                                <div className="modal-info-box p-3">
                                    <small className="text-secondary d-block mb-1">
                                        Nomor Induk (NIP / NIM)
                                    </small>
                                    <div className="d-flex align-items-center justify-content-between gap-2">
                                        <span className="fw-semibold small font-monospace">
                                            {member.nip || (
                                                <span className="text-muted fw-normal font-sans-serif">
                                                    Belum dicantumkan
                                                </span>
                                            )}
                                        </span>
                                        {member.nip && (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    copyToClipboard(member.nip, "NIP/NIM")
                                                }
                                                className="btn btn-sm btn-link p-0 text-secondary"
                                                aria-label="Salin NIP/NIM"
                                                title="Salin NIP/NIM"
                                            >
                                                <i className="bi bi-clipboard" aria-hidden="true" />
                                            </button>
                                        )}
                                    </div>
                                </div>

                                <div className="modal-info-box p-3">
                                    <small className="text-secondary d-block mb-1">
                                        Instansi / Asal Kampus
                                    </small>
                                    <div className="fw-semibold small text-capitalize">
                                        {member.sumber_magang || (
                                            <span className="text-muted fw-normal">
                                                Belum dicantumkan
                                            </span>
                                        )}
                                    </div>
                                </div>

                                <div className="modal-info-box p-3">
                                    <small className="text-secondary d-block mb-1">
                                        Periode &amp; Bergabung
                                    </small>
                                    <div className="fw-semibold small">
                                        {member.periode || joinedDate || (
                                            <span className="text-muted fw-normal">
                                                Belum diatur
                                            </span>
                                        )}
                                    </div>
                                    {member.periode && joinedDate && (
                                        <div className="text-muted" style={{ fontSize: "0.74rem" }}>
                                            Bergabung {joinedDate}
                                        </div>
                                    )}
                                </div>
                            </div>

                            {(canViewPerformance || member.address) && (
                                <div className="modal-info-box p-3 mt-2">
                                    <small className="text-secondary d-block mb-1">
                                        <i className="bi bi-geo-alt me-1 text-danger" aria-hidden="true" />
                                        Domisili / Alamat
                                    </small>
                                    <div className="small" style={{ lineHeight: 1.5 }}>
                                        {member.address || (
                                            <span className="text-muted">
                                                Alamat belum dicantumkan
                                            </span>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {activeTab === "social" && (
                    <div className="d-flex flex-column gap-3">
                        <div className="modal-grid-2">
                            <div className="modal-info-box p-3 d-flex flex-column justify-content-between gap-2">
                                <div className="d-flex align-items-center gap-2 min-w-0">
                                    <span
                                        className="app-modal-icon app-modal-icon-primary"
                                        aria-hidden="true"
                                    >
                                        <i className="bi bi-envelope-fill" />
                                    </span>
                                    <div className="min-w-0">
                                        <small className="text-secondary d-block">
                                            Email
                                        </small>
                                        <div
                                            className="fw-semibold small text-truncate"
                                            title={member.email}
                                        >
                                            {member.email}
                                        </div>
                                    </div>
                                </div>
                                <div className="d-flex gap-2 pt-2 border-top">
                                    <a
                                        href={`mailto:${member.email}`}
                                        className="btn btn-sm btn-outline-primary flex-grow-1"
                                    >
                                        <i className="bi bi-send me-1" aria-hidden="true" />
                                        Kirim Email
                                    </a>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            copyToClipboard(member.email, "Email")
                                        }
                                        className="btn btn-sm btn-outline-secondary"
                                        aria-label="Salin Email"
                                        title="Salin Email"
                                    >
                                        <i className="bi bi-clipboard" aria-hidden="true" />
                                    </button>
                                </div>
                            </div>

                            <div className="modal-info-box p-3 d-flex flex-column justify-content-between gap-2">
                                <div className="d-flex align-items-center gap-2 min-w-0">
                                    <span
                                        className="app-modal-icon app-modal-icon-success"
                                        aria-hidden="true"
                                    >
                                        <i className="bi bi-whatsapp" />
                                    </span>
                                    <div className="min-w-0">
                                        <small className="text-secondary d-block">
                                            WhatsApp / Telepon
                                        </small>
                                        <div className="fw-semibold small text-truncate">
                                            {member.phone || (
                                                <span className="text-muted fw-normal">
                                                    Belum dicantumkan
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                </div>
                                <div className="d-flex gap-2 pt-2 border-top">
                                    {waHref ? (
                                        <>
                                            <a
                                                href={waHref}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="btn btn-sm btn-success flex-grow-1"
                                            >
                                                <i className="bi bi-whatsapp me-1" aria-hidden="true" />
                                                Buka Chat
                                            </a>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    copyToClipboard(
                                                        member.phone,
                                                        "Nomor telepon",
                                                    )
                                                }
                                                className="btn btn-sm btn-outline-secondary"
                                                aria-label="Salin nomor telepon"
                                                title="Salin nomor telepon"
                                            >
                                                <i className="bi bi-clipboard" aria-hidden="true" />
                                            </button>
                                        </>
                                    ) : (
                                        <span className="text-muted small py-1">
                                            Nomor WhatsApp belum tersedia
                                        </span>
                                    )}
                                </div>
                            </div>
                        </div>

                        <div>
                            <div className="modal-section-title">
                                <i className="bi bi-globe text-primary" aria-hidden="true" />
                                Media Sosial &amp; Portofolio
                            </div>
                            {socialLinks.length > 0 ? (
                                <div className="modal-grid-2">
                                    {socialLinks.map((item) => (
                                        <a
                                            key={item.key}
                                            href={item.href}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="social-link-card p-2 px-3 d-flex align-items-center justify-content-between text-decoration-none"
                                        >
                                            <span className="d-flex align-items-center gap-2 overflow-hidden">
                                                <i
                                                    className={`bi ${item.icon} fs-5`}
                                                    aria-hidden="true"
                                                />
                                                <span className="fw-medium small text-truncate">
                                                    {item.label}
                                                </span>
                                            </span>
                                            <i
                                                className="bi bi-box-arrow-up-right text-muted small"
                                                aria-hidden="true"
                                            />
                                        </a>
                                    ))}
                                </div>
                            ) : (
                                <div className="modal-target-box text-center py-3 text-muted small">
                                    Belum ada tautan media sosial yang ditambahkan.
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {activeTab === "performance" && hasStats && (
                    <div className="d-flex flex-column gap-3">
                        <div className="modal-grid-2">
                            {/* Attendance Breakdown */}
                            <div className="modal-info-box p-3">
                                <div className="d-flex justify-content-between align-items-center mb-2">
                                    <span className="small fw-semibold text-secondary">
                                        <i
                                            className="bi bi-calendar-check text-success me-1"
                                            aria-hidden="true"
                                        />
                                        Total Kehadiran
                                    </span>
                                    <span className="fs-4 fw-bold text-success div-tabular">
                                        {totalAtt}
                                    </span>
                                </div>
                                <div className="progress mb-2" style={{ height: "6px" }}>
                                    <div
                                        className="progress-bar bg-success"
                                        style={{ width: `${onTimeRate}%` }}
                                    />
                                </div>
                                <div className="d-flex justify-content-between small text-secondary div-tabular">
                                    <span>Tepat waktu: {onTimeAtt}</span>
                                    <span>Terlambat: {lateAtt}</span>
                                </div>
                            </div>

                            {/* Logbook Breakdown */}
                            <div className="modal-info-box p-3">
                                <div className="d-flex justify-content-between align-items-center mb-2">
                                    <span className="small fw-semibold text-secondary">
                                        <i
                                            className="bi bi-journal-check text-primary me-1"
                                            aria-hidden="true"
                                        />
                                        Total Logbook
                                    </span>
                                    <span className="fs-4 fw-bold text-primary div-tabular">
                                        {totalLb}
                                    </span>
                                </div>
                                <div className="progress mb-2" style={{ height: "6px" }}>
                                    <div
                                        className="progress-bar bg-primary"
                                        style={{ width: `${lbApprovedRate}%` }}
                                    />
                                </div>
                                <div className="d-flex justify-content-between small text-secondary div-tabular">
                                    <span>Disetujui: {approvedLb}</span>
                                    <span>Menunggu: {pendingLb}</span>
                                </div>
                            </div>
                        </div>

                        {(todayMeta || todayLogbookMeta) && (
                            <div className="modal-grid-2">
                                {todayMeta && (
                                    <div className="modal-info-box p-3 d-flex flex-column justify-content-between gap-2">
                                        <div className="d-flex justify-content-between align-items-center gap-2">
                                            <span className="small fw-semibold">
                                                Presensi Hari Ini
                                            </span>
                                            <span
                                                className={`div-status-pill ${todayMeta.cls}`}
                                            >
                                                <i
                                                    className={`bi ${todayMeta.icon}`}
                                                    aria-hidden="true"
                                                />
                                                {todayMeta.shortLabel}
                                            </span>
                                        </div>
                                        <div className="small text-secondary">
                                            {todayMeta.detail}
                                        </div>
                                    </div>
                                )}

                                {todayLogbookMeta && (
                                    <div className="modal-info-box p-3 d-flex flex-column justify-content-between gap-2">
                                        <div className="d-flex justify-content-between align-items-center gap-2">
                                            <span className="small fw-semibold">
                                                Logbook Hari Ini
                                            </span>
                                            <span
                                                className={`div-status-pill ${todayLogbookMeta.cls}`}
                                            >
                                                <i
                                                    className={`bi ${todayLogbookMeta.icon}`}
                                                    aria-hidden="true"
                                                />
                                                {todayLogbookMeta.label}
                                            </span>
                                        </div>
                                        <div className="small text-secondary text-break">
                                            {todayLogbookMeta.detail}
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                )}
            </div>
        </AppModal>
    );
};

export default MemberDetailModal;

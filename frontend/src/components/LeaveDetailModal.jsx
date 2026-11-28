import { getAvatarUrl, getImageUrl } from "../utils/Constant";
import AppModal from "./common/AppModal";

/**
 * LeaveDetailModal — Modal detail pengajuan izin seragam
 * digunakan oleh role user, supervisor, dan admin.
 */
const LeaveDetailModal = ({
    show,
    onClose,
    leave,
    onApprove = null,
    onReject = null,
}) => {
    if (!show || !leave) return null;

    const formatDate = (dateStr) => {
        if (!dateStr) return "-";
        const clean = String(dateStr).slice(0, 10);
        const parts = clean.split("-").map(Number);
        const d =
            parts.length === 3 && !parts.some(Number.isNaN)
                ? new Date(parts[0], parts[1] - 1, parts[2])
                : new Date(dateStr);
        if (Number.isNaN(d.getTime())) return clean;
        return d.toLocaleDateString("id-ID", {
            weekday: "long",
            year: "numeric",
            month: "long",
            day: "numeric",
        });
    };

    const formatDateTime = (dateStr) => {
        if (!dateStr) return "-";
        return new Date(dateStr).toLocaleDateString("id-ID", {
            weekday: "long",
            day: "2-digit",
            month: "long",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
        });
    };

    const calculateDuration = (startDate, endDate) => {
        if (!startDate || !endDate) return 0;
        const start = new Date(startDate);
        const end = new Date(endDate);
        const diffTime = Math.abs(end - start);
        return Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
    };

    const getTypeInfo = (type) => {
        const map = {
            sick: { badge: "bg-warning", label: "Sakit", icon: "hospital" },
            izin_sakit: { badge: "bg-warning", label: "Sakit", icon: "hospital" },
            permission: {
                badge: "bg-primary",
                label: "Izin Keperluan",
                icon: "clipboard-check",
            },
            izin: { badge: "bg-primary", label: "Izin", icon: "clipboard-check" },
            izin_keperluan: {
                badge: "bg-primary",
                label: "Izin Keperluan",
                icon: "clipboard-check",
            },
            leave: { badge: "bg-info", label: "Cuti", icon: "calendar-x" },
            cuti_tahunan: {
                badge: "bg-info",
                label: "Cuti Tahunan",
                icon: "calendar-x",
            },
            cuti_bersama: {
                badge: "bg-success",
                label: "Cuti Bersama",
                icon: "calendar-heart",
            },
            keperluan_keluarga: {
                badge: "bg-danger",
                label: "Keperluan Keluarga",
                icon: "house-heart",
            },
            lainnya: {
                badge: "bg-secondary",
                label: "Lainnya",
                icon: "three-dots",
            },
        };
        return (
            map[type] || {
                badge: "bg-secondary",
                label: type || "-",
                icon: "question-circle",
            }
        );
    };

    const getStatusInfo = (status) => {
        const map = {
            approved: {
                badge: "bg-success",
                label: "Disetujui",
                icon: "check-circle-fill",
            },
            pending: {
                badge: "bg-warning",
                label: "Menunggu Persetujuan",
                icon: "clock-history",
            },
            rejected: {
                badge: "bg-danger",
                label: "Ditolak",
                icon: "x-circle-fill",
            },
        };
        return (
            map[status] || {
                badge: "bg-secondary",
                label: status || "-",
                icon: "question-circle",
            }
        );
    };

    const getAttachmentMeta = (attachment) => {
        if (!attachment) return { icon: "file-earmark", isImage: false };
        const ext = attachment.split(".").pop().toLowerCase();
        const isImage = ["jpg", "jpeg", "png", "gif", "webp"].includes(ext);
        if (isImage) return { icon: "file-earmark-image", isImage: true };
        if (ext === "pdf") return { icon: "file-earmark-pdf", isImage: false };
        if (["doc", "docx"].includes(ext))
            return { icon: "file-earmark-word", isImage: false };
        return { icon: "file-earmark-text", isImage: false };
    };

    const typeInfo = getTypeInfo(leave.type);
    const statusInfo = getStatusInfo(leave.status);
    const duration = calculateDuration(leave.start_date, leave.end_date);
    const attachmentMeta = getAttachmentMeta(leave.attachment);
    const canReview = leave.status === "pending" && (onApprove || onReject);

    const subtitle = `${formatDate(leave.start_date)}${
        leave.end_date && leave.end_date !== leave.start_date
            ? ` – ${formatDate(leave.end_date)}`
            : ""
    }`;

    return (
        <AppModal
            show={show}
            onClose={onClose}
            title={`Detail Pengajuan ${typeInfo.label}`}
            subtitle={subtitle}
            icon={`bi-${typeInfo.icon}`}
            tone="hero"
            size="lg"
            footer={
                <>
                    <button
                        type="button"
                        className="btn btn-outline-secondary btn-compact-mobile"
                        onClick={onClose}
                    >
                        Tutup
                    </button>
                    {canReview && onReject && (
                        <button
                            type="button"
                            className="btn btn-outline-danger btn-compact-mobile"
                            onClick={() => {
                                onClose();
                                onReject(leave);
                            }}
                        >
                            <i className="bi bi-x-circle" aria-hidden="true" />
                            Tolak
                        </button>
                    )}
                    {canReview && onApprove && (
                        <button
                            type="button"
                            className="btn btn-success btn-compact-mobile"
                            onClick={() => onApprove(leave.id)}
                        >
                            <i className="bi bi-check-circle" aria-hidden="true" />
                            Setujui
                        </button>
                    )}
                </>
            }
        >
            {/* Status, Jenis & Durasi Pills */}
            <div className="d-flex flex-wrap gap-2 mb-3">
                <span className={`badge ${statusInfo.badge}`}>
                    <i
                        className={`bi bi-${statusInfo.icon} me-1`}
                        aria-hidden="true"
                    />
                    {statusInfo.label}
                </span>
                <span className={`badge ${typeInfo.badge}`}>
                    <i
                        className={`bi bi-${typeInfo.icon} me-1`}
                        aria-hidden="true"
                    />
                    {typeInfo.label}
                </span>
                <span className="badge bg-secondary">
                    <i className="bi bi-calendar3 me-1" aria-hidden="true" />
                    {duration} hari
                </span>
            </div>

            {/* Informasi Karyawan */}
            {leave.user && (
                <section className="mb-3">
                    <div className="modal-section-title">
                        <i
                            className="bi bi-person-badge text-primary"
                            aria-hidden="true"
                        />
                        Informasi Karyawan
                    </div>
                    <div className="modal-target-box d-flex align-items-center gap-3">
                        <img
                            src={getAvatarUrl(leave.user)}
                            alt={leave.user?.name || "User"}
                            width={54}
                            height={54}
                            className="rounded-circle flex-shrink-0 border"
                            style={{ objectFit: "cover" }}
                            onError={(e) => {
                                e.target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                                    leave.user?.name || "User",
                                )}&background=2C8AD6&color=fff&size=128`;
                            }}
                        />
                        <div className="flex-grow-1 min-w-0">
                            <div className="fw-bold text-truncate">
                                {leave.user?.name || "-"}
                            </div>
                            <div className="small text-secondary text-truncate">
                                <i
                                    className="bi bi-envelope me-1"
                                    aria-hidden="true"
                                />
                                {leave.user?.email || "-"}
                            </div>
                            {leave.user?.position && (
                                <div className="small text-secondary text-truncate">
                                    <i
                                        className="bi bi-briefcase me-1"
                                        aria-hidden="true"
                                    />
                                    {leave.user.position}
                                </div>
                            )}
                            <div className="d-flex flex-wrap gap-1 mt-1">
                                {leave.user?.division?.name && (
                                    <span className="badge bg-primary bg-opacity-10 text-primary">
                                        <i
                                            className="bi bi-diagram-3 me-1"
                                            aria-hidden="true"
                                        />
                                        {leave.user.division.name}
                                    </span>
                                )}
                                {leave.user?.periode && (
                                    <span className="badge bg-secondary bg-opacity-10 text-secondary">
                                        <i
                                            className="bi bi-calendar-range me-1"
                                            aria-hidden="true"
                                        />
                                        {leave.user.periode}
                                    </span>
                                )}
                                {leave.user?.sumber_magang && (
                                    <span className="badge bg-warning bg-opacity-10 text-warning">
                                        <i
                                            className="bi bi-building me-1"
                                            aria-hidden="true"
                                        />
                                        {leave.user.sumber_magang}
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>
                </section>
            )}

            {/* Periode Izin */}
            <section className="mb-3">
                <div className="modal-section-title">
                    <i
                        className="bi bi-calendar-range text-primary"
                        aria-hidden="true"
                    />
                    Periode Izin
                </div>
                <div className="modal-grid-2">
                    <div className="modal-target-box">
                        <div className="small text-secondary fw-semibold mb-1">
                            <i
                                className="bi bi-calendar-event text-primary me-1"
                                aria-hidden="true"
                            />
                            Tanggal Mulai
                        </div>
                        <div className="fw-bold small">
                            {formatDate(leave.start_date)}
                        </div>
                    </div>
                    <div className="modal-target-box">
                        <div className="small text-secondary fw-semibold mb-1">
                            <i
                                className="bi bi-calendar-x text-danger me-1"
                                aria-hidden="true"
                            />
                            Tanggal Selesai
                        </div>
                        <div className="fw-bold small">
                            {formatDate(leave.end_date)}
                        </div>
                    </div>
                </div>
            </section>

            {/* Alasan Pengajuan */}
            <section className="mb-3">
                <div className="modal-section-title">
                    <i
                        className="bi bi-chat-left-text text-primary"
                        aria-hidden="true"
                    />
                    Alasan Pengajuan
                </div>
                <div
                    className="modal-target-box small"
                    style={{ whiteSpace: "pre-wrap", lineHeight: 1.65 }}
                >
                    {leave.reason || (
                        <span className="text-muted fst-italic">
                            Tidak ada alasan yang diberikan
                        </span>
                    )}
                </div>
            </section>

            {/* Lampiran */}
            {leave.attachment && (
                <section className="mb-3">
                    <div className="modal-section-title">
                        <i
                            className="bi bi-paperclip text-primary"
                            aria-hidden="true"
                        />
                        Lampiran Dokumen
                    </div>
                    <div className="modal-target-box">
                        <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
                            <div className="d-flex align-items-center gap-2 min-w-0">
                                <span
                                    className="app-modal-icon app-modal-icon-primary"
                                    aria-hidden="true"
                                >
                                    <i className={`bi bi-${attachmentMeta.icon}`} />
                                </span>
                                <div className="min-w-0">
                                    <div className="fw-semibold small">
                                        Dokumen Pendukung
                                    </div>
                                    <div
                                        className="text-secondary text-break"
                                        style={{ fontSize: "0.75rem" }}
                                    >
                                        {leave.attachment.split("/").pop()}
                                    </div>
                                </div>
                            </div>
                            <a
                                href={getImageUrl(leave.attachment)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="btn btn-sm btn-primary btn-compact-mobile"
                            >
                                <i className="bi bi-download" aria-hidden="true" />
                                Buka / Unduh
                            </a>
                        </div>
                        {attachmentMeta.isImage && (
                            <div className="mt-2 pt-2 border-top">
                                <img
                                    src={getImageUrl(leave.attachment)}
                                    alt="Pratinjau lampiran izin"
                                    className="img-fluid rounded border"
                                    style={{
                                        maxHeight: "220px",
                                        width: "100%",
                                        objectFit: "contain",
                                        backgroundColor: "var(--bg-surface)",
                                        cursor: "pointer",
                                    }}
                                    onClick={() =>
                                        window.open(
                                            getImageUrl(leave.attachment),
                                            "_blank",
                                            "noopener,noreferrer",
                                        )
                                    }
                                />
                            </div>
                        )}
                    </div>
                </section>
            )}

            {/* Info Penolakan */}
            {leave.status === "rejected" &&
                (leave.rejection_reason || leave.review_notes) && (
                    <section className="mb-3">
                        <div className="modal-section-title">
                            <i
                                className="bi bi-x-circle-fill text-danger"
                                aria-hidden="true"
                            />
                            Alasan Penolakan
                        </div>
                        <div className="modal-target-box target-danger">
                            {leave.reviewer && (
                                <div className="fw-bold small mb-1">
                                    Ditolak oleh: {leave.reviewer?.name || "Reviewer"}
                                    {leave.reviewer?.role === "admin"
                                        ? " (Admin)"
                                        : leave.reviewer?.role === "supervisor"
                                          ? " (Supervisor)"
                                          : ""}
                                </div>
                            )}
                            <div
                                className="small"
                                style={{ whiteSpace: "pre-wrap", lineHeight: 1.55 }}
                            >
                                {leave.rejection_reason ||
                                    leave.review_notes ||
                                    "Tidak ada alasan penolakan"}
                            </div>
                        </div>
                    </section>
                )}

            {/* Info Persetujuan */}
            {leave.status === "approved" && leave.reviewer && (
                <section className="mb-3">
                    <div className="modal-section-title">
                        <i
                            className="bi bi-check-circle-fill text-success"
                            aria-hidden="true"
                        />
                        Informasi Persetujuan
                    </div>
                    <div
                        className="p-3 rounded-3 d-flex align-items-center gap-3"
                        style={{
                            backgroundColor: "var(--success-soft)",
                            border: "1px solid var(--success-soft-border)",
                        }}
                    >
                        <img
                            src={getAvatarUrl(leave.reviewer)}
                            alt={leave.reviewer.name}
                            width={40}
                            height={40}
                            className="rounded-circle flex-shrink-0 border"
                            style={{ objectFit: "cover" }}
                            onError={(e) => {
                                e.target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                                    leave.reviewer.name || "Reviewer",
                                )}&background=1E8E3E&color=fff&size=128`;
                            }}
                        />
                        <div className="min-w-0">
                            <div className="fw-bold small">
                                Disetujui oleh: {leave.reviewer.name}
                                {leave.reviewer?.role === "admin"
                                    ? " (Admin)"
                                    : leave.reviewer?.role === "supervisor"
                                      ? " (Supervisor)"
                                      : ""}
                            </div>
                            {(leave.approved_at || leave.reviewed_at) && (
                                <div
                                    className="text-secondary"
                                    style={{ fontSize: "0.78rem" }}
                                >
                                    <i
                                        className="bi bi-clock-history me-1"
                                        aria-hidden="true"
                                    />
                                    {formatDateTime(
                                        leave.approved_at || leave.reviewed_at,
                                    )}
                                </div>
                            )}
                            {leave.review_notes && (
                                <div className="small mt-1">
                                    {leave.review_notes}
                                </div>
                            )}
                        </div>
                    </div>
                </section>
            )}

            {/* Submitted Timestamp */}
            {leave.created_at && (
                <div className="text-end text-muted" style={{ fontSize: "0.78rem" }}>
                    <i className="bi bi-clock me-1" aria-hidden="true" />
                    Diajukan: {formatDateTime(leave.created_at)}
                </div>
            )}
        </AppModal>
    );
};

export default LeaveDetailModal;

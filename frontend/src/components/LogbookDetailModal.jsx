import { useEffect, useState } from "react";
import { getAvatarUrl } from "../utils/Constant";
import AppModal from "./common/AppModal";

/**
 * LogbookDetailModal — Modal detail & audit logbook seragam
 * digunakan oleh role user, supervisor, dan admin.
 */
const LogbookDetailModal = ({
    show,
    onClose,
    logbook,
    showUserInfo = false,
    onEdit,
    onApprove,
    onReject,
    submitting = false,
}) => {
    const [approvalNote, setApprovalNote] = useState("");

    useEffect(() => {
        if (show) {
            setApprovalNote("");
        }
    }, [show, logbook?.id]);

    if (!show || !logbook) return null;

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
        return new Date(dateStr).toLocaleString("id-ID", {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
        });
    };

    const getStatusInfo = (status) => {
        const map = {
            approved: {
                softBg: "var(--success-soft)",
                softBorder: "var(--success-soft-border)",
                softText: "var(--success-soft-text)",
                label: "Disetujui",
                icon: "check-circle-fill",
            },
            pending: {
                softBg: "var(--warning-soft)",
                softBorder: "var(--warning-soft-border)",
                softText: "var(--warning-soft-text)",
                label: "Menunggu Review",
                icon: "clock-fill",
            },
            rejected: {
                softBg: "var(--danger-soft)",
                softBorder: "var(--danger-soft-border)",
                softText: "var(--danger-soft-text)",
                label: "Ditolak — Perlu Perbaikan",
                icon: "x-circle-fill",
            },
            not_filled: {
                softBg: "var(--neutral-soft)",
                softBorder: "var(--neutral-soft-border)",
                softText: "var(--neutral-soft-text)",
                label: "Tidak Mengisi",
                icon: "dash-circle-fill",
            },
        };
        return (
            map[status] || {
                softBg: "var(--neutral-soft)",
                softBorder: "var(--neutral-soft-border)",
                softText: "var(--neutral-soft-text)",
                label: status || "-",
                icon: "question-circle",
            }
        );
    };

    const statusInfo = getStatusInfo(logbook.status);
    const isPending = logbook.status === "pending";
    const isRejected = logbook.status === "rejected";
    const isApproved = logbook.status === "approved";
    const isNotFilled =
        logbook.status === "not_filled" || Boolean(logbook.is_system_generated);
    const canUserEdit = (isPending || isRejected) && Boolean(onEdit);
    const canAuditApprove = !isNotFilled && !isApproved && Boolean(onApprove);
    const canAuditReject = !isNotFilled && Boolean(onReject);

    const reviewerRoleLabel =
        logbook.reviewer?.role === "admin"
            ? "Admin"
            : logbook.reviewer?.role === "supervisor"
              ? "Supervisor"
              : null;

    return (
        <AppModal
            show={show}
            onClose={onClose}
            title="Detail Logbook"
            subtitle={formatDate(logbook.date)}
            icon="bi-journal-bookmark-fill"
            tone="hero"
            size="lg"
            footer={
                <>
                    <button
                        type="button"
                        className="btn btn-outline-secondary btn-compact-mobile"
                        onClick={onClose}
                        disabled={submitting}
                    >
                        Tutup
                    </button>
                    {canUserEdit && (
                        <button
                            type="button"
                            className="btn btn-primary btn-compact-mobile"
                            onClick={() => {
                                onClose();
                                onEdit(logbook);
                            }}
                        >
                            <i
                                className={`bi ${
                                    isRejected
                                        ? "bi-arrow-repeat"
                                        : "bi-pencil-square"
                                }`}
                                aria-hidden="true"
                            />
                            {isRejected
                                ? "Perbaiki & Ajukan Ulang"
                                : "Edit Logbook"}
                        </button>
                    )}
                    {canAuditReject && (
                        <button
                            type="button"
                            className="btn btn-outline-danger btn-compact-mobile"
                            disabled={submitting}
                            onClick={() => {
                                onClose();
                                onReject(logbook);
                            }}
                        >
                            <i
                                className="bi bi-x-circle-fill"
                                aria-hidden="true"
                            />
                            {isRejected
                                ? "Ubah Alasan Tolak"
                                : isApproved
                                  ? "Minta Revisi"
                                  : "Tolak"}
                        </button>
                    )}
                    {canAuditApprove && (
                        <button
                            type="button"
                            className="btn btn-success btn-compact-mobile"
                            disabled={submitting}
                            onClick={() =>
                                onApprove(logbook.id, approvalNote.trim())
                            }
                        >
                            {submitting ? (
                                <>
                                    <span
                                        className="spinner-border spinner-border-sm"
                                        aria-hidden="true"
                                    />
                                    Menyimpan...
                                </>
                            ) : (
                                <>
                                    <i
                                        className="bi bi-check-circle-fill"
                                        aria-hidden="true"
                                    />
                                    {isRejected ? "Setujui Sekarang" : "Setujui"}
                                </>
                            )}
                        </button>
                    )}
                </>
            }
        >
            {/* Info Karyawan (Supervisor / Admin only) */}
            {showUserInfo && logbook.user && (
                <div className="modal-target-box d-flex align-items-center gap-3 mb-3">
                    <img
                        src={getAvatarUrl(logbook.user)}
                        alt={logbook.user?.name || "User"}
                        width={54}
                        height={54}
                        className="rounded-circle flex-shrink-0 border"
                        style={{ objectFit: "cover" }}
                        onError={(e) => {
                            e.target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                                logbook.user?.name || "User",
                            )}&background=2C8AD6&color=fff&size=128`;
                        }}
                    />
                    <div className="flex-grow-1 min-w-0">
                        <div className="fw-bold text-truncate">
                            {logbook.user?.name || "-"}
                        </div>
                        <div className="small text-secondary text-truncate mb-1">
                            {logbook.user?.email || "-"}
                            {logbook.user?.nip ? ` • ${logbook.user.nip}` : ""}
                        </div>
                        <div className="d-flex flex-wrap gap-1">
                            {logbook.user?.division?.name && (
                                <span className="badge bg-primary bg-opacity-10 text-primary">
                                    <i
                                        className="bi bi-diagram-3 me-1"
                                        aria-hidden="true"
                                    />
                                    {logbook.user.division.name}
                                </span>
                            )}
                            {logbook.user?.periode && (
                                <span className="badge bg-secondary bg-opacity-10 text-secondary">
                                    <i
                                        className="bi bi-calendar-range me-1"
                                        aria-hidden="true"
                                    />
                                    {logbook.user.periode}
                                </span>
                            )}
                            {logbook.user?.sumber_magang && (
                                <span className="badge bg-warning bg-opacity-10 text-warning">
                                    <i
                                        className="bi bi-building me-1"
                                        aria-hidden="true"
                                    />
                                    {logbook.user.sumber_magang}
                                </span>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Status & Tanggal Summary */}
            <div className="modal-grid-2 mb-3">
                <div
                    className="p-3 rounded-3"
                    style={{
                        backgroundColor: statusInfo.softBg,
                        border: `1px solid ${statusInfo.softBorder}`,
                    }}
                >
                    <div className="small fw-semibold text-secondary mb-1">
                        Status Logbook
                    </div>
                    <div
                        className="d-flex align-items-center gap-2 fw-bold"
                        style={{ color: statusInfo.softText }}
                    >
                        <i
                            className={`bi bi-${statusInfo.icon}`}
                            aria-hidden="true"
                        />
                        {statusInfo.label}
                    </div>
                </div>

                <div
                    className="p-3 rounded-3"
                    style={{
                        backgroundColor: "var(--primary-soft)",
                        border: "1px solid var(--primary-soft-border)",
                    }}
                >
                    <div className="small fw-semibold text-secondary mb-1">
                        Tanggal Aktivitas
                    </div>
                    <div
                        className="d-flex align-items-center gap-2 fw-bold small"
                        style={{ color: "var(--primary-soft-text)" }}
                    >
                        <i
                            className="bi bi-calendar-event-fill"
                            aria-hidden="true"
                        />
                        {formatDate(logbook.date)}
                    </div>
                </div>
            </div>

            {/* Alasan Penolakan — diletakkan paling atas jika ditolak agar user langsung melihat */}
            {isRejected && (
                <div className="mb-3">
                    <div className="modal-section-title">
                        <i
                            className="bi bi-exclamation-octagon-fill text-danger"
                            aria-hidden="true"
                        />
                        Alasan Penolakan &amp; Catatan Revisi
                    </div>
                    <div
                        className="rounded-3 overflow-hidden"
                        style={{
                            border: "1px solid var(--danger-soft-border)",
                        }}
                    >
                        <div
                            className="p-3 small"
                            style={{
                                backgroundColor: "var(--danger-soft)",
                                color: "var(--danger-soft-text)",
                                whiteSpace: "pre-wrap",
                                lineHeight: 1.6,
                            }}
                        >
                            <div className="fw-semibold">
                                {logbook.review_notes ||
                                    "Tidak ada catatan alasan penolakan."}
                            </div>
                            {onEdit && (
                                <div
                                    className="mt-2 pt-2 border-top"
                                    style={{
                                        borderColor:
                                            "var(--danger-soft-border)",
                                        fontSize: "0.78rem",
                                    }}
                                >
                                    Klik{" "}
                                    <strong>Perbaiki &amp; Ajukan Ulang</strong>{" "}
                                    di bawah untuk memperbaiki logbook ini agar
                                    dapat ditinjau kembali.
                                </div>
                            )}
                        </div>
                        {(logbook.reviewed_at || logbook.reviewer?.name) && (
                            <div className="px-3 py-2 d-flex flex-wrap gap-3 border-top small">
                                {logbook.reviewer?.name && (
                                    <span>
                                        <i
                                            className="bi bi-person-check text-secondary me-1"
                                            aria-hidden="true"
                                        />
                                        <span className="text-secondary">
                                            Ditolak oleh:{" "}
                                        </span>
                                        <strong>
                                            {logbook.reviewer.name}
                                            {reviewerRoleLabel
                                                ? ` (${reviewerRoleLabel})`
                                                : ""}
                                        </strong>
                                    </span>
                                )}
                                {logbook.reviewed_at && (
                                    <span>
                                        <i
                                            className="bi bi-calendar-check text-secondary me-1"
                                            aria-hidden="true"
                                        />
                                        <span className="text-secondary">
                                            Pada:{" "}
                                        </span>
                                        <strong>
                                            {formatDateTime(logbook.reviewed_at)}
                                        </strong>
                                    </span>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Aktivitas */}
            <div className="mb-3">
                <div className="modal-section-title">
                    <i
                        className="bi bi-briefcase-fill text-primary"
                        aria-hidden="true"
                    />
                    Aktivitas
                </div>
                <div className="modal-target-box fw-semibold">
                    {logbook.activity || (
                        <span className="text-muted fst-italic fw-normal">
                            Tidak ada aktivitas
                        </span>
                    )}
                </div>
            </div>

            {/* Deskripsi Detail */}
            <div className="mb-3">
                <div className="modal-section-title">
                    <i
                        className="bi bi-text-paragraph text-primary"
                        aria-hidden="true"
                    />
                    Deskripsi Detail
                </div>
                <div
                    className="modal-target-box small"
                    style={{
                        whiteSpace: "pre-wrap",
                        lineHeight: 1.7,
                        minHeight: "76px",
                    }}
                >
                    {logbook.description || (
                        <span className="text-muted fst-italic">
                            Tidak ada deskripsi
                        </span>
                    )}
                </div>
            </div>

            {/* Lokasi jika tersedia */}
            {logbook.location && (
                <div className="mb-3">
                    <div className="modal-section-title">
                        <i
                            className="bi bi-geo-alt-fill text-primary"
                            aria-hidden="true"
                        />
                        Lokasi Kerja
                    </div>
                    <div className="modal-target-box small">
                        {logbook.location}
                    </div>
                </div>
            )}

            {/* Hasil Review Persetujuan */}
            {isApproved && (
                <div className="mb-3">
                    <div className="modal-section-title">
                        <i
                            className="bi bi-check-circle-fill text-success"
                            aria-hidden="true"
                        />
                        Hasil Audit &amp; Persetujuan
                    </div>
                    <div
                        className="rounded-3 overflow-hidden"
                        style={{
                            border: "1px solid var(--success-soft-border)",
                        }}
                    >
                        <div
                            className="p-3 small"
                            style={{
                                backgroundColor: "var(--success-soft)",
                                color: "var(--success-soft-text)",
                                whiteSpace: "pre-wrap",
                                lineHeight: 1.6,
                            }}
                        >
                            {logbook.review_notes || (
                                <span className="fst-italic opacity-75">
                                    Disetujui tanpa catatan tambahan.
                                </span>
                            )}
                        </div>
                        {(logbook.reviewed_at || logbook.reviewer?.name) && (
                            <div className="px-3 py-2 d-flex flex-wrap gap-3 border-top small">
                                {logbook.reviewer?.name && (
                                    <span>
                                        <i
                                            className="bi bi-person-check text-secondary me-1"
                                            aria-hidden="true"
                                        />
                                        <span className="text-secondary">
                                            Disetujui oleh:{" "}
                                        </span>
                                        <strong>
                                            {logbook.reviewer.name}
                                            {reviewerRoleLabel
                                                ? ` (${reviewerRoleLabel})`
                                                : ""}
                                        </strong>
                                    </span>
                                )}
                                {logbook.reviewed_at && (
                                    <span>
                                        <i
                                            className="bi bi-calendar-check text-secondary me-1"
                                            aria-hidden="true"
                                        />
                                        <span className="text-secondary">
                                            Pada:{" "}
                                        </span>
                                        <strong>
                                            {formatDateTime(logbook.reviewed_at)}
                                        </strong>
                                    </span>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Pending Notice */}
            {isPending && !canAuditApprove && (
                <div
                    className="p-3 rounded-3 d-flex align-items-center gap-3 mb-3"
                    style={{
                        backgroundColor: "var(--warning-soft)",
                        border: "1px solid var(--warning-soft-border)",
                    }}
                >
                    <i
                        className="bi bi-hourglass-split fs-5 flex-shrink-0"
                        style={{ color: "var(--warning-soft-text)" }}
                        aria-hidden="true"
                    />
                    <div>
                        <div
                            className="fw-bold small"
                            style={{ color: "var(--warning-soft-text)" }}
                        >
                            Menunggu Review Supervisor
                        </div>
                        <div
                            className="text-secondary"
                            style={{ fontSize: "0.78rem" }}
                        >
                            Logbook ini sedang menunggu peninjauan. Anda masih
                            dapat mengeditnya sebelum disetujui.
                        </div>
                    </div>
                </div>
            )}

            {/* Panel Catatan Audit (Supervisor / Admin saat akan menyetujui) */}
            {canAuditApprove && (
                <div className="mb-3">
                    <label
                        htmlFor="logbook-approval-note"
                        className="modal-section-title"
                    >
                        <i
                            className="bi bi-chat-left-text-fill text-success"
                            aria-hidden="true"
                        />
                        Catatan Audit untuk Persetujuan (Opsional)
                    </label>
                    <textarea
                        id="logbook-approval-note"
                        className="form-control form-control-sm"
                        rows={2}
                        maxLength={500}
                        placeholder="Tambahkan catatan apresiasi atau arahan singkat (opsional) sebelum klik Setujui..."
                        value={approvalNote}
                        onChange={(e) => setApprovalNote(e.target.value)}
                        disabled={submitting}
                    />
                </div>
            )}

            {/* Timeline */}
            <div>
                <div className="modal-section-title">
                    <i
                        className="bi bi-clock-history text-primary"
                        aria-hidden="true"
                    />
                    Timeline
                </div>
                <div className="modal-target-box d-flex flex-wrap gap-3">
                    <TimelineItem label="Dibuat" value={logbook.created_at} />
                    {logbook.updated_at &&
                        logbook.updated_at !== logbook.created_at && (
                            <TimelineItem
                                label="Diperbarui"
                                value={logbook.updated_at}
                            />
                        )}
                    {logbook.reviewed_at && (
                        <TimelineItem
                            label="Direview"
                            value={logbook.reviewed_at}
                        />
                    )}
                </div>
            </div>
        </AppModal>
    );
};

const TimelineItem = ({ label, value }) => {
    if (!value) return null;
    const d = new Date(value);
    return (
        <div>
            <div
                className="text-secondary fw-semibold text-uppercase"
                style={{ fontSize: "0.7rem", letterSpacing: "0.04em" }}
            >
                {label}
            </div>
            <div className="fw-semibold" style={{ fontSize: "0.82rem" }}>
                {d.toLocaleString("id-ID")}
            </div>
        </div>
    );
};

export default LogbookDetailModal;

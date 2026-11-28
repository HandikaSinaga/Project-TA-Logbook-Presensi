import { useState, useMemo, useEffect } from "react";
import { getAvatarUrl, getImageUrl } from "../utils/Constant";
import { getJakartaDate } from "../utils/dateUtils";
import AppModal from "./common/AppModal";
import PhotoLightbox from "./common/PhotoLightbox";
import "../assets/styles/AttendanceDetailModal.css";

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

const calculateDuration = (checkIn, checkOut) => {
    if (!checkIn || !checkOut) return null;
    const [inH, inM] = String(checkIn).split(":").map(Number);
    const [outH, outM] = String(checkOut).split(":").map(Number);
    if ([inH, inM, outH, outM].some(Number.isNaN)) return null;
    let diff = outH * 60 + outM - (inH * 60 + inM);
    if (diff < 0) diff += 24 * 60;
    const h = Math.floor(diff / 60);
    const m = diff % 60;
    return h === 0 ? `${m} menit` : m > 0 ? `${h} jam ${m} mnt` : `${h} jam`;
};

const getStatusInfo = (status) => {
    const map = {
        present: {
            softBg: "var(--success-soft)",
            softBorder: "var(--success-soft-border)",
            softText: "var(--success-soft-text)",
            label: "Hadir Tepat Waktu",
            icon: "check-circle-fill",
        },
        late: {
            softBg: "var(--warning-soft)",
            softBorder: "var(--warning-soft-border)",
            softText: "var(--warning-soft-text)",
            label: "Terlambat",
            icon: "clock-fill",
        },
        absent: {
            softBg: "var(--danger-soft)",
            softBorder: "var(--danger-soft-border)",
            softText: "var(--danger-soft-text)",
            label: "Tidak Hadir (Alpha)",
            icon: "x-circle-fill",
        },
        holiday: {
            softBg: "var(--primary-soft)",
            softBorder: "var(--primary-soft-border)",
            softText: "var(--primary-soft-text)",
            label: "Hari Libur",
            icon: "calendar-event-fill",
        },
        excused: {
            softBg: "var(--primary-soft)",
            softBorder: "var(--primary-soft-border)",
            softText: "var(--primary-soft-text)",
            label: "Izin",
            icon: "info-circle-fill",
        },
        early: {
            softBg: "var(--warning-soft)",
            softBorder: "var(--warning-soft-border)",
            softText: "var(--warning-soft-text)",
            label: "Pulang Cepat",
            icon: "box-arrow-left",
        },
        leave: {
            softBg: "var(--primary-soft)",
            softBorder: "var(--primary-soft-border)",
            softText: "var(--primary-soft-text)",
            label: "Izin / Cuti",
            icon: "file-earmark-text-fill",
        },
        sick: {
            softBg: "var(--neutral-soft)",
            softBorder: "var(--neutral-soft-border)",
            softText: "var(--neutral-soft-text)",
            label: "Sakit",
            icon: "hospital",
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

/**
 * Classify checkout accurately so Force Checkout (lupa checkout), Auto Checkout,
 * Missed Checkout (past date with null checkout), and Pending Checkout (today)
 * are NEVER mislabeled as "Presensi Area Kantor (ONSITE)".
 */
const classifyCheckout = (attendance) => {
    const hasCheckIn = Boolean(attendance?.check_in_time);
    const hasCheckOut = Boolean(attendance?.check_out_time);
    const dateStr = String(attendance?.date || "").slice(0, 10);
    const todayStr = getJakartaDate();
    const isPastDate = Boolean(dateStr && dateStr < todayStr);

    if (!hasCheckIn) return "not_checked_in";

    const addr = (attendance?.check_out_address || "").toLowerCase();
    const notes = (attendance?.notes || "").toLowerCase();

    const isForceSystem =
        addr.includes("force checkout") ||
        notes.includes("lupa checkout") ||
        notes.includes("force checkout");
    const isAutoSystem =
        !isForceSystem &&
        (addr.includes("auto checkout") ||
            notes.includes("checkout otomatis oleh sistem"));

    if (!hasCheckOut) {
        return isPastDate ? "missed" : "pending_today";
    }
    if (isForceSystem) return "force_system";
    if (isAutoSystem) return "auto_system";
    if (attendance?.checkout_offsite_reason || attendance?.check_out_photo) {
        return "offsite";
    }
    return "onsite";
};

/**
 * AttendanceDetailModal — Enterprise HRIS attendance audit modal
 * shared by User, Supervisor, and Admin with accurate checkout states & full photo zoom lightbox.
 */
const AttendanceDetailModal = ({
    show,
    onClose,
    attendance,
    showUserInfo = false,
}) => {
    const [lightboxIndex, setLightboxIndex] = useState(null);

    useEffect(() => {
        if (!show) setLightboxIndex(null);
    }, [show, attendance?.id]);

    const evidencePhotos = useMemo(() => {
        if (!attendance) return [];
        const list = [];
        const empPrefix = attendance.user?.name
            ? `${attendance.user.name} • `
            : "";
        const dateLabel = formatDate(attendance.date);

        if (attendance.check_in_photo) {
            const coords =
                attendance.check_in_latitude && attendance.check_in_longitude
                    ? `${Number(attendance.check_in_latitude).toFixed(5)}, ${Number(
                          attendance.check_in_longitude,
                      ).toFixed(5)}`
                    : "";
            list.push({
                key: "checkin",
                shortLabel: "Foto Check-in",
                src: getImageUrl(attendance.check_in_photo),
                title: "Foto Bukti Check-in",
                badge:
                    attendance.work_type === "onsite"
                        ? "Check-in ONSITE"
                        : "Check-in OFFSITE",
                badgeTone:
                    attendance.work_type === "onsite" ? "primary" : "warning",
                subtitle: `${empPrefix}${dateLabel} • Masuk ${
                    attendance.check_in_time || "-"
                }`,
                location: attendance.check_in_address || coords || "",
                reason: attendance.offsite_reason || "",
            });
        }

        if (attendance.check_out_photo) {
            const coords =
                attendance.check_out_latitude && attendance.check_out_longitude
                    ? `${Number(attendance.check_out_latitude).toFixed(5)}, ${Number(
                          attendance.check_out_longitude,
                      ).toFixed(5)}`
                    : "";
            list.push({
                key: "checkout",
                shortLabel: "Foto Check-out",
                src: getImageUrl(attendance.check_out_photo),
                title: "Foto Bukti Check-out",
                badge: "Check-out OFFSITE",
                badgeTone: "warning",
                subtitle: `${empPrefix}${dateLabel} • Pulang ${
                    attendance.check_out_time || "-"
                }`,
                location: attendance.check_out_address || coords || "",
                reason: attendance.checkout_offsite_reason || "",
            });
        }
        return list;
    }, [attendance]);

    if (!show || !attendance) return null;

    const statusInfo = getStatusInfo(attendance.status);
    const hasCheckIn = Boolean(attendance.check_in_time);
    const isCheckInOnsite = hasCheckIn && attendance.work_type === "onsite";
    const checkoutState = classifyCheckout(attendance);

    const isValidDuration =
        checkoutState === "onsite" ||
        checkoutState === "offsite" ||
        checkoutState === "auto_system";
    const computedDuration = isValidDuration
        ? calculateDuration(attendance.check_in_time, attendance.check_out_time)
        : null;

    const getDurationDisplay = () => {
        if (!hasCheckIn) {
            return { value: "—", sub: "Tidak tercatat presensi", color: "var(--text-muted)" };
        }
        if (checkoutState === "force_system" || checkoutState === "missed") {
            return {
                value: "Tidak Valid",
                sub: "Karyawan tidak melakukan check-out",
                color: "var(--danger-soft-text)",
            };
        }
        if (checkoutState === "pending_today") {
            return {
                value: "Berlangsung",
                sub: "Menunggu check-out hari ini",
                color: "var(--primary-soft-text)",
            };
        }
        if (checkoutState === "auto_system") {
            return {
                value: computedDuration || "—",
                sub: "Check-out otomatis sesuai jadwal",
                color: "var(--text-primary)",
            };
        }
        return {
            value: computedDuration || "—",
            sub: "Total jam kerja tercatat",
            color: "var(--success-soft-text)",
        };
    };

    const getWorkPatternDisplay = () => {
        if (!hasCheckIn) {
            return {
                label: "Tidak tercatat",
                sub: "Belum ada aktivitas presensi",
                icon: "dash-circle",
                color: "var(--text-muted)",
            };
        }
        const inLabel = isCheckInOnsite ? "ONSITE" : "OFFSITE";
        if (checkoutState === "onsite") {
            return {
                label: isCheckInOnsite ? "ONSITE" : "OFFSITE → ONSITE",
                sub: isCheckInOnsite
                    ? "Masuk & pulang di area kantor"
                    : "Masuk luar kantor, pulang di kantor",
                icon: isCheckInOnsite ? "building-fill" : "arrow-left-right",
                color: isCheckInOnsite
                    ? "var(--primary-soft-text)"
                    : "var(--warning-soft-text)",
            };
        }
        if (checkoutState === "offsite") {
            return {
                label: isCheckInOnsite ? "ONSITE → OFFSITE" : "OFFSITE",
                sub: isCheckInOnsite
                    ? "Masuk di kantor, pulang luar kantor"
                    : "Masuk & pulang di luar area kantor",
                icon: isCheckInOnsite ? "arrow-left-right" : "geo-alt-fill",
                color: "var(--warning-soft-text)",
            };
        }
        if (checkoutState === "force_system" || checkoutState === "missed") {
            return {
                label: `${inLabel} • Tanpa Pulang`,
                sub: "Check-out tidak dilakukan oleh karyawan",
                icon: "exclamation-triangle-fill",
                color: "var(--danger-soft-text)",
            };
        }
        if (checkoutState === "auto_system") {
            return {
                label: `${inLabel} • Auto Sistem`,
                sub: "Check-out ditutup otomatis oleh sistem",
                icon: "robot",
                color: "var(--primary-soft-text)",
            };
        }
        return {
            label: `${inLabel} • Aktif`,
            sub: "Sedang bekerja, belum check-out",
            icon: isCheckInOnsite ? "building-fill" : "geo-alt-fill",
            color: isCheckInOnsite
                ? "var(--primary-soft-text)"
                : "var(--warning-soft-text)",
        };
    };

    const durationDisplay = getDurationDisplay();
    const patternDisplay = getWorkPatternDisplay();

    const openPhotoByKey = (key) => {
        const idx = evidencePhotos.findIndex((p) => p.key === key);
        if (idx >= 0) setLightboxIndex(idx);
    };

    const checkoutCardTone =
        checkoutState === "onsite"
            ? "is-checkout-ok"
            : checkoutState === "offsite"
              ? "is-checkout-offsite"
              : checkoutState === "force_system" || checkoutState === "missed"
                ? "is-checkout-missed"
                : "is-checkout-pending";

    const checkoutBadge = {
        onsite: { cls: "bg-primary", label: "ONSITE" },
        offsite: { cls: "bg-warning", label: "OFFSITE" },
        auto_system: { cls: "bg-secondary", label: "AUTO SISTEM" },
        force_system: { cls: "bg-danger", label: "TIDAK CHECK-OUT" },
        missed: { cls: "bg-danger", label: "TIDAK CHECK-OUT" },
        pending_today: { cls: "bg-secondary", label: "MENUNGGU" },
    }[checkoutState];

    return (
        <>
            <AppModal
                show={show}
                onClose={onClose}
                preventClose={lightboxIndex !== null}
                title="Detail Presensi"
                subtitle={formatDate(attendance.date)}
                icon="bi-calendar-check-fill"
                tone="hero"
                size="lg"
                footer={
                    <div className="d-flex align-items-center justify-content-between w-100 gap-2 flex-wrap">
                        {evidencePhotos.length > 0 ? (
                            <button
                                type="button"
                                className="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-1"
                                onClick={() => setLightboxIndex(0)}
                            >
                                <i
                                    className="bi bi-zoom-in"
                                    aria-hidden="true"
                                />
                                <span>
                                    Lihat Foto Bukti ({evidencePhotos.length})
                                </span>
                            </button>
                        ) : (
                            <span />
                        )}
                        <button
                            type="button"
                            className="btn btn-outline-secondary btn-compact-mobile"
                            onClick={onClose}
                        >
                            Tutup
                        </button>
                    </div>
                }
            >
                {/* Employee Header (Supervisor & Admin) */}
                {showUserInfo && attendance.user && (
                    <div className="att-detail-employee">
                        <img
                            src={getAvatarUrl(attendance.user)}
                            alt={attendance.user?.name || "Pegawai"}
                            className="att-detail-avatar"
                            onError={(e) => {
                                e.target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                                    attendance.user?.name || "User",
                                )}&background=2C8AD6&color=fff&size=128`;
                            }}
                        />
                        <div className="flex-grow-1 min-w-0">
                            <div className="fw-bold text-break">
                                {attendance.user?.name || "-"}
                            </div>
                            <div className="text-secondary small text-break mb-1">
                                {attendance.user?.email || "-"}
                                {attendance.user?.nip
                                    ? ` • NIP ${attendance.user.nip}`
                                    : ""}
                            </div>
                            <div className="d-flex flex-wrap gap-1">
                                {attendance.user?.division?.name && (
                                    <span className="badge bg-primary bg-opacity-10 text-primary">
                                        <i
                                            className="bi bi-diagram-3 me-1"
                                            aria-hidden="true"
                                        />
                                        {attendance.user.division.name}
                                    </span>
                                )}
                                {attendance.user?.periode && (
                                    <span className="badge bg-secondary bg-opacity-10 text-secondary">
                                        <i
                                            className="bi bi-calendar-range me-1"
                                            aria-hidden="true"
                                        />
                                        {attendance.user.periode}
                                    </span>
                                )}
                                {attendance.user?.sumber_magang && (
                                    <span className="badge bg-warning bg-opacity-10 text-warning">
                                        <i
                                            className="bi bi-building me-1"
                                            aria-hidden="true"
                                        />
                                        {attendance.user.sumber_magang}
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>
                )}

                {/* 3-Tile Executive Summary Strip */}
                <div className="att-kpi-strip">
                    <div
                        className="att-kpi-tile"
                        style={{
                            backgroundColor: statusInfo.softBg,
                            borderColor: statusInfo.softBorder,
                        }}
                    >
                        <span className="att-kpi-label">Status Kehadiran</span>
                        <div
                            className="att-kpi-value"
                            style={{ color: statusInfo.softText }}
                        >
                            <i
                                className={`bi bi-${statusInfo.icon}`}
                                aria-hidden="true"
                            />
                            <span>{statusInfo.label}</span>
                        </div>
                        <span className="att-kpi-sub">
                            {formatDate(attendance.date)}
                        </span>
                    </div>

                    <div className="att-kpi-tile">
                        <span className="att-kpi-label">Durasi Kerja</span>
                        <div
                            className="att-kpi-value tabular-nums"
                            style={{ color: durationDisplay.color }}
                        >
                            <i
                                className="bi bi-hourglass-split"
                                aria-hidden="true"
                            />
                            <span>{durationDisplay.value}</span>
                        </div>
                        <span className="att-kpi-sub">{durationDisplay.sub}</span>
                    </div>

                    <div className="att-kpi-tile">
                        <span className="att-kpi-label">Pola Presensi</span>
                        <div
                            className="att-kpi-value"
                            style={{ color: patternDisplay.color }}
                        >
                            <i
                                className={`bi bi-${patternDisplay.icon}`}
                                aria-hidden="true"
                            />
                            <span>{patternDisplay.label}</span>
                        </div>
                        <span className="att-kpi-sub">{patternDisplay.sub}</span>
                    </div>
                </div>

                {/* Main Content: No Check-in State vs Side-by-Side Check-in & Check-out Cards */}
                {!hasCheckIn ? (
                    <div className="att-empty-day-card">
                        <i
                            className={`bi bi-${statusInfo.icon} fs-2 d-block mb-2`}
                            style={{ color: statusInfo.softText }}
                            aria-hidden="true"
                        />
                        <div className="fw-bold mb-1">{statusInfo.label}</div>
                        <p className="text-muted small mb-0">
                            Tidak ada rekaman check-in maupun check-out pada
                            tanggal ini.
                        </p>
                    </div>
                ) : (
                    <div className="att-timeline-grid">
                        {/* LEFT CARD: CHECK-IN */}
                        <section
                            className="att-stage-card is-checkin"
                            aria-label="Detail Check-in"
                        >
                            <div className="att-stage-head">
                                <div className="d-flex align-items-center justify-content-between gap-2 mb-1">
                                    <span className="small fw-bold text-secondary d-inline-flex align-items-center gap-1">
                                        <i
                                            className="bi bi-box-arrow-in-right text-success"
                                            aria-hidden="true"
                                        />
                                        Waktu Masuk (Check-in)
                                    </span>
                                    <span
                                        className={`badge ${
                                            isCheckInOnsite
                                                ? "bg-primary"
                                                : "bg-warning"
                                        }`}
                                    >
                                        {isCheckInOnsite ? "ONSITE" : "OFFSITE"}
                                    </span>
                                </div>
                                <div className="att-stage-time text-success">
                                    {attendance.check_in_time}
                                </div>
                            </div>

                            <div className="att-stage-body">
                                {(attendance.check_in_latitude ||
                                    attendance.check_in_address ||
                                    attendance.check_in_ip) && (
                                    <StageLocationBox
                                        lat={attendance.check_in_latitude}
                                        lng={attendance.check_in_longitude}
                                        address={attendance.check_in_address}
                                        ip={attendance.check_in_ip}
                                    />
                                )}

                                {isCheckInOnsite ? (
                                    <div className="att-notice-box tone-onsite">
                                        <span
                                            className="att-notice-icon"
                                            aria-hidden="true"
                                        >
                                            <i className="bi bi-building-check" />
                                        </span>
                                        <div>
                                            <div className="fw-bold">
                                                Presensi Area Kantor (ONSITE)
                                            </div>
                                            <div className="opacity-75">
                                                Terverifikasi di jaringan/radius
                                                kantor tanpa bukti foto
                                                tambahan.
                                            </div>
                                        </div>
                                    </div>
                                ) : (
                                    <>
                                        {attendance.offsite_reason && (
                                            <div className="att-notice-box tone-warning">
                                                <span
                                                    className="att-notice-icon"
                                                    aria-hidden="true"
                                                >
                                                    <i className="bi bi-chat-left-text" />
                                                </span>
                                                <div className="min-w-0">
                                                    <div className="fw-bold mb-1">
                                                        Keterangan OFFSITE
                                                    </div>
                                                    <div
                                                        style={{
                                                            whiteSpace:
                                                                "pre-wrap",
                                                        }}
                                                    >
                                                        {
                                                            attendance.offsite_reason
                                                        }
                                                    </div>
                                                </div>
                                            </div>
                                        )}
                                        {attendance.check_in_photo && (
                                            <EvidenceThumb
                                                src={getImageUrl(
                                                    attendance.check_in_photo,
                                                )}
                                                alt="Foto Bukti Check-in OFFSITE"
                                                caption="Foto Bukti Check-in"
                                                onOpen={() =>
                                                    openPhotoByKey("checkin")
                                                }
                                            />
                                        )}
                                    </>
                                )}
                            </div>
                        </section>

                        {/* RIGHT CARD: CHECK-OUT */}
                        <section
                            className={`att-stage-card ${checkoutCardTone}`}
                            aria-label="Detail Check-out"
                        >
                            <div className="att-stage-head">
                                <div className="d-flex align-items-center justify-content-between gap-2 mb-1">
                                    <span className="small fw-bold text-secondary d-inline-flex align-items-center gap-1">
                                        <i
                                            className="bi bi-box-arrow-right text-warning"
                                            aria-hidden="true"
                                        />
                                        Waktu Pulang (Check-out)
                                    </span>
                                    {checkoutBadge && (
                                        <span
                                            className={`badge ${checkoutBadge.cls}`}
                                        >
                                            {checkoutBadge.label}
                                        </span>
                                    )}
                                </div>
                                <div
                                    className="att-stage-time"
                                    style={{
                                        color:
                                            checkoutState === "force_system" ||
                                            checkoutState === "missed"
                                                ? "var(--danger-soft-text)"
                                                : checkoutState ===
                                                    "pending_today"
                                                  ? "var(--text-muted)"
                                                  : checkoutState === "onsite"
                                                    ? "var(--primary-soft-text)"
                                                    : "var(--warning-soft-text)",
                                    }}
                                >
                                    {checkoutState === "missed" ? (
                                        <span className="fs-6 fw-semibold">
                                            Tidak tercatat
                                        </span>
                                    ) : checkoutState === "pending_today" ? (
                                        <span className="fs-6 fw-normal">
                                            Belum check-out
                                        </span>
                                    ) : (
                                        attendance.check_out_time
                                    )}
                                </div>
                            </div>

                            <div className="att-stage-body">
                                {/* Location info only for real employee check-outs */}
                                {(checkoutState === "onsite" ||
                                    checkoutState === "offsite") &&
                                    (attendance.check_out_latitude ||
                                        attendance.check_out_address ||
                                        attendance.check_out_ip) && (
                                        <StageLocationBox
                                            lat={attendance.check_out_latitude}
                                            lng={attendance.check_out_longitude}
                                            address={
                                                attendance.check_out_address
                                            }
                                            ip={attendance.check_out_ip}
                                        />
                                    )}

                                {checkoutState === "onsite" && (
                                    <div className="att-notice-box tone-onsite">
                                        <span
                                            className="att-notice-icon"
                                            aria-hidden="true"
                                        >
                                            <i className="bi bi-building-check" />
                                        </span>
                                        <div>
                                            <div className="fw-bold">
                                                Presensi Area Kantor (ONSITE)
                                            </div>
                                            <div className="opacity-75">
                                                Check-out terverifikasi di area
                                                kantor tanpa bukti foto
                                                tambahan.
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {checkoutState === "offsite" && (
                                    <>
                                        {attendance.checkout_offsite_reason && (
                                            <div className="att-notice-box tone-warning">
                                                <span
                                                    className="att-notice-icon"
                                                    aria-hidden="true"
                                                >
                                                    <i className="bi bi-chat-left-text" />
                                                </span>
                                                <div className="min-w-0">
                                                    <div className="fw-bold mb-1">
                                                        Keterangan OFFSITE
                                                        Check-out
                                                    </div>
                                                    <div
                                                        style={{
                                                            whiteSpace:
                                                                "pre-wrap",
                                                        }}
                                                    >
                                                        {
                                                            attendance.checkout_offsite_reason
                                                        }
                                                    </div>
                                                </div>
                                            </div>
                                        )}
                                        {attendance.check_out_photo && (
                                            <EvidenceThumb
                                                src={getImageUrl(
                                                    attendance.check_out_photo,
                                                )}
                                                alt="Foto Bukti Check-out OFFSITE"
                                                caption="Foto Bukti Check-out"
                                                onOpen={() =>
                                                    openPhotoByKey("checkout")
                                                }
                                            />
                                        )}
                                    </>
                                )}

                                {checkoutState === "force_system" && (
                                    <div className="att-notice-box tone-danger">
                                        <span
                                            className="att-notice-icon"
                                            aria-hidden="true"
                                        >
                                            <i className="bi bi-exclamation-octagon-fill" />
                                        </span>
                                        <div>
                                            <div className="fw-bold mb-1">
                                                Tidak Melakukan Check-out
                                            </div>
                                            <div>
                                                Karyawan tidak melakukan
                                                check-out hingga akhir hari.
                                                Sistem menutup sesi otomatis
                                                pada{" "}
                                                <strong className="tabular-nums">
                                                    {attendance.check_out_time}
                                                </strong>{" "}
                                                (bukan presensi ONSITE).
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {checkoutState === "auto_system" && (
                                    <div className="att-notice-box tone-neutral">
                                        <span
                                            className="att-notice-icon"
                                            aria-hidden="true"
                                        >
                                            <i className="bi bi-clock-history" />
                                        </span>
                                        <div>
                                            <div className="fw-bold mb-1">
                                                Check-out Otomatis Sistem
                                            </div>
                                            <div>
                                                Check-out dicatat otomatis oleh
                                                sistem sesuai jadwal admin tanpa
                                                verifikasi lokasi karyawan.
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {checkoutState === "missed" && (
                                    <div className="att-notice-box tone-danger">
                                        <span
                                            className="att-notice-icon"
                                            aria-hidden="true"
                                        >
                                            <i className="bi bi-x-circle-fill" />
                                        </span>
                                        <div>
                                            <div className="fw-bold mb-1">
                                                Tidak Melakukan Check-out
                                            </div>
                                            <div>
                                                Hari kerja ini telah berakhir
                                                dan karyawan tidak tercatat
                                                melakukan check-out.
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {checkoutState === "pending_today" && (
                                    <div className="att-notice-box tone-neutral">
                                        <span
                                            className="att-notice-icon"
                                            aria-hidden="true"
                                        >
                                            <i className="bi bi-hourglass-split" />
                                        </span>
                                        <div>
                                            <div className="fw-bold mb-1">
                                                Menunggu Check-out
                                            </div>
                                            <div>
                                                Sesi kerja hari ini masih
                                                berjalan. Data check-out akan
                                                muncul setelah karyawan
                                                melakukan check-out.
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </section>
                    </div>
                )}

                {/* Catatan Sistem / Audit Trail */}
                {attendance.notes && (
                    <div>
                        <div className="modal-section-title">
                            <i
                                className="bi bi-sticky-fill text-primary"
                                aria-hidden="true"
                            />
                            Catatan Sistem
                        </div>
                        <div
                            className="modal-target-box small"
                            style={{ whiteSpace: "pre-wrap", lineHeight: 1.6 }}
                        >
                            {attendance.notes}
                        </div>
                    </div>
                )}
            </AppModal>

            <PhotoLightbox
                show={lightboxIndex !== null}
                photos={evidencePhotos}
                initialIndex={lightboxIndex ?? 0}
                onClose={() => setLightboxIndex(null)}
            />
        </>
    );
};

const StageLocationBox = ({ lat, lng, address, ip }) => {
    const hasCoords = Boolean(lat && lng);
    const mapUrl = hasCoords
        ? `https://www.google.com/maps?q=${encodeURIComponent(`${lat},${lng}`)}`
        : null;

    return (
        <div className="att-meta-box">
            {address && (
                <div className="att-meta-row">
                    <i
                        className="bi bi-geo-alt-fill text-primary"
                        aria-hidden="true"
                    />
                    <span>{address}</span>
                </div>
            )}
            {hasCoords && (
                <div className="att-meta-row">
                    <i
                        className="bi bi-pin-map-fill text-secondary"
                        aria-hidden="true"
                    />
                    <span className="tabular-nums">
                        {Number(lat).toFixed(5)}, {Number(lng).toFixed(5)}
                        <a
                            href={mapUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="att-map-link"
                        >
                            Buka Peta
                            <i
                                className="bi bi-arrow-up-right"
                                aria-hidden="true"
                            />
                        </a>
                    </span>
                </div>
            )}
            {ip && (
                <div className="att-meta-row">
                    <i
                        className="bi bi-hdd-network text-secondary"
                        aria-hidden="true"
                    />
                    <span className="tabular-nums">IP: {ip}</span>
                </div>
            )}
        </div>
    );
};

const EvidenceThumb = ({ src, alt, caption, onOpen }) => (
    <button
        type="button"
        className="att-photo-thumb-btn"
        onClick={onOpen}
        aria-label={`${caption} — klik untuk memperbesar dan zoom`}
    >
        <img
            src={src}
            alt={alt}
            className="att-photo-thumb-img"
            onError={(e) => {
                e.target.onerror = null;
                e.target.src =
                    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='200'%3E%3Crect fill='%23e2e8f0' width='400' height='200'/%3E%3Ctext fill='%23475569' font-family='sans-serif' font-size='14' text-anchor='middle' x='200' y='105'%3EFoto tidak tersedia%3C/text%3E%3C/svg%3E";
            }}
        />
        <div className="att-photo-thumb-overlay">
            <span className="att-photo-zoom-chip">
                <i className="bi bi-camera-fill" aria-hidden="true" />
                {caption}
            </span>
            <span className="att-photo-zoom-chip">
                <i className="bi bi-zoom-in" aria-hidden="true" />
                Perbesar
            </span>
        </div>
    </button>
);

export default AttendanceDetailModal;

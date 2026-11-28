/**
 * Shared daily attendance & logbook status metadata (Holiday, Weekend, Leave, Workday).
 * Used across MemberDetailModal, DivisionDetailModal, DivisionDirectory, and ManageDivision.
 */

export const formatLeaveTypeLabel = (type) => {
    const map = {
        izin_sakit: "Sakit",
        sakit: "Sakit",
        sick: "Sakit",
        izin_keperluan: "Izin Keperluan",
        izin: "Izin Keperluan",
        permission: "Izin Keperluan",
    };
    return map[type] || "Izin";
};

const formatShortDate = (dateStr) => {
    if (!dateStr) return "";
    const parts = String(dateStr).slice(0, 10).split("-").map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return String(dateStr);
    return new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString("id-ID", {
        day: "numeric",
        month: "short",
    });
};

export const getAttendanceTodayMeta = (member) => {
    const status = member?.today_status || "none";
    const holidayName = member?.today_holiday?.name;
    const leave = member?.today_leave;

    if (status === "present") {
        const inTime = member?.today_check_in
            ? String(member.today_check_in).slice(0, 5)
            : null;
        const outTime = member?.today_check_out
            ? String(member.today_check_out).slice(0, 5)
            : null;
        const wt = member?.today_work_type
            ? ` (${member.today_work_type.toUpperCase()})`
            : "";
        return {
            cls: "div-status-present",
            icon: "bi-check-circle-fill",
            shortLabel: "Hadir",
            label: "Hadir Hari Ini",
            detail: inTime
                ? `Check-in ${inTime}${outTime ? ` – Pulang ${outTime}` : ""}${wt}`
                : "Presensi tercatat hari ini",
        };
    }

    if (status === "late") {
        const inTime = member?.today_check_in
            ? String(member.today_check_in).slice(0, 5)
            : null;
        const outTime = member?.today_check_out
            ? String(member.today_check_out).slice(0, 5)
            : null;
        const wt = member?.today_work_type
            ? ` (${member.today_work_type.toUpperCase()})`
            : "";
        return {
            cls: "div-status-late",
            icon: "bi-clock-fill",
            shortLabel: "Telat",
            label: "Terlambat Hari Ini",
            detail: inTime
                ? `Check-in ${inTime}${outTime ? ` – Pulang ${outTime}` : ""}${wt}`
                : "Presensi terlambat hari ini",
        };
    }

    if (status === "leave") {
        const typeLabel = formatLeaveTypeLabel(leave?.type);
        const range =
            leave?.start_date && leave?.end_date
                ? leave.start_date === leave.end_date
                    ? formatShortDate(leave.start_date)
                    : `${formatShortDate(leave.start_date)} – ${formatShortDate(leave.end_date)}`
                : "";
        return {
            cls: "div-status-leave",
            icon: "bi-calendar-x-fill",
            shortLabel: "Izin",
            label: "Sedang Izin",
            detail: `${typeLabel}${range ? ` (${range})` : ""} — tidak wajib presensi`,
        };
    }

    if (status === "holiday") {
        return {
            cls: "div-status-holiday",
            icon: "bi-calendar-heart-fill",
            shortLabel: "Libur",
            label: "Hari Libur",
            detail: holidayName
                ? `${holidayName} — tidak ada kewajiban presensi`
                : "Hari libur — tidak ada kewajiban presensi",
        };
    }

    if (status === "weekend") {
        return {
            cls: "div-status-none",
            icon: "bi-calendar2-week",
            shortLabel: "Akhir Pekan",
            label: "Akhir Pekan",
            detail: "Akhir pekan / bukan hari kerja — tidak ada kewajiban presensi",
        };
    }

    return {
        cls: "div-status-none",
        icon: "bi-dash-circle",
        shortLabel: "Belum Absen",
        label: "Belum Absen Hari Ini",
        detail: "Belum tercatat presensi pada hari kerja ini",
    };
};

export const getLogbookTodayMeta = (member) => {
    const status = member?.today_logbook_status || "none";
    const lb = member?.today_logbook;
    const holidayName = member?.today_holiday?.name;
    const leave = member?.today_leave;

    if (status === "approved") {
        return {
            cls: "div-status-present",
            icon: "bi-journal-check",
            shortLabel: "Logbook OK",
            label: "Disetujui",
            detail: lb?.activity || "Logbook hari ini telah disetujui",
        };
    }

    if (status === "pending") {
        return {
            cls: "div-status-late",
            icon: "bi-hourglass-split",
            shortLabel: "Logbook Pending",
            label: "Menunggu Review",
            detail: lb?.activity || "Logbook sudah dikirim dan menunggu review",
        };
    }

    if (status === "rejected") {
        return {
            cls: "div-status-inactive",
            icon: "bi-exclamation-circle-fill",
            shortLabel: "Logbook Ditolak",
            label: "Ditolak (Revisi)",
            detail: lb?.review_notes
                ? `Catatan: ${lb.review_notes}`
                : lb?.activity || "Perlu perbaikan oleh anggota",
        };
    }

    if (status === "leave") {
        return {
            cls: "div-status-leave",
            icon: "bi-calendar-x",
            shortLabel: "Sedang Izin",
            label: "Tidak Wajib (Izin)",
            detail: `Sedang ${formatLeaveTypeLabel(leave?.type)} — tidak ada kewajiban logbook`,
        };
    }

    if (status === "holiday") {
        return {
            cls: "div-status-holiday",
            icon: "bi-calendar-heart",
            shortLabel: "Hari Libur",
            label: "Tidak Wajib (Libur)",
            detail: holidayName
                ? `${holidayName} — tidak ada kewajiban logbook`
                : "Hari libur — tidak ada kewajiban logbook",
        };
    }

    if (status === "weekend") {
        return {
            cls: "div-status-none",
            icon: "bi-calendar2-week",
            shortLabel: "Akhir Pekan",
            label: "Tidak Wajib (Akhir Pekan)",
            detail: "Akhir pekan — tidak ada kewajiban mengisi logbook",
        };
    }

    return {
        cls: "div-status-none",
        icon: "bi-journal",
        shortLabel: "Belum Isi",
        label: "Belum Mengisi",
        detail: "Belum ada logbook yang dikirim hari ini",
    };
};

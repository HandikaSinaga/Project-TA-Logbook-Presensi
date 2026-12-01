import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

class ExportService {
    /**
     * Export attendance data to Excel with improved formatting
     */
    async exportAttendanceToExcel(data, dateRange) {
        const workbook = new ExcelJS.Workbook();

        // Set workbook properties
        workbook.creator = "Admin System";
        workbook.created = new Date();
        workbook.modified = new Date();

        const worksheet = workbook.addWorksheet("Laporan Presensi", {
            pageSetup: {
                paperSize: 9, // A4
                orientation: "landscape",
                fitToPage: true,
                fitToWidth: 1,
                fitToHeight: 0,
                printTitlesRow: "1:5",
            },
        });

        // Add title and header info (Azure Pro Corporate Banner)
        worksheet.mergeCells("A1:T1");
        const titleCell = worksheet.getCell("A1");
        titleCell.value = "LAPORAN PRESENSI KARYAWAN";
        titleCell.font = { size: 15, bold: true, color: { argb: "FFFFFFFF" } };
        titleCell.alignment = { vertical: "middle", horizontal: "center" };
        titleCell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FF0B3B66" },
        };
        worksheet.getRow(1).height = 32;

        // Add date range info
        worksheet.mergeCells("A2:T2");
        const dateCell = worksheet.getCell("A2");
        dateCell.value = `Periode: ${this.formatDate(
            dateRange.start_date,
        )} - ${this.formatDate(dateRange.end_date)}`;
        dateCell.font = { size: 11, italic: true };
        dateCell.alignment = { vertical: "middle", horizontal: "center" };
        worksheet.getRow(2).height = 20;

        // Add generated date
        worksheet.mergeCells("A3:T3");
        const generatedCell = worksheet.getCell("A3");
        generatedCell.value = `Digenerate pada: ${new Date().toLocaleString(
            "id-ID",
        )}`;
        generatedCell.font = { size: 9, italic: true };
        generatedCell.alignment = { vertical: "middle", horizontal: "center" };
        worksheet.getRow(3).height = 18;

        // Empty row for spacing
        worksheet.addRow([]);

        const isSystemCheckout = (item) => {
            const addr = (item.check_out_address || "").toLowerCase();
            const notes = (item.notes || "").toLowerCase();
            return (
                addr.includes("force checkout") ||
                addr.includes("auto checkout") ||
                notes.includes("lupa checkout") ||
                notes.includes("checkout otomatis oleh sistem")
            );
        };

        const isForceCheckout = (item) => {
            const addr = (item.check_out_address || "").toLowerCase();
            const notes = (item.notes || "").toLowerCase();
            return addr.includes("force checkout") || notes.includes("lupa checkout");
        };

        // Detect work_type mix per record for the label column
        const getWorkTypeLabel = (item) => {
            const checkInType = item.check_in_time ? item.work_type : null;
            const hasCheckout = !!item.check_out_time;
            if (!checkInType) return "-";
            const base = checkInType === "onsite" ? "Onsite" : "Offsite";
            if (!hasCheckout) return base;
            if (isForceCheckout(item)) return `${base} (Tidak Check-out)`;
            if (isSystemCheckout(item)) return `${base} (Auto Check-out)`;

            const isCheckoutOffsite = Boolean(
                item.checkout_offsite_reason || item.check_out_photo,
            );
            if (checkInType === "onsite" && isCheckoutOffsite) return "Onsite → Offsite";
            if (checkInType === "offsite" && !isCheckoutOffsite) return "Offsite → Onsite";
            return base;
        };

        // Set column widths and headers (row 5)
        const colDefs = [
            { header: "No", key: "no", width: 5 },

            { header: "Tanggal", key: "date", width: 13 },
            { header: "Nama", key: "name", width: 25 },
            { header: "NIP", key: "nip", width: 15 },
            { header: "Divisi", key: "division", width: 20 },
            { header: "Periode", key: "periode", width: 12 },
            { header: "Sumber Magang", key: "sumber_magang", width: 15 },
            { header: "Jam Masuk", key: "check_in", width: 12 },
            { header: "Jam Keluar", key: "check_out", width: 12 },
            { header: "Tipe Kerja", key: "work_type", width: 18 },
            { header: "Status Kehadiran", key: "status", width: 16 },
            { header: "Lokasi Check-In", key: "location_in", width: 38 },
            { header: "Lokasi Check-Out", key: "location_out", width: 38 },
            { header: "Keterangan Offsite Check-In", key: "offsite_reason", width: 35 },
            { header: "Keterangan Offsite Check-Out", key: "checkout_offsite_reason", width: 35 },
            { header: "Koordinat Check-In", key: "coord_in", width: 25 },
            { header: "Koordinat Check-Out", key: "coord_out", width: 25 },
            { header: "Foto Check-In", key: "photo_in", width: 14 },
            { header: "Foto Check-Out", key: "photo_out", width: 14 },
            { header: "Catatan Sistem", key: "notes", width: 35 },
                ];
        worksheet.columns = colDefs.map(c => ({ key: c.key, width: c.width }));
        // Style header row (row 5)
        const headerRow = worksheet.getRow(5);
        colDefs.forEach((c, i) => { headerRow.getCell(i + 1).value = c.header; });
        headerRow.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
        headerRow.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FF2E4057" },
        };
        headerRow.alignment = {
            vertical: "middle",
            horizontal: "center",
            wrapText: true,
        };
        headerRow.height = 35;

        // Calculate statistics
        const stats = {
            total: data.length,
            present: data.filter((a) => a.status === "present").length,
            late: data.filter((a) => a.status === "late").length,
            early: data.filter((a) => a.status === "early").length,
            absent: data.filter((a) => a.status === "absent").length,
            onsite: data.filter((a) => a.work_type === "onsite" && !a.checkout_offsite_reason).length,
            offsite: data.filter((a) => a.work_type === "offsite" && !a.checkout_offsite_reason).length,
            mixed_onsite_to_offsite: data.filter((a) => a.work_type === "onsite" && a.checkout_offsite_reason).length,
            mixed_offsite_to_onsite: data.filter((a) => a.work_type === "offsite" && !a.checkout_offsite_reason && a.check_out_time).length,
            approved: data.filter((a) => a.approval_status === "approved").length,
            pending: data.filter((a) => a.approval_status === "pending").length,
            rejected: data.filter((a) => a.approval_status === "rejected").length,
            with_photo: data.filter((a) => a.check_in_photo || a.check_out_photo).length,
        };

        // Add data rows (starting from row 6)
        data.forEach((item, index) => {
            const workTypeLabel = getWorkTypeLabel(item);
            const row = worksheet.addRow({
                no: index + 1,
                date: this.formatDate(item.date),
                name: item.user?.name || "-",
                nip: item.user?.nip || "-",
                division: item.division?.name || item.user?.division?.name || "Tanpa Divisi",
                periode: item.user?.periode || "-",
                sumber_magang: item.user?.sumber_magang || "-",
                check_in: item.check_in_time || "-",
                check_out: item.check_out_time || (item.check_in_time ? "Belum Check-Out" : "-"),
                work_type: workTypeLabel,
                status: this.translateStatus(item.status),
                location_in:
                    item.check_in_address ||
                    (item.check_in_latitude && item.check_in_longitude
                        ? `GPS: ${parseFloat(item.check_in_latitude).toFixed(5)}, ${parseFloat(item.check_in_longitude).toFixed(5)}`
                        : item.check_in_ip
                          ? item.work_type === "onsite"
                              ? "Kantor (IP Terverifikasi)"
                              : `IP: ${item.check_in_ip}`
                          : "-"),
                location_out:
                    item.check_out_address ||
                    (!item.check_out_time
                        ? item.check_in_time
                            ? "Belum Check-Out"
                            : "-"
                        : item.check_out_latitude && item.check_out_longitude
                          ? `GPS: ${parseFloat(item.check_out_latitude).toFixed(5)}, ${parseFloat(item.check_out_longitude).toFixed(5)}`
                          : item.check_out_ip
                            ? item.work_type === "onsite"
                                ? "Kantor (IP Terverifikasi)"
                                : `IP: ${item.check_out_ip}`
                            : "-"),
                offsite_reason: item.offsite_reason || "-",
                checkout_offsite_reason: item.checkout_offsite_reason || "-",
                coord_in: (item.check_in_latitude && item.check_in_longitude)
                    ? `${parseFloat(item.check_in_latitude).toFixed(6)}, ${parseFloat(item.check_in_longitude).toFixed(6)}`
                    : "-",
                coord_out: (item.check_out_latitude && item.check_out_longitude)
                    ? `${parseFloat(item.check_out_latitude).toFixed(6)}, ${parseFloat(item.check_out_longitude).toFixed(6)}`
                    : "-",
                photo_in: item.check_in_photo ? "✓ Ada" : "-",
                photo_out: item.check_out_photo ? "✓ Ada" : "-",
                notes: item.notes || "-",
            });

            // Add alternating row colors
            if (index % 2 === 0) {
                row.fill = {
                    type: "pattern",
                    pattern: "solid",
                    fgColor: { argb: "FFF8F9FA" },
                };
            }

            // Center align specific columns
            ["no","date","check_in","check_out","work_type","status","photo_in","photo_out"].forEach(key => {
                row.getCell(key).alignment = { horizontal: "center", vertical: "middle" };
            });

            // Color code status kehadiran
            const statusCell = row.getCell("status");
            statusCell.font = { bold: true };
            if (item.status === "present") {
                statusCell.font = { ...statusCell.font, color: { argb: "FF155724" } };
                statusCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD4EDDA" } };
            } else if (item.status === "late") {
                statusCell.font = { ...statusCell.font, color: { argb: "FF664D03" } };
                statusCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF3CD" } };
            } else if (item.status === "early") {
                statusCell.font = { ...statusCell.font, color: { argb: "FF0C5460" } };
                statusCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD1ECF1" } };
            } else if (item.status === "absent") {
                statusCell.font = { ...statusCell.font, color: { argb: "FF721C24" } };
                statusCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8D7DA" } };
            }

            // Color code work type
            const workTypeCell = row.getCell("work_type");
            if (workTypeLabel === "Onsite") {
                workTypeCell.font = { bold: true, color: { argb: "FF0D3B66" } };
                workTypeCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD0E8FF" } };
            } else if (workTypeLabel === "Offsite") {
                workTypeCell.font = { bold: true, color: { argb: "FF5C3317" } };
                workTypeCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFDE8D0" } };
            } else if (workTypeLabel.includes("→")) {
                workTypeCell.font = { bold: true, color: { argb: "FF3D0A60" } };
                workTypeCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEFE0FF" } };
            }

            // Wrap text for long content
            ["location_in","location_out","offsite_reason","checkout_offsite_reason","notes"].forEach(key => {
                row.getCell(key).alignment = { wrapText: true, vertical: "top" };
            });
        });

        // Add summary section
        const summaryStartRow = worksheet.rowCount + 2;

        // Summary title
        const totalCols = 20;
        worksheet.mergeCells(`A${summaryStartRow}:F${summaryStartRow}`);
        const summaryTitle = worksheet.getCell(`A${summaryStartRow}`);
        summaryTitle.value = "STATISTIK PRESENSI";
        summaryTitle.font = { bold: true, size: 12, color: { argb: "FFFFFFFF" } };
        summaryTitle.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FF0B6CA8" },
        };
        summaryTitle.alignment = { horizontal: "center", vertical: "middle" };
        worksheet.getRow(summaryStartRow).height = 25;

        // Summary data
        const summaryData = [
            ["Total Records", stats.total],
            ["Hadir (Tepat Waktu)", stats.present],
            ["Terlambat", stats.late],
            ["Pulang Awal", stats.early],
            ["Tidak Hadir", stats.absent],
            ["-", "-"],
            ["Onsite (Keseluruhan)", stats.onsite],
            ["Offsite (Keseluruhan)", stats.offsite],
            ["Mixed: Onsite Check-In → Offsite Check-Out", stats.mixed_onsite_to_offsite],
            ["-", "-"],
            ["Presensi dengan Foto", stats.with_photo],
        ];

        summaryData.forEach((item) => {
            if (item[0] === "-") { worksheet.addRow([]); return; }
            const row = worksheet.addRow([item[0], "", "", item[1]]);
            row.getCell(1).font = { bold: true };
            row.getCell(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } };
            row.getCell(4).alignment = { horizontal: "center" };
            row.getCell(4).font = { bold: true };
        });

        // Add filters to header row
        worksheet.autoFilter = {
            from: { row: 5, column: 1 },
            to: { row: 5, column: totalCols },
        };

        // Add borders to all cells with data
        worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
            if (rowNumber >= 5) {
                row.eachCell((cell) => {
                    cell.border = {
                        top: { style: "thin", color: { argb: "FFD3D3D3" } },
                        left: { style: "thin", color: { argb: "FFD3D3D3" } },
                        bottom: { style: "thin", color: { argb: "FFD3D3D3" } },
                        right: { style: "thin", color: { argb: "FFD3D3D3" } },
                    };
                });
            }
        });

        // Freeze header rows (freeze first 5 rows and first 2 columns for name navigation)
        worksheet.views = [{ state: "frozen", xSplit: 2, ySplit: 5 }];

        return await workbook.xlsx.writeBuffer();
    }

    /**
     * Export logbook data to Excel with improved formatting
     */
    async exportLogbookToExcel(data, dateRange) {
        const workbook = new ExcelJS.Workbook();

        workbook.creator = "Admin System";
        workbook.created = new Date();

        const worksheet = workbook.addWorksheet("Laporan Logbook", {
            pageSetup: {
                paperSize: 9,
                orientation: "landscape",
                fitToPage: true,
                fitToWidth: 1,
                fitToHeight: 0,
                printTitlesRow: "1:5",
            },
        });

        // Add title (Azure Pro Corporate Banner)
        worksheet.mergeCells("A1:O1");
        const titleCell = worksheet.getCell("A1");
        titleCell.value = "LAPORAN LOGBOOK KARYAWAN";
        titleCell.font = { size: 15, bold: true, color: { argb: "FFFFFFFF" } };
        titleCell.alignment = { vertical: "middle", horizontal: "center" };
        titleCell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FF0B3B66" },
        };
        worksheet.getRow(1).height = 32;

        // Date range
        worksheet.mergeCells("A2:O2");
        const dateCell = worksheet.getCell("A2");
        dateCell.value = `Periode: ${this.formatDate(
            dateRange.start_date,
        )} - ${this.formatDate(dateRange.end_date)}`;
        dateCell.font = { size: 11, italic: true };
        dateCell.alignment = { vertical: "middle", horizontal: "center" };
        worksheet.getRow(2).height = 20;

        // Generated date
        worksheet.mergeCells("A3:O3");
        const generatedCell = worksheet.getCell("A3");
        generatedCell.value = `Digenerate pada: ${new Date().toLocaleString(
            "id-ID",
        )}`;
        generatedCell.font = { size: 9, italic: true };
        generatedCell.alignment = { vertical: "middle", horizontal: "center" };

        worksheet.addRow([]);

        // Set column widths and headers (15 complete columns A-O, no Lokasi)
        const colDefs = [
            { header: "No", key: "no", width: 5 },
            { header: "Tanggal", key: "date", width: 12 },
            { header: "Nama", key: "name", width: 24 },
            { header: "NIP", key: "nip", width: 15 },
            { header: "Divisi", key: "division", width: 20 },
            { header: "Periode", key: "periode", width: 12 },
            { header: "Sumber Magang", key: "sumber_magang", width: 15 },
            { header: "Waktu", key: "time", width: 10 },
            { header: "Aktivitas", key: "activity", width: 32 },
            { header: "Deskripsi", key: "description", width: 46 },
            { header: "Status", key: "status", width: 15 },
            { header: "Reviewer", key: "reviewer", width: 22 },
            { header: "Role Reviewer", key: "reviewer_role", width: 14 },
            { header: "Waktu Review", key: "reviewed_at", width: 18 },
            { header: "Catatan / Alasan Review Logbook", key: "review_notes", width: 44 },
        ];
        worksheet.columns = colDefs.map(c => ({ key: c.key, width: c.width }));
        // Style header row
        const headerRow = worksheet.getRow(5);
        colDefs.forEach((c, i) => { headerRow.getCell(i + 1).value = c.header; });
        headerRow.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
        headerRow.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FF0B6CA8" },
        };
        headerRow.alignment = {
            vertical: "middle",
            horizontal: "center",
            wrapText: true,
        };
        headerRow.height = 30;

        // Calculate statistics
        const stats = {
            total: data.length,
            approved: data.filter((l) => l.status === "approved").length,
            pending: data.filter((l) => l.status === "pending").length,
            rejected: data.filter((l) => l.status === "rejected").length,
            not_filled: data.filter((l) => l.status === "not_filled").length,
        };

        // Add data rows
        data.forEach((item, index) => {
            const row = worksheet.addRow({
                no: index + 1,
                date: this.formatDate(item.date),
                name: item.user?.name || "-",
                nip: item.user?.nip || "-",
                division: item.user?.division?.name || "Tanpa Divisi",
                periode: item.user?.periode || "-",
                sumber_magang: item.user?.sumber_magang || "-",
                time: item.time || "-",
                activity: item.activity || "-",
                description: item.description || "-",
                status: this.translateStatus(item.status),
                reviewer: item.reviewer?.name || "-",
                reviewer_role: this.formatReviewerRole(item.reviewer),
                reviewed_at: item.reviewed_at
                    ? this.formatDateTime(item.reviewed_at)
                    : "-",
                review_notes: this.formatReviewNote(item, "logbook"),
            });

            // Add alternating row colors
            if (index % 2 === 0) {
                row.fill = {
                    type: "pattern",
                    pattern: "solid",
                    fgColor: { argb: "FFF8F9FA" },
                };
            }

            // Center align specific columns
            ["no", "date", "time", "status", "reviewer_role", "reviewed_at"].forEach((k) => {
                row.getCell(k).alignment = {
                    horizontal: "center",
                    vertical: "middle",
                };
            });

            // Color code status
            const statusCell = row.getCell("status");
            statusCell.font = { bold: true };
            if (item.status === "approved") {
                statusCell.font = {
                    ...statusCell.font,
                    color: { argb: "FF008000" },
                };
                statusCell.fill = {
                    type: "pattern",
                    pattern: "solid",
                    fgColor: { argb: "FFD4EDDA" },
                };
            } else if (item.status === "pending") {
                statusCell.font = {
                    ...statusCell.font,
                    color: { argb: "FFFF6600" },
                };
                statusCell.fill = {
                    type: "pattern",
                    pattern: "solid",
                    fgColor: { argb: "FFFFF3CD" },
                };
            } else if (item.status === "rejected") {
                statusCell.font = {
                    ...statusCell.font,
                    color: { argb: "FFFF0000" },
                };
                statusCell.fill = {
                    type: "pattern",
                    pattern: "solid",
                    fgColor: { argb: "FFF8D7DA" },
                };
            } else if (item.status === "not_filled") {
                statusCell.font = {
                    ...statusCell.font,
                    color: { argb: "FF475569" },
                };
                statusCell.fill = {
                    type: "pattern",
                    pattern: "solid",
                    fgColor: { argb: "FFE2E8F0" },
                };
            }

            // Wrap text for long content
            row.getCell("activity").alignment = {
                wrapText: true,
                vertical: "top",
            };
            row.getCell("description").alignment = {
                wrapText: true,
                vertical: "top",
            };
            row.getCell("review_notes").alignment = {
                wrapText: true,
                vertical: "top",
            };
        });

        // Add summary section
        const summaryStartRow = worksheet.rowCount + 2;

        // Summary title
        worksheet.mergeCells(`A${summaryStartRow}:E${summaryStartRow}`);
        const summaryTitle = worksheet.getCell(`A${summaryStartRow}`);
        summaryTitle.value = "STATISTIK LOGBOOK";
        summaryTitle.font = { bold: true, size: 12, color: { argb: "FFFFFFFF" } };
        summaryTitle.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FF0B6CA8" },
        };
        summaryTitle.alignment = { horizontal: "center", vertical: "middle" };
        worksheet.getRow(summaryStartRow).height = 25;

        // Summary data
        const summaryData = [
            ["Total Records", stats.total],
            ["Disetujui", stats.approved],
            ["Menunggu Review", stats.pending],
            ["Ditolak", stats.rejected],
            ["Tidak Mengisi", stats.not_filled],
        ];

        summaryData.forEach((item) => {
            const row = worksheet.addRow([item[0], "", "", item[1]]);
            row.getCell(1).font = { bold: true };
            row.getCell(1).fill = {
                type: "pattern",
                pattern: "solid",
                fgColor: { argb: "FFF2F2F2" },
            };
            row.getCell(4).alignment = { horizontal: "center" };
            row.getCell(4).font = { bold: true };
        });

        // Add filters to header row
        worksheet.autoFilter = {
            from: { row: 5, column: 1 },
            to: { row: 5, column: 15 },
        };

        // Add borders to all cells with data
        worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
            if (rowNumber >= 5) {
                row.eachCell((cell) => {
                    cell.border = {
                        top: { style: "thin", color: { argb: "FFD3D3D3" } },
                        left: { style: "thin", color: { argb: "FFD3D3D3" } },
                        bottom: { style: "thin", color: { argb: "FFD3D3D3" } },
                        right: { style: "thin", color: { argb: "FFD3D3D3" } },
                    };
                });
            }
        });

        // Freeze header rows
        worksheet.views = [{ state: "frozen", xSplit: 0, ySplit: 5 }];

        return await workbook.xlsx.writeBuffer();
    }

    /**
     * Export leave data to Excel with improved formatting
     */
    async exportLeaveToExcel(data, dateRange) {
        const workbook = new ExcelJS.Workbook();

        workbook.creator = "Admin System";
        workbook.created = new Date();

        const worksheet = workbook.addWorksheet("Laporan Izin Cuti", {
            pageSetup: {
                paperSize: 9,
                orientation: "landscape",
                fitToPage: true,
                fitToWidth: 1,
                fitToHeight: 0,
                printTitlesRow: "1:5",
            },
        });

        // Add title (Azure Pro Corporate Banner)
        worksheet.mergeCells("A1:P1");
        const titleCell = worksheet.getCell("A1");
        titleCell.value = "LAPORAN IZIN / CUTI KARYAWAN";
        titleCell.font = { size: 15, bold: true, color: { argb: "FFFFFFFF" } };
        titleCell.alignment = { vertical: "middle", horizontal: "center" };
        titleCell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FF0B3B66" },
        };
        worksheet.getRow(1).height = 32;

        // Date range
        worksheet.mergeCells("A2:P2");
        const dateCell = worksheet.getCell("A2");
        dateCell.value = `Periode: ${this.formatDate(
            dateRange.start_date,
        )} - ${this.formatDate(dateRange.end_date)}`;
        dateCell.font = { size: 11, italic: true };
        dateCell.alignment = { vertical: "middle", horizontal: "center" };
        worksheet.getRow(2).height = 20;

        // Generated date
        worksheet.mergeCells("A3:P3");
        const generatedCell = worksheet.getCell("A3");
        generatedCell.value = `Digenerate pada: ${new Date().toLocaleString(
            "id-ID",
        )}`;
        generatedCell.font = { size: 9, italic: true };
        generatedCell.alignment = { vertical: "middle", horizontal: "center" };

        worksheet.addRow([]);

        // Set column widths and headers (16 complete columns A-P)
        const colDefs = [
            { header: "No", key: "no", width: 5 },
            { header: "Nama", key: "name", width: 24 },
            { header: "NIP", key: "nip", width: 15 },
            { header: "Divisi", key: "division", width: 20 },
            { header: "Periode", key: "periode", width: 12 },
            { header: "Sumber Magang", key: "sumber_magang", width: 15 },
            { header: "Jenis", key: "type", width: 15 },
            { header: "Tanggal Mulai", key: "start_date", width: 14 },
            { header: "Tanggal Selesai", key: "end_date", width: 14 },
            { header: "Durasi (Hari)", key: "duration", width: 12 },
            { header: "Alasan Pengajuan", key: "reason", width: 46 },
            { header: "Status", key: "status", width: 13 },
            { header: "Reviewer", key: "reviewer", width: 22 },
            { header: "Role Reviewer", key: "reviewer_role", width: 14 },
            { header: "Waktu Review", key: "reviewed_at", width: 18 },
            { header: "Catatan / Alasan Review Izin", key: "review_notes", width: 44 },
        ];
        worksheet.columns = colDefs.map(c => ({ key: c.key, width: c.width }));
        // Style header row
        const headerRow = worksheet.getRow(5);
        colDefs.forEach((c, i) => { headerRow.getCell(i + 1).value = c.header; });
        headerRow.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
        headerRow.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FF0B6CA8" },
        };
        headerRow.alignment = {
            vertical: "middle",
            horizontal: "center",
            wrapText: true,
        };
        headerRow.height = 30;

        // Calculate statistics
        const stats = {
            total: data.length,
            approved: data.filter((l) => l.status === "approved").length,
            pending: data.filter((l) => l.status === "pending").length,
            rejected: data.filter((l) => l.status === "rejected").length,
            izin_sakit: data.filter((l) => l.type === "izin_sakit").length,
            izin_keperluan: data.filter((l) => l.type === "izin_keperluan")
                .length,
            totalDays: data.reduce((sum, l) => sum + (l.duration || 0), 0),
        };

        // Add data rows
        data.forEach((item, index) => {
            const row = worksheet.addRow({
                no: index + 1,
                name: item.user?.name || "-",
                nip: item.user?.nip || "-",
                division: item.user?.division?.name || "Tanpa Divisi",
                periode: item.user?.periode || "-",
                sumber_magang: item.user?.sumber_magang || "-",
                type:
                    item.type === "izin_sakit"
                        ? "Izin Sakit"
                        : "Izin Keperluan",
                start_date: this.formatDate(item.start_date),
                end_date: this.formatDate(item.end_date),
                duration: item.duration || 0,
                reason: item.reason || "-",
                status: this.translateStatus(item.status),
                reviewer: item.reviewer?.name || "-",
                reviewer_role: this.formatReviewerRole(item.reviewer),
                reviewed_at: item.reviewed_at
                    ? this.formatDateTime(item.reviewed_at)
                    : "-",
                review_notes: this.formatReviewNote(item, "leave"),
            });

            // Add alternating row colors
            if (index % 2 === 0) {
                row.fill = {
                    type: "pattern",
                    pattern: "solid",
                    fgColor: { argb: "FFF8F9FA" },
                };
            }

            // Center align specific columns
            row.getCell("no").alignment = {
                horizontal: "center",
                vertical: "middle",
            };
            row.getCell("type").alignment = {
                horizontal: "center",
                vertical: "middle",
            };
            row.getCell("start_date").alignment = {
                horizontal: "center",
                vertical: "middle",
            };
            row.getCell("end_date").alignment = {
                horizontal: "center",
                vertical: "middle",
            };
            row.getCell("duration").alignment = {
                horizontal: "center",
                vertical: "middle",
            };
            row.getCell("status").alignment = {
                horizontal: "center",
                vertical: "middle",
            };

            // Color code status
            const statusCell = row.getCell("status");
            statusCell.font = { bold: true };
            if (item.status === "approved") {
                statusCell.font = {
                    ...statusCell.font,
                    color: { argb: "FF008000" },
                };
                statusCell.fill = {
                    type: "pattern",
                    pattern: "solid",
                    fgColor: { argb: "FFD4EDDA" },
                };
            } else if (item.status === "pending") {
                statusCell.font = {
                    ...statusCell.font,
                    color: { argb: "FFFF6600" },
                };
                statusCell.fill = {
                    type: "pattern",
                    pattern: "solid",
                    fgColor: { argb: "FFFFF3CD" },
                };
            } else if (item.status === "rejected") {
                statusCell.font = {
                    ...statusCell.font,
                    color: { argb: "FFFF0000" },
                };
                statusCell.fill = {
                    type: "pattern",
                    pattern: "solid",
                    fgColor: { argb: "FFF8D7DA" },
                };
            }

            // Wrap text for long content
            row.getCell("reason").alignment = {
                wrapText: true,
                vertical: "top",
            };
            row.getCell("review_notes").alignment = {
                wrapText: true,
                vertical: "top",
            };
        });

        // Add summary section
        const summaryStartRow = worksheet.rowCount + 2;

        // Summary title
        worksheet.mergeCells(`A${summaryStartRow}:E${summaryStartRow}`);
        const summaryTitle = worksheet.getCell(`A${summaryStartRow}`);
        summaryTitle.value = "STATISTIK IZIN/CUTI";
        summaryTitle.font = { bold: true, size: 12 };
        summaryTitle.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FFE7E6E6" },
        };
        summaryTitle.alignment = { horizontal: "center", vertical: "middle" };
        worksheet.getRow(summaryStartRow).height = 25;

        // Summary data
        const summaryData = [
            ["Total Pengajuan", stats.total],
            ["Disetujui", stats.approved],
            ["Menunggu Persetujuan", stats.pending],
            ["Ditolak", stats.rejected],
            ["Izin Sakit", stats.izin_sakit],
            ["Izin Keperluan", stats.izin_keperluan],
            ["Total Hari Izin", stats.totalDays],
        ];

        summaryData.forEach((item, index) => {
            const row = worksheet.addRow([item[0], "", "", item[1]]);
            row.getCell(1).font = { bold: true };
            row.getCell(1).fill = {
                type: "pattern",
                pattern: "solid",
                fgColor: { argb: "FFF2F2F2" },
            };
            row.getCell(4).alignment = { horizontal: "center" };
            row.getCell(4).font = { bold: true };
        });

        // Add filters to header row
        worksheet.autoFilter = {
            from: { row: 5, column: 1 },
            to: { row: 5, column: 16 },
        };

        // Add borders to all cells with data
        worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
            if (rowNumber >= 5) {
                row.eachCell((cell) => {
                    cell.border = {
                        top: { style: "thin", color: { argb: "FFD3D3D3" } },
                        left: { style: "thin", color: { argb: "FFD3D3D3" } },
                        bottom: { style: "thin", color: { argb: "FFD3D3D3" } },
                        right: { style: "thin", color: { argb: "FFD3D3D3" } },
                    };
                });
            }
        });

        // Freeze header rows
        worksheet.views = [{ state: "frozen", xSplit: 0, ySplit: 5 }];

        return await workbook.xlsx.writeBuffer();
    }

    /**
     * Export division report to Excel with improved formatting
     */
    async exportDivisionToExcel(data, dateRange = null) {
        const workbook = new ExcelJS.Workbook();
        workbook.creator = "Admin System";
        workbook.created = new Date();
        workbook.modified = new Date();

        const worksheet = workbook.addWorksheet("Performa Divisi", {
            pageSetup: {
                paperSize: 9,
                orientation: "landscape",
                fitToPage: true,
                fitToWidth: 1,
                fitToHeight: 0,
                printTitlesRow: "1:5",
            },
        });

        const colDefs = [
            { header: "No", width: 5 },
            { header: "Nama Divisi", width: 24 },
            { header: "Periode / Batch", width: 15 },
            { header: "Status", width: 11 },
            { header: "Supervisor Pembina", width: 24 },
            { header: "Email Supervisor", width: 26 },
            { header: "Anggota Aktif", width: 13 },
            { header: "Hadir Hari Ini", width: 13 },
            { header: "Hadir", width: 10 },
            { header: "Terlambat", width: 11 },
            { header: "Alpha", width: 10 },
            { header: "Logbook", width: 11 },
            { header: "Izin", width: 10 },
            { header: "Tingkat Kehadiran (%)", width: 18 },
        ];
        worksheet.columns = colDefs.map((c) => ({ width: c.width }));

        // Azure Pro Corporate Banner
        worksheet.mergeCells("A1:N1");
        const titleCell = worksheet.getCell("A1");
        titleCell.value = "LAPORAN PERFORMA & STATISTIK PER DIVISI";
        titleCell.font = { size: 15, bold: true, color: { argb: "FFFFFFFF" } };
        titleCell.alignment = { vertical: "middle", horizontal: "center" };
        titleCell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FF0B3B66" },
        };
        worksheet.getRow(1).height = 32;

        worksheet.mergeCells("A2:N2");
        const dateCell = worksheet.getCell("A2");
        dateCell.value = dateRange
            ? `Periode: ${this.formatDate(dateRange.start_date)} - ${this.formatDate(dateRange.end_date)}`
            : "Periode: Bulan Berjalan";
        dateCell.font = { size: 10, italic: true, color: { argb: "FF334155" } };
        dateCell.alignment = { vertical: "middle", horizontal: "center" };
        worksheet.getRow(2).height = 20;

        worksheet.mergeCells("A3:N3");
        const generatedCell = worksheet.getCell("A3");
        generatedCell.value = `Digenerate pada: ${new Date().toLocaleString("id-ID")}`;
        generatedCell.font = { size: 9, italic: true, color: { argb: "FF64748B" } };
        generatedCell.alignment = { vertical: "middle", horizontal: "center" };
        worksheet.getRow(3).height = 18;

        const headerRow = 5;
        colDefs.forEach((col, i) => {
            const cell = worksheet.getCell(headerRow, i + 1);
            cell.value = col.header;
            cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
            cell.fill = {
                type: "pattern",
                pattern: "solid",
                fgColor: { argb: "FF0B6CA8" },
            };
            cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
        });
        worksheet.getRow(headerRow).height = 28;

        const rows = Array.isArray(data) ? data : [];
        rows.forEach((item, index) => {
            const rIdx = headerRow + index + 1;
            const vals = [
                index + 1,
                item.division_name || "-",
                item.periode || "-",
                item.is_active === false ? "Nonaktif" : "Aktif",
                item.supervisor_name || "Belum Ditugaskan",
                item.supervisor_email || "-",
                item.total_members ?? 0,
                item.today_attendance ?? 0,
                item.present_count ?? 0,
                item.late_count ?? 0,
                item.absent_count ?? 0,
                item.logbook_count ?? 0,
                item.leave_count ?? 0,
                `${item.attendance_rate ?? 0}%`,
            ];
            vals.forEach((v, c) => {
                worksheet.getCell(rIdx, c + 1).value = v;
            });

            if (index % 2 === 0) {
                for (let c = 1; c <= 14; c++) {
                    worksheet.getCell(rIdx, c).fill = {
                        type: "pattern",
                        pattern: "solid",
                        fgColor: { argb: "FFF8FAFC" },
                    };
                }
            }

            [1, 3, 4, 7, 8, 9, 10, 11, 12, 13, 14].forEach((c) => {
                worksheet.getCell(rIdx, c).alignment = {
                    horizontal: "center",
                    vertical: "middle",
                };
            });

            const rateCell = worksheet.getCell(rIdx, 14);
            const rate = parseFloat(item.attendance_rate || 0);
            if (rate >= 80) {
                rateCell.font = { color: { argb: "FF157A4F" }, bold: true };
                rateCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD4EDDA" } };
            } else if (rate >= 50) {
                rateCell.font = { color: { argb: "FFB45309" }, bold: true };
                rateCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF3CD" } };
            } else {
                rateCell.font = { color: { argb: "FFC82838" }, bold: true };
                rateCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8D7DA" } };
            }
        });

        // Total / Average Footer Row
        const totalRowIdx = headerRow + rows.length + 1;
        const sumBy = (key) => rows.reduce((s, d) => s + Number(d[key] || 0), 0);
        const avgRate =
            rows.length > 0
                ? (
                      rows.reduce((s, d) => s + (parseFloat(d.attendance_rate) || 0), 0) /
                      rows.length
                  ).toFixed(1)
                : 0;
        const footerVals = [
            "",
            `TOTAL / RATA-RATA (${rows.length} Divisi)`,
            "",
            "",
            "",
            "",
            sumBy("total_members"),
            sumBy("today_attendance"),
            sumBy("present_count"),
            sumBy("late_count"),
            sumBy("absent_count"),
            sumBy("logbook_count"),
            sumBy("leave_count"),
            `${avgRate}%`,
        ];
        footerVals.forEach((v, c) => {
            const cell = worksheet.getCell(totalRowIdx, c + 1);
            cell.value = v;
            cell.font = { bold: true, color: { argb: "FF0B3B66" } };
            cell.fill = {
                type: "pattern",
                pattern: "solid",
                fgColor: { argb: "FFE2E8F0" },
            };
            if (c >= 6) {
                cell.alignment = { horizontal: "center", vertical: "middle" };
            }
        });
        worksheet.getRow(totalRowIdx).height = 24;

        worksheet.autoFilter = {
            from: { row: headerRow, column: 1 },
            to: { row: headerRow, column: 14 },
        };

        worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
            if (rowNumber >= headerRow) {
                row.eachCell((cell) => {
                    cell.border = {
                        top: { style: "thin", color: { argb: "FFCBD5E1" } },
                        left: { style: "thin", color: { argb: "FFCBD5E1" } },
                        bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
                        right: { style: "thin", color: { argb: "FFCBD5E1" } },
                    };
                });
            }
        });

        worksheet.views = [{ state: "frozen", xSplit: 2, ySplit: headerRow }];
        return await workbook.xlsx.writeBuffer();
    }

    /**
     * Export Executive Summary Workbook (6 Sheets: Executive Summary + Presensi + Logbook + Izin + Performa Supervisor + Log Aktivitas Supervisor)
     */
    async exportSummaryToExcel(data, dateRange) {
        const workbook = new ExcelJS.Workbook();
        workbook.creator = "Admin System";
        workbook.created = new Date();
        workbook.modified = new Date();

        // Sheet 1: Executive Summary Overview
        await this.addExecutiveSummarySheet(workbook, data, dateRange);

        // Sheet 2: Attendance
        await this.addAttendanceSheet(workbook, data.attendances || [], dateRange);

        // Sheet 3: Logbook
        await this.addLogbookSheet(workbook, data.logbooks || [], dateRange);

        // Sheet 4: Leave
        await this.addLeaveSheet(workbook, data.leaves || [], dateRange);

        // Sheet 5 & 6: Supervisor performance & audit log
        if (Array.isArray(data.supervisor_stats)) {
            await this.addSupervisorSheets(
                workbook,
                data.supervisor_stats,
                data.supervisor_activities || [],
                dateRange,
            );
        }

        return await workbook.xlsx.writeBuffer();
    }

    /**
     * Sheet 1: Boardroom-Ready Executive Summary Sheet
     */
    async addExecutiveSummarySheet(workbook, data, dateRange) {
        const sheet = workbook.addWorksheet("Ringkasan Eksekutif", {
            pageSetup: {
                paperSize: 9,
                orientation: "portrait",
                fitToPage: true,
                fitToWidth: 1,
                fitToHeight: 1,
            },
        });

        sheet.columns = [{ width: 34 }, { width: 22 }, { width: 42 }];

        sheet.mergeCells("A1:C1");
        const title = sheet.getCell("A1");
        title.value = "RINGKASAN EKSEKUTIF LAPORAN & STATISTIK";
        title.font = { size: 15, bold: true, color: { argb: "FFFFFFFF" } };
        title.alignment = { vertical: "middle", horizontal: "center" };
        title.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B3B66" } };
        sheet.getRow(1).height = 32;

        sheet.mergeCells("A2:C2");
        const sub = sheet.getCell("A2");
        sub.value = `Periode: ${this.formatDate(dateRange?.start_date)} - ${this.formatDate(dateRange?.end_date)}  |  Digenerate: ${new Date().toLocaleString("id-ID")}`;
        sub.font = { size: 10, italic: true, color: { argb: "FF334155" } };
        sub.alignment = { vertical: "middle", horizontal: "center" };
        sheet.getRow(2).height = 22;

        const attendances = data.attendances || [];
        const logbooks = data.logbooks || [];
        const leaves = data.leaves || [];
        const supStats = data.supervisor_stats || [];
        const supActs = data.supervisor_activities || [];

        const sections = [
            {
                title: "1. RINGKASAN PRESENSI KARYAWAN",
                rows: [
                    ["Total Record Presensi", attendances.length, "Seluruh catatan presensi pada periode terpilih"],
                    ["Hadir Tepat Waktu", attendances.filter((a) => a.status === "present").length, "Check-in sebelum batas jam masuk"],
                    ["Terlambat", attendances.filter((a) => a.status === "late").length, "Check-in melewati batas jam masuk"],
                    ["Tidak Hadir / Alpha", attendances.filter((a) => a.status === "absent").length, "Hari kerja tanpa presensi & tanpa izin"],
                    ["Presensi Offsite", attendances.filter((a) => a.work_type === "offsite").length, "Presensi dari luar jaringan/lokasi kantor"],
                ],
            },
            {
                title: "2. RINGKASAN LOGBOOK HARIAN",
                rows: [
                    ["Total Record Logbook", logbooks.length, "Termasuk logbook terisi dan tidak mengisi"],
                    ["Disetujui", logbooks.filter((l) => l.status === "approved").length, "Sudah diverifikasi supervisor/admin"],
                    ["Menunggu Review", logbooks.filter((l) => l.status === "pending").length, "Belum ditinjau"],
                    ["Ditolak", logbooks.filter((l) => l.status === "rejected").length, "Detail alasan ada pada sheet 'Logbook'"],
                    ["Tidak Mengisi", logbooks.filter((l) => l.status === "not_filled").length, "Hari kerja tanpa pengisian logbook"],
                ],
            },
            {
                title: "3. RINGKASAN IZIN / CUTI",
                rows: [
                    ["Total Pengajuan Izin", leaves.length, "Gabungan Izin Sakit & Izin Keperluan"],
                    ["Disetujui", leaves.filter((l) => l.status === "approved").length, "Pengajuan izin yang disetujui"],
                    ["Menunggu Review", leaves.filter((l) => l.status === "pending").length, "Pengajuan yang belum diputuskan"],
                    ["Ditolak", leaves.filter((l) => l.status === "rejected").length, "Detail alasan ada pada sheet 'Izin Cuti'"],
                    ["Total Hari Izin", leaves.reduce((s, l) => s + (l.duration || 0), 0), "Akumulasi durasi hari izin pada periode ini"],
                ],
            },
            {
                title: "4. RINGKASAN PERFORMA SUPERVISOR",
                rows: [
                    ["Total Supervisor Tercatat", supStats.length, `${supStats.filter((s) => s.division_id).length} membina divisi aktif`],
                    ["Total Review Diselesaikan", supStats.reduce((s, x) => s + (x.total_reviewed || 0), 0), "Akumulasi review Logbook & Izin/Cuti"],
                    ["Antrean Pending Tim", supStats.reduce((s, x) => s + (x.total_pending || 0), 0), "Total item pending di seluruh tim"],
                ],
            },
        ];

        let curRow = 4;
        sections.forEach((sec) => {
            sheet.mergeCells(`A${curRow}:C${curRow}`);
            const sCell = sheet.getCell(`A${curRow}`);
            sCell.value = sec.title;
            sCell.font = { bold: true, size: 11, color: { argb: "FFFFFFFF" } };
            sCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B6CA8" } };
            sCell.alignment = { vertical: "middle", horizontal: "left" };
            sheet.getRow(curRow).height = 24;
            curRow++;

            sec.rows.forEach((r, idx) => {
                sheet.getCell(curRow, 1).value = r[0];
                sheet.getCell(curRow, 2).value = r[1];
                sheet.getCell(curRow, 3).value = r[2];
                sheet.getCell(curRow, 1).font = { bold: true, size: 10 };
                sheet.getCell(curRow, 2).font = { bold: true, size: 11, color: { argb: "FF0B3B66" } };
                sheet.getCell(curRow, 2).alignment = { horizontal: "center", vertical: "middle" };
                sheet.getCell(curRow, 3).font = { size: 9, color: { argb: "FF475569" } };
                if (idx % 2 === 1) {
                    for (let c = 1; c <= 3; c++) {
                        sheet.getCell(curRow, c).fill = {
                            type: "pattern",
                            pattern: "solid",
                            fgColor: { argb: "FFF8FAFC" },
                        };
                    }
                }
                for (let c = 1; c <= 3; c++) {
                    sheet.getCell(curRow, c).border = {
                        top: { style: "thin", color: { argb: "FFCBD5E1" } },
                        left: { style: "thin", color: { argb: "FFCBD5E1" } },
                        bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
                        right: { style: "thin", color: { argb: "FFCBD5E1" } },
                    };
                }
                sheet.getRow(curRow).height = 20;
                curRow++;
            });
            curRow++;
        });
    }

    /**
     * Export Supervisor Activity & Performance Report to Excel (.xlsx)
     */
    async exportSupervisorToExcel(supervisorStats, activities, dateRange) {
        const workbook = new ExcelJS.Workbook();
        workbook.creator = "Admin System";
        workbook.created = new Date();
        workbook.modified = new Date();

        await this.addSupervisorSheets(
            workbook,
            supervisorStats || [],
            activities || [],
            dateRange,
        );

        return await workbook.xlsx.writeBuffer();
    }

    /**
     * Add Supervisor Performance & Chronological Activity Audit sheets
     */
    async addSupervisorSheets(workbook, supervisorStats, activities, dateRange) {
        const perfSheet = workbook.addWorksheet("Performa Supervisor", {
            pageSetup: {
                paperSize: 9,
                orientation: "landscape",
                fitToPage: true,
                fitToWidth: 1,
                fitToHeight: 0,
                printTitlesRow: "1:4",
            },
        });

        perfSheet.mergeCells("A1:L1");
        const pTitle = perfSheet.getCell("A1");
        pTitle.value = "LAPORAN PERFORMA & AKTIVITAS SUPERVISOR";
        pTitle.font = { size: 15, bold: true, color: { argb: "FFFFFFFF" } };
        pTitle.alignment = { vertical: "middle", horizontal: "center" };
        pTitle.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B3B66" } };
        perfSheet.getRow(1).height = 32;

        perfSheet.mergeCells("A2:L2");
        const pDate = perfSheet.getCell("A2");
        pDate.value = `Periode: ${this.formatDate(dateRange?.start_date)} - ${this.formatDate(dateRange?.end_date)}`;
        pDate.font = { size: 10, italic: true };
        pDate.alignment = { vertical: "middle", horizontal: "center" };
        perfSheet.getRow(2).height = 20;

        const perfCols = [
            { h: "No", w: 5 },
            { h: "Nama Supervisor", w: 24 },
            { h: "Email", w: 26 },
            { h: "Divisi Binaan", w: 22 },
            { h: "Anggota Aktif", w: 13 },
            { h: "Logbook Disetujui", w: 16 },
            { h: "Logbook Ditolak", w: 15 },
            { h: "Izin Disetujui", w: 14 },
            { h: "Izin Ditolak", w: 14 },
            { h: "Total Review", w: 14 },
            { h: "Antrean Pending", w: 15 },
            { h: "Tingkat Review (%)", w: 17 },
        ];
        perfSheet.columns = perfCols.map((c) => ({ width: c.w }));

        const headerRow = 4;
        perfCols.forEach((col, i) => {
            const cell = perfSheet.getCell(headerRow, i + 1);
            cell.value = col.h;
            cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B6CA8" } };
            cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
        });
        perfSheet.getRow(headerRow).height = 26;

        supervisorStats.forEach((sup, idx) => {
            const row = headerRow + idx + 1;
            const vals = [
                idx + 1,
                sup.name || "-",
                sup.email || "-",
                sup.division_name || "Belum Ditugaskan",
                sup.team_members_count ?? 0,
                sup.logbook_approved ?? 0,
                sup.logbook_rejected ?? 0,
                sup.leave_approved ?? 0,
                sup.leave_rejected ?? 0,
                sup.total_reviewed ?? 0,
                sup.total_pending ?? 0,
                sup.completion_rate === null || sup.completion_rate === undefined
                    ? "-"
                    : `${sup.completion_rate}%`,
            ];
            vals.forEach((v, c) => {
                perfSheet.getCell(row, c + 1).value = v;
            });
            if (idx % 2 === 0) {
                for (let c = 1; c <= 12; c++) {
                    perfSheet.getCell(row, c).fill = {
                        type: "pattern",
                        pattern: "solid",
                        fgColor: { argb: "FFF8F9FA" },
                    };
                }
            }
            [1, 5, 6, 7, 8, 9, 10, 11, 12].forEach((c) => {
                perfSheet.getCell(row, c).alignment = {
                    horizontal: "center",
                    vertical: "middle",
                };
            });
        });

        perfSheet.autoFilter = {
            from: { row: headerRow, column: 1 },
            to: { row: headerRow, column: 12 },
        };
        perfSheet.eachRow({ includeEmpty: false }, (row, rn) => {
            if (rn >= headerRow) {
                row.eachCell((cell) => {
                    cell.border = {
                        top: { style: "thin", color: { argb: "FFD3D3D3" } },
                        left: { style: "thin", color: { argb: "FFD3D3D3" } },
                        bottom: { style: "thin", color: { argb: "FFD3D3D3" } },
                        right: { style: "thin", color: { argb: "FFD3D3D3" } },
                    };
                });
            }
        });
        perfSheet.views = [{ state: "frozen", xSplit: 2, ySplit: headerRow }];
    }

    /**
     * Add attendance data to workbook
     */
    async addAttendanceSheet(workbook, attendances, dateRange) {
        const worksheet = workbook.addWorksheet("Presensi", {
            pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "1:4" },
        });

        worksheet.mergeCells("A1:T1");
        const titleCell = worksheet.getCell("A1");
        titleCell.value = "LAPORAN PRESENSI KARYAWAN";
        titleCell.font = { size: 15, bold: true, color: { argb: "FFFFFFFF" } };
        titleCell.alignment = { vertical: "middle", horizontal: "center" };
        titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B3B66" } };
        worksheet.getRow(1).height = 32;

        worksheet.mergeCells("A2:T2");
        const dateCell = worksheet.getCell("A2");
        dateCell.value = `Periode: ${this.formatDate(dateRange.start_date)} - ${this.formatDate(dateRange.end_date)}`;
        dateCell.font = { size: 11, italic: true };
        worksheet.getRow(2).height = 20;

        const colDefs = [
            { h: "No", w: 5 }, { h: "Tanggal", w: 13 }, { h: "Nama", w: 25 }, { h: "NIP", w: 15 },
            { h: "Divisi", w: 20 }, { h: "Periode", w: 12 }, { h: "Sumber Magang", w: 15 },
            { h: "Jam Masuk", w: 12 }, { h: "Jam Keluar", w: 12 }, { h: "Tipe Kerja", w: 18 },
            { h: "Status Kehadiran", w: 16 },
            { h: "Lokasi Check-In", w: 38 }, { h: "Lokasi Check-Out", w: 38 },
            { h: "Keterangan Offsite Check-In", w: 35 }, { h: "Keterangan Offsite Check-Out", w: 35 },
            { h: "Koordinat Check-In", w: 25 }, { h: "Koordinat Check-Out", w: 25 },
            { h: "Foto Check-In", w: 14 }, { h: "Foto Check-Out", w: 14 },
            { h: "Catatan Sistem", w: 35 },
        ];
        worksheet.columns = colDefs.map(c => ({ width: c.w }));

        const headerRow = 4;
        colDefs.forEach((col, i) => {
            const cell = worksheet.getCell(headerRow, i + 1);
            cell.value = col.h;
            cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B6CA8" } };
            cell.alignment = { vertical: "center", horizontal: "center", wrapText: true };
        });
        worksheet.getRow(headerRow).height = 35;

        const getWTLabel = (a) => {
            if (!a.work_type) return "-";
            const base = a.work_type === "onsite" ? "Onsite" : "Offsite";
            if (!a.check_out_time) return base;
            const addr = (a.check_out_address || "").toLowerCase();
            const notes = (a.notes || "").toLowerCase();
            if (addr.includes("force checkout") || notes.includes("lupa checkout")) {
                return `${base} (Tidak Check-out)`;
            }
            if (addr.includes("auto checkout") || notes.includes("checkout otomatis oleh sistem")) {
                return `${base} (Auto Check-out)`;
            }
            const isCheckoutOffsite = Boolean(
                a.checkout_offsite_reason || a.check_out_photo,
            );
            if (a.work_type === "onsite" && isCheckoutOffsite) return "Onsite \u2192 Offsite";
            if (a.work_type === "offsite" && !isCheckoutOffsite) return "Offsite \u2192 Onsite";
            return base;
        };

        attendances.forEach((a, idx) => {
            const row = headerRow + idx + 1;
            const wt = getWTLabel(a);
            const vals = [
                idx + 1, this.formatDate(a.date), a.user?.name || "-", a.user?.nip || "-",
                a.user?.division?.name || "-", a.user?.periode || "-", a.user?.sumber_magang || "-",
                a.check_in_time || "-", a.check_out_time || "Belum Check-Out", wt,
                this.translateStatus(a.status),
                a.check_in_address || "-",
                a.check_out_address || (a.check_out_time ? "-" : "Belum Check-Out"),
                a.offsite_reason || "-", a.checkout_offsite_reason || "-",
                (a.check_in_latitude && a.check_in_longitude)
                    ? `${parseFloat(a.check_in_latitude).toFixed(6)}, ${parseFloat(a.check_in_longitude).toFixed(6)}` : "-",
                (a.check_out_latitude && a.check_out_longitude)
                    ? `${parseFloat(a.check_out_latitude).toFixed(6)}, ${parseFloat(a.check_out_longitude).toFixed(6)}` : "-",
                a.check_in_photo ? "\u2713 Ada" : "-", a.check_out_photo ? "\u2713 Ada" : "-",
                a.notes || "-",
            ];
            vals.forEach((v, c) => { worksheet.getCell(row, c + 1).value = v; });

            if (idx % 2 === 0) {
                for (let c = 1; c <= 20; c++) {
                    const cell = worksheet.getCell(row, c);
                    if (!cell.fill || !cell.fill.fgColor) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8F9FA" } };
                }
            }
            [1, 2, 8, 9, 10, 11, 18, 19].forEach(c => { worksheet.getCell(row, c).alignment = { horizontal: "center", vertical: "middle" }; });
            [12, 13, 14, 15, 20].forEach(c => { worksheet.getCell(row, c).alignment = { wrapText: true, vertical: "top" }; });

            const sc = worksheet.getCell(row, 11);
            if (a.status === "present") { sc.font = { bold: true, color: { argb: "FF155724" } }; sc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD4EDDA" } }; }
            else if (a.status === "late") { sc.font = { bold: true, color: { argb: "FF664D03" } }; sc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF3CD" } }; }
            else if (a.status === "early") { sc.font = { bold: true, color: { argb: "FF0C5460" } }; sc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD1ECF1" } }; }
            else if (a.status === "absent") { sc.font = { bold: true, color: { argb: "FF721C24" } }; sc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8D7DA" } }; }

            const wtc = worksheet.getCell(row, 10);
            if (wt === "Onsite") { wtc.font = { bold: true, color: { argb: "FF0D3B66" } }; wtc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD0E8FF" } }; }
            else if (wt === "Offsite") { wtc.font = { bold: true, color: { argb: "FF5C3317" } }; wtc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFDE8D0" } }; }
            else if (wt.includes("\u2192")) { wtc.font = { bold: true, color: { argb: "FF3D0A60" } }; wtc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEFE0FF" } }; }
        });

        worksheet.autoFilter = { from: { row: headerRow, column: 1 }, to: { row: headerRow, column: 20 } };
        worksheet.eachRow({ includeEmpty: false }, (row, rn) => {
            if (rn >= headerRow) {
                row.eachCell(cell => { cell.border = { top: { style: "thin", color: { argb: "FFD3D3D3" } }, left: { style: "thin", color: { argb: "FFD3D3D3" } }, bottom: { style: "thin", color: { argb: "FFD3D3D3" } }, right: { style: "thin", color: { argb: "FFD3D3D3" } } }; });
            }
        });
        worksheet.views = [{ state: "frozen", xSplit: 2, ySplit: headerRow }];
    }
    async addLogbookSheet(workbook, logbooks, dateRange) {
        const worksheet = workbook.addWorksheet("Logbook", {
            pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "1:4" },
        });

        worksheet.mergeCells("A1:O1");
        const titleCell = worksheet.getCell("A1");
        titleCell.value = "LAPORAN LOGBOOK KARYAWAN";
        titleCell.font = { size: 15, bold: true, color: { argb: "FFFFFFFF" } };
        titleCell.alignment = { vertical: "middle", horizontal: "center" };
        titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B3B66" } };
        worksheet.getRow(1).height = 32;

        worksheet.mergeCells("A2:O2");
        const dateCell = worksheet.getCell("A2");
        dateCell.value = `Periode: ${this.formatDate(dateRange.start_date)} - ${this.formatDate(dateRange.end_date)}`;
        dateCell.font = { size: 10, italic: true };
        dateCell.alignment = { vertical: "middle", horizontal: "center" };
        worksheet.getRow(2).height = 20;

        const colDefs = [
            { h: "No", w: 5 }, { h: "Tanggal", w: 12 }, { h: "Nama", w: 24 }, { h: "NIP", w: 15 },
            { h: "Divisi", w: 20 }, { h: "Periode", w: 12 }, { h: "Sumber Magang", w: 15 }, { h: "Waktu", w: 10 },
            { h: "Aktivitas", w: 32 }, { h: "Deskripsi", w: 46 }, { h: "Status", w: 15 },
            { h: "Reviewer", w: 22 }, { h: "Role Reviewer", w: 14 }, { h: "Waktu Review", w: 18 }, { h: "Catatan / Alasan Review Logbook", w: 44 },
        ];
        worksheet.columns = colDefs.map(c => ({ width: c.w }));

        const headerRow = 4;
        colDefs.forEach((col, i) => {
            const cell = worksheet.getCell(headerRow, i + 1);
            cell.value = col.h;
            cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B6CA8" } };
            cell.alignment = { vertical: "center", horizontal: "center", wrapText: true };
        });
        worksheet.getRow(headerRow).height = 28;

        logbooks.forEach((logbook, idx) => {
            const row = headerRow + idx + 1;
            const vals = [
                idx + 1, this.formatDate(logbook.date), logbook.user?.name || "-", logbook.user?.nip || "-",
                logbook.user?.division?.name || "Tanpa Divisi", logbook.user?.periode || "-", logbook.user?.sumber_magang || "-",
                logbook.time || "-", logbook.activity || "-", logbook.description || "-",
                this.translateStatus(logbook.status), logbook.reviewer?.name || "-",
                this.formatReviewerRole(logbook.reviewer),
                logbook.reviewed_at ? this.formatDateTime(logbook.reviewed_at) : "-",
                this.formatReviewNote(logbook, "logbook"),
            ];
            vals.forEach((v, c) => { worksheet.getCell(row, c + 1).value = v; });

            if (idx % 2 === 0) {
                for (let c = 1; c <= 15; c++) {
                    const cell = worksheet.getCell(row, c);
                    if (!cell.fill || !cell.fill.fgColor) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8F9FA" } };
                }
            }
            [1, 2, 8, 11, 13, 14].forEach(c => { worksheet.getCell(row, c).alignment = { horizontal: "center", vertical: "middle" }; });
            [9, 10, 15].forEach(c => { worksheet.getCell(row, c).alignment = { wrapText: true, vertical: "top" }; });

            const sc = worksheet.getCell(row, 11);
            sc.font = { bold: true };
            if (logbook.status === "approved") { sc.font = { ...sc.font, color: { argb: "FF008000" } }; sc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD4EDDA" } }; }
            else if (logbook.status === "pending") { sc.font = { ...sc.font, color: { argb: "FFFF6600" } }; sc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF3CD" } }; }
            else if (logbook.status === "rejected") { sc.font = { ...sc.font, color: { argb: "FFFF0000" } }; sc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8D7DA" } }; }
            else if (logbook.status === "not_filled") { sc.font = { ...sc.font, color: { argb: "FF475569" } }; sc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } }; }
        });

        worksheet.autoFilter = { from: { row: headerRow, column: 1 }, to: { row: headerRow, column: 15 } };
        worksheet.eachRow({ includeEmpty: false }, (row, rn) => {
            if (rn >= headerRow) {
                row.eachCell(cell => { cell.border = { top: { style: "thin", color: { argb: "FFD3D3D3" } }, left: { style: "thin", color: { argb: "FFD3D3D3" } }, bottom: { style: "thin", color: { argb: "FFD3D3D3" } }, right: { style: "thin", color: { argb: "FFD3D3D3" } } }; });
            }
        });
        worksheet.views = [{ state: "frozen", xSplit: 2, ySplit: headerRow }];
    }
    async addLeaveSheet(workbook, leaves, dateRange) {
        const worksheet = workbook.addWorksheet("Izin Cuti", {
            pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "1:4" },
        });

        worksheet.mergeCells("A1:P1");
        const titleCell = worksheet.getCell("A1");
        titleCell.value = "LAPORAN IZIN / CUTI KARYAWAN";
        titleCell.font = { size: 15, bold: true, color: { argb: "FFFFFFFF" } };
        titleCell.alignment = { vertical: "middle", horizontal: "center" };
        titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B3B66" } };
        worksheet.getRow(1).height = 32;

        worksheet.mergeCells("A2:P2");
        const dateCell = worksheet.getCell("A2");
        dateCell.value = `Periode: ${this.formatDate(dateRange.start_date)} - ${this.formatDate(dateRange.end_date)}`;
        dateCell.font = { size: 10, italic: true };
        dateCell.alignment = { vertical: "middle", horizontal: "center" };
        worksheet.getRow(2).height = 20;

        const colDefs = [
            { h: "No", w: 5 }, { h: "Nama", w: 24 }, { h: "NIP", w: 15 }, { h: "Divisi", w: 20 },
            { h: "Periode", w: 12 }, { h: "Sumber Magang", w: 15 }, { h: "Jenis", w: 15 },
            { h: "Tanggal Mulai", w: 14 }, { h: "Tanggal Selesai", w: 14 }, { h: "Durasi (Hari)", w: 12 },
            { h: "Alasan Pengajuan", w: 46 }, { h: "Status", w: 13 }, { h: "Reviewer", w: 22 },
            { h: "Role Reviewer", w: 14 }, { h: "Waktu Review", w: 18 }, { h: "Catatan / Alasan Review Izin", w: 44 },
        ];
        worksheet.columns = colDefs.map(c => ({ width: c.w }));

        const headerRow = 4;
        colDefs.forEach((col, i) => {
            const cell = worksheet.getCell(headerRow, i + 1);
            cell.value = col.h;
            cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B6CA8" } };
            cell.alignment = { vertical: "center", horizontal: "center", wrapText: true };
        });
        worksheet.getRow(headerRow).height = 28;

        leaves.forEach((leave, idx) => {
            const row = headerRow + idx + 1;
            const vals = [
                idx + 1, leave.user?.name || "-", leave.user?.nip || "-", leave.user?.division?.name || "Tanpa Divisi",
                leave.user?.periode || "-", leave.user?.sumber_magang || "-",
                leave.type === "izin_sakit" ? "Izin Sakit" : "Izin Keperluan",
                this.formatDate(leave.start_date), this.formatDate(leave.end_date),
                leave.duration || 0, leave.reason || "-", this.translateStatus(leave.status),
                leave.reviewer?.name || "-",
                this.formatReviewerRole(leave.reviewer),
                leave.reviewed_at ? this.formatDateTime(leave.reviewed_at) : "-",
                this.formatReviewNote(leave, "leave"),
            ];
            vals.forEach((v, c) => { worksheet.getCell(row, c + 1).value = v; });

            if (idx % 2 === 0) {
                for (let c = 1; c <= 16; c++) {
                    const cell = worksheet.getCell(row, c);
                    if (!cell.fill || !cell.fill.fgColor) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8F9FA" } };
                }
            }
            [1, 7, 8, 9, 10, 12, 14, 15].forEach(c => { worksheet.getCell(row, c).alignment = { horizontal: "center", vertical: "middle" }; });
            [11, 16].forEach(c => { worksheet.getCell(row, c).alignment = { wrapText: true, vertical: "top" }; });

            const sc = worksheet.getCell(row, 12);
            sc.font = { bold: true };
            if (leave.status === "approved") { sc.font = { ...sc.font, color: { argb: "FF008000" } }; sc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD4EDDA" } }; }
            else if (leave.status === "pending") { sc.font = { ...sc.font, color: { argb: "FFFF6600" } }; sc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF3CD" } }; }
            else if (leave.status === "rejected") { sc.font = { ...sc.font, color: { argb: "FFFF0000" } }; sc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8D7DA" } }; }
        });

        worksheet.autoFilter = { from: { row: headerRow, column: 1 }, to: { row: headerRow, column: 16 } };
        worksheet.eachRow({ includeEmpty: false }, (row, rn) => {
            if (rn >= headerRow) {
                row.eachCell(cell => { cell.border = { top: { style: "thin", color: { argb: "FFD3D3D3" } }, left: { style: "thin", color: { argb: "FFD3D3D3" } }, bottom: { style: "thin", color: { argb: "FFD3D3D3" } }, right: { style: "thin", color: { argb: "FFD3D3D3" } } }; });
            }
        });
        worksheet.views = [{ state: "frozen", xSplit: 2, ySplit: headerRow }];
    }
    // Helper methods
    formatDate(date) {
        if (!date) return "-";
        const raw = String(date).trim();
        if (!raw || raw.toLowerCase() === "invalid date") return "-";
        if (
            raw.toLowerCase() === "semua data" ||
            raw.toLowerCase() === "semua periode"
        ) {
            return "Semua Periode";
        }
        const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
        if (ymd) {
            return `${ymd[3]}/${ymd[2]}/${ymd[1]}`;
        }
        const d = new Date(date);
        if (Number.isNaN(d.getTime())) return "-";
        return d.toLocaleDateString("id-ID", {
            timeZone: "Asia/Jakarta",
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
        });
    }

    formatDateTime(datetime) {
        if (!datetime) return "-";
        const d = new Date(datetime);
        if (Number.isNaN(d.getTime())) return "-";
        return d.toLocaleString("id-ID", {
            timeZone: "Asia/Jakarta",
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
        });
    }

    formatReviewerRole(reviewer) {
        if (!reviewer?.name) return "-";
        if (reviewer.role === "admin") return "Admin";
        if (reviewer.role === "supervisor") return "Supervisor";
        return "Supervisor";
    }

    formatReviewNote(item, kind = "logbook") {
        const raw = item?.review_notes ? String(item.review_notes).trim() : "";
        if (raw) return raw;
        if (item?.status === "not_filled") {
            return "Tidak ada pengisian logbook pada hari ini";
        }
        if (item?.status === "pending") {
            return kind === "leave"
                ? "Menunggu review supervisor/admin"
                : "Menunggu review supervisor/admin";
        }
        if (item?.status === "approved") {
            return "Disetujui tanpa catatan tambahan";
        }
        if (item?.status === "rejected") {
            return "Ditolak tanpa catatan tambahan";
        }
        return "-";
    }

    translateStatus(status) {
        const translations = {
            present: "Hadir",
            late: "Terlambat",
            absent: "Tidak Hadir",
            leave: "Izin",
            approved: "Disetujui",
            pending: "Menunggu",
            rejected: "Ditolak",
            not_filled: "Tidak Mengisi",
        };
        return translations[status] || status;
    }
}

export default new ExportService();

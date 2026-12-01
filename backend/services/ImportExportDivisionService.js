import ExcelJS from "exceljs";
import { Op } from "sequelize";
import models from "../models/index.js";

const { Division, User } = models;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const COLORS = {
    HEADER_BG: "FF1B4F72",
    HEADER_TEXT: "FFFFFFFF",
    ZEBRA_BG: "FFF8FAFC",
    SECTION_BG: "FFFEF3C7",
    SECTION_TEXT: "FF78350F",
    ACCENT_BLUE: "FF0B6CA8",
    BORDER: "FFD5DDE5",
    SUCCESS_BG: "FFECFDF5",
    SUCCESS_TEXT: "FF047857",
    MUTED_BG: "FFF1F5F9",
    MUTED_TEXT: "FF475569",
};

const THIN_BORDER = {
    top: { style: "thin", color: { argb: COLORS.BORDER } },
    left: { style: "thin", color: { argb: COLORS.BORDER } },
    bottom: { style: "thin", color: { argb: COLORS.BORDER } },
    right: { style: "thin", color: { argb: COLORS.BORDER } },
};

const cleanCellText = (val, maxLen = 255) => {
    if (val === null || val === undefined) return null;
    const str = String(val).trim();
    if (!str || str === "-" || str === "--") return null;
    return str.slice(0, maxLen);
};

const formatDateTimeID = (date) => {
    if (!date) return "";
    try {
        const d = new Date(date);
        if (Number.isNaN(d.getTime())) return "";
        const day = String(d.getDate()).padStart(2, "0");
        const month = String(d.getMonth() + 1).padStart(2, "0");
        const year = d.getFullYear();
        const hours = String(d.getHours()).padStart(2, "0");
        const minutes = String(d.getMinutes()).padStart(2, "0");
        return `${day}/${month}/${year} ${hours}:${minutes}`;
    } catch {
        return "";
    }
};

const normalizeHeaderName = (raw) =>
    String(raw || "")
        .toLowerCase()
        .replace(/\*/g, "")
        .replace(/\(opsional\)/gi, "")
        .replace(/\(wajib\)/gi, "")
        .replace(/\s+/g, " ")
        .trim();

const extractCellValue = (cell) => {
    if (!cell || cell.value === null || cell.value === undefined) return null;
    const v = cell.value;
    if (typeof v === "object") {
        if (v.hyperlink) return String(v.hyperlink).trim();
        if (v.text !== undefined) return String(v.text).trim();
        if (Array.isArray(v.richText)) {
            return v.richText
                .map((rt) => rt.text || "")
                .join("")
                .trim();
        }
        if (v.result !== undefined && v.result !== null) {
            return String(v.result).trim();
        }
        if (v instanceof Date) return formatDateTimeID(v);
        return null;
    }
    return String(v).trim();
};

const normalizeStatus = (input) => {
    if (input === null || input === undefined || input === "") return true;
    const n = String(input).toLowerCase().trim();
    if (n === "-" || n === "--") return true;
    const inactiveValues = [
        "nonaktif",
        "non-aktif",
        "non aktif",
        "tidak aktif",
        "inactive",
        "0",
        "false",
        "no",
        "tidak",
        "f",
    ];
    if (inactiveValues.includes(n)) return false;
    const activeValues = ["aktif", "active", "1", "true", "yes", "ya", "t"];
    if (activeValues.includes(n)) return true;
    return null;
};

const styleHeaderRow = (row, colCount) => {
    row.height = 28;
    for (let c = 1; c <= colCount; c++) {
        const cell = row.getCell(c);
        cell.font = {
            name: "Calibri",
            size: 11,
            bold: true,
            color: { argb: COLORS.HEADER_TEXT },
        };
        cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: COLORS.HEADER_BG },
        };
        cell.alignment = {
            vertical: "middle",
            horizontal: "center",
            wrapText: true,
        };
        cell.border = THIN_BORDER;
    }
};

const styleDataRow = (row, colCount, isEven, textCols = [], centerCols = []) => {
    row.height = 22;
    for (let c = 1; c <= colCount; c++) {
        const cell = row.getCell(c);
        cell.font = { name: "Calibri", size: 10, color: { argb: "FF1E293B" } };
        if (isEven) {
            cell.fill = {
                type: "pattern",
                pattern: "solid",
                fgColor: { argb: COLORS.ZEBRA_BG },
            };
        }
        cell.border = THIN_BORDER;
        cell.alignment = {
            vertical: "middle",
            horizontal: centerCols.includes(c) ? "center" : "left",
            wrapText: false,
        };
        if (textCols.includes(c)) {
            cell.numFmt = "@";
        }
    }
};

const TEXT_FORMAT_KEYS = new Set(["periode"]);

class ImportExportDivisionService {
    /**
     * Generate industry-grade Excel template for division import:
     * - Sheet 1 ("Template Import Divisi"): Clean empty input sheet starting row 2,
     *   frozen header, AutoFilter, Text format on Periode, and dropdown validation on Status Divisi.
     * - Sheet 2 ("Contoh Pengisian"): Read-only reference sheet with realistic examples (NOT imported).
     * - Sheet 3 ("Panduan"): Chronological, unambiguous step-by-step guide matching Manajemen Pengguna.
     */
    async generateDivisionTemplate() {
        const workbook = new ExcelJS.Workbook();
        workbook.creator = "Sistem Presensi & Logbook";
        workbook.created = new Date();

        // Fetch available supervisors for realistic example reference
        const supervisors = await User.findAll({
            where: { role: "supervisor", is_active: true },
            attributes: ["id", "name", "email", "division_id"],
            order: [["name", "ASC"]],
        });
        const freeSup = supervisors.find((s) => !s.division_id) || supervisors[0] || null;

        // ------------------------------------------------------------------
        // SHEET 1: Template Import Divisi (Clean empty input sheet)
        // ------------------------------------------------------------------
        const ws = workbook.addWorksheet("Template Import Divisi", {
            views: [{ state: "frozen", ySplit: 1 }],
        });

        const columns = [
            { header: "No", key: "no", width: 6 },
            { header: "Nama Divisi*", key: "name", width: 28 },
            { header: "Deskripsi", key: "description", width: 42 },
            { header: "Email Supervisor", key: "supervisor_email", width: 30 },
            { header: "Periode", key: "periode", width: 16 },
            { header: "Status Divisi", key: "is_active", width: 15 },
        ];
        ws.columns = columns;

        columns.forEach((col, idx) => {
            if (TEXT_FORMAT_KEYS.has(col.key)) {
                ws.getColumn(idx + 1).numFmt = "@";
            }
        });

        styleHeaderRow(ws.getRow(1), columns.length);
        ws.autoFilter = {
            from: { row: 1, column: 1 },
            to: { row: 1, column: columns.length },
        };

        // Native Excel dropdown validation on Status Divisi (Col 6, rows 2..500)
        for (let r = 2; r <= 500; r++) {
            ws.getCell(r, 6).dataValidation = {
                type: "list",
                allowBlank: true,
                formulae: ['"Aktif,Nonaktif"'],
                showErrorMessage: true,
                errorTitle: "Status Tidak Valid",
                error: "Pilih Aktif atau Nonaktif.",
            };
        }

        // ------------------------------------------------------------------
        // SHEET 2: Contoh Pengisian (Read-Only Reference, NOT Imported)
        // ------------------------------------------------------------------
        const exampleSheet = workbook.addWorksheet("Contoh Pengisian", {
            views: [{ state: "frozen", ySplit: 1 }],
            properties: { tabColor: { argb: "FFF59E0B" } },
        });
        exampleSheet.columns = columns.map((c) => ({ ...c }));
        styleHeaderRow(exampleSheet.getRow(1), columns.length);

        const textColIndices = columns
            .map((c, idx) => (TEXT_FORMAT_KEYS.has(c.key) ? idx + 1 : null))
            .filter(Boolean);

        const exampleRows = [
            {
                no: 1,
                name: "Software Engineering",
                description: "Pengembangan aplikasi web, API backend, dan pemeliharaan sistem.",
                supervisor_email: freeSup?.email || "supervisor.eng@perusahaan.com",
                periode: "2026-Q1",
                is_active: "Aktif",
            },
            {
                no: 2,
                name: "UI/UX Design",
                description: "Riset pengguna, desain antarmuka, dan sistem desain produk.",
                supervisor_email: "",
                periode: "2026-Q1",
                is_active: "Aktif",
            },
            {
                no: 3,
                name: "Quality Assurance",
                description: "Pengujian fungsional, otomatisasi tes, dan validasi rilis.",
                supervisor_email: "",
                periode: "2025-Q4",
                is_active: "Nonaktif",
            },
        ];

        exampleRows.forEach((data, idx) => {
            const row = exampleSheet.addRow(data);
            styleDataRow(row, columns.length, idx % 2 === 1, textColIndices, [1, 6]);
        });
        exampleSheet.addRow([]);
        const exampleNote = exampleSheet.addRow([
            "",
            "Sheet ini hanya contoh cara mengisi data divisi. Sheet ini TIDAK ikut diimpor. Isi data asli di sheet 'Template Import Divisi'.",
        ]);
        exampleNote.getCell(2).font = {
            name: "Calibri",
            size: 10,
            italic: true,
            bold: true,
            color: { argb: COLORS.SECTION_TEXT },
        };

        // ------------------------------------------------------------------
        // SHEET 3: Panduan (Chronological, Unambiguous Documentation)
        // ------------------------------------------------------------------
        const guideSheet = workbook.addWorksheet("Panduan", {
            views: [{ state: "frozen", ySplit: 1 }],
        });
        guideSheet.columns = [
            { header: "Kolom / Topik", key: "field", width: 32 },
            { header: "Sifat", key: "required", width: 22 },
            { header: "Ketentuan & Panduan Pengisian", key: "description", width: 82 },
        ];
        styleHeaderRow(guideSheet.getRow(1), 3);

        const guideRows = [
            {
                field: "SECTION: 1. ALUR TAMBAH DIVISI BARU MASSAL (URUTAN LANGKAH)",
                required: "Langkah 1 - 5",
                description:
                    "1. Isi data divisi pada sheet 'Template Import Divisi' mulai baris ke-2 (baris ke-1 adalah judul kolom). Lihat sheet 'Contoh Pengisian' sebagai acuan; sheet contoh tidak ikut diimpor.\n2. Kolom bertanda bintang (*) yaitu 'Nama Divisi*' wajib diisi dan harus unik.\n3. Kolom Deskripsi, Email Supervisor, Periode, dan Status Divisi bersifat opsional.\n4. Jika ingin langsung menugaskan Supervisor, isi 'Email Supervisor' dengan email akun ber-role Supervisor yang aktif dan belum membina divisi lain.\n5. Simpan file (.xlsx) -> buka modal Import di halaman Manajemen Divisi -> unggah file -> cek Pratinjau Perubahan -> klik 'Import Sekarang'.",
            },
            {
                field: "SECTION: 2. ALUR EDIT DATA DIVISI SECARA MASSAL",
                required: "Export -> Edit -> Import",
                description:
                    "1. Klik tombol 'Export Excel' di halaman Manajemen Divisi.\n2. Buka file hasil export -> edit data langsung pada sheet 'Data Divisi'.\n3. PENTING: JANGAN ubah kolom 'Nama Divisi' karena dipakai sebagai kunci pencocokan divisi.\n4. Unggah kembali file hasil export di modal Import -> periksa rincian perubahan tiap kolom di tabel Pratinjau -> klik 'Import Sekarang'.",
            },
            {
                field: "SECTION: 3. ATURAN NAMA DIVISI: TAMBAH BARU ATAU PERBARUI DATA",
                required: "Otomatis",
                description:
                    "Sistem memakai kolom Nama Divisi (tidak peka huruf besar/kecil) untuk menentukan apa yang terjadi pada setiap baris:\n- Nama Divisi BELUM terdaftar di sistem: data pada baris tersebut DITAMBAHKAN sebagai divisi baru.\n- Nama Divisi SUDAH terdaftar di sistem: data divisi tersebut DIPERBARUI (di-update) sesuai isi baris Excel.\n- Isi baris SAMA PERSIS dengan data di sistem: baris dilewati, tidak ada perubahan.\n- Nama Divisi yang sama ditulis lebih dari sekali dalam 1 file: ditolak. Pastikan setiap nama divisi hanya muncul satu kali.",
            },
            {
                field: "Nama Divisi*",
                required: "Wajib",
                description:
                    "Nama divisi yang unik (maks. 255 karakter). Nama belum terdaftar: ditambahkan sebagai divisi baru. Nama sudah terdaftar: data divisi tersebut diperbarui.",
            },
            {
                field: "Deskripsi",
                required: "Opsional",
                description:
                    "Penjelasan singkat tanggung jawab atau cakupan kerja divisi (maks. 1000 karakter).",
            },
            {
                field: "Email Supervisor",
                required: "Opsional",
                description:
                    "Email akun pengguna dengan role 'supervisor' yang akan membina divisi ini (kosongkan jika belum ada). 1 Supervisor hanya dapat membina 1 divisi; saat diperbarui, sistem otomatis menyinkronkan supervisor pembimbing ke seluruh anggota divisi.",
            },
            {
                field: "Periode",
                required: "Opsional",
                description:
                    "Periode atau batch divisi (maks. 50 karakter), contoh: 2026-Q1 atau Angkatan 15.",
            },
            {
                field: "Status Divisi",
                required: "Opsional (Default: Aktif)",
                description:
                    "Pilih dari dropdown: Aktif atau Nonaktif. Jika dikosongkan, otomatis Aktif. Divisi nonaktif membatasi presensi & logbook anggotanya.",
            },
            {
                field: "SECTION: 4. CATATAN KEAMANAN & INTEGRITAS DATA",
                required: "Penting",
                description:
                    "- Gunakan format Excel modern .xlsx (maksimal 5 MB).\n- Semua baris divalidasi menyeluruh sebelum disimpan (transaksi atomik: jika ada 1 baris error, seluruh batch batal disimpan agar data konsisten).\n- Perubahan Supervisor di Excel otomatis menyinkronkan kolom division_id Supervisor dan supervisor_id seluruh Karyawan anggota divisi terkait.",
            },
        ];

        guideRows.forEach((item, idx) => {
            const isSection = item.field.startsWith("SECTION:");
            const row = guideSheet.addRow({
                field: isSection ? item.field.replace("SECTION:", "").trim() : item.field,
                required: item.required,
                description: item.description,
            });
            const wrappedLines = String(item.description)
                .split("\n")
                .reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 90)), 0);
            row.height = Math.max(isSection ? 60 : 32, wrappedLines * 15 + 8);
            for (let c = 1; c <= 3; c++) {
                const cell = row.getCell(c);
                cell.border = THIN_BORDER;
                cell.alignment = {
                    vertical: "top",
                    horizontal: c === 2 ? "center" : "left",
                    wrapText: true,
                };
                if (isSection) {
                    cell.font = {
                        name: "Calibri",
                        size: 10,
                        bold: true,
                        color: { argb: COLORS.SECTION_TEXT },
                    };
                    cell.fill = {
                        type: "pattern",
                        pattern: "solid",
                        fgColor: { argb: COLORS.SECTION_BG },
                    };
                } else {
                    cell.font = {
                        name: "Calibri",
                        size: 10,
                        bold: c === 1,
                        color: { argb: "FF1E293B" },
                    };
                    if (idx % 2 === 1) {
                        cell.fill = {
                            type: "pattern",
                            pattern: "solid",
                            fgColor: { argb: COLORS.ZEBRA_BG },
                        };
                    }
                }
            }
        });

        return workbook;
    }

    /**
     * Export divisions to clean, round-trip safe 2-sheet Excel workbook:
     * - Sheet 1 ("Data Divisi"): Pure structured table (no footer rows mixed into data,
     *   empty cells left blank instead of "-", ready for Export -> Edit -> Import).
     * - Sheet 2 ("Ringkasan Export"): Executive KPI summary, applied filters, and export timestamp.
     */
    async exportDivisions(filters = {}) {
        try {
            const whereClause = {};
            if (filters.is_active !== undefined) {
                whereClause.is_active = filters.is_active;
            }
            if (filters.periode) {
                whereClause.periode = filters.periode;
            }
            if (filters.has_supervisor === "yes") {
                whereClause.supervisor_id = { [Op.ne]: null };
            } else if (filters.has_supervisor === "no") {
                whereClause.supervisor_id = null;
            }

            const rawDivisions = await Division.findAll({
                where: whereClause,
                include: [
                    {
                        model: User,
                        as: "supervisor",
                        attributes: ["id", "name", "email"],
                        required: false,
                    },
                    {
                        model: User,
                        as: "members",
                        attributes: ["id", "role", "is_active"],
                        required: false,
                    },
                ],
                order: [["name", "ASC"]],
            });

            const q = filters.search ? String(filters.search).trim().toLowerCase() : "";
            const divisions = q
                ? rawDivisions.filter(
                      (d) =>
                          d.name?.toLowerCase().includes(q) ||
                          d.description?.toLowerCase().includes(q) ||
                          d.supervisor?.name?.toLowerCase().includes(q) ||
                          d.supervisor?.email?.toLowerCase().includes(q),
                  )
                : rawDivisions;

            const workbook = new ExcelJS.Workbook();
            workbook.creator = "Sistem Presensi & Logbook";
            workbook.created = new Date();

            // --------------------------------------------------------------
            // SHEET 1: Data Divisi (Pure Table, Round-Trip Re-Import Safe)
            // --------------------------------------------------------------
            const ws = workbook.addWorksheet("Data Divisi", {
                views: [{ state: "frozen", ySplit: 1 }],
            });

            const columns = [
                { header: "No", key: "no", width: 6 },
                { header: "Nama Divisi", key: "name", width: 28 },
                { header: "Deskripsi", key: "description", width: 42 },
                { header: "Email Supervisor", key: "supervisor_email", width: 30 },
                { header: "Nama Supervisor", key: "supervisor_name", width: 26 },
                { header: "Periode", key: "periode", width: 16 },
                { header: "Jumlah Anggota", key: "member_count", width: 16 },
                { header: "Status Divisi", key: "is_active", width: 15 },
                { header: "Tanggal Dibuat", key: "created_at", width: 18 },
                { header: "Terakhir Update", key: "updated_at", width: 18 },
            ];
            ws.columns = columns;

            columns.forEach((col, idx) => {
                if (TEXT_FORMAT_KEYS.has(col.key)) {
                    ws.getColumn(idx + 1).numFmt = "@";
                }
            });

            styleHeaderRow(ws.getRow(1), columns.length);
            ws.autoFilter = {
                from: { row: 1, column: 1 },
                to: { row: 1, column: columns.length },
            };

            const textColIndices = columns
                .map((c, idx) => (TEXT_FORMAT_KEYS.has(c.key) ? idx + 1 : null))
                .filter(Boolean);

            let totalMembers = 0;

            divisions.forEach((div, index) => {
                const supId = div.supervisor?.id || div.supervisor_id;
                const memberCount = (div.members || []).filter(
                    (m) => m.role !== "supervisor" && m.id !== supId,
                ).length;
                totalMembers += memberCount;

                const row = ws.addRow({
                    no: index + 1,
                    name: div.name || "",
                    description: div.description || "",
                    supervisor_email: div.supervisor?.email || "",
                    supervisor_name: div.supervisor?.name || "",
                    periode: div.periode || "",
                    member_count: memberCount,
                    is_active: div.is_active ? "Aktif" : "Nonaktif",
                    created_at: formatDateTimeID(div.created_at),
                    updated_at: formatDateTimeID(div.updated_at),
                });

                styleDataRow(row, columns.length, index % 2 === 1, textColIndices, [
                    1, 7, 8, 9, 10,
                ]);

                const statusCell = row.getCell(8);
                if (div.is_active) {
                    statusCell.font = {
                        name: "Calibri",
                        size: 10,
                        bold: true,
                        color: { argb: COLORS.SUCCESS_TEXT },
                    };
                    statusCell.fill = {
                        type: "pattern",
                        pattern: "solid",
                        fgColor: { argb: COLORS.SUCCESS_BG },
                    };
                } else {
                    statusCell.font = {
                        name: "Calibri",
                        size: 10,
                        bold: true,
                        color: { argb: COLORS.MUTED_TEXT },
                    };
                    statusCell.fill = {
                        type: "pattern",
                        pattern: "solid",
                        fgColor: { argb: COLORS.MUTED_BG },
                    };
                }
            });

            // --------------------------------------------------------------
            // SHEET 2: Ringkasan Export
            // --------------------------------------------------------------
            const summarySheet = workbook.addWorksheet("Ringkasan Export");
            summarySheet.columns = [
                { header: "Informasi", key: "label", width: 32 },
                { header: "Nilai", key: "value", width: 50 },
            ];
            styleHeaderRow(summarySheet.getRow(1), 2);

            const activeCount = divisions.filter((d) => d.is_active).length;
            const withoutSupCount = divisions.filter((d) => !d.supervisor_id).length;

            const activeFiltersDesc = [];
            if (filters.periode) activeFiltersDesc.push(`Periode: ${filters.periode}`);
            if (filters.is_active !== undefined) {
                activeFiltersDesc.push(`Status: ${filters.is_active ? "Aktif" : "Nonaktif"}`);
            }
            if (filters.has_supervisor === "yes") {
                activeFiltersDesc.push("Supervisor: Sudah Ada");
            } else if (filters.has_supervisor === "no") {
                activeFiltersDesc.push("Supervisor: Belum Ada");
            }
            if (filters.search) activeFiltersDesc.push(`Pencarian: "${filters.search}"`);

            const summaryData = [
                { label: "Waktu Export", value: formatDateTimeID(new Date()) },
                {
                    label: "Filter Aktif",
                    value:
                        activeFiltersDesc.length > 0
                            ? activeFiltersDesc.join(" | ")
                            : "Semua Divisi (Tanpa Filter)",
                },
                { label: "Total Divisi Diekspor", value: divisions.length },
                { label: "Divisi Aktif", value: activeCount },
                { label: "Divisi Nonaktif", value: divisions.length - activeCount },
                { label: "Divisi Tanpa Supervisor", value: withoutSupCount },
                { label: "Total Anggota Terdaftar", value: totalMembers },
                {
                    label: "Catatan Smart Re-Import",
                    value: "Anda dapat mengedit data langsung di sheet 'Data Divisi' (jangan ubah Nama Divisi) lalu mengunggah ulang file ini di menu Import Excel Manajemen Divisi.",
                },
            ];

            summaryData.forEach((item, idx) => {
                const row = summarySheet.addRow(item);
                row.height = idx === summaryData.length - 1 ? 42 : 22;
                for (let c = 1; c <= 2; c++) {
                    const cell = row.getCell(c);
                    cell.border = THIN_BORDER;
                    cell.font = {
                        name: "Calibri",
                        size: 10,
                        bold: c === 1 || idx === 2,
                        color: { argb: idx === 2 && c === 2 ? COLORS.ACCENT_BLUE : "FF1E293B" },
                    };
                    cell.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
                    if (idx % 2 === 1) {
                        cell.fill = {
                            type: "pattern",
                            pattern: "solid",
                            fgColor: { argb: COLORS.ZEBRA_BG },
                        };
                    }
                }
            });

            return workbook;
        } catch (error) {
            console.error("Export divisions error:", error);
            throw new Error(`Gagal mengekspor data divisi: ${error.message}`);
        }
    }

    /**
     * Import divisions from Excel (.xlsx) with:
     * - Automatic Smart Upsert by Nama Divisi (case-insensitive)
     * - Dry-run preview (dryRun=true) returning per-row action, exact field diffs, & warnings
     * - Strict 1-supervisor-per-division guard (in-file & across DB)
     * - Automatic atomic sync of Division.supervisor_id, Supervisor.division_id, & members' supervisor_id
     */
    async importDivisionsFromExcel(fileBuffer, options = {}) {
        try {
            const dryRun = Boolean(options?.dryRun);

            const workbook = new ExcelJS.Workbook();
            try {
                await workbook.xlsx.load(fileBuffer);
            } catch {
                return {
                    success: false,
                    message:
                        "File tidak dapat dibaca. Pastikan file berformat Excel modern (.xlsx) dan tidak rusak/terproteksi password.",
                };
            }

            const worksheet =
                workbook.getWorksheet("Template Import Divisi") ||
                workbook.getWorksheet("Data Divisi") ||
                workbook.worksheets[0];

            if (!worksheet) {
                return {
                    success: false,
                    message: "Sheet data tidak ditemukan dalam file Excel.",
                };
            }

            const headerMap = {};
            const headerRow = worksheet.getRow(1);
            headerRow.eachCell((cell, colNumber) => {
                const raw = extractCellValue(cell);
                if (raw) {
                    const key = normalizeHeaderName(raw);
                    if (key && !headerMap[key]) {
                        headerMap[key] = colNumber;
                    }
                }
            });

            const getCol = (aliases) => {
                for (const alias of aliases) {
                    if (headerMap[alias]) return headerMap[alias];
                }
                return null;
            };

            const colMap = {
                no: getCol(["no", "nomor"]),
                name: getCol(["nama divisi", "divisi", "nama", "name"]),
                description: getCol(["deskripsi", "keterangan", "description"]),
                supervisor_email: getCol([
                    "email supervisor",
                    "supervisor email",
                    "email pembimbing",
                    "email spv",
                ]),
                periode: getCol(["periode", "periode / batch", "periode/batch", "batch"]),
                is_active: getCol(["status divisi", "status", "status aktif"]),
            };

            if (!colMap.name) {
                return {
                    success: false,
                    message:
                        "Kolom 'Nama Divisi' tidak ditemukan pada baris header Excel. Unduh template terbaru terlebih dahulu.",
                };
            }

            const readCol = (row, key) => {
                const colIdx = colMap[key];
                if (!colIdx) return undefined;
                return extractCellValue(row.getCell(colIdx));
            };

            const [allDivisions, allSupervisors] = await Promise.all([
                Division.findAll({
                    attributes: [
                        "id",
                        "name",
                        "description",
                        "supervisor_id",
                        "periode",
                        "is_active",
                    ],
                }),
                User.findAll({
                    where: { role: "supervisor" },
                    attributes: ["id", "name", "email", "division_id", "is_active"],
                }),
            ]);

            const existingDivByLowerName = new Map(
                allDivisions.map((d) => [String(d.name).toLowerCase().trim(), d]),
            );
            const supervisorByEmail = new Map(
                allSupervisors.map((s) => [String(s.email).toLowerCase().trim(), s]),
            );
            const supervisorById = new Map(
                allSupervisors.map((s) => [Number(s.id), s]),
            );

            const actionableRows = [];
            const previewRows = [];
            const errors = [];
            const warnings = [];
            const seenDivNames = new Map(); // lowerName -> firstRowIndex

            let toCreateCount = 0;
            let toUpdateCount = 0;
            let unchangedCount = 0;

            const hasCol = (k) => Boolean(colMap[k]);

            worksheet.eachRow((row, rowIndex) => {
                if (rowIndex <= 1) return;

                const rawName = cleanCellText(readCol(row, "name"), 255);
                const rawDesc = cleanCellText(readCol(row, "description"), 1000);
                const rawSupEmailVal = cleanCellText(readCol(row, "supervisor_email"), 190);
                const cleanSupEmail = rawSupEmailVal ? rawSupEmailVal.toLowerCase() : null;
                const rawPeriode = cleanCellText(readCol(row, "periode"), 50);
                const rawStatusCell = readCol(row, "is_active");
                const normalizedStatus = hasCol("is_active")
                    ? normalizeStatus(rawStatusCell)
                    : undefined;

                // Skip completely blank rows
                if (!rawName && !rawDesc && !cleanSupEmail && !rawPeriode && !rawStatusCell) {
                    return;
                }

                const rowErrors = [];

                if (!rawName) {
                    rowErrors.push("Nama Divisi wajib diisi");
                } else {
                    const lowerName = rawName.toLowerCase();
                    if (seenDivNames.has(lowerName)) {
                        rowErrors.push(
                            `Nama Divisi '${rawName}' duplikat di dalam file (sama dengan baris ${seenDivNames.get(lowerName)})`,
                        );
                    } else {
                        seenDivNames.set(lowerName, rowIndex);
                    }
                }

                if (hasCol("is_active") && normalizedStatus === null) {
                    rowErrors.push(
                        `Status '${rawStatusCell}' tidak valid (gunakan: Aktif atau Nonaktif)`,
                    );
                }

                const existingDiv = rawName
                    ? existingDivByLowerName.get(rawName.toLowerCase())
                    : null;
                const isExisting = Boolean(existingDiv);

                // Resolve Supervisor Email
                let nextSupervisorId = isExisting
                    ? existingDiv.supervisor_id
                        ? Number(existingDiv.supervisor_id)
                        : null
                    : null;

                if (hasCol("supervisor_email")) {
                    if (!cleanSupEmail) {
                        nextSupervisorId = null;
                    } else if (!EMAIL_RE.test(cleanSupEmail)) {
                        rowErrors.push(`Format Email Supervisor '${rawSupEmailVal}' tidak valid`);
                    } else {
                        const matchedSup = supervisorByEmail.get(cleanSupEmail);
                        if (!matchedSup) {
                            rowErrors.push(
                                `Supervisor dengan email '${rawSupEmailVal}' tidak ditemukan (pastikan akun terdaftar dengan role supervisor)`,
                            );
                        } else if (matchedSup.is_active === false) {
                            rowErrors.push(
                                `Supervisor '${matchedSup.name}' (${cleanSupEmail}) berstatus Nonaktif`,
                            );
                        } else {
                            nextSupervisorId = Number(matchedSup.id);
                        }
                    }
                }

                if (rowErrors.length > 0) {
                    errors.push({
                        row: rowIndex,
                        name: rawName || "-",
                        email: cleanSupEmail || "-",
                        errors: rowErrors,
                    });
                    previewRows.push({
                        row: rowIndex,
                        action: "error",
                        name: rawName || "-",
                        email: cleanSupEmail || "-",
                        detail: rowErrors.join("; "),
                    });
                    return;
                }

                if (isExisting) {
                    const candidate = {
                        name: rawName,
                        description: hasCol("description")
                            ? rawDesc
                            : cleanCellText(existingDiv.description, 1000),
                        supervisor_id: nextSupervisorId,
                        periode: hasCol("periode")
                            ? rawPeriode
                            : cleanCellText(existingDiv.periode, 50),
                        is_active: hasCol("is_active")
                            ? Boolean(normalizedStatus)
                            : Boolean(existingDiv.is_active),
                    };

                    const changes = [];
                    const oldDesc = cleanCellText(existingDiv.description, 1000);
                    if (oldDesc !== candidate.description) {
                        changes.push("Deskripsi: Diperbarui");
                    }
                    const oldSupId = existingDiv.supervisor_id
                        ? Number(existingDiv.supervisor_id)
                        : null;
                    if (oldSupId !== candidate.supervisor_id) {
                        const oldLabel = oldSupId
                            ? supervisorById.get(oldSupId)?.name || `#${oldSupId}`
                            : "(kosong)";
                        const newLabel = candidate.supervisor_id
                            ? supervisorById.get(candidate.supervisor_id)?.name ||
                              `#${candidate.supervisor_id}`
                            : "(kosong)";
                        changes.push(`Supervisor: ${oldLabel} -> ${newLabel}`);
                    }
                    const oldPeriode = cleanCellText(existingDiv.periode, 50);
                    if (oldPeriode !== candidate.periode) {
                        changes.push(
                            `Periode: ${oldPeriode || "(kosong)"} -> ${candidate.periode || "(kosong)"}`,
                        );
                    }
                    if (Boolean(existingDiv.is_active) !== candidate.is_active) {
                        changes.push(
                            `Status: ${existingDiv.is_active ? "Aktif" : "Nonaktif"} -> ${candidate.is_active ? "Aktif" : "Nonaktif"}`,
                        );
                    }

                    if (changes.length === 0) {
                        unchangedCount++;
                        previewRows.push({
                            row: rowIndex,
                            action: "unchanged",
                            name: existingDiv.name,
                            email: oldSupId
                                ? supervisorById.get(oldSupId)?.email || "-"
                                : "Tanpa Supervisor",
                            detail: "Tidak ada perubahan data",
                        });
                        return;
                    }

                    toUpdateCount++;
                    actionableRows.push({
                        rowIndex,
                        isUpdate: true,
                        existingDiv,
                        data: candidate,
                    });
                    previewRows.push({
                        row: rowIndex,
                        action: "update",
                        name: candidate.name,
                        email: candidate.supervisor_id
                            ? supervisorById.get(candidate.supervisor_id)?.email || "-"
                            : "Tanpa Supervisor",
                        detail: changes.join(" • "),
                    });
                    return;
                }

                // New Division
                const newData = {
                    name: rawName,
                    description: rawDesc,
                    supervisor_id: nextSupervisorId,
                    periode: rawPeriode,
                    is_active: hasCol("is_active") ? Boolean(normalizedStatus) : true,
                };

                toCreateCount++;
                actionableRows.push({
                    rowIndex,
                    isUpdate: false,
                    existingDiv: null,
                    data: newData,
                });
                previewRows.push({
                    row: rowIndex,
                    action: "create",
                    name: newData.name,
                    email: newData.supervisor_id
                        ? supervisorById.get(newData.supervisor_id)?.email || "-"
                        : "Tanpa Supervisor",
                    detail: newData.supervisor_id
                        ? `Divisi baru dengan Supervisor ${supervisorById.get(newData.supervisor_id)?.name}`
                        : "Divisi baru siap ditambahkan",
                });
            });

            if (previewRows.length === 0 && errors.length === 0) {
                return {
                    success: false,
                    message:
                        "Sheet 'Template Import Divisi' masih kosong. Isi minimal 1 baris data divisi di bawah judul kolom (sheet 'Contoh Pengisian' hanya acuan dan tidak ikut diimpor).",
                };
            }

            // Cross-row 1-supervisor-per-division guard
            const releasedSupIds = new Set();
            actionableRows.forEach(({ isUpdate, existingDiv, data }) => {
                if (
                    isUpdate &&
                    existingDiv.supervisor_id &&
                    Number(data.supervisor_id || 0) !== Number(existingDiv.supervisor_id)
                ) {
                    releasedSupIds.add(Number(existingDiv.supervisor_id));
                }
            });

            const claimedSupIds = new Map(); // supId -> { rowIndex, divName }
            actionableRows.forEach(({ rowIndex, isUpdate, existingDiv, data }) => {
                if (!data.supervisor_id) return;
                const supId = Number(data.supervisor_id);
                const sup = supervisorById.get(supId);

                let conflictMsg = null;
                if (claimedSupIds.has(supId)) {
                    const first = claimedSupIds.get(supId);
                    conflictMsg = `Supervisor '${sup?.name}' sudah ditugaskan ke divisi '${first.divName}' di baris ${first.rowIndex}`;
                } else if (
                    sup?.division_id &&
                    (!isUpdate || Number(sup.division_id) !== Number(existingDiv.id)) &&
                    !releasedSupIds.has(supId)
                ) {
                    const occupiedDiv = allDivisions.find(
                        (d) => Number(d.id) === Number(sup.division_id),
                    );
                    conflictMsg = `Supervisor '${sup.name}' sudah membina divisi '${occupiedDiv?.name || `#${sup.division_id}`}'`;
                }

                if (conflictMsg) {
                    errors.push({
                        row: rowIndex,
                        name: data.name,
                        email: sup?.email || "-",
                        errors: [conflictMsg],
                    });
                    const pRow = previewRows.find((p) => p.row === rowIndex);
                    if (pRow) {
                        if (pRow.action === "create") toCreateCount = Math.max(0, toCreateCount - 1);
                        if (pRow.action === "update") toUpdateCount = Math.max(0, toUpdateCount - 1);
                        pRow.action = "error";
                        pRow.detail = conflictMsg;
                    }
                    return;
                }

                claimedSupIds.set(supId, { rowIndex, divName: data.name });
            });

            errors.sort((a, b) => (a.row || 0) - (b.row || 0));

            const summary = {
                total: previewRows.length,
                toCreate: toCreateCount,
                toUpdate: toUpdateCount,
                unchanged: unchangedCount,
                errorsCount: errors.length,
            };

            if (dryRun) {
                return {
                    success: errors.length === 0,
                    dryRun: true,
                    message:
                        errors.length > 0
                            ? `Pratinjau menemukan ${errors.length} baris tidak valid. Perbaiki Excel sebelum mengimpor.`
                            : toCreateCount + toUpdateCount === 0
                              ? "Pratinjau selesai: tidak ada divisi baru atau perubahan untuk disimpan."
                              : `Pratinjau siap: ${toCreateCount} baru, ${toUpdateCount} diperbarui${unchangedCount ? `, ${unchangedCount} sama` : ""}.`,
                    data: {
                        summary,
                        warnings: warnings.slice(0, 20),
                        previewRows: previewRows.slice(0, 200),
                    },
                    errors,
                };
            }

            if (errors.length > 0) {
                return {
                    success: false,
                    message: `Ditemukan ${errors.length} baris tidak valid. Tidak ada data yang disimpan.`,
                    data: { summary, warnings: warnings.slice(0, 20) },
                    errors,
                };
            }

            if (actionableRows.length === 0) {
                return {
                    success: true,
                    message: `Tidak ada perubahan baru (${unchangedCount} tidak berubah).`,
                    data: {
                        count: 0,
                        created: 0,
                        updated: 0,
                        unchanged: unchangedCount,
                        divisions: [],
                    },
                };
            }

            // --------------------------------------------------------------
            // ATOMIC TRANSACTION: Save divisions & sync Supervisor + Members
            // --------------------------------------------------------------
            const sequelize = Division.sequelize;
            let createdCount = 0;
            let updatedCount = 0;
            const savedDivisions = [];

            await sequelize.transaction(async (t) => {
                const now = new Date();

                // Pass 1: Release old supervisors that are being detached/reassigned
                for (const item of actionableRows) {
                    if (
                        item.isUpdate &&
                        item.existingDiv.supervisor_id &&
                        Number(item.data.supervisor_id || 0) !==
                            Number(item.existingDiv.supervisor_id)
                    ) {
                        await User.update(
                            { division_id: null, supervisor_division_assigned_at: null },
                            {
                                where: { id: item.existingDiv.supervisor_id },
                                transaction: t,
                            },
                        );
                    }
                }

                // Pass 2: Upsert divisions
                for (const item of actionableRows) {
                    const { isUpdate, existingDiv, data } = item;
                    if (isUpdate) {
                        await Division.update(
                            {
                                description: data.description,
                                supervisor_id: data.supervisor_id,
                                periode: data.periode,
                                is_active: data.is_active,
                            },
                            { where: { id: existingDiv.id }, transaction: t },
                        );
                        updatedCount++;
                        savedDivisions.push({
                            id: existingDiv.id,
                            name: existingDiv.name,
                            supervisor_id: data.supervisor_id,
                            action: "updated",
                        });
                    } else {
                        const created = await Division.create(
                            {
                                name: data.name,
                                description: data.description,
                                supervisor_id: data.supervisor_id,
                                periode: data.periode,
                                is_active: data.is_active,
                                is_active_periode: true,
                            },
                            { transaction: t },
                        );
                        createdCount++;
                        savedDivisions.push({
                            id: created.id,
                            name: created.name,
                            supervisor_id: data.supervisor_id,
                            action: "created",
                        });
                    }
                }

                // Pass 3: Sync new supervisors' division_id & all division members' supervisor_id
                for (const d of savedDivisions) {
                    if (d.supervisor_id) {
                        await User.update(
                            {
                                division_id: d.id,
                                supervisor_division_assigned_at: now,
                            },
                            { where: { id: d.supervisor_id }, transaction: t },
                        );
                    }
                    await User.update(
                        { supervisor_id: d.supervisor_id || null },
                        {
                            where: { division_id: d.id, role: "user" },
                            transaction: t,
                        },
                    );
                }
            });

            const msgParts = [];
            if (createdCount > 0) msgParts.push(`${createdCount} baru`);
            if (updatedCount > 0) msgParts.push(`${updatedCount} diperbarui`);
            if (unchangedCount > 0) msgParts.push(`${unchangedCount} tidak berubah`);

            return {
                success: true,
                message: `Import divisi selesai: ${msgParts.join(", ")}.`,
                data: {
                    count: savedDivisions.length,
                    created: createdCount,
                    updated: updatedCount,
                    unchanged: unchangedCount,
                    divisions: savedDivisions.slice(0, 10),
                },
            };
        } catch (error) {
            console.error("Import divisions error:", error);
            return {
                success: false,
                message: "Terjadi kesalahan saat mengimpor data divisi.",
                error: error.message,
            };
        }
    }
}

export default new ImportExportDivisionService();

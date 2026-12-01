import ExcelJS from "exceljs";
import bcrypt from "bcryptjs";
import { Op } from "sequelize";
import models from "../models/index.js";

const { User, Division } = models;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_ROLES = ["user", "supervisor", "admin"];
const VALID_SUMBER_MAGANG = ["kampus", "pemerintah", "swasta", "internal", "umum"];

const ROLE_DISPLAY = {
    user: "Karyawan",
    supervisor: "Supervisor",
    admin: "Admin",
};

const SUMBER_DISPLAY = {
    kampus: "Kampus",
    pemerintah: "Pemerintah",
    swasta: "Swasta",
    internal: "Internal",
    umum: "Umum",
};

// Palette consistent with app brand (WCAG AA contrast)
const COLORS = {
    HEADER_BG: "FF1B4F72",
    HEADER_TEXT: "FFFFFFFF",
    SUBHEADER_BG: "FFEAF2F8",
    ZEBRA_BG: "FFF8FAFC",
    SECTION_BG: "FFFEF3C7",
    SECTION_TEXT: "FF78350F",
    ACCENT_BLUE: "FF0B6CA8",
    BORDER: "FFD5DDE5",
    SUCCESS_BG: "FFECFDF5",
    SUCCESS_TEXT: "FF047857",
    MUTED_BG: "FFF1F5F9",
    MUTED_TEXT: "FF475569",
    WARN_TEXT: "FFB45309",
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
        .replace(/\(khusus karyawan\)/gi, "")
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

const normalizeRole = (input) => {
    if (!input) return null;
    const n = String(input).toLowerCase().trim();
    if (VALID_ROLES.includes(n)) return n;

    const map = {
        user: ["users", "member", "staff", "employee", "karyawan", "peserta", "magang", "intern"],
        supervisor: ["spv", "supv", "supervisors", "pembimbing", "lead", "manager", "manajer"],
        admin: ["administrator", "admn", "admins", "root", "superadmin", "super admin"],
    };
    for (const [role, aliases] of Object.entries(map)) {
        if (aliases.includes(n)) return role;
    }
    return null;
};

const normalizeSumberMagang = (input) => {
    if (!input) return null;
    const n = String(input).toLowerCase().trim();
    if (n === "-" || n === "--") return null;
    if (VALID_SUMBER_MAGANG.includes(n)) return n;

    const map = {
        kampus: ["campus", "kampous", "kampuss", "kmpus", "universitas", "kuliah", "sekolah", "smk"],
        pemerintah: ["pemrintah", "pemerintahan", "pemda", "govt", "government", "instansi"],
        swasta: ["swata", "private", "privat", "perusahaan"],
        internal: ["intern", "intenal", "intrnal"],
        umum: ["ummum", "public", "publik", "mandiri"],
    };
    for (const [key, aliases] of Object.entries(map)) {
        if (aliases.includes(n)) return key;
    }
    return null;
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
    return null; // Invalid status value
};

const styleHeaderRow = (row, colCount) => {
    row.height = 28;
    for (let c = 1; c <= colCount; c++) {
        const cell = row.getCell(c);
        cell.font = { name: "Calibri", size: 11, bold: true, color: { argb: COLORS.HEADER_TEXT } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.HEADER_BG } };
        cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
        cell.border = THIN_BORDER;
    }
};

const styleDataRow = (row, colCount, isEven, textCols = [], centerCols = []) => {
    row.height = 22;
    for (let c = 1; c <= colCount; c++) {
        const cell = row.getCell(c);
        cell.font = { name: "Calibri", size: 10, color: { argb: "FF1E293B" } };
        if (isEven) {
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.ZEBRA_BG } };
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

// Columns that must NEVER trigger Excel scientific notation or drop leading zeroes
const TEXT_FORMAT_KEYS = new Set(["nip", "phone", "password", "periode"]);

class ImportExportUserService {
    /**
     * Generate industry-grade Excel template for user import:
     * - Sheet 1 ("Template Import User"): Frozen header, dropdown validations (Role, Divisi, Sumber Magang, Status),
     *   text-formatted NIP/Telepon columns, and role-consistent example rows using real active divisions.
     * - Sheet 2 ("Daftar Divisi"): Live snapshot of divisions from DB (referenced by dropdown validation).
     * - Sheet 3 ("Panduan"): Clear, up-to-date field rules and Smart Export -> Edit -> Import guide.
     */
    async generateUserTemplate() {
        const workbook = new ExcelJS.Workbook();
        workbook.creator = "Sistem Presensi & Logbook";
        workbook.created = new Date();

        // Fetch live divisions from DB for accurate examples & dropdown reference
        const divisions = await Division.findAll({
            include: [
                {
                    model: User,
                    as: "supervisor",
                    attributes: ["id", "name", "email"],
                },
            ],
            order: [
                ["is_active", "DESC"],
                ["name", "ASC"],
            ],
        });

        const activeDivisions = divisions.filter((d) => d.is_active);
        const freeActiveDiv = activeDivisions.find((d) => !d.supervisor_id) || activeDivisions[0] || divisions[0];
        const sampleUserDivName = activeDivisions[0]?.name || divisions[0]?.name || "";
        const sampleSupDivName =
            freeActiveDiv && !freeActiveDiv.supervisor_id ? freeActiveDiv.name : "";

        // ------------------------------------------------------------------
        // SHEET 1: Template Import User (20 consistent columns)
        // ------------------------------------------------------------------
        const ws = workbook.addWorksheet("Template Import User", {
            views: [{ state: "frozen", ySplit: 1 }],
        });

        const columns = [
            { header: "No", key: "no", width: 6 },
            { header: "Nama Lengkap*", key: "name", width: 26 },
            { header: "Email*", key: "email", width: 30 },
            { header: "Password*", key: "password", width: 18 },
            { header: "NIP / Nomor Induk*", key: "nip", width: 22 },
            { header: "Posisi / Jabatan*", key: "position", width: 24 },
            { header: "Nomor Telepon*", key: "phone", width: 18 },
            { header: "Alamat Domisili", key: "address", width: 34 },
            { header: "Role*", key: "role", width: 14 },
            { header: "Divisi", key: "division", width: 24 },
            { header: "Periode", key: "periode", width: 16 },
            { header: "Sumber Magang", key: "sumber_magang", width: 18 },
            { header: "Status Akun", key: "is_active", width: 14 },
            { header: "Bio", key: "bio", width: 32 },
            { header: "LinkedIn", key: "linkedin", width: 24 },
            { header: "Instagram", key: "instagram", width: 20 },
            { header: "Telegram", key: "telegram", width: 20 },
            { header: "GitHub", key: "github", width: 22 },
            { header: "Twitter / X", key: "twitter", width: 20 },
            { header: "Facebook", key: "facebook", width: 22 },
        ];
        ws.columns = columns;

        // Pre-format text columns so NIP/Telepon never convert to scientific notation or lose leading 0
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

        // 3 role-consistent example rows (Karyawan, Supervisor, Admin)
        const exampleRows = [
            {
                no: 1,
                name: "Budi Santoso",
                email: "budi.santoso@example.com",
                password: "Password123!",
                nip: "202601001",
                position: "Web Developer Intern",
                phone: "081234567890",
                address: "Jl. Sudirman No. 123, Jakarta",
                role: "user",
                division: sampleUserDivName,
                periode: "2026-Q1",
                sumber_magang: "kampus",
                is_active: "Aktif",
                bio: "Fokus pengembangan antarmuka web modern.",
                linkedin: "linkedin.com/in/budisantoso",
                instagram: "@budisantoso",
                telegram: "@budisantoso",
                github: "github.com/budisantoso",
                twitter: "",
                facebook: "",
            },
            {
                no: 2,
                name: "Siti Rahayu",
                email: "siti.rahayu@example.com",
                password: "Password456!",
                nip: "SPV-2026001",
                position: "Lead Engineer",
                phone: "089876543210",
                address: "Komp. Merdeka Blok A/5, Bandung",
                role: "supervisor",
                division: sampleSupDivName,
                periode: "",
                sumber_magang: "",
                is_active: "Aktif",
                bio: "Pembimbing teknis tim engineering.",
                linkedin: "",
                instagram: "",
                telegram: "",
                github: "",
                twitter: "",
                facebook: "",
            },
            {
                no: 3,
                name: "Ahmad Wijaya",
                email: "ahmad.wijaya@example.com",
                password: "Password789!",
                nip: "ADM-2026001",
                position: "System Administrator",
                phone: "085612349876",
                address: "Jl. Diponegoro No. 45, Surabaya",
                role: "admin",
                division: "",
                periode: "",
                sumber_magang: "",
                is_active: "Aktif",
                bio: "Pengelola sistem dan konfigurasi operasional.",
                linkedin: "",
                instagram: "",
                telegram: "",
                github: "",
                twitter: "",
                facebook: "",
            },
        ];

        const textColIndices = columns
            .map((c, idx) => (TEXT_FORMAT_KEYS.has(c.key) ? idx + 1 : null))
            .filter(Boolean);

        // Example rows live in a separate read-only reference sheet, so the input sheet
        // starts empty and admins never need to delete sample data before importing.
        const exampleSheet = workbook.addWorksheet("Contoh Pengisian", {
            views: [{ state: "frozen", ySplit: 1 }],
            properties: { tabColor: { argb: "FFF59E0B" } },
        });
        exampleSheet.columns = columns.map((c) => ({ ...c }));
        styleHeaderRow(exampleSheet.getRow(1), columns.length);
        exampleRows.forEach((data, idx) => {
            const row = exampleSheet.addRow(data);
            styleDataRow(row, columns.length, idx % 2 === 1, textColIndices, [1, 9, 13]);
        });
        exampleSheet.addRow([]);
        const exampleNote = exampleSheet.addRow([
            "",
            "Sheet ini hanya contoh cara mengisi untuk role Karyawan (user), Supervisor, dan Admin. Sheet ini TIDAK ikut diimpor. Isi data asli di sheet 'Template Import User'.",
        ]);
        exampleNote.getCell(2).font = {
            name: "Calibri",
            size: 10,
            italic: true,
            bold: true,
            color: { argb: COLORS.SECTION_TEXT },
        };

        // Apply native Excel dropdown Data Validation on rows 2..500 of Sheet 1
        const maxValidationRow = 500;
        for (let r = 2; r <= maxValidationRow; r++) {
            // Col 9 = Role
            ws.getCell(r, 9).dataValidation = {
                type: "list",
                allowBlank: false,
                formulae: ['"user,supervisor,admin"'],
                showErrorMessage: true,
                errorTitle: "Role Tidak Valid",
                error: "Pilih salah satu: user, supervisor, atau admin.",
            };
            // Col 12 = Sumber Magang
            ws.getCell(r, 12).dataValidation = {
                type: "list",
                allowBlank: true,
                formulae: ['"kampus,pemerintah,swasta,internal,umum"'],
                showErrorMessage: true,
                errorTitle: "Sumber Magang Tidak Valid",
                error: "Pilih salah satu: kampus, pemerintah, swasta, internal, atau umum (wajib untuk role user).",
            };
            // Col 13 = Status Akun
            ws.getCell(r, 13).dataValidation = {
                type: "list",
                allowBlank: true,
                formulae: ['"Aktif,Nonaktif"'],
                showErrorMessage: true,
                errorTitle: "Status Tidak Valid",
                error: "Pilih Aktif atau Nonaktif.",
            };
        }

        // ------------------------------------------------------------------
        // SHEET 3: Panduan (Accurate, Up-to-date, Role-Aware Documentation)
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
                field: "SECTION: 1. ALUR TAMBAH USER BARU MASSAL (URUTAN LANGKAH)",
                required: "Langkah 1 - 6",
                description:
                    "1. Jika butuh divisi baru, buat terlebih dahulu di menu Manajemen Divisi sebelum mengisi kolom Divisi.\n2. Isi data pengguna pada sheet 'Template Import User' mulai baris ke-2 (baris ke-1 adalah judul kolom). Lihat sheet 'Contoh Pengisian' sebagai acuan; sheet contoh tidak ikut diimpor.\n3. Isi semua kolom bertanda bintang (*): Nama Lengkap, Email, Password, NIP / Nomor Induk, Posisi / Jabatan, Nomor Telepon, dan Role.\n4. Jika Role = 'user' (Karyawan), kolom Periode dan Sumber Magang wajib diisi. Jika Role = 'supervisor' atau 'admin', kosongkan keduanya.\n5. Simpan file (.xlsx) -> buka modal Import di halaman Manajemen User -> unggah file.\n6. Sistem otomatis menampilkan Pratinjau Perubahan sebelum menyimpan -> klik 'Import Sekarang' jika semua sudah sesuai.",
            },
            {
                field: "SECTION: 2. ALUR EDIT DATA USER SECARA MASSAL",
                required: "Export -> Edit -> Import",
                description:
                    "1. Klik tombol 'Export Excel' di halaman Manajemen User.\n2. Buka file hasil export -> edit data langsung pada sheet 'Data Pengguna'.\n3. PENTING: JANGAN ubah kolom Email karena dipakai sebagai kunci pencocokan akun. Anda boleh menambah kolom 'Password' hanya jika ingin mengganti password akun tertentu.\n4. Unggah kembali file hasil export di modal Import -> periksa rincian perubahan tiap kolom di tabel Pratinjau -> klik 'Import Sekarang'.",
            },
            {
                field: "SECTION: 3. ATURAN EMAIL: TAMBAH BARU ATAU PERBARUI DATA",
                required: "Otomatis",
                description:
                    "Sistem memakai kolom Email untuk menentukan apa yang terjadi pada setiap baris:\n- Email BELUM terdaftar di sistem: data pada baris tersebut DITAMBAHKAN sebagai pengguna baru (Password wajib diisi, min. 6 karakter).\n- Email SUDAH terdaftar di sistem: data pengguna pemilik email tersebut DIPERBARUI (di-update) sesuai isi baris Excel. Kosongkan kolom Password agar password lama tidak berubah.\n- Isi baris SAMA PERSIS dengan data di sistem: baris dilewati, tidak ada perubahan.\n- Email yang sama ditulis lebih dari sekali dalam 1 file: ditolak. Pastikan setiap email hanya muncul satu kali.",
            },
            {
                field: "Nama Lengkap*",
                required: "Wajib (Semua Role)",
                description: "Nama lengkap pengguna (maks. 150 karakter).",
            },
            {
                field: "Email*",
                required: "Wajib (Semua Role)",
                description:
                    "Alamat email unik dengan format valid (otomatis disimpan huruf kecil). Email belum terdaftar: baris ditambahkan sebagai pengguna baru. Email sudah terdaftar: data pengguna tersebut diperbarui.",
            },
            {
                field: "Password*",
                required: "Wajib saat Tambah Baru",
                description:
                    "Minimal 6 karakter, maksimal 72 karakter, dan tidak boleh hanya spasi. Wajib diisi untuk user baru. Saat mengedit user lama, KOSONGKAN agar password lama tidak berubah.",
            },
            {
                field: "NIP / Nomor Induk*",
                required: "Wajib (Semua Role)",
                description:
                    "Nomor Induk Karyawan / ID internal (maks. 50 karakter). Kolom sudah berformat Teks (@) sehingga angka panjang aman dari notasi ilmiah Excel.",
            },
            {
                field: "Posisi / Jabatan*",
                required: "Wajib (Semua Role)",
                description:
                    "Jabatan pengguna (maks. 100 karakter), misalnya: Web Developer, Lead Engineer, atau System Administrator.",
            },
            {
                field: "Nomor Telepon*",
                required: "Wajib (Semua Role)",
                description:
                    "Nomor telepon aktif (maks. 20 karakter), misalnya: 081234567890 atau +6281234567890. Kolom berformat Teks (@) agar angka 0 di depan tidak terpotong.",
            },
            {
                field: "Alamat Domisili",
                required: "Opsional",
                description: "Alamat lengkap domisili pengguna (maks. 500 karakter).",
            },
            {
                field: "Role*",
                required: "Wajib (Dropdown)",
                description:
                    "Pilih dari dropdown: user (Karyawan), supervisor (Supervisor), atau admin (Admin).",
            },
            {
                field: "Divisi",
                required: "Opsional",
                description:
                    "Isi nama divisi persis seperti yang terdaftar di menu Manajemen Divisi (bisa dikosongkan). Role Karyawan otomatis mengikuti Supervisor divisi tersebut (Supervisor baru & Karyawan baru bisa ditambahkan bersamaan dalam 1 file Excel, urutan baris bebas). Role Supervisor otomatis menjadi pembina divisi (1 divisi maks. 1 supervisor). Role Admin selalu tanpa divisi.",
            },
            {
                field: "Periode",
                required: "Wajib khusus Role user",
                description:
                    "Batch/angkatan untuk Karyawan (maks. 50 karakter), contoh: 2026-Q1. Kosongkan untuk Supervisor dan Admin.",
            },
            {
                field: "Sumber Magang",
                required: "Wajib khusus Role user",
                description:
                    "Pilih dari dropdown untuk Karyawan: kampus, pemerintah, swasta, internal, atau umum. Kosongkan untuk Supervisor dan Admin.",
            },
            {
                field: "Status Akun",
                required: "Opsional (Default: Aktif)",
                description: "Pilih: Aktif atau Nonaktif. Jika dikosongkan, otomatis Aktif.",
            },
            {
                field: "Bio & Media Sosial",
                required: "Opsional",
                description:
                    "Bio singkat (maks. 500 karakter) serta tautan LinkedIn, Instagram, Telegram, GitHub, Twitter / X, dan Facebook.",
            },
            {
                field: "SECTION: 4. CATATAN KEAMANAN & INTEGRITAS DATA",
                required: "Penting",
                description:
                    "- Gunakan format Excel modern .xlsx (maksimal 5 MB).\n- Semua baris divalidasi menyeluruh sebelum disimpan (transaksi atomik: jika ada 1 baris error, seluruh batch batal disimpan agar data konsisten).\n- Admin tidak dapat menurunkan role atau menonaktifkan akun miliknya sendiri melalui import.",
            },
        ];

        guideRows.forEach((item, idx) => {
            const isSection = item.field.startsWith("SECTION:");
            const row = guideSheet.addRow({
                field: isSection ? item.field.replace("SECTION:", "").trim() : item.field,
                required: item.required,
                description: item.description,
            });
            // Size row to its wrapped text (~90 chars per line in the 82-wide column)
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
     * Export users to clean, round-trip safe Excel workbook:
     * - Sheet 1 ("Data Pengguna"): Pure structured table (no footer rows mixed into data,
     *   empty cells left blank instead of "-", frozen header + AutoFilter + Text numFmt on NIP/Phone)
     *   so Export -> Edit -> Import works with 0 bugs.
     * - Sheet 2 ("Ringkasan Export"): Executive summary (counts by role/status, applied filters, timestamp).
     */
    async exportUsersByPeriode(filters = {}) {
        try {
            const whereClause = {};

            if (filters.periode) whereClause.periode = filters.periode;
            if (filters.role && VALID_ROLES.includes(filters.role)) {
                whereClause.role = filters.role;
            }
            if (filters.division_id && !Number.isNaN(Number(filters.division_id))) {
                whereClause.division_id = parseInt(filters.division_id, 10);
            }
            if (filters.sumber_magang && VALID_SUMBER_MAGANG.includes(filters.sumber_magang)) {
                whereClause.sumber_magang = filters.sumber_magang;
            }
            if (filters.is_active !== undefined) {
                whereClause.is_active = filters.is_active;
            }
            if (filters.is_active_periode !== undefined) {
                whereClause.is_active_periode = filters.is_active_periode;
            }
            if (filters.search && String(filters.search).trim()) {
                const q = `%${String(filters.search).trim()}%`;
                whereClause[Op.or] = [
                    { name: { [Op.like]: q } },
                    { email: { [Op.like]: q } },
                    { nip: { [Op.like]: q } },
                    { position: { [Op.like]: q } },
                    { phone: { [Op.like]: q } },
                ];
            }

            const [users, filteredDiv] = await Promise.all([
                User.findAll({
                    where: whereClause,
                    include: [
                        {
                            model: Division,
                            as: "division",
                            attributes: ["id", "name", "supervisor_id"],
                            include: [
                                {
                                    model: User,
                                    as: "supervisor",
                                    attributes: ["id", "name", "email"],
                                },
                            ],
                            required: false,
                        },
                        {
                            model: User,
                            as: "supervisorUser",
                            attributes: ["id", "name", "email"],
                            required: false,
                        },
                    ],
                    attributes: [
                        "id",
                        "name",
                        "email",
                        "nip",
                        "position",
                        "phone",
                        "address",
                        "role",
                        "division_id",
                        "supervisor_id",
                        "periode",
                        "is_active_periode",
                        "sumber_magang",
                        "is_active",
                        "created_at",
                        "updated_at",
                        "bio",
                        "linkedin",
                        "instagram",
                        "telegram",
                        "github",
                        "twitter",
                        "facebook",
                    ],
                    order: [
                        ["role", "ASC"],
                        ["name", "ASC"],
                    ],
                }),
                whereClause.division_id
                    ? Division.findByPk(whereClause.division_id, { attributes: ["id", "name"] })
                    : Promise.resolve(null),
            ]);

            const workbook = new ExcelJS.Workbook();
            workbook.creator = "Sistem Presensi & Logbook";
            workbook.created = new Date();

            // --------------------------------------------------------------
            // SHEET 1: Data Pengguna (100% Pure Table, Round-Trip Import Safe!)
            // --------------------------------------------------------------
            const ws = workbook.addWorksheet("Data Pengguna", {
                views: [{ state: "frozen", ySplit: 1 }],
            });

            const columns = [
                { header: "No", key: "no", width: 6 },
                { header: "Nama Lengkap", key: "name", width: 26 },
                { header: "Email", key: "email", width: 30 },
                { header: "NIP / Nomor Induk", key: "nip", width: 22 },
                { header: "Posisi / Jabatan", key: "position", width: 24 },
                { header: "Nomor Telepon", key: "phone", width: 18 },
                { header: "Alamat Domisili", key: "address", width: 34 },
                { header: "Role", key: "role", width: 14 },
                { header: "Divisi", key: "division", width: 24 },
                { header: "Periode", key: "periode", width: 16 },
                { header: "Sumber Magang", key: "sumber_magang", width: 18 },
                { header: "Supervisor Pembimbing", key: "supervisor", width: 28 },
                { header: "Status Akun", key: "is_active", width: 14 },
                { header: "Bio", key: "bio", width: 32 },
                { header: "LinkedIn", key: "linkedin", width: 24 },
                { header: "Instagram", key: "instagram", width: 20 },
                { header: "Telegram", key: "telegram", width: 20 },
                { header: "GitHub", key: "github", width: 22 },
                { header: "Twitter / X", key: "twitter", width: 20 },
                { header: "Facebook", key: "facebook", width: 22 },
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

            users.forEach((user, index) => {
                const isUserRole = user.role === "user";
                const supervisorObj =
                    isUserRole
                        ? user.division?.supervisor || user.supervisorUser || null
                        : null;

                const row = ws.addRow({
                    no: index + 1,
                    name: user.name || "",
                    email: user.email || "",
                    nip: user.nip || "",
                    position: user.position || "",
                    phone: user.phone || "",
                    address: user.address || "",
                    role: user.role || "",
                    division: user.role === "admin" ? "" : user.division?.name || "",
                    periode: isUserRole ? user.periode || "" : "",
                    sumber_magang:
                        isUserRole && user.sumber_magang
                            ? SUMBER_DISPLAY[user.sumber_magang] || user.sumber_magang
                            : "",
                    supervisor: supervisorObj
                        ? `${supervisorObj.name} (${supervisorObj.email})`
                        : "",
                    is_active: user.is_active ? "Aktif" : "Nonaktif",
                    bio: user.bio || "",
                    linkedin: user.linkedin || "",
                    instagram: user.instagram || "",
                    telegram: user.telegram || "",
                    github: user.github || "",
                    twitter: user.twitter || "",
                    facebook: user.facebook || "",
                    created_at: formatDateTimeID(user.created_at),
                    updated_at: formatDateTimeID(user.updated_at),
                });

                styleDataRow(row, columns.length, index % 2 === 1, textColIndices, [
                    1, 8, 13, 21, 22,
                ]);

                // Status badge styling (col 13)
                const statusCell = row.getCell(13);
                if (user.is_active) {
                    statusCell.font = { name: "Calibri", size: 10, bold: true, color: { argb: COLORS.SUCCESS_TEXT } };
                    statusCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.SUCCESS_BG } };
                } else {
                    statusCell.font = { name: "Calibri", size: 10, bold: true, color: { argb: COLORS.MUTED_TEXT } };
                    statusCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.MUTED_BG } };
                }
            });

            // --------------------------------------------------------------
            // SHEET 2: Ringkasan Export (Metadata, KPI, Active Filters)
            // --------------------------------------------------------------
            const summarySheet = workbook.addWorksheet("Ringkasan Export");
            summarySheet.columns = [
                { header: "Informasi", key: "label", width: 32 },
                { header: "Nilai", key: "value", width: 48 },
            ];
            styleHeaderRow(summarySheet.getRow(1), 2);

            const activeCount = users.filter((u) => u.is_active).length;
            const inactiveCount = users.length - activeCount;
            const roleCounts = {
                user: users.filter((u) => u.role === "user").length,
                supervisor: users.filter((u) => u.role === "supervisor").length,
                admin: users.filter((u) => u.role === "admin").length,
            };

            const activeFiltersDesc = [];
            if (filters.periode) activeFiltersDesc.push(`Periode: ${filters.periode}`);
            if (filters.role) {
                activeFiltersDesc.push(`Role: ${ROLE_DISPLAY[filters.role] || filters.role}`);
            }
            if (filteredDiv) activeFiltersDesc.push(`Divisi: ${filteredDiv.name}`);
            if (filters.sumber_magang) {
                activeFiltersDesc.push(
                    `Sumber Magang: ${SUMBER_DISPLAY[filters.sumber_magang] || filters.sumber_magang}`,
                );
            }
            if (filters.is_active !== undefined) {
                activeFiltersDesc.push(`Status: ${filters.is_active ? "Aktif" : "Nonaktif"}`);
            }
            if (filters.search) activeFiltersDesc.push(`Pencarian: "${filters.search}"`);

            const summaryData = [
                { label: "Waktu Export", value: formatDateTimeID(new Date()) },
                {
                    label: "Filter Aktif",
                    value:
                        activeFiltersDesc.length > 0
                            ? activeFiltersDesc.join(" | ")
                            : "Semua Pengguna (Tanpa Filter)",
                },
                { label: "Total Pengguna Diekspor", value: users.length },
                { label: "Status Aktif", value: activeCount },
                { label: "Status Nonaktif", value: inactiveCount },
                { label: "Jumlah Karyawan (user)", value: roleCounts.user },
                { label: "Jumlah Supervisor (supervisor)", value: roleCounts.supervisor },
                { label: "Jumlah Admin (admin)", value: roleCounts.admin },
                {
                    label: "Catatan Smart Re-Import",
                    value: "Anda dapat mengedit data langsung di sheet 'Data Pengguna' (jangan ubah Email) lalu mengunggah ulang file ini di menu Import Excel. Password lama tetap aman.",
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
            console.error("Export users error:", error);
            throw new Error(`Gagal mengekspor data pengguna: ${error.message}`);
        }
    }

    /**
     * Import users from Excel (.xlsx) with:
     * - 4 conflict handling modes: upsert | skip_existing | create_only | update_only
     * - Dry-run preview mode (dryRun=true) returning per-row action, exact field diffs, & warnings
     * - Optional defaultPassword for bulk onboarding new users whose Password cell is empty
     * - Partial-column bulk edit support in update_only / upsert on existing users
     * - Legacy-safe unchanged row detection (untouched legacy rows won't block bulk edits)
     * - 1-supervisor-per-division guard, Division <-> Supervisor sync, self-protection, & atomic transaction.
     *
     * @param {Buffer} fileBuffer - Excel .xlsx file buffer
     * @param {number|null} actingAdminId - ID of currently logged-in Admin (for self-protection)
     * @param {{ mode?: string, dryRun?: boolean, defaultPassword?: string|null }} options
     */
    async importUsersFromExcel(fileBuffer, actingAdminId = null, options = {}) {
        try {
            const VALID_MODES = ["upsert", "skip_existing", "create_only", "update_only"];
            const mode = VALID_MODES.includes(options?.mode) ? options.mode : "upsert";
            const dryRun = Boolean(options?.dryRun);
            const autoCreateDivisions = Boolean(options?.autoCreateDivisions);
            const rawDefaultPw =
                typeof options?.defaultPassword === "string" && options.defaultPassword.length > 0
                    ? options.defaultPassword
                    : null;

            if (rawDefaultPw !== null) {
                if (!rawDefaultPw.trim() || rawDefaultPw.length < 6) {
                    return {
                        success: false,
                        message:
                            "Password default minimal 6 karakter dan tidak boleh hanya spasi.",
                    };
                }
                if (rawDefaultPw.length > 72) {
                    return {
                        success: false,
                        message: "Password default maksimal 72 karakter.",
                    };
                }
            }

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
                workbook.getWorksheet("Template Import User") ||
                workbook.getWorksheet("Data Pengguna") ||
                workbook.worksheets[0];

            if (!worksheet) {
                return {
                    success: false,
                    message: "Sheet data tidak ditemukan dalam file Excel.",
                };
            }

            // Build dynamic header map (case-insensitive, strips *, (Opsional), etc.)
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
                name: getCol(["nama lengkap", "nama", "name", "full name"]),
                email: getCol(["email", "alamat email", "e-mail"]),
                password: getCol(["password", "kata sandi", "sandi"]),
                nip: getCol(["nip / nomor induk", "nip", "nomor induk", "nik", "id karyawan"]),
                position: getCol(["posisi / jabatan", "jabatan", "posisi", "position"]),
                phone: getCol([
                    "nomor telepon",
                    "telepon",
                    "no. hp",
                    "no hp",
                    "no telepon",
                    "no. telepon",
                    "phone",
                    "hp",
                    "whatsapp",
                ]),
                address: getCol(["alamat domisili", "alamat", "address"]),
                role: getCol(["role", "peran", "hak akses"]),
                division: getCol(["divisi", "divisi yang dibina", "bagian", "division"]),
                periode: getCol(["periode", "periode / batch", "periode/batch", "batch", "angkatan"]),
                sumber_magang: getCol(["sumber magang", "sumber", "source"]),
                is_active: getCol(["status akun", "status", "status aktif", "status user"]),
                bio: getCol(["bio", "biografi", "bio / tentang pengguna", "tentang"]),
                linkedin: getCol(["linkedin"]),
                instagram: getCol(["instagram", "ig"]),
                telegram: getCol(["telegram", "tg"]),
                github: getCol(["github"]),
                twitter: getCol(["twitter / x", "twitter", "x"]),
                facebook: getCol(["facebook", "fb"]),
            };

            // Email column is ALWAYS mandatory across all 4 modes
            if (!colMap.email) {
                return {
                    success: false,
                    message:
                        "Kolom 'Email' tidak ditemukan pada baris header Excel. Unduh template terbaru terlebih dahulu.",
                };
            }

            const readCol = (row, key) => {
                const colIdx = colMap[key];
                if (!colIdx) return undefined; // undefined = column not in Excel sheet
                return extractCellValue(row.getCell(colIdx));
            };

            // Preload existing divisions & full user fields for accurate diffing & validation
            const [allDivisions, allExistingUsers] = await Promise.all([
                Division.findAll({ attributes: ["id", "name", "supervisor_id"] }),
                User.findAll({
                    attributes: [
                        "id",
                        "name",
                        "email",
                        "nip",
                        "position",
                        "phone",
                        "address",
                        "role",
                        "division_id",
                        "periode",
                        "sumber_magang",
                        "is_active",
                        "bio",
                        "linkedin",
                        "instagram",
                        "telegram",
                        "github",
                        "twitter",
                        "facebook",
                    ],
                }),
            ]);

            const divisionByLowerName = new Map(
                allDivisions.map((d) => [d.name.toLowerCase().trim(), d]),
            );
            const divisionById = new Map(allDivisions.map((d) => [Number(d.id), d]));
            const existingByEmail = new Map(
                allExistingUsers.map((u) => [String(u.email).toLowerCase().trim(), u]),
            );
            const existingByNip = new Map();
            allExistingUsers.forEach((u) => {
                const n = cleanCellText(u.nip, 50);
                if (n) existingByNip.set(n.toLowerCase(), u);
            });

            const actionableRows = []; // create or update
            const previewRows = [];
            const errors = [];
            const warnings = [];
            const seenEmails = new Map(); // email -> firstRowNumber
            const seenNips = new Map(); // lowerNip -> { rowIndex, email }
            const pendingNewDivisions = new Map(); // lowerName -> displayName
            let sampleExampleCount = 0;

            let toCreateCount = 0;
            let toUpdateCount = 0;
            let unchangedCount = 0;
            let skippedCount = 0;

            const LEGACY_FOOTER_LABELS = new Set([
                "total user:",
                "filter:",
                "diekspor pada:",
            ]);

            const FIELD_LABELS = {
                name: "Nama",
                nip: "NIP",
                position: "Jabatan",
                phone: "Telepon",
                address: "Alamat",
                role: "Role",
                division_id: "Divisi",
                periode: "Periode",
                sumber_magang: "Sumber Magang",
                is_active: "Status",
                bio: "Bio",
                linkedin: "LinkedIn",
                instagram: "Instagram",
                telegram: "Telegram",
                github: "GitHub",
                twitter: "Twitter",
                facebook: "Facebook",
            };

            const formatValForDiff = (key, val) => {
                if (val === null || val === undefined || val === "") return "(kosong)";
                if (key === "division_id") {
                    return divisionById.get(Number(val))?.name || String(val);
                }
                if (key === "is_active") return val ? "Aktif" : "Nonaktif";
                if (key === "role") return ROLE_DISPLAY[val] || val;
                if (key === "sumber_magang") return SUMBER_DISPLAY[val] || val;
                const s = String(val);
                return s.length > 36 ? `${s.slice(0, 33)}...` : s;
            };

            worksheet.eachRow((row, rowIndex) => {
                if (rowIndex <= 1) return;

                const col1Raw = (extractCellValue(row.getCell(1)) || "").toLowerCase();
                if (LEGACY_FOOTER_LABELS.has(col1Raw)) return;

                const hasCol = (k) => Boolean(colMap[k]);
                const rawNameCell = readCol(row, "name");
                const rawEmailCell = readCol(row, "email");
                const rawPasswordCell = readCol(row, "password");
                const rawNipCell = readCol(row, "nip");
                const rawPosCell = readCol(row, "position");
                const rawPhoneCell = readCol(row, "phone");
                const rawAddrCell = readCol(row, "address");
                const rawRoleCell = readCol(row, "role");
                const rawDivCell = readCol(row, "division");
                const rawPeriodeCell = readCol(row, "periode");
                const rawSumberCell = readCol(row, "sumber_magang");
                const rawStatusCell = readCol(row, "is_active");

                const rawName = cleanCellText(rawNameCell, 150);
                const rawEmailVal = cleanCellText(rawEmailCell, 190);
                const cleanEmail = rawEmailVal ? rawEmailVal.toLowerCase() : null;
                const cleanPassword =
                    rawPasswordCell &&
                    rawPasswordCell !== "-" &&
                    rawPasswordCell !== "********"
                        ? rawPasswordCell
                        : null;
                const rawNip = cleanCellText(rawNipCell, 50);
                const rawPosition = cleanCellText(rawPosCell, 100);
                const rawPhone = cleanCellText(rawPhoneCell, 20);
                const rawAddress = cleanCellText(rawAddrCell, 500);
                const rawDivision = cleanCellText(rawDivCell, 120);
                const rawPeriode = cleanCellText(rawPeriodeCell, 50);
                const rawBio = cleanCellText(readCol(row, "bio"), 600);

                // Skip completely blank rows
                if (
                    !rawName &&
                    !cleanEmail &&
                    !rawRoleCell &&
                    !rawNip &&
                    !rawPosition &&
                    !rawPhone &&
                    !rawDivision
                ) {
                    return;
                }

                const rowErrors = [];

                // Validate email format & in-file duplicates first
                if (!cleanEmail) {
                    rowErrors.push("Email wajib diisi");
                } else if (!EMAIL_RE.test(cleanEmail)) {
                    rowErrors.push(`Format email '${rawEmailVal}' tidak valid`);
                } else if (seenEmails.has(cleanEmail)) {
                    rowErrors.push(
                        `Email duplikat di dalam file (sama dengan baris ${seenEmails.get(cleanEmail)})`,
                    );
                } else {
                    seenEmails.set(cleanEmail, rowIndex);
                }

                const existingUser = cleanEmail ? existingByEmail.get(cleanEmail) : null;
                const isExisting = Boolean(existingUser);

                // Mode-based conflict routing BEFORE field validation
                if (cleanEmail && rowErrors.length === 0) {
                    if (isExisting && mode === "skip_existing") {
                        skippedCount++;
                        previewRows.push({
                            row: rowIndex,
                            action: "skip",
                            name: existingUser.name || rawName || "-",
                            email: cleanEmail,
                            role: existingUser.role,
                            division:
                                divisionById.get(Number(existingUser.division_id))?.name || "-",
                            detail: "Email sudah terdaftar (dilewati sesuai mode)",
                        });
                        return;
                    }

                    if (isExisting && mode === "create_only") {
                        rowErrors.push(
                            "Email sudah terdaftar di sistem (mode Hanya Tambah Baru menolak data duplikat)",
                        );
                    }

                    if (!isExisting && mode === "update_only") {
                        rowErrors.push(
                            "Email tidak ditemukan di sistem (mode Hanya Edit Massal hanya memperbarui akun existing)",
                        );
                    }
                }

                if (rowErrors.length > 0) {
                    errors.push({
                        row: rowIndex,
                        name: rawName || existingUser?.name || "-",
                        email: cleanEmail || "-",
                        errors: rowErrors,
                    });
                    previewRows.push({
                        row: rowIndex,
                        action: "error",
                        name: rawName || existingUser?.name || "-",
                        email: cleanEmail || "-",
                        role: rawRoleCell || existingUser?.role || "-",
                        division: rawDivision || "-",
                        detail: rowErrors.join("; "),
                    });
                    return;
                }

                // ==========================================================
                // BRANCH A: UPDATE EXISTING USER (mode = upsert | update_only)
                // ==========================================================
                if (isExisting) {
                    const nextName = hasCol("name")
                        ? rawName
                        : existingUser.name;
                    if (hasCol("name") && !nextName) {
                        rowErrors.push("Nama Lengkap tidak boleh dikosongkan");
                    }

                    const nextNip = hasCol("nip")
                        ? rawNip
                        : cleanCellText(existingUser.nip, 50);
                    if (hasCol("nip") && !nextNip && cleanCellText(existingUser.nip, 50)) {
                        rowErrors.push("NIP / Nomor Induk wajib diisi (tidak boleh dikosongkan)");
                    }

                    const nextPosition = hasCol("position")
                        ? rawPosition
                        : cleanCellText(existingUser.position, 100);
                    if (
                        hasCol("position") &&
                        !nextPosition &&
                        cleanCellText(existingUser.position, 100)
                    ) {
                        rowErrors.push("Posisi / Jabatan wajib diisi (tidak boleh dikosongkan)");
                    }

                    const nextPhone = hasCol("phone")
                        ? rawPhone
                        : cleanCellText(existingUser.phone, 20);
                    if (hasCol("phone") && !nextPhone && cleanCellText(existingUser.phone, 20)) {
                        rowErrors.push("Nomor Telepon wajib diisi (tidak boleh dikosongkan)");
                    }

                    const nextRole = hasCol("role")
                        ? normalizeRole(rawRoleCell)
                        : existingUser.role;
                    if (hasCol("role") && !nextRole) {
                        rowErrors.push(
                            `Role '${rawRoleCell || ""}' tidak valid (gunakan: user, supervisor, atau admin)`,
                        );
                    }

                    const nextStatus = hasCol("is_active")
                        ? normalizeStatus(rawStatusCell)
                        : Boolean(existingUser.is_active);
                    if (hasCol("is_active") && nextStatus === null) {
                        rowErrors.push(
                            `Status '${rawStatusCell}' tidak valid (gunakan: Aktif atau Nonaktif)`,
                        );
                    }

                    // Password validation ONLY if explicitly filled on existing user
                    if (cleanPassword !== null) {
                        if (!cleanPassword.trim() || cleanPassword.length < 6) {
                            rowErrors.push(
                                "Password baru minimal 6 karakter dan tidak boleh hanya spasi",
                            );
                        } else if (cleanPassword.length > 72) {
                            rowErrors.push("Password baru maksimal 72 karakter");
                        }
                    }

                    // Self-protection check for logged-in Admin
                    if (actingAdminId && Number(existingUser.id) === Number(actingAdminId)) {
                        if (nextRole && nextRole !== existingUser.role) {
                            rowErrors.push("Tidak dapat mengubah role akun Admin Anda sendiri");
                        }
                        if (nextStatus === false) {
                            rowErrors.push("Tidak dapat menonaktifkan akun Admin Anda sendiri");
                        }
                    }

                    // Division lookup (supports auto-creating brand-new divisions when autoCreateDivisions=true)
                    let nextDivisionId = existingUser.division_id
                        ? Number(existingUser.division_id)
                        : null;
                    let nextPendingDivKey = null;
                    let nextPendingDivName = null;
                    if (nextRole === "admin") {
                        nextDivisionId = null;
                    } else if (hasCol("division")) {
                        if (!rawDivision) {
                            nextDivisionId = null;
                        } else {
                            const divLower = rawDivision.toLowerCase();
                            const matchedDiv = divisionByLowerName.get(divLower);
                            if (matchedDiv) {
                                nextDivisionId = Number(matchedDiv.id);
                            } else if (autoCreateDivisions) {
                                if (!pendingNewDivisions.has(divLower)) {
                                    pendingNewDivisions.set(divLower, rawDivision.slice(0, 120));
                                }
                                nextDivisionId = null;
                                nextPendingDivKey = divLower;
                                nextPendingDivName = pendingNewDivisions.get(divLower);
                            } else {
                                rowErrors.push(
                                    `Divisi '${rawDivision}' tidak ditemukan. Cek atau buat divisinya di menu Manajemen Divisi terlebih dahulu.`,
                                );
                            }
                        }
                    }

                    // Role-aware Periode & Sumber Magang (validate enum input even if existing was null)
                    let nextPeriode = null;
                    let nextSumber = null;
                    let missingLegacyInternMeta = false;
                    if (nextRole === "user") {
                        nextPeriode = hasCol("periode")
                            ? rawPeriode
                            : cleanCellText(existingUser.periode, 50);
                        nextSumber = hasCol("sumber_magang")
                            ? normalizeSumberMagang(rawSumberCell)
                            : existingUser.sumber_magang || null;

                        if (
                            hasCol("sumber_magang") &&
                            rawSumberCell &&
                            rawSumberCell !== "-" &&
                            !nextSumber
                        ) {
                            rowErrors.push(
                                `Sumber Magang '${rawSumberCell}' tidak valid (pilih: kampus, pemerintah, swasta, internal, umum)`,
                            );
                        }
                        if (!nextPeriode || !nextSumber) {
                            missingLegacyInternMeta = true;
                        }
                    }

                    if (rawBio && rawBio.length > 500) {
                        rowErrors.push("Bio maksimal 500 karakter");
                    }

                    const candidateData = {
                        name: nextName,
                        email: cleanEmail,
                        password: cleanPassword,
                        nip: nextNip,
                        position: nextPosition,
                        phone: nextPhone,
                        address: hasCol("address")
                            ? rawAddress
                            : cleanCellText(existingUser.address, 500),
                        role: nextRole,
                        division_id: nextDivisionId,
                        pendingDivisionKey: nextPendingDivKey,
                        pendingDivisionName: nextPendingDivName,
                        periode: nextPeriode,
                        sumber_magang: nextSumber,
                        is_active: nextStatus !== null ? nextStatus : Boolean(existingUser.is_active),
                        bio: hasCol("bio")
                            ? rawBio
                                ? rawBio.slice(0, 500)
                                : null
                            : cleanCellText(existingUser.bio, 500),
                        linkedin: hasCol("linkedin")
                            ? cleanCellText(readCol(row, "linkedin"), 255)
                            : cleanCellText(existingUser.linkedin, 255),
                        instagram: hasCol("instagram")
                            ? cleanCellText(readCol(row, "instagram"), 255)
                            : cleanCellText(existingUser.instagram, 255),
                        telegram: hasCol("telegram")
                            ? cleanCellText(readCol(row, "telegram"), 255)
                            : cleanCellText(existingUser.telegram, 255),
                        github: hasCol("github")
                            ? cleanCellText(readCol(row, "github"), 255)
                            : cleanCellText(existingUser.github, 255),
                        twitter: hasCol("twitter")
                            ? cleanCellText(readCol(row, "twitter"), 255)
                            : cleanCellText(existingUser.twitter, 255),
                        facebook: hasCol("facebook")
                            ? cleanCellText(readCol(row, "facebook"), 255)
                            : cleanCellText(existingUser.facebook, 255),
                    };

                    // Compute exact field-level diff vs DB
                    const changes = [];
                    const diffKeys = [
                        "name",
                        "nip",
                        "position",
                        "phone",
                        "address",
                        "role",
                        "division_id",
                        "periode",
                        "sumber_magang",
                        "is_active",
                        "bio",
                        "linkedin",
                        "instagram",
                        "telegram",
                        "github",
                        "twitter",
                        "facebook",
                    ];

                    for (const k of diffKeys) {
                        const oldVal =
                            k === "division_id"
                                ? existingUser.division_id
                                    ? `id:${Number(existingUser.division_id)}`
                                    : null
                                : k === "is_active"
                                  ? Boolean(existingUser.is_active)
                                  : cleanCellText(existingUser[k], 500);
                        const newVal =
                            k === "division_id"
                                ? candidateData.pendingDivisionKey
                                    ? `new:${candidateData.pendingDivisionKey}`
                                    : candidateData.division_id
                                      ? `id:${Number(candidateData.division_id)}`
                                      : null
                                : k === "is_active"
                                  ? Boolean(candidateData.is_active)
                                  : candidateData[k];

                        if (oldVal !== newVal) {
                            if (k === "division_id") {
                                const oldDivLabel = existingUser.division_id
                                    ? divisionById.get(Number(existingUser.division_id))?.name ||
                                      String(existingUser.division_id)
                                    : "(kosong)";
                                const newDivLabel = candidateData.pendingDivisionName
                                    ? `${candidateData.pendingDivisionName} (Divisi Baru)`
                                    : candidateData.division_id
                                      ? divisionById.get(Number(candidateData.division_id))?.name ||
                                        String(candidateData.division_id)
                                      : "(kosong)";
                                changes.push(`Divisi: ${oldDivLabel} -> ${newDivLabel}`);
                            } else {
                                changes.push(
                                    `${FIELD_LABELS[k] || k}: ${formatValForDiff(k, oldVal)} -> ${formatValForDiff(k, newVal)}`,
                                );
                            }
                        }
                    }
                    if (candidateData.password) {
                        changes.push("Password: Diperbarui");
                    }

                    // If zero fields changed AND no format/lookup errors, skip cleanly as "unchanged"
                    // (Prevents untouched legacy users with null metadata from blocking bulk edits of other rows)
                    if (rowErrors.length === 0 && changes.length === 0) {
                        unchangedCount++;
                        previewRows.push({
                            row: rowIndex,
                            action: "unchanged",
                            name: existingUser.name,
                            email: cleanEmail,
                            role: existingUser.role,
                            division:
                                divisionById.get(Number(existingUser.division_id))?.name || "-",
                            detail: "Tidak ada perubahan data",
                        });
                        return;
                    }

                    // Enforce Periode & Sumber Magang when saving a changed/promoted Karyawan row
                    if (missingLegacyInternMeta && nextRole === "user") {
                        if (!nextPeriode && cleanCellText(existingUser.periode, 50)) {
                            rowErrors.push("Periode wajib diisi untuk role Karyawan (tidak boleh dikosongkan)");
                        } else if (!nextPeriode && nextRole !== existingUser.role) {
                            rowErrors.push("Periode wajib diisi untuk role Karyawan (user)");
                        }
                        if (!nextSumber && existingUser.sumber_magang) {
                            rowErrors.push("Sumber Magang wajib diisi untuk role Karyawan (tidak boleh dikosongkan)");
                        } else if (!nextSumber && nextRole !== existingUser.role) {
                            rowErrors.push("Sumber Magang wajib diisi untuk role Karyawan (user)");
                        }
                    }

                    if (rowErrors.length > 0) {
                        errors.push({
                            row: rowIndex,
                            name: nextName || existingUser.name || "-",
                            email: cleanEmail,
                            errors: rowErrors,
                        });
                        previewRows.push({
                            row: rowIndex,
                            action: "error",
                            name: nextName || existingUser.name || "-",
                            email: cleanEmail,
                            role: nextRole || existingUser.role,
                            division: rawDivision || "-",
                            detail: rowErrors.join("; "),
                        });
                        return;
                    }

                    // NIP duplicate warning check (non-blocking)
                    if (nextNip) {
                        const lowerNip = nextNip.toLowerCase();
                        const dupInFile = seenNips.get(lowerNip);
                        if (dupInFile) {
                            warnings.push(
                                `Baris ${rowIndex} (${cleanEmail}): NIP '${nextNip}' sama dengan baris ${dupInFile.rowIndex} (${dupInFile.email}).`,
                            );
                        } else {
                            seenNips.set(lowerNip, { rowIndex, email: cleanEmail });
                        }
                        const dupInDb = existingByNip.get(lowerNip);
                        if (dupInDb && Number(dupInDb.id) !== Number(existingUser.id)) {
                            warnings.push(
                                `Baris ${rowIndex} (${cleanEmail}): NIP '${nextNip}' juga dimiliki oleh ${dupInDb.name} (${dupInDb.email}).`,
                            );
                        }
                    }

                    toUpdateCount++;
                    actionableRows.push({
                        rowIndex,
                        isUpdate: true,
                        existingUser,
                        data: candidateData,
                        changes,
                    });
                    previewRows.push({
                        row: rowIndex,
                        action: "update",
                        name: candidateData.name,
                        email: cleanEmail,
                        role: candidateData.role,
                        division:
                            candidateData.pendingDivisionName
                                ? `${candidateData.pendingDivisionName} (Divisi Baru)`
                                : divisionById.get(Number(candidateData.division_id))?.name || "-",
                        detail: changes.join(" • "),
                    });
                    return;
                }

                // ==========================================================
                // BRANCH B: CREATE NEW USER (strict full validation)
                // ==========================================================
                if (!rawName) rowErrors.push("Nama Lengkap wajib diisi");
                if (!rawNip) rowErrors.push("NIP / Nomor Induk wajib diisi");
                if (!rawPosition) rowErrors.push("Posisi / Jabatan wajib diisi");
                if (!rawPhone) rowErrors.push("Nomor Telepon wajib diisi");

                const effectivePassword = cleanPassword || rawDefaultPw;
                if (!effectivePassword || !effectivePassword.trim()) {
                    rowErrors.push(
                        "Password wajib diisi untuk pengguna baru (minimal 6 karakter)",
                    );
                } else if (effectivePassword.length < 6) {
                    rowErrors.push("Password minimal 6 karakter");
                } else if (effectivePassword.length > 72) {
                    rowErrors.push("Password maksimal 72 karakter");
                }

                const normalizedRole = normalizeRole(rawRoleCell);
                if (!normalizedRole) {
                    rowErrors.push(
                        `Role '${rawRoleCell || ""}' tidak valid (gunakan: user, supervisor, atau admin)`,
                    );
                }

                const normalizedStatus = normalizeStatus(rawStatusCell);
                if (normalizedStatus === null) {
                    rowErrors.push(
                        `Status '${rawStatusCell}' tidak valid (gunakan: Aktif atau Nonaktif)`,
                    );
                }

                let finalPeriode = null;
                let finalSumberMagang = null;
                if (normalizedRole === "user") {
                    finalPeriode = rawPeriode;
                    finalSumberMagang = normalizeSumberMagang(rawSumberCell);
                    if (!finalPeriode) {
                        rowErrors.push("Periode wajib diisi untuk role Karyawan (user)");
                    }
                    if (!finalSumberMagang) {
                        rowErrors.push(
                            rawSumberCell && rawSumberCell !== "-"
                                ? `Sumber Magang '${rawSumberCell}' tidak valid (pilih: kampus, pemerintah, swasta, internal, umum)`
                                : "Sumber Magang wajib diisi untuk role Karyawan (user)",
                        );
                    }
                }

                let finalDivisionId = null;
                let pendingDivisionKey = null;
                let pendingDivisionName = null;
                if (normalizedRole && normalizedRole !== "admin" && rawDivision) {
                    const divLower = rawDivision.toLowerCase();
                    const matchedDiv = divisionByLowerName.get(divLower);
                    if (matchedDiv) {
                        finalDivisionId = Number(matchedDiv.id);
                    } else if (autoCreateDivisions) {
                        if (!pendingNewDivisions.has(divLower)) {
                            pendingNewDivisions.set(divLower, rawDivision.slice(0, 120));
                        }
                        pendingDivisionKey = divLower;
                        pendingDivisionName = pendingNewDivisions.get(divLower);
                    } else {
                        rowErrors.push(
                            `Divisi '${rawDivision}' tidak ditemukan di sistem. Cek atau buat divisinya di menu Manajemen Divisi terlebih dahulu.`,
                        );
                    }
                }

                if (rawBio && rawBio.length > 500) {
                    rowErrors.push("Bio maksimal 500 karakter");
                }

                if (rowErrors.length > 0) {
                    errors.push({
                        row: rowIndex,
                        name: rawName || "-",
                        email: cleanEmail || "-",
                        errors: rowErrors,
                    });
                    previewRows.push({
                        row: rowIndex,
                        action: "error",
                        name: rawName || "-",
                        email: cleanEmail || "-",
                        role: rawRoleCell || "-",
                        division: rawDivision || "-",
                        detail: rowErrors.join("; "),
                    });
                    return;
                }

                // Helpful safety warnings for new users
                if (cleanEmail.endsWith("@example.com")) {
                    sampleExampleCount++;
                }
                if (rawNip) {
                    const lowerNip = rawNip.toLowerCase();
                    const dupInFile = seenNips.get(lowerNip);
                    if (dupInFile) {
                        warnings.push(
                            `Baris ${rowIndex} (${cleanEmail}): NIP '${rawNip}' duplikat dengan baris ${dupInFile.rowIndex} (${dupInFile.email}).`,
                        );
                    } else {
                        seenNips.set(lowerNip, { rowIndex, email: cleanEmail });
                    }
                    const dupInDb = existingByNip.get(lowerNip);
                    if (dupInDb) {
                        warnings.push(
                            `Baris ${rowIndex} (${cleanEmail}): NIP '${rawNip}' sudah dipakai oleh ${dupInDb.name} (${dupInDb.email}).`,
                        );
                    }
                }

                const newData = {
                    name: rawName,
                    email: cleanEmail,
                    password: effectivePassword,
                    usedDefaultPassword: !cleanPassword && Boolean(rawDefaultPw),
                    nip: rawNip,
                    position: rawPosition,
                    phone: rawPhone,
                    address: rawAddress,
                    role: normalizedRole,
                    division_id: finalDivisionId,
                    pendingDivisionKey,
                    pendingDivisionName,
                    periode: finalPeriode,
                    sumber_magang: finalSumberMagang,
                    is_active: normalizedStatus !== null ? normalizedStatus : true,
                    bio: rawBio ? rawBio.slice(0, 500) : null,
                    linkedin: cleanCellText(readCol(row, "linkedin"), 255),
                    instagram: cleanCellText(readCol(row, "instagram"), 255),
                    telegram: cleanCellText(readCol(row, "telegram"), 255),
                    github: cleanCellText(readCol(row, "github"), 255),
                    twitter: cleanCellText(readCol(row, "twitter"), 255),
                    facebook: cleanCellText(readCol(row, "facebook"), 255),
                };

                toCreateCount++;
                actionableRows.push({
                    rowIndex,
                    isUpdate: false,
                    existingUser: null,
                    data: newData,
                    changes: [],
                });
                previewRows.push({
                    row: rowIndex,
                    action: "create",
                    name: newData.name,
                    email: cleanEmail,
                    role: newData.role,
                    division:
                        newData.pendingDivisionName
                            ? `${newData.pendingDivisionName} (Divisi Baru)`
                            : divisionById.get(Number(newData.division_id))?.name || "-",
                    detail: [
                        newData.usedDefaultPassword
                            ? "Akun baru (menggunakan Password Default)"
                            : "Akun baru siap ditambahkan",
                        newData.pendingDivisionName
                            ? `Membuat divisi '${newData.pendingDivisionName}'`
                            : null,
                    ]
                        .filter(Boolean)
                        .join(" • "),
                });
            });

            if (pendingNewDivisions.size > 0) {
                warnings.unshift(
                    `Divisi baru akan dibuat otomatis (${pendingNewDivisions.size}): ${[
                        ...pendingNewDivisions.values(),
                    ].join(", ")}.`,
                );
            }

            if (sampleExampleCount > 0) {
                warnings.unshift(
                    `Terdeteksi ${sampleExampleCount} baris memakai email contoh '@example.com'. Ganti dengan email asli pengguna sebelum menyimpan.`,
                );
            }

            if (previewRows.length === 0 && errors.length === 0) {
                return {
                    success: false,
                    message:
                        "Sheet 'Template Import User' masih kosong. Isi minimal 1 baris data pengguna di bawah judul kolom (sheet 'Contoh Pengisian' hanya acuan dan tidak ikut diimpor).",
                };
            }

            // Cross-row 1-supervisor-per-division validation (accounts for supervisors released in the same file!)
            const releasedDivIds = new Set();
            actionableRows.forEach(({ isUpdate, existingUser, data }) => {
                if (
                    isUpdate &&
                    existingUser.role === "supervisor" &&
                    existingUser.division_id &&
                    (data.role !== "supervisor" ||
                        Number(data.division_id || 0) !== Number(existingUser.division_id))
                ) {
                    releasedDivIds.add(Number(existingUser.division_id));
                }
            });

            const claimedSupervisorDivs = new Map();
            const claimedNewDivSupervisors = new Map(); // pendingDivisionKey -> { rowIndex, email }
            actionableRows.forEach(({ rowIndex, isUpdate, existingUser, data }) => {
                if (data.role !== "supervisor") return;

                let conflictMsg = null;
                if (data.pendingDivisionKey) {
                    if (claimedNewDivSupervisors.has(data.pendingDivisionKey)) {
                        const first = claimedNewDivSupervisors.get(data.pendingDivisionKey);
                        conflictMsg = `Divisi baru '${data.pendingDivisionName}' sudah ditugaskan ke supervisor lain di baris ${first.rowIndex}`;
                    } else {
                        claimedNewDivSupervisors.set(data.pendingDivisionKey, {
                            rowIndex,
                            email: data.email,
                        });
                    }
                } else if (data.division_id) {
                    const divId = Number(data.division_id);
                    const div = divisionById.get(divId);

                    if (claimedSupervisorDivs.has(divId)) {
                        const first = claimedSupervisorDivs.get(divId);
                        conflictMsg = `Divisi '${div?.name}' sudah ditugaskan ke supervisor lain di baris ${first.rowIndex}`;
                    } else if (
                        div?.supervisor_id &&
                        (!isUpdate || Number(div.supervisor_id) !== Number(existingUser.id)) &&
                        !releasedDivIds.has(divId)
                    ) {
                        conflictMsg = `Divisi '${div.name}' sudah memiliki supervisor lain di sistem`;
                    } else {
                        claimedSupervisorDivs.set(divId, { rowIndex, email: data.email });
                    }
                }

                if (conflictMsg) {
                    errors.push({
                        row: rowIndex,
                        name: data.name,
                        email: data.email,
                        errors: [conflictMsg],
                    });
                    const pRow = previewRows.find((p) => p.row === rowIndex);
                    if (pRow) {
                        if (pRow.action === "create") toCreateCount = Math.max(0, toCreateCount - 1);
                        if (pRow.action === "update") toUpdateCount = Math.max(0, toUpdateCount - 1);
                        pRow.action = "error";
                        pRow.detail = conflictMsg;
                    }
                }
            });

            errors.sort((a, b) => (a.row || 0) - (b.row || 0));

            const summary = {
                total: previewRows.length,
                toCreate: toCreateCount,
                toUpdate: toUpdateCount,
                unchanged: unchangedCount,
                skipped: skippedCount,
                errorsCount: errors.length,
                newDivisionsCount: pendingNewDivisions.size,
            };

            // DRY-RUN PREVIEW RESPONSE (never writes to DB!)
            if (dryRun) {
                return {
                    success: errors.length === 0,
                    dryRun: true,
                    message:
                        errors.length > 0
                            ? `Pratinjau menemukan ${errors.length} baris tidak valid. Perbaiki Excel sebelum mengimpor.`
                            : toCreateCount + toUpdateCount === 0
                              ? "Pratinjau selesai: tidak ada data baru atau perubahan untuk disimpan."
                              : `Pratinjau siap: ${toCreateCount} baru, ${toUpdateCount} diperbarui${skippedCount ? `, ${skippedCount} dilewati` : ""}${unchangedCount ? `, ${unchangedCount} tidak berubah` : ""}.`,
                    data: {
                        mode,
                        summary,
                        newDivisions: [...pendingNewDivisions.values()],
                        warnings: warnings.slice(0, 20),
                        previewRows: previewRows.slice(0, 200),
                    },
                    errors,
                };
            }

            // COMMIT GUARD: block commit if any validation errors exist
            if (errors.length > 0) {
                return {
                    success: false,
                    message: `Ditemukan ${errors.length} baris tidak valid. Tidak ada data yang disimpan.`,
                    data: { mode, summary, warnings: warnings.slice(0, 20) },
                    errors,
                };
            }

            if (actionableRows.length === 0) {
                return {
                    success: true,
                    message: `Tidak ada perubahan baru (${unchangedCount} tidak berubah, ${skippedCount} dilewati).`,
                    data: {
                        mode,
                        count: 0,
                        created: 0,
                        updated: 0,
                        unchanged: unchangedCount,
                        skipped: skippedCount,
                        users: [],
                    },
                };
            }

            // --------------------------------------------------------------
            // ATOMIC TRANSACTION: Commit only actionable create/update rows
            // --------------------------------------------------------------
            const sequelize = User.sequelize;
            let createdCount = 0;
            let updatedCount = 0;
            const importedUsers = [];

            await sequelize.transaction(async (t) => {
                const now = new Date();
                const affectedDivisionIds = new Set();

                // Pass 0: Create brand-new divisions before upserting users (if autoCreateDivisions enabled)
                const createdDivIdByKey = new Map();
                if (autoCreateDivisions && pendingNewDivisions.size > 0) {
                    for (const [lowerKey, displayName] of pendingNewDivisions.entries()) {
                        const newDiv = await Division.create(
                            {
                                name: displayName,
                                is_active: true,
                                is_active_periode: true,
                                supervisor_id: null,
                            },
                            { transaction: t },
                        );
                        const newId = Number(newDiv.id);
                        createdDivIdByKey.set(lowerKey, newId);
                        affectedDivisionIds.add(newId);
                    }
                }

                for (const item of actionableRows) {
                    const { isUpdate, existingUser, data } = item;
                    const resolvedDivId = data.pendingDivisionKey
                        ? createdDivIdByKey.get(data.pendingDivisionKey) || null
                        : data.division_id;

                    if (isUpdate) {
                        const prevRole = existingUser.role;
                        const prevDivId = existingUser.division_id;
                        const divisionChanged =
                            Number(resolvedDivId || 0) !== Number(prevDivId || 0);

                        const updatePayload = {
                            name: data.name,
                            role: data.role,
                            nip: data.nip,
                            position: data.position,
                            phone: data.phone,
                            address: data.address,
                            division_id: resolvedDivId,
                            division_assigned_at: divisionChanged
                                ? resolvedDivId
                                    ? now
                                    : null
                                : undefined,
                            supervisor_division_assigned_at:
                                data.role === "supervisor"
                                    ? divisionChanged || prevRole !== "supervisor"
                                        ? resolvedDivId
                                            ? now
                                            : null
                                        : undefined
                                    : null,
                            supervisor_id: data.role === "user" ? undefined : null,
                            periode: data.periode,
                            sumber_magang: data.sumber_magang,
                            is_active: data.is_active,
                            bio: data.bio,
                            linkedin: data.linkedin,
                            instagram: data.instagram,
                            telegram: data.telegram,
                            github: data.github,
                            twitter: data.twitter,
                            facebook: data.facebook,
                        };

                        Object.keys(updatePayload).forEach((k) => {
                            if (updatePayload[k] === undefined) delete updatePayload[k];
                        });

                        if (data.password) {
                            updatePayload.password = await bcrypt.hash(data.password, 10);
                        }

                        await User.update(updatePayload, {
                            where: { id: existingUser.id },
                            transaction: t,
                        });

                        if (
                            prevRole === "supervisor" &&
                            (data.role !== "supervisor" || divisionChanged)
                        ) {
                            const oldDivs = await Division.findAll({
                                where: { supervisor_id: existingUser.id },
                                attributes: ["id"],
                                transaction: t,
                                raw: true,
                            });
                            const oldIds = oldDivs.map((d) => d.id);
                            if (oldIds.length > 0) {
                                await Division.update(
                                    { supervisor_id: null },
                                    { where: { id: { [Op.in]: oldIds } }, transaction: t },
                                );
                                oldIds.forEach((id) => affectedDivisionIds.add(Number(id)));
                            }
                        }

                        if (prevDivId) affectedDivisionIds.add(Number(prevDivId));
                        if (resolvedDivId) affectedDivisionIds.add(Number(resolvedDivId));

                        updatedCount++;
                        importedUsers.push({
                            id: existingUser.id,
                            name: data.name,
                            email: data.email,
                            role: data.role,
                            division_id: resolvedDivId,
                            periode: data.periode,
                            action: "updated",
                        });
                    } else {
                        const hashedPassword = await bcrypt.hash(data.password, 10);
                        const created = await User.create(
                            {
                                name: data.name,
                                email: data.email,
                                password: hashedPassword,
                                role: data.role,
                                nip: data.nip,
                                position: data.position,
                                phone: data.phone,
                                address: data.address,
                                division_id: resolvedDivId,
                                division_assigned_at: resolvedDivId ? now : null,
                                supervisor_division_assigned_at:
                                    data.role === "supervisor" && resolvedDivId ? now : null,
                                supervisor_id: null,
                                periode: data.periode,
                                is_active_periode: true,
                                sumber_magang: data.sumber_magang,
                                is_active: data.is_active,
                                bio: data.bio,
                                linkedin: data.linkedin,
                                instagram: data.instagram,
                                telegram: data.telegram,
                                github: data.github,
                                twitter: data.twitter,
                                facebook: data.facebook,
                            },
                            { transaction: t },
                        );

                        if (resolvedDivId) affectedDivisionIds.add(Number(resolvedDivId));

                        createdCount++;
                        importedUsers.push({
                            id: created.id,
                            name: created.name,
                            email: created.email,
                            role: created.role,
                            division_id: created.division_id,
                            periode: created.periode,
                            action: "created",
                        });
                    }
                }

                // Pass 2: Assign Division.supervisor_id for imported/updated supervisors
                for (const u of importedUsers) {
                    if (u.role === "supervisor" && u.division_id) {
                        await Division.update(
                            { supervisor_id: u.id },
                            { where: { id: u.division_id }, transaction: t },
                        );
                        affectedDivisionIds.add(Number(u.division_id));
                    }
                }

                // Pass 3: Re-sync supervisor_id on all Karyawan (user) members of affected divisions
                if (affectedDivisionIds.size > 0) {
                    const refreshedDivs = await Division.findAll({
                        where: { id: { [Op.in]: [...affectedDivisionIds] } },
                        attributes: ["id", "supervisor_id"],
                        transaction: t,
                        raw: true,
                    });
                    for (const d of refreshedDivs) {
                        await User.update(
                            { supervisor_id: d.supervisor_id || null },
                            {
                                where: { division_id: d.id, role: "user" },
                                transaction: t,
                            },
                        );
                    }
                }

                const noDivUserIds = importedUsers
                    .filter((u) => u.role === "user" && !u.division_id)
                    .map((u) => u.id);
                if (noDivUserIds.length > 0) {
                    await User.update(
                        { supervisor_id: null },
                        { where: { id: { [Op.in]: noDivUserIds } }, transaction: t },
                    );
                }
            });

            const msgParts = [];
            if (createdCount > 0) msgParts.push(`${createdCount} baru`);
            if (updatedCount > 0) msgParts.push(`${updatedCount} diperbarui`);
            if (pendingNewDivisions.size > 0) {
                msgParts.push(`${pendingNewDivisions.size} divisi baru dibuat`);
            }
            if (skippedCount > 0) msgParts.push(`${skippedCount} dilewati`);
            if (unchangedCount > 0) msgParts.push(`${unchangedCount} tidak berubah`);

            return {
                success: true,
                message: `Import selesai: ${msgParts.join(", ")}.`,
                data: {
                    mode,
                    count: importedUsers.length,
                    created: createdCount,
                    updated: updatedCount,
                    createdDivisions: [...pendingNewDivisions.values()],
                    unchanged: unchangedCount,
                    skipped: skippedCount,
                    users: importedUsers.slice(0, 10),
                },
            };
        } catch (error) {
            console.error("Import users error:", error);
            return {
                success: false,
                message: "Terjadi kesalahan saat mengimpor data pengguna.",
                error: error.message,
            };
        }
    }
}

export default new ImportExportUserService();

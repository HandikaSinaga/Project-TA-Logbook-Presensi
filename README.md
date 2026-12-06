# Sistem Presensi & Logbook

[![Node.js](https://img.shields.io/badge/Node.js-22.x-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-18.3.1-61DAFB?logo=react&logoColor=black)](https://reactjs.org/)
[![Express](https://img.shields.io/badge/Express-4.19.2-000000?logo=express)](https://expressjs.com/)
[![MySQL](https://img.shields.io/badge/MySQL-8.0-4479A1?logo=mysql&logoColor=white)](https://www.mysql.com/)
[![License](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

Sistem manajemen presensi, logbook harian, dan perizinan berbasis web untuk organisasi/instansi magang. Dibangun dengan **React 18 + Vite** (Frontend) dan **Express.js + Sequelize + MySQL** (Backend), dilengkapi kontrol akses berbasis role, notifikasi in-app dan email SMTP, backup database terjadwal, serta pelaporan & ekspor Excel multi-sheet.

---

## Daftar Isi

- [Fitur Utama](#fitur-utama)
- [Teknologi](#teknologi)
- [Struktur Project](#struktur-project)
- [Quick Start](#quick-start)
- [Konfigurasi Environment](#konfigurasi-environment)
- [Development](#development)
- [Dokumentasi Lengkap](#dokumentasi-lengkap)
- [Troubleshooting](#troubleshooting)
- [Lisensi](#lisensi)

---

## Fitur Utama

### Manajemen User & Divisi
- **Multi-role System**: Admin, Supervisor, dan User (Karyawan) dengan permission ketat per role.
- **Lifecycle Management**: Aktivasi/nonaktivasi user dan divisi; operasi tulis terhenti otomatis saat nonaktif sementara data historis tetap aman.
- **Import/Export Excel**: Manajemen massal user dan divisi lewat template Excel (`.xlsx`) dengan pratinjau perubahan (kolom Password otomatis diabaikan untuk akun eksisting demi privasi; penggantian password dilakukan lewat tombol Reset Password per akun).
- **Manajemen Divisi**: Modal tambah/edit divisi dengan validasi nama unik, aturan 1 supervisor per divisi, periode/batch, serta riwayat penuh saat serah-terima supervisor.
- **Reset Password**: Admin dapat mereset password user; user dapat mengganti password dengan verifikasi password lama.

### Sistem Presensi
- **Check-in / Check-out**: Verifikasi lokasi berbasis GPS + IP/WiFi kantor.
- **Deteksi Tipe Kerja**: Otomatis menentukan `onsite` (kantor) atau `offsite` (luar kantor).
- **Capture Foto**: Wajib foto selfie untuk presensi offsite (disimpan terorganisir & tervalidasi magic bytes).
- **Auto Checkout & Backfill**: Checkout otomatis akhir hari kerja dan backfill absen untuk hari kerja terlewat.
- **Kalender Kerja & Sinkronisasi Libur**: Hari libur nasional (sinkron otomatis via `HolidaySyncService`), cuti bersama, dan kalender kerja interaktif lintas role.

### Manajemen Logbook
- **Aktivitas Harian**: Pencatatan aktivitas harian lengkap dengan lampiran pendukung dan deteksi otomatis `not_filled` pada hari kerja yang tidak diisi.
- **Workflow Review**: Supervisor divisi dan Admin dapat menyetujui atau menolak logbook beserta catatan review; karyawan dapat memperbaiki dan mengajukan ulang logbook yang ditolak.

### Manajemen Izin
- **Tipe Izin**: Izin Sakit (`izin_sakit`) dan Izin Keperluan (`izin_keperluan`) dengan dukungan multi-hari, validasi kuota bulanan (default 3 hari/bulan, reset otomatis tiap awal bulan, termasuk dukungan izin lintas bulan), dan batas pengajuan (H-1).
- **Workflow Approval**: Pengajuan -> Review Supervisor/Admin -> Persetujuan/Penolakan lengkap dengan lampiran surat (JPG/PNG/PDF) dan catatan review.

### Notifikasi In-App, Priority Action Banner, & Email (SMTP)
- **Notifikasi In-App (Always-On)**: Lonceng notifikasi aktif untuk **User**, **Supervisor**, dan **Admin** mencakup pengajuan/revisi logbook, pengajuan/perubahan izin, presensi offsite (pending/disetujui/ditolak), hasil review, sinkronisasi saat Admin memproses item tim, serta eskalasi SLA > 3 hari.
- **Priority Action Banner (1-Klik)**: Banner kontekstual di tiap halaman — **User** melihat peringatan item ditolak (Logbook & Izin), sedangkan **Supervisor** & **Admin** melihat peringatan antrean menunggu review/persetujuan lengkap dengan tombol filter 1-klik.
- **Auto-Retention**: Notifikasi yang sudah dibaca dan berumur lebih dari 30 hari dibersihkan otomatis setiap hari pukul 08:00 WIB.
- **Email SMTP (Opsional)**: Terintegrasi Nodemailer dengan dukungan hot-reload `.env` dari Pengaturan Admin, auto-trim Gmail App Password, timeout aman, dan status koneksi jujur di UI.

### Laporan, Analitik, & Backup Database
- **6 Jenis Laporan Admin**: Presensi, Logbook, Izin, Performa Divisi, Performa Supervisor, dan Ringkasan Eksekutif.
- **Filter Lanjutan & Konsistensi WIB**: Rentang tanggal (termasuk preset Semua Periode), divisi, multi-user, periode, sumber magang, dan status. Seluruh timestamp (dibuat, diperbarui, direview, jam live, watermark foto, ekspor Excel) terkunci konsisten pada zona waktu **WIB (`Asia/Jakarta`, UTC+7)**.
- **Export Excel Profesional**: Format `.xlsx` (termasuk Ringkasan Eksekutif 5-sheet) lengkap dengan nama & role reviewer serta catatan review informatif.
- **Backup & Restore Database Skala Besar**: Backup manual/terjadwal (`.sql` / `.sql.gz`) dengan *keyset pagination export*, *single-pass duplicate guard*, *streaming SQL parser* (upload hingga **200 MB** via disk temp storage, anti zip-bomb 500 MB), SQL Firewall, rotasi log audit (5.000 entri), `FilterBar` + `HistoryPagination` server-side, serta verifikasi ulang password admin untuk restore/hapus.

### Keamanan
- **JWT + DB Active Check**: Setiap request memverifikasi JWT dan status `is_active` langsung ke database; sesi tersimpan lintas tab baru dengan masa berlaku JWT (`1d` / `30d`).
- **Rate Limiting Ramah Wi-Fi Kantor**: `authRateLimiter` (20 percobaan / 15 menit per IP+email) dan `apiRateLimiter` (300 req/menit per sesi user) agar karyawan yang berbagi 1 IP Wi-Fi kantor tidak saling memblokir.
- **Proteksi XSS, SQLi, CSRF, IDOR, & Path Traversal**: ORM Sequelize terparameterisasi, `sanitizeBody` global, escape HTML di frontend, validasi `Origin` CSRF, pembatasan akses lintas divisi untuk Supervisor, serta verifikasi magic bytes pada file upload.
- **Production-Ready Logging & Isolation**: Build production frontend otomatis menghapus seluruh `console.*` & `debugger` (`esbuild.drop`, `sourcemap: false`), backend otomatis membungkam `console.log`/`debug` saat `NODE_ENV=production` (opsional `LOG_LEVEL=debug`), CORS hanya mengizinkan `CLIENT_URL` (`403`), dan error `5xx` tidak membocorkan stack trace.
- **Google OAuth 2.0**: Opsi login cepat menggunakan akun Google.

---

## Teknologi

### Backend

| Teknologi | Versi | Fungsi |
|-----------|-------|--------|
| **Node.js** | 22.x | Runtime environment (ESM) |
| **Express.js** | 4.19.2 | REST API web framework |
| **MySQL** | 8.0+ | Relational database |
| **Sequelize** | 6.37.3 | ORM & migrasi |
| **jsonwebtoken** | 9.0.2 | JWT authentication |
| **bcryptjs** | 3.0.3 | Password hashing |
| **Multer** | 1.4.5 | File upload handling |
| **Sharp** | 0.34.5 | Image optimization (WebP) |
| **ExcelJS** | 4.4.0 | Export & import Excel |
| **PDFKit** | 0.17.2 | PDF generation |
| **Nodemailer** | 6.9.14 | Email SMTP notifications |
| **node-cron** | 4.2.1 | Scheduled jobs (auto-checkout, digest, backup, cleanup) |
| **google-auth-library** | 10.5.0 | Google OAuth 2.0 verification |

### Frontend

| Teknologi | Versi | Fungsi |
|-----------|-------|--------|
| **React** | 18.3.1 | UI library |
| **Vite** | 5.4.x | Build tool & dev server |
| **React Router** | 6.26.0 | Client-side routing |
| **Axios** | 1.7.7 | HTTP client + auth interceptors |
| **Bootstrap** | 5.3.3 | CSS framework (Light & Dark mode) |
| **React Bootstrap** | 2.10.4 | React UI components |
| **React Hot Toast** | 2.4.1 | Toast notifications |

---

## Struktur Project

```text
Project-TA-Logbook-Presensi/
├── backend/                         # Express.js API Server (Port 3001)
│   ├── config/
│   │   ├── config.js                # Sequelize DB config
│   │   └── uploadConfig.js          # Multer upload config
│   ├── controllers/                 # Business logic handlers
│   │   ├── AttendanceController.js
│   │   ├── AuthController.js
│   │   ├── BackupController.js
│   │   ├── CalendarController.js
│   │   ├── ConfigController.js
│   │   ├── DashboardController.js
│   │   ├── DivisionController.js
│   │   ├── HolidayController.js
│   │   ├── LeaveController.js
│   │   ├── LocationController.js
│   │   ├── LogbookController.js
│   │   ├── NotificationController.js
│   │   ├── OfficeNetworkController.js
│   │   ├── ProfileController.js
│   │   ├── ReportController.js
│   │   ├── SettingsController.js
│   │   └── UserController.js
│   ├── database/
│   │   ├── db.js                    # Database connection
│   │   ├── migrations/              # Sequelize migrations
│   │   └── seeders/                 # Database seeders
│   ├── middlewares/
│   │   ├── auth.js                  # JWT + DB is_active validation
│   │   ├── checkDivisionActive.js   # Division lifecycle guard
│   │   ├── divisionAccessControl.js # Division access control
│   │   ├── inputValidator.js        # Param validation & XSS sanitization
│   │   ├── rateLimiter.js           # NAT-friendly auth & API rate limiter
│   │   ├── roleCheck.js             # Role-based access control
│   │   ├── uploadAvatar.js          # Avatar upload handler
│   │   └── validateWorkday.js       # Workday validation
│   ├── models/                      # Sequelize models & associations
│   ├── routes/
│   │   ├── index.js
│   │   ├── adminRoutes.js
│   │   ├── authRoutes.js
│   │   ├── notificationRoutes.js
│   │   ├── supervisorRoutes.js
│   │   └── userRoutes.js
│   ├── services/
│   │   ├── AttendanceService.js
│   │   ├── DatabaseBackupService.js
│   │   ├── ExportService.js
│   │   ├── HolidaySyncService.js
│   │   ├── ImportExportUserService.js
│   │   ├── NotificationService.js
│   │   └── WorkCalendarService.js
│   ├── utils/
│   │   ├── autoCheckoutScheduler.js # Daily cron (auto-checkout, digest, escalation, cleanup)
│   │   ├── dateHelper.js
│   │   ├── locationHelper.js
│   │   ├── timeValidationHelper.js
│   │   └── uploadHelper.js          # Organized storage + magic-byte scan
│   ├── public/uploads/
│   ├── .env.example
│   ├── index.js
│   └── package.json
│
├── frontend/                        # React SPA (Port 5173)
│   ├── src/
│   │   ├── assets/styles/           # theme.css, admin.css, supervisor.css, user.css
│   │   ├── components/              # Common UI, NotificationBell, Layout per role
│   │   ├── context/                 # Theme & Auth context
│   │   ├── roles/                   # Pages per role (admin, supervisor, user, public)
│   │   ├── services/                # API service wrappers
│   │   └── utils/                   # axiosInstance, storageHelper, ProtectedRoute
│   ├── vite.config.js
│   └── package.json
│
├── docs/                            # Dokumentasi teknis
│   ├── README.md                    # Index dokumentasi & quick reference
│   ├── ARCHITECTURE.md              # Arsitektur, security model, & storage
│   ├── API_DOCUMENTATION.md         # Referensi endpoint REST API
│   └── DEPLOYMENT_GUIDE.md          # Panduan setup & deployment production
└── README.md
```

---

## Quick Start

### Prerequisites
- **Node.js** >= 22.x
- **MySQL** >= 8.0
- **Git**

### 1. Clone & Buat Database

```bash
git clone https://github.com/HandikaSinaga/Project-TA-Logbook-Presensi.git
cd Project-TA-Logbook-Presensi
```

```sql
CREATE DATABASE db_presensi_ta CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

### 2. Setup Backend

```bash
cd backend
npm install
cp .env.example .env
# Edit backend/.env sesuai konfigurasi lokal
npx sequelize-cli db:migrate
npx sequelize-cli db:seed:all   # Opsional: data awal
npm run dev
```

Backend berjalan di `http://localhost:3001`.

### 3. Setup Frontend

```bash
cd frontend
npm install
npm run dev
```

Frontend berjalan di `http://localhost:5173`.

> **Catatan:** Frontend tidak memerlukan file `.env`. Konfigurasi publik (Google Client ID, nama aplikasi) diambil otomatis dari `GET /api/config`.

---

## Konfigurasi Environment

Salin `backend/.env.example` menjadi `backend/.env`:

```env
# Application
APP_PORT=3001
NODE_ENV=development

# Database
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_password
DB_NAME=db_presensi_ta

# JWT
JWT_SECRET=your_jwt_secret_key_minimum_32_characters

# CORS (URL frontend production tanpa trailing slash)
CLIENT_URL=http://localhost:5173

# Google OAuth (Opsional)
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=

# Email SMTP (Opsional - In-App Notification tetap aktif tanpa SMTP)
EMAIL_HOST=smtp.gmail.com
EMAIL_PORT=465
EMAIL_USER=
EMAIL_PASS=
```

Generate `JWT_SECRET` aman:
```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

---

## Development

**Backend:**
```bash
npm run dev     # Development mode (nodemon)
npm start       # Production mode
```

**Frontend:**
```bash
npm run dev     # Vite dev server
npm run build   # Production build -> dist/
npm run preview # Preview production build
```

**Utility:**
```bash
cd backend
node scripts/cleanupUploads.js --dry-run  # Preview file orphan
node scripts/cleanupUploads.js            # Hapus file orphan
```

---

## Dokumentasi Lengkap

| Dokumen | Deskripsi |
|---------|-----------|
| [docs/README.md](./docs/README.md) | Index dokumentasi, quick reference, & skema tabel utama |
| [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) | Arsitektur sistem, model keamanan 30-poin, notifikasi, & storage |
| [docs/API_DOCUMENTATION.md](./docs/API_DOCUMENTATION.md) | Daftar lengkap endpoint REST API |
| [docs/DEPLOYMENT_GUIDE.md](./docs/DEPLOYMENT_GUIDE.md) | Panduan deployment & checklist keamanan production |
| [frontend/BUILD_INSTRUCTIONS.md](./frontend/BUILD_INSTRUCTIONS.md) | Solusi build frontend di Windows / PowerShell |

---

## Troubleshooting

- **Database Connection Error:** Pastikan MySQL aktif dan kredensial `DB_*` di `backend/.env` benar.
- **CORS Error di Production:** Pastikan `CLIENT_URL` di `backend/.env` sesuai domain frontend tanpa trailing slash.
- **Akun Tidak Bisa Login:** Cek `is_active = 1` pada tabel `users` dan `divisions`.
- **SMTP Belum Terhubung:** Cek status koneksi di Portal Admin -> Pengaturan -> Tab Izin & Notifikasi. Setelah `EMAIL_USER`/`EMAIL_PASS` diisi di `backend/.env`, simpan pengaturan agar SMTP otomatis reload.

---

## Lisensi

Project ini dilisensikan di bawah **[MIT License](LICENSE)**.

**Last Updated:** Desember 2026  
**Maintainer:** Handika Juan Putra Sinaga

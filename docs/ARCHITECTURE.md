# Arsitektur Sistem - Presensi & Logbook

> Dokumen ini menjelaskan arsitektur aplikasi, model keamanan, sistem notifikasi in-app & SMTP, struktur penyimpanan file, serta jadwal cron otomatis.

---

## Daftar Isi

- [Gambaran Umum](#gambaran-umum)
- [Arsitektur Aplikasi](#arsitektur-aplikasi)
- [Model Keamanan](#model-keamanan)
- [Sistem Notifikasi (In-App & SMTP)](#sistem-notifikasi-in-app--smtp)
- [Lifecycle User & Divisi](#lifecycle-user--divisi)
- [Struktur Penyimpanan File](#struktur-penyimpanan-file)
- [Alur Presensi & Schedulers](#alur-presensi--schedulers)
- [Middleware Stack](#middleware-stack)
- [Keputusan Desain](#keputusan-desain)

---

## Gambaran Umum

Sistem ini adalah **Full-Stack Web Application** dengan arsitektur:

```text
Browser -> React SPA (Vite, Port 5173) -> Express.js REST API (Port 3001) -> MySQL 8.0
```

- **Frontend**: React 18 SPA dengan Bootstrap 5.3 (Light & Dark mode), React Router 6, dan Axios interceptors.
- **Backend**: Express.js (ESM) dengan Sequelize ORM, Nodemailer, ExcelJS, Sharp, dan `node-cron`.
- **Database**: MySQL 8.0 dengan relasi foreign key.
- **Notifikasi**: In-App Notification Center berbasis tabel `notifications` (polling 60 detik + refresh `visibilitychange`) ditambah Email SMTP opsional via Nodemailer.
- **File Storage**: Penyimpanan lokal terorganisir di `backend/public/uploads/` dengan validasi MIME dan magic bytes.

---

## Arsitektur Aplikasi

### Struktur Route

| Prefix | Guard | Target |
|--------|-------|--------|
| `/api/config`, `/health` | Publik | Konfigurasi publik & health check |
| `/api/login`, `/api/register`, `/api/google-idtoken`, `/api/refresh` | `authRateLimiter` | Autentikasi & token refresh |
| `/api/logout`, `/api/me` | `authMiddleware` | Sesi aktif |
| `/api/notifications/*` | `authMiddleware` | Pusat notifikasi in-app (semua role) |
| `/api/user/*` | `authMiddleware` + `roleCheck(["user","supervisor","admin"])` | Portal Karyawan |
| `/api/supervisor/*` | `authMiddleware` + `roleCheck(["supervisor","admin"])` | Portal Supervisor |
| `/api/admin/*` | `authMiddleware` + `roleCheck(["admin"])` | Portal Admin |

---

## Model Keamanan

### 1. Authentication & Session Lintas Tab
- Password di-hash menggunakan `bcryptjs` (salt rounds `10`).
- Login menerbitkan JWT bertanda tangan `process.env.JWT_SECRET` (`expiresIn: "30d"` jika "Ingat Saya", `"1d"` jika tidak) dan cookie `httpOnly: true`, `sameSite: "lax"`, `secure: true` (production).
- Frontend menyimpan token di `localStorage` (`storageHelper.js`) agar membuka menu di tab baru tetap menjaga sesi login, sementara masa berlaku tetap dikontrol oleh klaim `exp` JWT dan `authMiddleware`.
- Setiap request terautentikasi memverifikasi JWT **dan** memeriksa `users.is_active` langsung ke database.

### 2. Rate Limiting Ramah Wi-Fi Kantor (NAT)
Di `backend/middlewares/rateLimiter.js`:
- **`authRateLimiter`**: 20 percobaan / 15 menit per kombinasi `IP + email`, sehingga brute-force pada 1 akun diblokir tanpa mengunci 50-100 karyawan lain yang login lewat 1 IP Wi-Fi kantor yang sama.
- **`apiRateLimiter`**: 300 request / menit per sesi user (fallback per IP untuk endpoint publik).

### 3. Proteksi Input, Output, & Header
- **Security Headers**: `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(self), geolocation=(self), microphone=()`, `Strict-Transport-Security` (production), serta `x-powered-by` dinonaktifkan.
- **CORS**: Di production hanya mengizinkan `process.env.CLIENT_URL` (mendukung multi-domain dipisah koma & normalisasi trailing slash, menolak origin tak sah dengan HTTP `403`); `localhost` hanya diizinkan di non-production.
- **CSRF**: Cookie `sameSite: "lax"` + validasi header `Origin` untuk request state-changing berbasis cookie tanpa Bearer token.
- **Anti-XSS**: `sanitizeBody` global membersihkan `<script>`, `<iframe>`, `<object>`, `<embed>`, protokol `javascript:`/`vbscript:`, dan event handler `on*=` (mengecualikan field password), ditambah escape HTML di `confirmDialog.jsx` dan auto-escape React.
- **Anti-SQLi**: Semua query menggunakan Sequelize ORM terparameterisasi.
- **Anti-IDOR**: User hanya dapat mengakses data miliknya; Supervisor dibatasi pada divisinya (termasuk detail logbook dan detail izin).
- **Anti-Error & Log Leakage**: Di `NODE_ENV=production`, respons `5xx` otomatis menghapus field `error`, `detail`, dan `stack`; token JWT kedaluwarsa/tidak valid dikembalikan bersih (`401`) tanpa stack trace; `vite build --mode production` menghapus semua `console.*` & `debugger` (`sourcemap: false`); dan backend membungkam `console.log`/`debug` kecuali `LOG_LEVEL=debug` disetel eksplisit.
- **Upload Security**: Batas ukuran (5 MB foto/lampiran, 10 MB Excel, **200 MB** backup SQL via disk temp storage + streaming cap 500 MB uncompressed anti zip-bomb), ekstensi ditentukan dari MIME, validasi magic bytes (JPG/PNG/GIF/WEBP/PDF) yang langsung menghapus file palsu, serta guard `path.resolve` untuk mencegah path traversal pada penghapusan file.
- **Privasi Password pada Edit User Massal**: Import Excel untuk akun eksisting secara otomatis mengabaikan kolom `Password` (menampilkan warning non-blocking di Pratinjau) sehingga password user aktif hanya dapat diubah oleh user sendiri atau lewat tombol Reset Password eksplisit per akun.

---

## Sistem Notifikasi (In-App & SMTP)

### Kanal 1: In-App Notification & Priority Action Banner (Selalu Aktif)
- Tersimpan di tabel `notifications` dan tampil pada komponen `NotificationBell` di navbar **User**, **Supervisor**, dan **Admin**, dilengkapi **Priority Action Banner** 1-klik di halaman Logbook & Izin masing-masing role.
- **Event yang memicu notifikasi:**
  - User membuat logbook baru -> **Supervisor divisi** (`/supervisor/logbooks?status=pending`) & **Admin** (`/admin/logbook?status=pending`).
  - User memperbaiki logbook ditolak -> **Supervisor divisi** & **Admin**.
  - User mengajukan izin baru / memperbarui izin pending -> **Supervisor divisi** (`/supervisor/leaves?status=pending`) & **Admin** (`/admin/leave?status=pending`), dengan eskalasi `warning` jika divisi belum memiliki supervisor aktif.
  - User check-in **Offsite** -> **Supervisor divisi** (`/supervisor/attendance`) & **Admin** (`/admin/attendance`); hasil approve/reject presensi offsite -> **User** (`/user/attendance`).
  - Supervisor/Admin menyetujui atau menolak logbook/izin -> **User** terkait; jika diproses oleh **Admin**, **Supervisor divisi** juga menerima notifikasi sinkronisasi (`logbook_processed_by_admin` / `leave_processed_by_admin`).
  - Eskalasi SLA harian (08:00 WIB) -> **Admin** jika ada antrean pending > 3 hari.
- **Auto-Retention:** Notifikasi yang sudah dibaca (`is_read = true`) dan berumur > 30 hari dihapus otomatis setiap hari pukul 08:00 WIB oleh `NotificationService.cleanupOldNotifications(30)`. Notifikasi yang belum dibaca tidak dihapus otomatis.

### Kanal 2: Email SMTP (Opsional)
- Dikonfigurasi via `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER`, `EMAIL_PASS` (mendukung fallback `SMTP_*` dan `EMAIL_SECURE`).
- `dotenv/config` dimuat pada baris pertama `backend/index.js`, dan `NotificationService.reload()` memanggil `dotenv.config({ override: true })` sehingga perubahan `.env` langsung aktif saat Admin menyimpan pengaturan.
- Mendukung auto-trim spasi pada Gmail App Password serta timeout koneksi (10 detik) agar request simpan pengaturan tidak menggantung.

---

## Lifecycle User & Divisi

- **User nonaktif (`is_active: false`)**: Semua request API ditolak (`403 ACCOUNT_DEACTIVATED`), data historis tetap tersimpan, dan backfill absensi dilewati.
- **Divisi nonaktif (`is_active: false`) / periode berakhir (`is_active_periode: false`)**: Operasi tulis user diblokir oleh `checkDivisionActive.js` (`403`), sementara riwayat presensi/logbook/izin tetap dapat dibaca.
- **Serah-terima Supervisor**: Supervisor baru pada suatu divisi dapat melihat riwayat penuh divisi tersebut sesuai cakupan `division_id`.

---

## Struktur Penyimpanan File

```text
backend/public/uploads/
├── attendance/periode-{batch}/{year}/{month}/div-{id}/user-{id}-{ts}-{hex}.webp
├── logbook/periode-{batch}/{year}/{month}/div-{id}/user-{id}-{ts}-{hex}.{ext}
├── leave/periode-{batch}/{year}/{month}/div-{id}/user-{id}-{ts}-{hex}.{ext}
└── avatars/div-{id}/user-{id}-{ts}-{hex}.webp
```

Pembersihan file orphan:
```bash
node backend/scripts/cleanupUploads.js --dry-run
node backend/scripts/cleanupUploads.js
```

---

## Alur Presensi & Schedulers

### Check-in Flow
1. Frontend mengirim koordinat GPS ke `POST /api/user/attendance/pre-check`.
2. Backend memeriksa IP/WiFi kantor dan radius GPS untuk menentukan `onsite` atau `offsite`.
3. `POST /api/user/attendance/check-in` menjalankan `validateWorkday` -> `checkDivisionActive` -> `uploadAttendancePhoto` (validasi MIME + magic bytes) -> simpan presensi.

### Cron Jobs Aktif (Timezone `Asia/Jakarta`)
- **Auto Checkout (`autoCheckoutScheduler.js`)**: Checkout otomatis di akhir hari kerja sesuai pengaturan sistem.
- **Daily Digest, Eskalasi SLA, & Cleanup Notifikasi (`08:00 WIB`)**: Kirim ringkasan logbook pending ke supervisor (jika SMTP aktif), kirim eskalasi SLA > 3 hari ke admin, dan bersihkan notifikasi `is_read = true` > 30 hari.
- **Holiday Sync (`HolidaySyncService`)**: Sinkronisasi hari libur nasional secara berkala.
- **Database Backup (`DatabaseBackupService`)**: Backup otomatis database sesuai jadwal yang diatur Admin.

---

## Middleware Stack

```text
Request
  1. Security Headers (nosniff, SAMEORIGIN, Referrer-Policy, Permissions-Policy, HSTS)
  2. CORS (CLIENT_URL di production)
  3. Cookie Parser + Body Parser (limit 2 MB)
  4. CSRF Origin Guard (untuk cookie-only state-changing requests)
  5. Production 5xx Error Sanitizer
  6. sanitizeBody (global XSS filter)
  7. apiRateLimiter / authRateLimiter
  8. authMiddleware (JWT + DB is_active check)
  9. roleCheck (RBAC)
 10. validateWorkday / checkDivisionActive / Multer + Magic-Byte Scan
 11. Controller -> Service -> Sequelize ORM -> MySQL
```

---

## Keputusan Desain

1. **Hybrid Auth (JWT + DB `is_active` Check)**: Memastikan penonaktifan akun langsung efektif pada request berikutnya tanpa menunggu token kedaluwarsa.
2. **Frontend Tanpa `.env`**: Konfigurasi publik dibaca dari `GET /api/config` sehingga build frontend bersifat portable antar environment.
3. **Soft Deactivation**: Data historis presensi, logbook, dan izin dipertahankan untuk integritas laporan meskipun user atau divisi dinonaktifkan.
4. **Kuota Izin Bulanan (`max_leave_days_per_month`)**: Kuota izin dihitung per bulan kalender (default `3` hari/bulan, rentang `1-31`) dengan validasi `approved + pending` pada operasi `create` dan `update`, termasuk pemecahan hari presisi untuk izin lintas bulan.
5. **Konsistensi Zona Waktu WIB (`Asia/Jakarta`, UTC+7)**: Backend menetapkan `process.env.TZ = "Asia/Jakarta"` + Sequelize `timezone: "+07:00"` dengan `new Date()` murni (mencegah double-shift +7 jam di server UTC); frontend memparse datetime MySQL naive sebagai `+07:00` via `parseDateSafe()` dan memformat seluruh timestamp, jam live, watermark kamera, dan ekspor Excel secara eksplisit di `Asia/Jakarta`.
6. **Backup Database Skala Besar**: Export memakai *keyset pagination* ($O(N)$), *single-pass duplicate guard*, *streaming SQL parser* (`StringDecoder("utf8")`) untuk verify/restore/upload hingga 200 MB, rotasi log audit (5.000 entri), serta paginasi & filter server-side (`FilterBar` + `HistoryPagination`).

---

**Last Updated:** Desember 2026  
**Maintainer:** Handika Juan Putra Sinaga

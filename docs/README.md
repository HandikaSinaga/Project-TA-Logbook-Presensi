# Dokumentasi Teknis - Sistem Presensi & Logbook

> Folder ini berisi dokumentasi teknis inti proyek yang disinkronkan dengan kondisi aplikasi terkini.

---

## Daftar Dokumen

| File | Deskripsi | Status |
|------|-----------|--------|
| [ARCHITECTURE.md](./ARCHITECTURE.md) | Arsitektur sistem, model keamanan, notifikasi, & struktur penyimpanan | Aktif |
| [API_DOCUMENTATION.md](./API_DOCUMENTATION.md) | Referensi lengkap endpoint REST API | Aktif |
| [DEPLOYMENT_GUIDE.md](./DEPLOYMENT_GUIDE.md) | Panduan setup lokal & deployment production | Aktif |

---

## Struktur Folder Dokumentasi

```text
docs/
├── README.md               # Index dokumentasi & quick reference
├── ARCHITECTURE.md         # Arsitektur, security model, & schedulers
├── API_DOCUMENTATION.md    # Spesifikasi REST API
└── DEPLOYMENT_GUIDE.md     # Panduan deployment & production checklist
```

---

## Quick Reference

### Menjalankan Aplikasi Lokal

```bash
# Terminal 1 - Backend (Port 3001)
cd backend && npm run dev

# Terminal 2 - Frontend (Port 5173)
cd frontend && npm run dev
```

### Generate JWT Secret

```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

---

## API Quick Reference

**Base URL:** `http://localhost:3001/api`  
**Authentication:** `Authorization: Bearer <token>`

### Public & Auth Endpoints

| Method | Endpoint | Deskripsi | Auth |
|--------|----------|-----------|------|
| GET | `/config` | Konfigurasi publik (Google Client ID, dll) | Tidak |
| POST | `/login` | Login email & password (rate-limited) | Tidak |
| POST | `/register` | Registrasi akun baru (rate-limited) | Tidak |
| POST | `/google-idtoken` | Login dengan Google ID Token (rate-limited) | Tidak |
| POST | `/refresh` | Refresh access token (rate-limited) | Tidak |
| POST | `/logout` | Logout & hapus cookie sesi | Ya |
| GET | `/me` | Ambil data user aktif | Ya |

### Shared Notification Endpoints (`/api/notifications`)

| Method | Endpoint | Deskripsi |
|--------|----------|-----------|
| GET | `/notifications` | Daftar notifikasi in-app user/supervisor/admin |
| GET | `/notifications/unread-count` | Jumlah notifikasi belum dibaca |
| PATCH | `/notifications/read-all` | Tandai semua sudah dibaca |
| PATCH | `/notifications/:id/read` | Tandai satu notifikasi sudah dibaca |
| DELETE | `/notifications/:id` | Hapus notifikasi |

### User Endpoints (`/api/user`)

| Method | Endpoint | Deskripsi |
|--------|----------|-----------|
| GET | `/dashboard` | Data dashboard user |
| GET | `/attendance`, `/attendance/today` | Riwayat & presensi hari ini |
| POST | `/attendance/pre-check` | Cek lokasi onsite/offsite sebelum check-in |
| POST | `/attendance/check-in`, `/attendance/check-out` | Check-in & check-out (foto multipart jika offsite) |
| GET/POST/PUT/DELETE | `/logbook`, `/logbook/:id` | CRUD logbook harian |
| GET/POST/PUT/DELETE | `/izin`, `/izin/quota`, `/izin/:id` | Pengajuan izin, kuota bulanan, & riwayat izin |
| GET | `/calendar`, `/calendar/date/:date` | Kalender kerja user |
| GET/PUT | `/profile`, `/profile/password`, `/profile/avatar` | Profil, ganti password, & foto profil |

### Supervisor Endpoints (`/api/supervisor`)

| Method | Endpoint | Deskripsi |
|--------|----------|-----------|
| GET | `/dashboard` | Dashboard divisi supervisor |
| GET | `/attendance`, `/attendance/today` | Monitoring presensi tim |
| GET/PUT | `/logbook`, `/logbook/:id/approve`, `/logbook/:id/reject` | Review logbook tim |
| GET/PUT | `/izin`, `/izin/:id/approve`, `/izin/:id/reject` | Review izin tim |
| GET/POST | `/division`, `/division/members`, `/division/assign`, `/division/remove` | Manajemen anggota divisi |
| GET | `/calendar`, `/calendar/date/:date` | Kalender kerja divisi |

### Admin Endpoints (`/api/admin`)

| Method | Endpoint | Deskripsi |
|--------|----------|-----------|
| GET | `/dashboard` | Dashboard global admin |
| GET/POST/PUT/DELETE | `/users`, `/users/import`, `/users/export`, `/users/:id/reset-password` | Manajemen user |
| GET/POST/PUT/DELETE | `/divisions`, `/divisions/import`, `/divisions/export` | Manajemen divisi |
| GET/POST/PUT/DELETE | `/locations`, `/office-networks` | Lokasi GPS & IP/WiFi kantor |
| GET/PUT | `/attendance`, `/logbooks`, `/leaves` | Monitoring & review global |
| GET | `/reports/{attendance,logbook,izin,summary,division,supervisor}` | 6 laporan analitik + endpoint `/export` Excel |
| GET/PUT | `/settings` | Pengaturan sistem, jam kerja, izin, & status SMTP |
| GET/POST/PATCH/DELETE | `/backups/*` | Backup streaming (keyset export), paginasi snapshot & audit log, verifikasi SHA-256, & restore (maks 200 MB, wajib password admin) |

### Error Codes Khusus

| Code | HTTP | Deskripsi |
|------|------|-----------|
| `ACCOUNT_DEACTIVATED` | 403 | Akun user dinonaktifkan oleh admin |
| `DIVISION_DEACTIVATED` | 403 | Divisi user sedang dinonaktifkan |
| `DIVISION_PERIODE_ENDED` | 403 | Periode magang divisi sudah berakhir |

---

## Database Schema (Ringkasan)

```sql
users (id, name, email, password, role, division_id, nip, position, phone, periode, sumber_magang, is_active, division_assigned_at)
divisions (id, name, description, supervisor_id, periode, is_active, is_active_periode)
attendances (id, user_id, division_id, date, check_in_time, check_out_time, check_in_photo, check_out_photo, work_type, status)
logbooks (id, user_id, date, time, activity, description, attachments, status, reviewed_by, reviewed_at, review_notes, is_system_generated)
leaves (id, user_id, type, start_date, end_date, duration, reason, attachment, status, reviewed_by, reviewed_at, review_notes)
notifications (id, user_id, actor_id, type, severity, title, message, link, is_read, read_at, metadata)
holidays (id, date, name, type, is_national)
office_networks (id, name, ip_address, cidr, is_active)
app_settings (id, key, value, type, description)
```

---

## Troubleshooting

- **`ECONNREFUSED 127.0.0.1:3306`**: Jalankan service MySQL dan cek variabel `DB_*` di `backend/.env`.
- **`401 Unauthorized`**: Token kedaluwarsa atau `JWT_SECRET` berubah; login ulang.
- **`429 Too Many Requests`**: Rate limiter aktif (auth: 20 percobaan / 15 menit per IP+email; API: 300 req/menit per sesi).
- **CORS Blocked**: Cek `CLIENT_URL` di `backend/.env` tanpa trailing slash.
- **SMTP Belum Aktif**: Isi `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER`, dan `EMAIL_PASS` di `backend/.env`, lalu simpan pengaturan notifikasi di Portal Admin agar reload otomatis.

---

**Last Updated:** Desember 2026  
**Maintainer:** Handika Juan Putra Sinaga  
**License:** MIT

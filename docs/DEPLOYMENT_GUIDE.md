# Deployment Guide - Sistem Presensi & Logbook

> Panduan setup lokal (development) hingga deployment dan hardening server production.

---

## Prerequisites

| Kebutuhan | Versi Minimum |
|-----------|---------------|
| Node.js | 22.x LTS |
| MySQL | 8.0 |
| Git | Latest |
| npm | 10.x |

Tambahan untuk production: **PM2**, **Nginx**, dan **Certbot** (Let's Encrypt SSL).

---

## Setup Lokal (Development)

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
# Edit backend/.env
npx sequelize-cli db:migrate
npx sequelize-cli db:seed:all   # Opsional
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

---

## Konfigurasi Environment (`backend/.env`)

```env
# Application
APP_PORT=3001
NODE_ENV=development        # development | production

# Database
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_db_password
DB_NAME=db_presensi_ta

# JWT Authentication
# Generate: node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
JWT_SECRET=your_jwt_secret_minimum_32_chars

# CORS (URL frontend production tanpa trailing slash)
CLIENT_URL=http://localhost:5173

# Google OAuth (Opsional)
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=

# Email SMTP (Opsional - Notifikasi In-App tetap aktif tanpa SMTP)
EMAIL_HOST=smtp.gmail.com
EMAIL_PORT=465
EMAIL_USER=
EMAIL_PASS=
```

### Nilai Wajib untuk Production

```env
NODE_ENV=production
DB_HOST=127.0.0.1
DB_USER=presensi_user
DB_PASSWORD=<password-kuat-minimal-20-karakter>
JWT_SECRET=<random-64-hex-chars>
CLIENT_URL=https://yourdomain.com
```

> **Penting:**
> - Variabel CORS yang dibaca oleh `backend/index.js` adalah `CLIENT_URL` (bukan `CORS_ORIGIN`, mendukung beberapa domain dipisah koma, tanpa trailing slash).
> - Backend otomatis menetapkan `process.env.TZ = "Asia/Jakarta"` saat startup agar seluruh timestamp konsisten **WIB (UTC+7)** meskipun VPS/Docker berjalan di zona waktu UTC.
> - **Logging Otomatis Development ↔ Production:** Saat `NODE_ENV=production`, backend otomatis membungkam `console.log`/`console.debug` (tetap menjaga `console.info`, `warn`, `error` untuk PM2; tambahkan `LOG_LEVEL=debug` di `.env` jika perlu investigasi sementara). Build frontend (`npm run build`) otomatis menghapus seluruh `console.*` & `debugger` serta mematikan `sourcemap`.
> - Jika menggunakan Nginx reverse proxy untuk fitur upload/restore backup hingga **200 MB**, pastikan `client_max_body_size 210M;` disetel pada blok `server` / `location /api/`, root Nginx hanya menunjuk ke `frontend/dist`, dan blok dotfiles (`location ~ /\. { deny all; }`).

---

## Google OAuth Setup (Opsional)

1. Buka [Google Cloud Console](https://console.cloud.google.com/) -> **APIs & Services** -> **Credentials**.
2. Buat **OAuth 2.0 Client ID** (tipe **Web application**).
3. Tambahkan **Authorized JavaScript origins**:
   - Development: `http://localhost:5173`
   - Production: `https://yourdomain.com`
4. Masukkan **Client ID** ke `GOOGLE_CLIENT_ID` di `backend/.env`.

---

## Deploy ke Production (VPS Ubuntu 22.04)

### 1. Persiapan Server

```bash
sudo apt update && sudo apt upgrade -y
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs mysql-server nginx
sudo mysql_secure_installation
sudo npm install -g pm2
```

### 2. Buat User MySQL Khusus (Jangan Pakai `root`)

```sql
CREATE DATABASE db_presensi_ta CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'presensi_user'@'localhost' IDENTIFIED BY 'GantiDenganPasswordKuat20+Karakter!';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, DROP, REFERENCES
  ON db_presensi_ta.* TO 'presensi_user'@'localhost';
FLUSH PRIVILEGES;
```

### 3. Deploy Backend & Build Frontend

```bash
git clone https://github.com/HandikaSinaga/Project-TA-Logbook-Presensi.git /var/www/presensi
cd /var/www/presensi/backend
npm install --omit=dev
cp .env.example .env
nano .env
npx sequelize-cli db:migrate
mkdir -p public/uploads
chmod -R 755 public/uploads

cd /var/www/presensi/frontend
npm install
npm run build
```

### 4. Jalankan Backend dengan PM2

```bash
cd /var/www/presensi/backend
pm2 start index.js --name "presensi-backend"
pm2 startup
pm2 save
```

---

## Konfigurasi Nginx

```nginx
server {
    listen 80;
    server_name yourdomain.com www.yourdomain.com;
    client_max_body_size 55M;

    root /var/www/presensi/frontend/dist;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location /api/ {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /uploads/ {
        alias /var/www/presensi/backend/public/uploads/;
        expires 30d;
        add_header Cache-Control "public, immutable";
    }
}
```

Aktifkan SSL dengan Certbot:
```bash
sudo apt install certbot python3-certbot-nginx -y
sudo certbot --nginx -d yourdomain.com -d www.yourdomain.com
```

---

## Monitoring & Maintenance

- **Log Backend:** `pm2 logs presensi-backend`
- **Backup Database:** Tersedia langsung dari Portal Admin -> **Backup Database** (manual maupun terjadwal otomatis).
- **Cleanup Upload Orphan:**
  ```bash
  node /var/www/presensi/backend/scripts/cleanupUploads.js --dry-run
  node /var/www/presensi/backend/scripts/cleanupUploads.js
  ```

---

## Production Security & Go-Live Checklist

- [ ] `NODE_ENV=production` di `backend/.env` (mengaktifkan HSTS, cookie `secure`, dan menyembunyikan detail error `5xx`)
- [ ] User MySQL khusus non-`root` dengan hak akses hanya pada `db_presensi_ta`
- [ ] Port `3306` MySQL ditutup dari publik (hanya `localhost` / VPC internal)
- [ ] `JWT_SECRET` acak minimal 64 karakter hex
- [ ] `CLIENT_URL` sesuai domain HTTPS production (tanpa trailing slash)
- [ ] SSL certificate aktif (HTTPS) agar kamera & GPS presensi berjalan di browser
- [ ] Firewall hanya membuka port `22`, `80`, dan `443`
- [ ] Backup database otomatis aktif di Portal Admin
- [ ] Password akun admin default sudah diganti
- [ ] Konfigurasi SMTP diisi di `backend/.env` jika notifikasi email dibutuhkan

---

## Migrasi / Ganti Domain (Tanpa Build Ulang Frontend)

Karena hasil build frontend (`frontend/dist`) memakai path relatif (`/api` dan `/uploads`), penggantian domain **tidak memerlukan** build ulang frontend:

1. **Perbarui `backend/.env`** (dukung transisi tanpa downtime dengan menulis kedua domain sementara):
   ```env
   CLIENT_URL=https://domain-lama.com,https://domain-baru.com
   ```
   Lalu restart backend: `pm2 restart presensi-backend`
2. **Perbarui `server_name` di Nginx** & terbitkan sertifikat SSL baru (`sudo certbot --nginx -d domain-baru.com`), lalu reload Nginx (`sudo nginx -t && sudo systemctl reload nginx`).
3. **Arahkan DNS A Record** domain baru ke IP server VPS.
4. **Google Cloud Console (jika pakai Login Google):** Tambahkan `https://domain-baru.com` ke *Authorized JavaScript origins*.
5. Setelah propagasi DNS selesai, hapus domain lama dari `CLIENT_URL` lalu `pm2 restart presensi-backend`.

---

**Last Updated:** Desember 2026  
**Maintainer:** Handika Juan Putra Sinaga

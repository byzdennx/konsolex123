# Panduan Deployment MyExam (`myexam-server`)

`myexam-server` dirancang sebagai repositori mandiri (open-source) yang dapat dijalankan langsung oleh setiap sekolah atau institusi menggunakan **Node.js 22+** dan **SQLite (WAL mode)** tanpa ketergantungan pada server pusat atau registry eksternal.

---

## 1. Persiapan Variabel Lingkungan & Rotasi Kunci (`.env`)

Salin `.env.example` menjadi `.env` sebelum menjalankan server produksi:

```bash
cp .env.example .env
```

### Generate Kunci Produksi Aman

1. **JWT_SECRET** (minimal 32 bytes / 64 karakter hex):
   ```bash
   openssl rand -hex 32
   ```
2. **DEFAULT_ADMIN_PASSWORD**:
   Isi dengan sandi kuat (minimal 12 karakter kombinasi huruf besar, huruf kecil, angka, dan simbol). Jika `DEFAULT_ADMIN_PASSWORD` dikosongkan, dashboard akan membuka halaman **Setup Admin Pertama** satu kali yang aman.
3. **CORS_ALLOWED_ORIGINS**:
   Isi domain HTTPS sekolah Anda, misal `https://ujian.sekolahanda.sch.id`.

### Prosedur Rotasi Kunci Sebelum Produksi & Berkala

1. Ubah `JWT_SECRET` pada file `.env` atau dashboard environment variables (Railway/Docker) dengan hasil baru `openssl rand -hex 32`.
2. Restart layanan (`pm2 reload myexam-server` atau `docker compose up -d --force-recreate`). Seluruh token sesi lama otomatis hangus sehingga pengguna/peserta melakukan autentikasi ulang dengan kunci baru.
3. Lakukan rotasi password akun Admin secara berkala melalui menu **Peserta & Akun -> Admin & Guru**.

---

## 2. Deploy ke Railway

1. Push repositori `myexam-server` ke GitHub/GitLab sekolah.
2. Buat proyek baru di **Railway** -> **Deploy from GitHub repo**.
3. File `railway.json` sudah otomatis mengatur `buildCommand` (`npm install` / `npm ci && npm run build`), `startCommand` (`node server.ts`), dan `healthcheckPath` (`/api/health`).
4. Tambahkan **Persistent Volume** di Railway dengan mount path `/app/data` agar file database SQLite tidak hilang saat redeploy.
5. Atur **Variables** di Railway:
   - `NODE_ENV=production`
   - `DATABASE_PATH=/app/data/myexam.db`
   - `JWT_SECRET=<hasil-openssl-rand-hex-32>`
   - `DEFAULT_ADMIN_PASSWORD=<sandi-admin-kuat>`
   - `COOKIE_SECURE=true`
   - `SCHOOL_NAME=<nama-sekolah>` *(opsional, agar Access Key tetap permanen saat update/rebuild)*
   - `SCHOOL_DOMAIN_URL=<url-server-sekolah>`
   - `SCHOOL_ACCESS_KEY=<kode-akses-permanen-sekolah>`

---

## 3. Deploy ke VPS Ubuntu (Node.js + PM2 + Nginx + SSL)

### Langkah A: Instalasi Node.js 22 & PM2

```bash
sudo apt update && sudo apt install -y curl build-essential python3 nginx certbot python3-certbot-nginx
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
sudo npm install -g pm2
```

### Langkah B: Build Aplikasi & Jalankan dengan PM2

```bash
git clone <url-repositori-myexam-server> /var/www/myexam-server
cd /var/www/myexam-server
npm install --no-audit --no-fund
npm run build
cp .env.example .env
nano .env # Isi JWT_SECRET, DEFAULT_ADMIN_PASSWORD, dan CORS_ALLOWED_ORIGINS

mkdir -p data logs
pm2 start ecosystem.config.cjs --env production
pm2 save
pm2 startup
```

### Langkah C: Pasang Reverse Proxy Nginx & HTTPS

```bash
sudo cp deploy/nginx.conf /etc/nginx/sites-available/myexam
sudo nano /etc/nginx/sites-available/myexam # Ganti ujian.sekolahanda.sch.id dengan domain Anda
sudo ln -s /etc/nginx/sites-available/myexam /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d ujian.sekolahanda.sch.id
```

---

## 4. Deploy Menggunakan Docker & Docker Compose

```bash
cp .env.example .env
nano .env # Pastikan JWT_SECRET dan DEFAULT_ADMIN_PASSWORD terisi

docker compose up -d --build
docker compose logs -f myexam-server
```

Database SQLite tersimpan secara persisten pada volume Docker `myexam_data` (`/app/data/myexam.db`). Untuk mencadangkan database:

```bash
docker cp myexam-server:/app/data/myexam.db ./backup-myexam-$(date +%F).db
```

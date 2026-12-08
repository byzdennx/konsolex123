# Prompt AI Coding — Aplikasi Ujian Android **MyExam Student App**

Salin dan berikan seluruh prompt di bawah ini kepada AI Coding Assistant (Android Studio Gemini, Cursor, Claude, atau Copilot) untuk membangun aplikasi ujian Android klien **MyExam** yang terhubung langsung ke backend `myexam-server`.

---

```markdown
# ROLE & GOAL
Bertindaklah sebagai Senior Android Engineer (Kotlin, Jetpack Compose, Material 3, Retrofit2, OkHttp3, Coroutines/Flow). Bangun proyek aplikasi Android native lengkap bernama **MyExam Student** sebagai klien ujian online resmi untuk terhubung ke backend mandiri `myexam-server`.

---

# 1. DESAIN ANTARMUKA (LIGHT NATURAL & ANTI-AI SLOP)
Terapkan bahasa visual **Light Natural** yang tenang, tegas, fungsional, dan bebas dari *AI slop*:
- **Palet Warna (60-30-10)**:
  - Canvas Utama: `#F7F7F4` (Warm Off-White)
  - Permukaan Kartu / Panel: `#FFFFFF` dengan garis tepi tipis `1.dp` `#E4E4DF` (tanpa drop shadow berlebihan, tanpa kartu bersarang di dalam kartu, tanpa garis aksen kiri tebal `border-l-4`)
  - Teks Utama: `#1C1D1A` (Charcoal Ink)
  - Teks Sekunder / Metadata: `#5C5E57` (Muted Stone)
  - Aksen Utama (10%): `#1F6B4E` (Botanical Forest Green) untuk tombol aksi utama dan indikator pilihan aktif
  - Semantik Data (selalu berpasangan dengan label teks):
    - Sukses / Terhubung: `#15803D`
    - Peringatan / Sisa Waktu Kritis: `#B45309`
    - Bahaya / Pelanggaran / Terblokir: `#B91C1C`
- **Anti-Slop Rules**:
  - DILARANG menggunakan gradasi warna (gradient) pada background, tombol, atau header.
  - DILARANG menggunakan sudut terlalu membulat generik (`RoundedCornerShape(8.dp)` untuk kartu/tombol, `6.dp` untuk input).
  - DILARANG membungkus metadata (nomor soal, jenis soal, poin, sisa waktu) dengan pill/chip berwarna mencolok; tampilkan sebagai teks bersih dengan pemisah `·`.
  - DILARANG menggunakan animasi dekoratif/pulsing dots.
  - Gunakan font **Plus Jakarta Sans** untuk teks UI & soal, serta **IBM Plex Mono** dengan `fontFeatureSettings = "tnum"` (`tabular-nums`) untuk timer `MM:SS`, token ruangan, NISN, dan Kode Akses.

---

# 2. ALUR NAVIGASI WAJIB (4 LAYAR UTAMA)

### Layar 1: Halaman Akses Key (Gerbang Awal Sebelum Login Siswa)
- Ditampilkan pertama kali sebelum siswa bisa mengakses halaman Login Siswa.
- **Input**:
  1. `Server URL / Domain Sekolah` (contoh: `https://ujian.sekolah.sch.id` atau IP lokal `http://192.168.1.10:3000`).
  2. `Kode Akses Sekolah` (didapat siswa dari sekolah, harus cocok dengan Kode Akses yang didaftarkan admin sekolah pada menu **Minta & Kirim Izin** di server `myexam-server`).
- **Validasi**:
  - Panggil `GET /api/health` untuk memastikan server aktif, lalu panggil `POST /api/auth/verify-access-key` dengan `{ "access_key": "..." }`.
  - Jika `valid == true`, simpan URL server & metadata sekolah ke `EncryptedSharedPreferences`, lalu arahkan ke **Layar 2 (Login Siswa)**.
- **Status Keyboard**: Keyboard lunak (IME) **DIIZINKAN** dan aktif normal.

### Layar 2: Halaman Login Siswa
- Menampilkan nama sekolah yang terverifikasi pada bagian atas (dengan opsi ganti server / Kode Akses).
- **Input**: `Username / NISN` dan `Password`.
- Panggil `POST /api/auth/student-login`. Simpan `token` JWT (Bearer) di memory / `EncryptedSharedPreferences` dan simpan profil `student`.
- **Status Keyboard**: Keyboard lunak (IME) **DIIZINKAN** dan aktif normal.

### Layar 3: Halaman Home & Join Ruang Ujian
- Segera setelah Login Siswa berhasil masuk ke Layar 3, **aktifkan System App Pinning (`startLockTask()`)** dan **Proteksi Anti-Floating App**.
- Menampilkan profil peserta (`full_name`, `nisn`, `class_name`), status koneksi ke server sekolah, **Jadwal Ujian** (`GET /api/jadwal`), serta dua bagian untuk masuk ke ruang ujian:
  1. **Ruang Ujian Reguler (Pakai Token)**: Input **Token Ruang Ujian** (6 karakter huruf kapital/angka) + tombol **"Masuk Ruang Ujian"** yang memanggil `POST /api/exam/join` dengan `room_token`.
  2. **Ruang Ujian Simulasi (Tanpa Token)**: Muat daftar 3 ruang simulasi permanen dari `GET /api/exam/simulations` (1. Pilihan Ganda semua mapel, 2. Pilihan Ganda Kompleks semua mapel, 3. Benar/Salah semua mapel). Siswa dapat langsung menekan tombol **"Mulai Simulasi"** pada salah satu dari 3 kartu simulasi tanpa mengetik token (`POST /api/exam/join` dengan `simulation_id` dan `reset_simulation = true`).
- Tombol **"Keluar / Logout"** melepas App Pinning secara sah (`stopLockTask()` setelah konfirmasi) dan kembali ke Layar Login.
- **Status Keyboard**: Keyboard lunak (IME) **MASIH DIIZINKAN** hanya untuk mengetik token ruangan.

### Layar 4: Halaman Ruang Ujian (Exam Room)
- Menampilkan header ringkas berisi Judul Ujian, Timer hitung mundur `MM:SS` (`tabular-nums`), jumlah soal terjawab, serta tombol **Keluar** (dengan konfirmasi pengawas/peringatan) dan **Kumpulkan Ujian**.
- Hanya mendukung soal **Objektif** (tanpa Esai):
  - `multiple_choice` -> Radio button tunggal
  - `complex_multiple_choice` -> Checkbox multi-pilihan
  - `true_false` -> Dua pilihan tegas (`Benar` / `Salah`)
- Navigasi nomor soal berbentuk grid datar yang bersih (terjawab vs belum terjawab).
- **Heartbeat Otomatis**: Setiap **15 detik**, kirim `POST /api/exam/heartbeat` berisi `exam_room_id`, `remaining_seconds`, `answers`, `device_info`, dan `violation_event` (jika ada). Jika respons `force_submitted == true`, hentikan sesi dan tampilkan layar selesai.
- **Auto-Submit Saat Waktu Habis**: Ketika `remaining_seconds` mencapai `0`, aplikasi **WAJIB** memanggil `POST /api/exam/submit` dengan `"remaining_seconds": 0, "auto_submitted": true` dan mengunci seluruh pilihan jawaban.
- **Tampilan Pasca-Submit**:
  - Jika `show_result == true` -> tampilkan skor (`score`), jumlah benar (`correct_count / total_questions`), dan pesan selesai.
  - Jika `show_result == false` (`score_hidden == true`) -> tampilkan pesan dari server tanpa menampilkan angka nilai sama sekali.
- Begitu ujian selesai (submit berhasil) atau siswa keluar secara sah dari Ruang Ujian dengan menekan tombol Keluar: **aktifkan kembali keyboard lunak** ke kondisi normal.

---

# 3. FITUR KEAMANAN MENENGAH (WAJIB DIIMPLEMENTASIKAN DI ANDROID)

Implementasikan seluruh modul keamanan berikut dalam package `security/` secara terstruktur:

1. **Kontrol Keyboard Dinamis (`KeyboardGuard.kt`)**:
   - Di **Layar 1 (Akses Key)**, **Layar 2 (Login Siswa)**, dan **Layar 3 (Home / Input Token)**: Keyboard lunak **DIIZINKAN** (`SOFT_INPUT_STATE_UNSPECIFIED`).
   - Saat memasuki **Layar 4 (Ruang Ujian)**: **MATIKAN / NONAKTIFKAN keyboard lunak** secara ketat:
     - Setel `window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN)`
     - Paksa sembunyikan IME melalui `InputMethodManager.hideSoftInputFromWindow(...)` setiap kali fokus berubah atau dialog muncul.
     - Pastikan tidak ada komponen `TextField` / `EditText` yang aktif di Ruang Ujian dan blokir event key/paste eksternal (`ClipboardManager` dikosongkan saat masuk ruang ujian).
     - Kembalikan izin keyboard ke normal saat keluar dari Ruang Ujian (selesai submit atau menekan tombol Keluar).

2. **System App Pinning / Screen Pinning (`KioskPinManager.kt`)**:
   - Diaktifkan **otomatis setelah siswa berhasil Login** (saat memasuki Layar 3 Home dan berlanjut di Layar 4 Ruang Ujian).
   - Gunakan `activity.startLockTask()` dengan pengecekan `ActivityManager.getLockTaskModeState()`.
   - Jika perangkat tidak memakai Device Owner, tangani dialog konfirmasi bawaan Android Screen Pinning secara persisten: apabila siswa menolak atau melepas pinning (`LOCK_TASK_MODE_NONE`) saat berada di dalam Ruang Ujian, picu **Alarm Pelanggaran** dan kirim `violation_event = "UNPINNED_APP"` ke `/api/exam/heartbeat`.
   - Hanya panggil `activity.stopLockTask()` ketika siswa melakukan Logout sah atau keluar setelah ujian selesai.

3. **Anti-Floating App, Multi-Window & Overlay Detection (`AntiFloatGuard.kt`)**:
   - Aktif di **Layar 3 (Home Screen)** dan **Layar 4 (Ruang Ujian)**.
   - Setel `android:resizeableActivity="false"` dan `android:launchMode="singleTask"` pada `<activity>` utama di `AndroidManifest.xml`.
   - Override `onMultiWindowModeChanged` dan periksa `isInMultiWindowMode` / `isInPictureInPictureMode` di `onResume()`. Jika bernilai `true`, blokir layar ujian dengan overlay peringatan penuh dan catat pelanggaran `SPLIT_SCREEN_ATTEMPT`.
   - Pasang `OnTouchListener` / `dispatchTouchEvent` untuk mendeteksi `MotionEvent.FLAG_WINDOW_IS_OBSCURED` dan `MotionEvent.FLAG_WINDOW_IS_PARTIALLY_OBSCURED` (mendeteksi aplikasi floating/chat-head di atas layar ujian). Jika terdeteksi, blokir interaksi dan kirim `violation_event = "FLOATING_APP_DETECTED"`.
   - Pantau `onWindowFocusChanged(hasFocus)` dan `LifecycleEventObserver` (`ON_PAUSE` / `ON_STOP`) saat berada di Ruang Ujian untuk mendeteksi percobaan keluar aplikasi atau membuka jendela mengambang (`APP_FOCUS_LOST`).

4. **Blokir Tangkap Layar & Rekam Layar (`ScreenCaptureGuard.kt`)**:
   - Aktif selama berada di **Layar 4 (Ruang Ujian)**:
     - Terapkan `activity.window.setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE)` saat masuk Ruang Ujian.
     - Hapus `FLAG_SECURE` (`clearFlags`) hanya setelah siswa menyelesaikan/keluar dari Ruang Ujian.
   - Pada Android 14+ (API 34+), daftarkan `Activity.ScreenCaptureCallback` sebagai deteksi tambahan dan kirim `violation_event = "SCREEN_CAPTURE_ATTEMPT"` ke `/api/exam/heartbeat` jika terpicu.

5. **Force Max Volume & Native System Alarm (`AlarmSecurityController.kt`)**:
   - Dipicu otomatis saat peserta **mencoba keluar aplikasi**, kehilangan fokus layar, melepas App Pinning, atau terdeteksi Floating App selama sesi di Ruang Ujian:
     - **Force Max Volume**: Gunakan `AudioManager` untuk menaikkan volume ke level maksimum secara paksa:
       ```kotlin
       val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
       val maxAlarmVol = audioManager.getStreamMaxVolume(AudioManager.STREAM_ALARM)
       audioManager.setStreamVolume(AudioManager.STREAM_ALARM, maxAlarmVol, 0)
       val maxMusicVol = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
       audioManager.setStreamVolume(AudioManager.STREAM_MUSIC, maxMusicVol, 0)
       ```
       Tambahkan `Lifecycle`/`Coroutine` loop ringan setiap 500ms selama alarm aktif untuk mencegah siswa menurunkan volume dengan tombol fisik perangkat.
     - **Putar Alarm Natif Sistem (TANPA file `.mp3` atau `.mp4`)**:
       Gunakan nada alarm/dering bawaan sistem Android melalui `RingtoneManager`:
       ```kotlin
       val alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
           ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
           ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
       ```
       Putar menggunakan `MediaPlayer` dengan `AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()` dan `isLooping = true` (dengan fallback `ToneGenerator(AudioManager.STREAM_ALARM, 100)` apabila `RingtoneManager` mengembalikan null di emulator/perangkat tertentu).
     - Alarm hanya berhenti ketika siswa kembali ke layar Ruang Ujian dan menekan tombol **"Saya Kembali ke Ujian"** (atau setelah pengawas mereset/memaksa selesai sesi).

---

# 4. ENDPOINT API WAJIB (`myexam-server`)

Gunakan Retrofit2 + OkHttp3 dengan interceptor `Authorization: Bearer <token>` (kecuali endpoint publik `health`, `verify-access-key`, dan `student-login`).

1. **Cek Kesehatan Server**: `GET /api/health`
   - Response `200`: `{ "status": "ok", "service": "myexam-server", "timestamp": "..." }`

2. **Verifikasi Kode Akses Sekolah (Layar 1)**: `POST /api/auth/verify-access-key`
   - Request: `{ "access_key": "MYX-8K4P2M9Q" }`
   - Response `200`: `{ "valid": true, "school_name": "SMA Negeri 1 Nusantara", "domain_url": "https://..." }`
   - Error `401`: `{ "error": "Kode akses sekolah tidak valid." }`

3. **Login Siswa (Layar 2)**: `POST /api/auth/student-login`
   - Request: `{ "username": "ahmad.fauzan", "password": "..." }` (bisa `username` atau `nisn`)
   - Response `200`:
     ```json
     {
       "token": "eyJhbGci...",
       "token_type": "Bearer",
       "student": { "id": 1, "nisn": "0071234501", "username": "ahmad.fauzan", "full_name": "Ahmad Fauzan", "class_name": "XII IPA 1" }
     }
     ```

4. **Daftar Ruang Simulasi Tanpa Token (Layar 3)**: `GET /api/exam/simulations`
   - Headers: `Authorization: Bearer <token>`
   - Response `200`: `{ "simulations": [ { "id": 1, "title": "Simulasi 1 — Pilihan Ganda (Semua Mapel)", "duration_minutes": 60, "show_result": true, "simulation_question_type": "multiple_choice", "question_count": 25, "requires_token": false } ] }`

5. **Gabung Ruang Ujian / Simulasi (Layar 3)**: `POST /api/exam/join`
   - Headers: `Authorization: Bearer <token>`
   - Request Reguler: `{ "room_token": "MTK842", "device_info": "Android 14 · Samsung Galaxy Tab A9" }`
   - Request Simulasi (tanpa token): `{ "simulation_id": 1, "reset_simulation": true, "device_info": "Android 14 · Samsung Galaxy Tab A9" }`
   - Response `200`:
     ```json
     {
       "session": { "id": 12, "status": "in_progress", "remaining_seconds": 5400, "violation_count": 0, "saved_answers": {} },
       "exam_room": { "id": 1, "title": "...", "room_token": "MTK842", "subject_code": "MAT-XII", "subject_name": "Matematika Wajib", "duration_minutes": 90, "show_result": false, "shuffle_questions": true, "max_violations": 3, "keyboard_locked": true },
       "questions": [
         { "id": 1, "question_type": "multiple_choice", "prompt": "...", "options": [{ "id": "A", "text": "..." }], "points": 10, "order_index": 1 }
       ]
     }
     ```

6. **Heartbeat & Pelaporan Pelanggaran (Layar 4, setiap 15 detik)**: `POST /api/exam/heartbeat`
   - Headers: `Authorization: Bearer <token>`
   - Request:
     ```json
     {
       "exam_room_id": 1,
       "remaining_seconds": 5340,
       "answers": { "1": ["B"], "2": ["A", "B", "D"] },
       "violation_event": "APP_FOCUS_LOST",
       "device_info": "Android 14 · Samsung Galaxy Tab A9"
     }
     ```
     *(Kirim `"violation_event": null` jika heartbeat rutin tanpa pelanggaran).*
   - Response `200`:
     ```json
     { "status": "in_progress", "force_submitted": false, "remaining_seconds": 5340, "violation_count": 1, "max_violations": 3 }
     ```

7. **Submit Jawaban & Auto-Submit Saat Timer 0 (Layar 4)**: `POST /api/exam/submit`
   - Headers: `Authorization: Bearer <token>`
   - Request:
     ```json
     { "exam_room_id": 1, "remaining_seconds": 0, "auto_submitted": true, "answers": { "1": ["B"], "2": ["A", "B", "D"] } }
     ```
   - Response `200` (jika `show_result = false`):
     `{ "submitted": true, "auto_submitted": true, "show_result": false, "score_hidden": true, "message": "Ujian selesai dan jawaban berhasil disimpan. Nilai disembunyikan oleh sekolah." }`
   - Response `200` (jika `show_result = true`):
     `{ "submitted": true, "auto_submitted": false, "show_result": true, "score_hidden": false, "score": 100, "max_score": 45, "correct_count": 4, "total_questions": 4 }`

8. **Ambil Jadwal Ujian Sekolah (Layar 3 / Home)**: `GET /api/jadwal` (dan alias `GET /api/jadwal/excel`)
   - Endpoint publik untuk menampilkan jadwal ujian yang dikonfigurasi sekolah.
   - Respons dapat berupa 2 bentuk:
     - Jika sekolah memilih mode Gambar: `{ "img": "https://example.com/example.png" }` -> tampilkan gambar jadwal dengan Coil/Glide.
     - Jika sekolah memilih mode Excel: `{ "jadwal": "..." }` (string teks/URL) atau `{ "jadwal": [ { "Hari_Tanggal": "...", "Jam": "...", "Mata_Pelajaran": "...", ... } ] }` -> parse secara fleksibel (`JsonElement`) dan tampilkan dalam tabel/daftar jadwal yang rapi.

---

# 5. STRUKTUR PROYEK ANDROID YANG DIHARAPKAN
Buat kode lengkap yang siap dikompilasi (Gradle Kotlin DSL) dengan arsitektur MVVM + Clean Repository:
- `app/src/main/AndroidManifest.xml` (izin `ACCESS_NETWORK_STATE`, `INTERNET`, `MODIFY_AUDIO_SETTINGS`, serta `resizeableActivity="false"`)
- `ui/theme/` (`Color.kt`, `Type.kt`, `Theme.kt` dengan palet Light Natural)
- `data/remote/` (`MyExamApiService.kt`, `ApiModels.kt`, `NetworkModule.kt`)
- `data/local/` (`SecureSessionStore.kt` dengan `EncryptedSharedPreferences`)
- `security/` (`KeyboardGuard.kt`, `KioskPinManager.kt`, `AntiFloatGuard.kt`, `ScreenCaptureGuard.kt`, `AlarmSecurityController.kt`)
- `ui/screens/` (`AccessKeyScreen.kt`, `StudentLoginScreen.kt`, `HomeJoinRoomScreen.kt`, `ExamRoomScreen.kt`, `ExamResultScreen.kt`)
- `MainActivity.kt` (mengorkestrasi transisi keamanan antar layar sesuai aturan status keyboard, pinning, anti-float, `FLAG_SECURE`, dan native alarm).
```

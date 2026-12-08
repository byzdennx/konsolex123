# Dokumentasi REST API & Integrasi Android — MyExam (`myexam-server`)

Seluruh endpoint REST API berada di bawah prefix `/api`.
- **Dashboard Web (Admin/Guru)** menggunakan cookie `HttpOnly; Secure; SameSite=None; Partitioned` + header `X-Requested-With: XMLHttpRequest`.
- **Aplikasi Android Peserta** menggunakan autentikasi `Authorization: Bearer <token>`.

---

## 1. Kesehatan Server

### `GET /api/health`
Memeriksa kesiapan server dan koneksi database SQLite.
- **Response `200 OK`**:
```json
{
  "status": "ok",
  "service": "myexam-server",
  "timestamp": "2026-12-07T22:50:00.000Z"
}
```

### `GET /api/jadwal` (Jadwal Ujian — Mode Gambar atau Excel)
Endpoint publik (rate-limited) untuk mengambil jadwal ujian sesuai mode aktif yang diatur di dashboard (**Pilihan 1: Gambar** atau **Pilihan 2: Excel**).
- **Response `200 OK` (Mode Gambar)**:
```json
{
  "img": "https://example.com/example.png"
}
```
- **Response `200 OK` (Mode Excel — String / Teks / URL)**:
```json
{
  "jadwal": "Hari_Tanggal: Senin, 14 Des 2026 · Jam: 07:30 - 09:00 · Mata_Pelajaran: Matematika Wajib · Token_Ruang: MTK842"
}
```
- **Response `200 OK` (Mode Excel — Array JSON)**:
```json
{
  "jadwal": [
    {
      "Hari_Tanggal": "Senin, 14 Des 2026",
      "Jam": "07:30 - 09:00",
      "Mata_Pelajaran": "Matematika Wajib",
      "Kelas": "XII IPA 1-4",
      "Token_Ruang": "MTK842"
    }
  ]
}
```

### `GET /api/jadwal/excel`
Endpoint eksplisit yang selalu mengembalikan payload Excel (`{"jadwal": "..."}` atau `{"jadwal": [...]}`) tanpa terpengaruh mode gambar.

---

## 2. Autentikasi Staf & Peserta

### `POST /api/auth/login` (Admin / Guru)
- **Headers**: `Content-Type: application/json`
- **Request Body**:
```json
{
  "username": "admin",
  "password": "PasswordKuat123!"
}
```
- **Response `200 OK`**: Menyetel cookie `Set-Cookie: myexam_token=...; HttpOnly; Secure; SameSite=None; Partitioned`
```json
{
  "user": {
    "id": 1,
    "username": "admin",
    "email": "admin@sekolah.sch.id",
    "fullName": "Administrator Sekolah",
    "role": "admin"
  }
}
```

### `POST /api/auth/verify-access-key` (Validasi Kode Akses Sekolah di Android)
Dipanggil di halaman **Akses Key** aplikasi Android sebelum menuju halaman Login Siswa.
- **Headers**: `Content-Type: application/json`
- **Request Body**:
```json
{
  "access_key": "MYX-8K4P2M9Q"
}
```
- **Response `200 OK`**:
```json
{
  "valid": true,
  "school_name": "SMA Negeri 1 Nusantara",
  "domain_url": "https://ujian.sman1.sch.id"
}
```

### `POST /api/auth/student-login` (Aplikasi Android Peserta)
- **Headers**: `Content-Type: application/json`
- **Request Body** (bisa menggunakan `username` atau `nisn`):
```json
{
  "username": "ahmad.fauzan",
  "password": "0071234501"
}
```
- **Response `200 OK`**:
```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "token_type": "Bearer",
  "student": {
    "id": 1,
    "nisn": "0071234501",
    "username": "ahmad.fauzan",
    "full_name": "Ahmad Fauzan",
    "class_name": "XII IPA 1"
  }
}
```

---

## 3. Sesi Ujian Peserta (Android Client)

### `GET /api/exam/simulations`
Mengambil daftar 3 ruang ujian simulasi permanen (menggabungkan semua mata pelajaran berdasarkan tipe soal: `multiple_choice`, `complex_multiple_choice`, dan `true_false`). Tidak memerlukan token ruang (`requires_token: false`).
- **Headers**: `Authorization: Bearer <student_token>`
- **Response `200 OK`**:
```json
{
  "simulations": [
    {
      "id": 1,
      "title": "Simulasi 1 — Pilihan Ganda (Semua Mapel)",
      "duration_minutes": 60,
      "show_result": true,
      "shuffle_questions": true,
      "max_violations": 3,
      "status": "active",
      "simulation_question_type": "multiple_choice",
      "question_count": 25,
      "requires_token": false
    }
  ]
}
```

### `POST /api/exam/join`
Peserta masuk ke ruang ujian menggunakan 6 karakter `room_token` **atau** memilih ruang simulasi tanpa token (`simulation_id` / `simulation_type`). Server mengembalikan daftar soal objektif **tanpa** kunci jawaban serta flag `keyboard_locked: true`.
- **Headers**:
  - `Authorization: Bearer <student_token>`
  - `Content-Type: application/json`
- **Request Body (Ruang Ujian Reguler — dengan token)**:
```json
{
  "room_token": "MTK842",
  "device_info": "Android 14 · Samsung Galaxy Tab A9"
}
```
- **Request Body (Ruang Ujian Simulasi — tanpa token)**:
```json
{
  "simulation_id": 1,
  "reset_simulation": true,
  "device_info": "Android 14 · Samsung Galaxy Tab A9"
}
```
*(Bisa juga menggunakan `"simulation_type": "multiple_choice" | "complex_multiple_choice" | "true_false"` sebagai pengganti `simulation_id`. Opsional `"reset_simulation": true` untuk mengulang simulasi dari awal).*
- **Response `200 OK`**:
```json
{
  "session": {
    "id": 12,
    "status": "in_progress",
    "remaining_seconds": 5400,
    "violation_count": 0,
    "saved_answers": {}
  },
  "exam_room": {
    "id": 1,
    "title": "Penilaian Akhir Semester - Matematika Wajib XII",
    "room_token": "MTK842",
    "subject_code": "MAT-XII",
    "subject_name": "Matematika Wajib",
    "duration_minutes": 90,
    "show_result": false,
    "shuffle_questions": true,
    "max_violations": 3,
    "keyboard_locked": true
  },
  "questions": [
    {
      "id": 1,
      "question_type": "multiple_choice",
      "prompt": "Diketahui fungsi f(x) = 3x^2 - 4x + 5. Nilai turunan pertama f'(2) adalah...",
      "options": [
        { "id": "A", "text": "6" },
        { "id": "B", "text": "8" }
      ],
      "points": 10,
      "order_index": 1
    }
  ]
}
```

### `POST /api/exam/heartbeat`
Dikirim berkala oleh aplikasi Android (misal setiap 15–20 detik) untuk sinkronisasi `remaining_seconds`, autosave jawaban, serta melaporkan pelanggaran jika peserta mencoba keluar dari aplikasi atau split-screen.
- **Headers**: `Authorization: Bearer <student_token>`, `Content-Type: application/json`
- **Request Body**:
```json
{
  "exam_room_id": 1,
  "remaining_seconds": 5340,
  "answers": {
    "1": ["B"],
    "2": ["A", "B", "D"]
  },
  "violation_event": "APP_FOCUS_LOST",
  "device_info": "Android 14 · Samsung Galaxy Tab A9"
}
```
- **Response `200 OK`**:
```json
{
  "status": "in_progress",
  "force_submitted": false,
  "remaining_seconds": 5340,
  "violation_count": 1,
  "max_violations": 3
}
```
*(Jika `violation_count >= max_violations`, server otomatis mengubah status menjadi `force_submitted` dan mengembalikan `"force_submitted": true`)*

### `POST /api/exam/submit`
Wajib dipanggil otomatis oleh aplikasi Android ketika `remaining_seconds` menyentuh `0` (atau ketika peserta menekan tombol Selesai).
- **Headers**: `Authorization: Bearer <student_token>`, `Content-Type: application/json`
- **Request Body**:
```json
{
  "exam_room_id": 1,
  "remaining_seconds": 0,
  "auto_submitted": true,
  "answers": {
    "1": ["B"],
    "2": ["A", "B", "D"],
    "3": ["true"],
    "4": ["C"]
  }
}
```
- **Response `200 OK` (jika `show_result = false`)**:
```json
{
  "submitted": true,
  "auto_submitted": true,
  "show_result": false,
  "score_hidden": true,
  "message": "Ujian selesai dan jawaban berhasil disimpan. Nilai disembunyikan oleh sekolah."
}
```
- **Response `200 OK` (jika `show_result = true`)**:
```json
{
  "submitted": true,
  "auto_submitted": false,
  "show_result": true,
  "score_hidden": false,
  "score": 100,
  "max_score": 45,
  "correct_count": 4,
  "total_questions": 4
}
```

---

## 4. Manajemen Dashboard, Bulk Import & Analitik (Admin / Guru)

| Method | Endpoint | Peran | Deskripsi |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/users` | Admin | Daftar seluruh akun Admin dan Guru |
| `POST` | `/api/users` | Admin | Buat akun Admin atau Guru baru |
| `PATCH` | `/api/users/:id` | Admin | Perbarui peran, status aktif, atau password staf |
| `DELETE` | `/api/users/:id` | Admin | Hapus akun staf (selain diri sendiri & admin terakhir) |
| `GET` | `/api/subjects` | Admin, Guru | Daftar mata pelajaran |
| `POST` | `/api/subjects` | Admin, Guru | Tambah mata pelajaran |
| `GET` | `/api/exam-rooms` | Admin, Guru | Daftar ruang ujian & token |
| `POST` | `/api/exam-rooms` | Admin, Guru | Buat ruang ujian (`show_result`, `duration_minutes`, `max_violations`) |
| `PATCH` | `/api/exam-rooms/:id` | Admin, Guru | Ubah status, toggle `show_result`, atau regenerasi token |
| `GET` | `/api/questions` | Admin, Guru | Daftar soal objektif (`multiple_choice`, `complex_multiple_choice`, `true_false`) |
| `POST` | `/api/questions` | Admin, Guru | Tambah soal objektif (tipe Esai ditolak `400 Bad Request`) |
| `POST` | `/api/questions/bulk` | Admin, Guru | Import massal JSON soal hasil konversi Excel |
| `POST` | `/api/students/bulk` | Admin, Guru | Import massal JSON peserta hasil konversi Excel |
| `GET` | `/api/monitoring/sessions` | Admin, Guru | Monitoring live heartbeat, status koneksi, & pelanggaran |
| `POST` | `/api/monitoring/sessions/:id/force-submit` | Admin, Guru | Paksa selesaikan sesi peserta dari dashboard |
| `GET` | `/api/results` | Admin, Guru | Rekap nilai terfilter (`exam_room_id`, `subject_id`, `student_id`, `class_name`) + `kkm` & `classes` |
| `PUT` | `/api/settings/kkm` | Admin, Guru | Simpan nilai KKM pembanding (`0..100`) |
| `DELETE` | `/api/results/:sessionId` | Admin | Hapus nilai sesi tertentu (otomatis masuk `audit_logs`) |
| `GET` | `/api/analytics/item-analysis` | Admin, Guru | Analisis butir soal & klasifikasi kesulitan (mendukung filter `class_name`) |
| `GET` | `/api/audit-logs` | Admin, Guru | Riwayat log audit keamanan & perubahan data |
| `GET` | `/api/jadwal/config` | Admin, Guru | Ambil konfigurasi sumber jadwal (Image / Excel) |
| `PUT` | `/api/jadwal/config` | Admin, Guru | Simpan konfigurasi jadwal (URL/upload gambar atau impor Excel/teks) |
| `GET` | `/api/settings/access-key` | Admin, Guru | Ambil Kode Akses permanen & status kunci perubahan 30 hari |
| `PUT` | `/api/settings/access-key` | Admin, Guru | Simpan Kode Akses permanen (perubahan kunci dibatasi 1x per 30 hari) |

### Contoh Payload `POST /api/questions/bulk`
```json
{
  "subject_id": 1,
  "exam_room_id": 1,
  "questions": [
    {
      "question_type": "multiple_choice",
      "prompt": "Hasil dari 12 x 8 adalah...",
      "options": [
        { "id": "A", "text": "84" },
        { "id": "B", "text": "96" },
        { "id": "C", "text": "108" }
      ],
      "correct_answer": ["B"],
      "points": 10
    },
    {
      "question_type": "true_false",
      "prompt": "Bilangan 17 adalah bilangan prima.",
      "correct_answer": ["true"],
      "points": 10
    }
  ]
}
```
- **Response `201 Created`**:
```json
{
  "inserted": 2,
  "skipped": 0,
  "errors": []
}
```

---

## 5. Contoh Implementasi Android (Kotlin + Retrofit + OkHttp)

### A. Konfigurasi `OkHttpClient` & `Retrofit`

```kotlin
import okhttp3.OkHttpClient
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import java.util.concurrent.TimeUnit

object MyExamNetwork {
    fun createService(baseUrl: String, tokenProvider: () -> String?): MyExamApiService {
        val client = OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(20, TimeUnit.SECONDS)
            .addInterceptor { chain ->
                val reqBuilder = chain.request().newBuilder()
                    .header("Accept", "application/json")
                tokenProvider()?.let { token ->
                    reqBuilder.header("Authorization", "Bearer $token")
                }
                chain.proceed(reqBuilder.build())
            }
            .build()

        return Retrofit.Builder()
            .baseUrl(if (baseUrl.endsWith("/")) baseUrl else "$baseUrl/")
            .client(client)
            .addConverterFactory(GsonConverterFactory.create())
            .build()
            .create(MyExamApiService::class.java)
    }
}
```

### B. Data Models & Interface Retrofit

```kotlin
import retrofit2.Response
import retrofit2.http.Body
import retrofit2.http.POST

data class StudentLoginRequest(val username: String, val password: String)
data class StudentLoginResponse(val token: String, val student: StudentProfile)
data class StudentProfile(
    val id: Long,
    val nisn: String,
    val username: String,
    val full_name: String,
    val class_name: String
)

data class JoinExamRequest(
    val room_token: String? = null,
    val simulation_id: Long? = null,
    val simulation_type: String? = null,
    val reset_simulation: Boolean = false,
    val device_info: String
)
data class SimulationRoomItem(
    val id: Long,
    val title: String,
    val duration_minutes: Int,
    val show_result: Boolean,
    val simulation_question_type: String,
    val question_count: Int,
    val requires_token: Boolean
)
data class SimulationsResponse(val simulations: List<SimulationRoomItem>)
data class JoinExamResponse(
    val session: ExamSessionState,
    val exam_room: ExamRoomMeta,
    val questions: List<ObjectiveQuestion>
)
data class ExamSessionState(
    val id: Long,
    val status: String,
    val remaining_seconds: Int,
    val violation_count: Int,
    val saved_answers: Map<String, List<String>>
)
data class ExamRoomMeta(
    val id: Long,
    val title: String,
    val room_token: String,
    val duration_minutes: Int,
    val show_result: Boolean,
    val max_violations: Int,
    val keyboard_locked: Boolean
)
data class ObjectiveQuestion(
    val id: Long,
    val question_type: String, // "multiple_choice" | "complex_multiple_choice" | "true_false"
    val prompt: String,
    val options: List<QuestionOption>,
    val points: Double
)
data class QuestionOption(val id: String, val text: String)

data class HeartbeatRequest(
    val exam_room_id: Long,
    val remaining_seconds: Int,
    val answers: Map<String, List<String>>,
    val violation_event: String? = null,
    val device_info: String
)
data class HeartbeatResponse(
    val status: String,
    val force_submitted: Boolean,
    val remaining_seconds: Int,
    val violation_count: Int,
    val max_violations: Int
)

data class SubmitExamRequest(
    val exam_room_id: Long,
    val remaining_seconds: Int,
    val auto_submitted: Boolean,
    val answers: Map<String, List<String>>
)
data class SubmitExamResponse(
    val submitted: Boolean,
    val show_result: Boolean,
    val score_hidden: Boolean,
    val score: Double? = null,
    val correct_count: Int? = null,
    val total_questions: Int? = null,
    val message: String? = null
)

interface MyExamApiService {
    @POST("api/auth/student-login")
    suspend fun studentLogin(@Body body: StudentLoginRequest): Response<StudentLoginResponse>

    @retrofit2.http.GET("api/exam/simulations")
    suspend fun getSimulations(): Response<SimulationsResponse>

    @POST("api/exam/join")
    suspend fun joinExam(@Body body: JoinExamRequest): Response<JoinExamResponse>

    @POST("api/exam/heartbeat")
    suspend fun sendHeartbeat(@Body body: HeartbeatRequest): Response<HeartbeatResponse>

    @POST("api/exam/submit")
    suspend fun submitExam(@Body body: SubmitExamRequest): Response<SubmitExamResponse>
}
```

### C. Penguncian Keyboard, Timer Auto-Submit (`remaining_seconds == 0`), & Heartbeat

```kotlin
// 1. Kunci keyboard lunak di Activity ujian agar soal objektif tidak memicu IME eksternal:
window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN)

// 2. Timer hitung mundur yang otomatis memanggil /api/exam/submit saat remaining_seconds == 0:
fun startExamCountdown(
    initialSeconds: Int,
    examRoomId: Long,
    getAnswers: () -> Map<String, List<String>>,
    api: MyExamApiService,
    scope: CoroutineScope
) {
    object : CountDownTimer(initialSeconds * 1000L, 1000L) {
        var currentSeconds = initialSeconds

        override fun onTick(millisUntilFinished: Long) {
            currentSeconds = (millisUntilFinished / 1000L).toInt()
            // Kirim heartbeat tiap 15 detik
            if (currentSeconds > 0 && currentSeconds % 15 == 0) {
                scope.launch {
                    val res = api.sendHeartbeat(
                        HeartbeatRequest(
                            exam_room_id = examRoomId,
                            remaining_seconds = currentSeconds,
                            answers = getAnswers(),
                            device_info = "${Build.MANUFACTURER} ${Build.MODEL}"
                        )
                    )
                    if (res.body()?.force_submitted == true) {
                        cancel()
                        // Arahkan ke layar selesai ujian
                    }
                }
            }
        }

        override fun onFinish() {
            scope.launch {
                val res = api.submitExam(
                    SubmitExamRequest(
                        exam_room_id = examRoomId,
                        remaining_seconds = 0,
                        auto_submitted = true,
                        answers = getAnswers()
                    )
                )
                val body = res.body()
                if (body?.score_hidden == true) {
                    // Tampilkan body.message tanpa skor
                } else {
                    // Tampilkan body?.score
                }
            }
        }
    }.start()
}
```

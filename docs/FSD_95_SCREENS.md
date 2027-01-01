# Functional Specification Document (FSD) — Willow v6 (95 Core Screens + 12 Membership Beta V4)

Dokumen FSD ini disusun mengikuti standar **System Analyst** ([`rogasper/system-analyst-skill`](https://github.com/rogasper/system-analyst-skill): `SKILL.md`, `evals/sample_fsd.md`, `references/rtm_format.md`, `references/auth_security.md`, `references/error_catalog.md`).

> **Terkait:** [ERD & DBML Lengkap](ERD.md) · [Panduan Sign in with Google (OIDC)](GOOGLE_SIGNIN_INTEGRATION.md) · [Integrasi Stream Video](STREAM_VIDEO_INTEGRATION.md) · [README Utama (Presentasi)](../README.md)

---

## 1. Business Overview, Scope, Actors & Security Rules

### 1.1 Tujuan Bisnis
**Willow v6** (*"Conversations that turn into work."*) adalah super-app kolaborasi real-time yang menggabungkan **messaging standar Matrix v1.20** (`element-hq/synapse`), **voice/video calling kelas produksi** (`Stream Video App 1741762`), **QR login lintas perangkat & OTP internasional 200+ negara** (`willow-v6-auth`), serta **alur produktivitas AI & Membership Beta V4** dalam satu identitas visual **Willow Hijau** (`#00C853`, `#0B7A3E`, `#064E27`, **Plus Jakarta Sans**).

### 1.2 Ketentuan Paket Membership Beta V4 (Locked)

| Paket | Harga | Hak yang Ditampilkan |
|---|---|---|
| **Gratis** | Rp0 | Chat pribadi/grup; tugas dan pengingat manual; **30 menit Notulen AI sekali coba** (bukan kuota bulanan). |
| **Pro** | Rp49.000 / bulan | **360 menit (6 jam)** Notulen AI pribadi/bulan (Action Plan, Ringkasan, Mind Map, Transkrip dari rekaman yang sama). |
| **Team** | Rp199.000 / bulan / workspace | **5 anggota inti** & **1.800 menit (30 jam)** Notulen AI bersama/bulan. Tamu (`guest`) tetap **gratis** tanpa memakai kursi inti. |

*Tidak ada paket tahunan, top-up, auto-charge saat kuota habis, pembelian kursi tambahan, atau klaim unlimited pada fase beta. Margin dan batas biaya provider tidak pernah tampil di UI pelanggan.*

### 1.3 Role-Permission Matrix

| Kemampuan | `guest` | `core` | `admin` | `owner` (rekaman) |
|---|---|---|---|---|
| Chat & terima tugas tanpa paywall | ✅ | ✅ | ✅ | ✅ |
| Buka notulen yang dibagikan (ACL sah) | ✅ | ✅ | ✅ | ✅ |
| Rekam & buat notulen (kuota pribadi) | ✅ (jika eligible) | ✅ | ✅ | ✅ |
| Pakai kuota Team (`quota_grant` aktif) | ❌ | ✅ | ✅ | sesuai grant |
| Kelola anggota, peran & tagihan Team | ❌ | ❌ | ✅ | ❌ |
| Edit Action Plan hasil notulen | read-only ACL | read/edit ACL | read/edit ACL | ✅ |

### 1.4 Kebijakan Keamanan & Privasi Wajib
- **Isolasi AI Ketat:** `PRIVATE_ROOM` dan pesan `id.willow.exclude_ai: true` **tidak pernah** dikirim ke AI Workbuddy atau Catch Up.
- **Autentikasi Autentik:** Tidak ada OTP hardcoded di kode klien/server. OTP diverifikasi via HMAC-SHA256 (maks. 5 salah, cooldown 30 dtk). QR login menggunakan token `m.login.token` *single-use*.
- **Analitik Aman Privasi:** PostHog memakai `session_recording: { maskAllInputs: true }` dan tidak mengirim isi pesan, password, atau OTP.

---

## 2. Katalog & Spesifikasi Lengkap 107 Layar (95 Core + 12 Membership Beta V4)

Status implementasi:
- **`LIVE_WEB`** — aktif di produksi `https://web.willowchat.biz.id`
- **`BUILT_ANDROID`** — tersedia di kode Gradle Kotlin `apps/android` (UI Willow Hijau)
- **`SPEC_READY`** — spesifikasi dan referensi visual terkunci, siap implementasi fase lanjutan


### 2.1 Modul Onboarding & Autentikasi (10 Layar)

| ID | Layar | Preview | Aktor | Kebutuhan Fungsional & CTA | State / Offline / Error | Backend / API | Status |
|---|---|---|---|---|---|---|---|
| `SCR-001` | **Welcome** | <img src="screenshots/screens/01-welcome.png" width="110" alt="SCR-001 Welcome" /> | Semua | Halaman pembuka dengan logo Willow Hijau, tagline, CTA `Get started`, `Masuk dengan QR Willow`, dan `Sudah punya akun? Masuk`. | Tampil cepat tanpa sesi; menampilkan banner jika dibuka lewat link `?qr_login=...`. | `Local SPA + `willow-auth`` | `LIVE_WEB` |
| `SCR-002` | **Phone number** | <img src="screenshots/screens/02-phone-number.png" width="110" alt="SCR-002 Phone number" /> | Pengguna baru | Input nomor telepon internasional (200+ negara & wilayah, bendera, kode dial, format E.164). CTA `Continue` / `Masuk dengan QR Willow`. | Validasi `^\+[1-9]\d{6,14}$`; error inline bila format salah; tidak reserve kuota. | ``POST /api/auth/otp/request`` | `LIVE_WEB` |
| `SCR-003` | **OTP** | <img src="screenshots/screens/03-otp.png" width="110" alt="SCR-003 OTP" /> | Pengguna baru | Verifikasi 6 digit OTP terhadap hash HMAC-SHA256 di server. CTA `Verify` / `Kirim ulang kode`. | Maks. 5 percobaan salah; cooldown resend 30 dtk; tidak ada OTP hardcoded. | ``POST /api/auth/otp/verify`` | `LIVE_WEB` |
| `SCR-004` | **Profile setup** | <img src="screenshots/screens/04-profile-setup.png" width="110" alt="SCR-004 Profile setup" /> | Pengguna baru | Lengkapi nama lengkap, `@username` Matrix, kata sandi, dan avatar awal. | Simpan `displayname` & metadata profil `id.willow.profile` saat registrasi. | ``registerRequest` + `setDisplayName`` | `LIVE_WEB` |
| `SCR-005` | **Sync contacts** | <img src="screenshots/screens/05-sync-contacts.png" width="110" alt="SCR-005 Sync contacts" /> | Pengguna baru | Opsi sinkronisasi kontak untuk menemukan rekan kerja di seluruh dunia. CTA `Sync contacts & Masuk` / `Lewati dulu`. | Opsional; chat pribadi tetap privat secara default tanpa pembacaan AI. | ``POST /_matrix/client/v3/register`` | `LIVE_WEB` |
| `SCR-006` | **Account recovery** | <img src="screenshots/screens/06-account-recovery.png" width="110" alt="SCR-006 Account recovery" /> | Pengguna | Alur pemulihan akun saat kehilangan perangkat atau lupa kata sandi. | Memerlukan verifikasi ulang identitas sebelum reset kredensial. | `Matrix UIA / Auth API` | `SPEC_READY` |
| `SCR-007` | **Change number** | <img src="screenshots/screens/07-change-number.png" width="110" alt="SCR-007 Change number" /> | Pengguna | Ganti nomor telepon terhubung tanpa kehilangan riwayat chat (PK stabil `account_id`). | Verifikasi OTP pada nomor baru sebelum memperbarui `account.phone_e164`. | ``id.willow.profile` + OTP API` | `SPEC_READY` |
| `SCR-008` | **Two-step verification** | <img src="screenshots/screens/08-two-step-verification.png" width="110" alt="SCR-008 Two-step verification" /> | Pengguna | Pengaturan PIN / verifikasi 2 langkah untuk keamanan tambahan akun. | Toggle tersedia di `Privasi & Keamanan`; produksi wajib server-enforced. | `Matrix Account / Auth API` | `LIVE_WEB` |
| `SCR-009` | **Restore backup** | <img src="screenshots/screens/09-restore-backup.png" width="110" alt="SCR-009 Restore backup" /> | Pengguna | Pulihkan cadangan kunci enkripsi & riwayat pesan saat pindah perangkat. | Validasi kunci pemulihan lokal; offline tidak menimpa state server. | `Matrix Key Backup Spec` | `SPEC_READY` |
| `SCR-010` | **QR login** | <img src="screenshots/screens/10-qr-login.png" width="110" alt="SCR-010 QR login" /> | Pengguna | Login cepat lintas perangkat menggunakan QR Willow (Matrix Spec `m.login.token`) & kode tautan 6 karakter (`XXX-XXX`). | TTL 120 dtk, polling 1.5 dtk, *single-use* consumption saat `approved`. | ``/api/auth/qr/*` + `m.login.token`` | `LIVE_WEB` |

### 2.2 Modul Messenger & Obrolan (17 Layar)

| ID | Layar | Preview | Aktor | Kebutuhan Fungsional & CTA | State / Offline / Error | Backend / API | Status |
|---|---|---|---|---|---|---|---|
| `SCR-011` | **Chats** | <img src="screenshots/screens/11-chats.png" width="110" alt="SCR-011 Chats" /> | Semua | Daftar percakapan real-time (`Personal`, `Group`, `Private Room`, `Workspace`) dengan pencarian, unread badge, dan tombol `+`. | Sinkronisasi real-time lewat `matrix-js-sdk`; auto-join undangan baru. | ``matrix-js-sdk` `/sync` + Redis` | `LIVE_WEB` |
| `SCR-012` | **Willow assistant** | <img src="screenshots/screens/12-willow-assistant.png" width="110" alt="SCR-012 Willow assistant" /> | Semua | Asisten AI di dalam alur chat untuk akses cepat Rekam, Rekaman tersimpan, Catch Up, dan Tasks. | Tanpa iklan paywall di ruang chat; menghormati `PRIVATE_ROOM`. | ``id.willow.privacy_mode`` | `LIVE_WEB` |
| `SCR-013` | **New chat** | <img src="screenshots/screens/13-new-chat.png" width="110" alt="SCR-013 New chat" /> | Semua | Buat obrolan `Personal`, `Group`, atau `Private Room` dengan pencarian direktori global (`@user` / `@user:matrix.org`). | Debounce 300 ms ke direktori pengguna Matrix lintas server. | ``searchUserDirectory` + `createRoom`` | `LIVE_WEB` |
| `SCR-014` | **Personal chat** | <img src="screenshots/screens/14-personal-chat.png" width="110" alt="SCR-014 Personal chat" /> | Anggota | Chat 1-lawan-1 real-time lengkap dengan bubble `#DCFBE8`/`#F2F4F3`, indikator mengetik, read receipt, upload file/gambar 50 MB. | Tersedia tombol Info Ruang, Voice Call, dan Video Call (Stream). | ``sendEvent(m.room.message)`` | `LIVE_WEB` |
| `SCR-015` | **Group chat** | <img src="screenshots/screens/15-group-chat.png" width="110" alt="SCR-015 Group chat" /> | Anggota / Tamu | Chat tim multi-anggota tanpa paywall. Mendukung reaksi emoji, sematan, lampiran, dan konversi ke tugas (jika `AI_WORKSPACE`). | Akses dicabut → keluar dari ruang (bukan prompt upgrade). | ``m.room.message` + `m.reaction`` | `LIVE_WEB` |
| `SCR-016` | **Private room** | <img src="screenshots/screens/16-private-room.png" width="110" alt="SCR-016 Private room" /> | Anggota | Ruang dengan isolasi privasi ketat (`PRIVATE_ROOM`). Pesan tidak dapat diproses oleh AI Workbuddy atau Catch Up. | Indikator gembok privasi tampil eksplisit di header ruang. | ``id.willow.room.kind` = `Private Room`` | `LIVE_WEB` |
| `SCR-017` | **Message actions** | <img src="screenshots/screens/17-message-actions.png" width="110" alt="SCR-017 Message actions" /> | Anggota | Sheet aksi pesan: reaksi emoji, sematkan/lepas sematan, jadikan tugas, catat keputusan, keluarkan dari Catch Up. | Beradaptasi menjadi modal terpusat di desktop & bottom-sheet di mobile. | ``m.reaction`, `m.room.pinned_events`` | `LIVE_WEB` |
| `SCR-018` | **Create group** | <img src="screenshots/screens/18-create-group.png" width="110" alt="SCR-018 Create group" /> | Pengguna | Buat grup baru dengan nama ruang, jenis privasi, dan multi-anggota. | Mengundang ID lokal maupun federasi Matrix. | ``client.createRoom()`` | `LIVE_WEB` |
| `SCR-019` | **Contact info** | <img src="screenshots/screens/19-contact-info.png" width="110" alt="SCR-019 Contact info" /> | Anggota | Informasi profil kontak, ID Matrix lengkap, aksi mulai chat/call. | Menampilkan media bersama dan opsi blokir/keluar. | `Matrix Profile API` | `BUILT_ANDROID` |
| `SCR-020` | **Group info** | <img src="screenshots/screens/20-group-info.png" width="110" alt="SCR-020 Group info" /> | Anggota | Drawer **Info Ruang**: badge `PRIVATE_ROOM`/`AI_WORKSPACE`, aksi cepat, daftar anggota, dan media/berkas bersama. | Toggle langsung dari tombol `Info` di header obrolan. | ``room.getJoinedMembers()`` | `LIVE_WEB` |
| `SCR-021` | **Archived chats** | <img src="screenshots/screens/21-archived-chats.png" width="110" alt="SCR-021 Archived chats" /> | Pengguna | Daftar percakapan yang diarsipkan tanpa menghapus riwayat. | Dapat dikembalikan ke daftar `Obrolan` kapan saja. | `Matrix Room Tags` | `BUILT_ANDROID` |
| `SCR-022` | **Starred messages** | <img src="screenshots/screens/22-starred-messages.png" width="110" alt="SCR-022 Starred messages" /> | Pengguna | Kumpulan pesan penting yang diberi bintang atau disematkan. | Filter cepat lintas ruang percakapan. | ``m.room.pinned_events`` | `SPEC_READY` |
| `SCR-023` | **Shared media** | <img src="screenshots/screens/23-shared-media.png" width="110" alt="SCR-023 Shared media" /> | Anggota | Galeri foto, dokumen, dan tautan yang pernah dibagikan dalam ruang. | Tampil terintegrasi dalam drawer **Info Ruang** di Web. | ``mxcUrlToHttp()`` | `LIVE_WEB` |
| `SCR-024` | **Attachments** | <img src="screenshots/screens/24-attachments.png" width="110" alt="SCR-024 Attachments" /> | Anggota | Pemilih lampiran gambar, PDF, dokumen kantor (maks. 50 MB via Nginx). | Upload via Matrix Media Repository `/upload`. | ``uploadContent()`` | `LIVE_WEB` |
| `SCR-025` | **Camera** | <img src="screenshots/screens/25-camera.png" width="110" alt="SCR-025 Camera" /> | Anggota | Ambil foto/video langsung dari kamera perangkat atau pemindai QR. | Fallback ke upload file jika izin kamera ditolak. | ``getUserMedia` / Android CameraX` | `SPEC_READY` |
| `SCR-026` | **Poll** | <img src="screenshots/screens/26-poll.png" width="110" alt="SCR-026 Poll" /> | Anggota | Buat jajak pendapat singkat di dalam grup chat untuk pengambilan keputusan. | Voting real-time per anggota ruang. | `Matrix Custom Event / Spec` | `SPEC_READY` |
| `SCR-027` | **Search** | <img src="screenshots/screens/27-search.png" width="110" alt="SCR-027 Search" /> | Semua | Pencarian cepat pesan, kontak, dan ruang obrolan. | Filter instan pada daftar ruang & pencarian user global. | ``searchUserDirectory()` + filter lokal` | `LIVE_WEB` |

### 2.3 Modul Calls & Video Calling Stream (7 Layar)

| ID | Layar | Preview | Aktor | Kebutuhan Fungsional & CTA | State / Offline / Error | Backend / API | Status |
|---|---|---|---|---|---|---|---|
| `SCR-028` | **Calls** | <img src="screenshots/screens/28-calls.png" width="110" alt="SCR-028 Calls" /> | Semua | Riwayat & pusat panggilan suara/video terintegrasi dengan **Stream Video (App `1741762`)**. | Klik tombol Voice/Video untuk langsung membuka `StreamCallOverlay`. | ``/api/stream/token`` | `LIVE_WEB` |
| `SCR-029` | **Incoming call** | <img src="screenshots/screens/29-incoming-call.png" width="110" alt="SCR-029 Incoming call" /> | Penerima | Layar panggilan masuk suara/video dengan tombol Terima & Tolak. | Akan dihubungkan ke Stream ringing/push notification pada tahap native. | `Stream Video Ringing` | `BUILT_ANDROID` |
| `SCR-030` | **Voice call** | <img src="screenshots/screens/30-voice-call.png" width="110" alt="SCR-030 Voice call" /> | Peserta | Panggilan suara real-time dengan mute, speaker, **Noise Cancellation**, recording, dan live transcription. | Meminta JWT token dari `/api/stream/token` dengan kamera off awal. | `Stream Video SDK (`default`)` | `LIVE_WEB` |
| `SCR-031` | **Video call** | <img src="screenshots/screens/31-video-call.png" width="110" alt="SCR-031 Video call" /> | Peserta | Panggilan video HD dengan `<SpeakerLayout />`, jumlah peserta live, **Screen Share**, **Captions**, **HLS/RTMP**, dan **SIP Dial-In**. | CSS resmi Stream dimuat; error izin mic/cam ditangani halus. | `Stream Video SDK + `stream-token`` | `LIVE_WEB` |
| `SCR-032` | **Group call** | <img src="screenshots/screens/32-group-call.png" width="110" alt="SCR-032 Group call" /> | Anggota | Panggilan multi-peserta menggunakan room ID tersanitasi dari ID ruang Matrix. | Kualitas adaptif & kontrol moderator. | `Stream Video SDK` | `LIVE_WEB` |
| `SCR-033` | **Call participants** | <img src="screenshots/screens/33-call-participants.png" width="110" alt="SCR-033 Call participants" /> | Peserta | Daftar peserta aktif di dalam panggilan beserta status mic/cam. | Badge jumlah peserta aktif live via `useParticipantCount()`. | `Stream `useCallStateHooks()`` | `LIVE_WEB` |
| `SCR-034` | **Voice note** | <img src="screenshots/screens/34-voice-note.png" width="110" alt="SCR-034 Voice note" /> | Anggota | Rekam & kirim pesan suara singkat di dalam percakapan. | Simpan sementara sebelum upload ke Matrix media store. | `MediaRecorder + `/upload`` | `SPEC_READY` |

### 2.4 Modul Workspace & Meeting Minutes (15 Layar)

| ID | Layar | Preview | Aktor | Kebutuhan Fungsional & CTA | State / Offline / Error | Backend / API | Status |
|---|---|---|---|---|---|---|---|
| `SCR-035` | **Workspaces** | <img src="screenshots/screens/35-workspaces.png" width="110" alt="SCR-035 Workspaces" /> | Anggota | Tab **Ruang** yang menampilkan workspace tim, ringkasan tugas lintas ruang, dan pintasan AI/Tagihan. | Tampil lebar terpusat (`max-w-[920px]`) pada desktop. | ``WorkScreen.tsx` + `id.willow.*`` | `LIVE_WEB` |
| `SCR-036` | **Activate workspace** | <img src="screenshots/screens/36-activate-workspace.png" width="110" alt="SCR-036 Activate workspace" /> | Admin / Anggota | Konversi ruang grup biasa menjadi `AI_WORKSPACE` dengan persetujuan eksplisit anggota. | Mencatat mode `AI_WORKSPACE` di state event Matrix. | ``id.willow.privacy_mode`` | `LIVE_WEB` |
| `SCR-037` | **Workspace home** | <img src="screenshots/screens/37-workspace-home.png" width="110" alt="SCR-037 Workspace home" /> | Anggota | Beranda workspace berisi ringkasan tugas, keputusan, Catch Up, dan pengaturan tim. | Memisahkan hak baca chat dari hak memakai kuota Team. | ``WorkspaceSubScreens.tsx`` | `LIVE_WEB` |
| `SCR-038` | **Members** | <img src="screenshots/screens/38-members.png" width="110" alt="SCR-038 Members" /> | Anggota | Daftar anggota inti (`core`), admin, dan tamu (`guest`) beserta status kursi (maks. 5 kursi inti di paket Team). | 5 kursi penuh tidak menghalangi undangan tamu. | ``workspace_membership`` | `LIVE_WEB` |
| `SCR-039` | **Roles** | <img src="screenshots/screens/39-roles.png" width="110" alt="SCR-039 Roles" /> | Admin | Manajemen peran `admin` / `core` / `guest` secara independen dari tagihan dan izin AI. | Perubahan role langsung mencabut akses admin billing bila diturunkan. | ``workspace_membership`` | `SPEC_READY` |
| `SCR-040` | **AI consent** | <img src="screenshots/screens/40-ai-consent.png" width="110" alt="SCR-040 AI consent" /> | Anggota | Sakelar persetujuan eksplisit setiap anggota sebelum pesannya boleh diproses AI. | Dapat dicabut kapan saja; tercatat versi consent-nya. | ``id.willow.privacy_mode`` | `LIVE_WEB` |
| `SCR-041` | **Catch Up** | <img src="screenshots/screens/41-catch-up.png" width="110" alt="SCR-041 Catch Up" /> | Anggota | Ringkasan otomatis percakapan yang belum dibaca pada `AI_WORKSPACE`. | Tidak menampilkan angka kuota Catch Up sebelum kebijakan dikunci. | ``buddyPlan` / AI API` | `LIVE_WEB` |
| `SCR-042` | **Decisions** | <img src="screenshots/screens/42-decisions.png" width="110" alt="SCR-042 Decisions" /> | Anggota | Daftar keputusan penting yang ditandai dari percakapan ruang. | Tersinkron sebagai `id.willow.task` dengan tag `Keputusan`. | ``id.willow.task`` | `LIVE_WEB` |
| `SCR-043` | **Memory** | <img src="screenshots/screens/43-memory.png" width="110" alt="SCR-043 Memory" /> | Anggota | Basis pengetahuan & konteks jangka panjang khusus workspace (terisolasi dari ruang lain). | Hanya membaca pesan yang memenuhi syarat AI consent. | `Workspace Knowledge Store` | `SPEC_READY` |
| `SCR-044` | **Meetings** | <img src="screenshots/screens/44-meetings.png" width="110" alt="SCR-044 Meetings" /> | Anggota | Jadwal rapat, tautan Stream Video, dan arsip notulen terkait. | Terhubung langsung ke alur **Record conversation**. | `Stream + `id.willow.meeting`` | `SPEC_READY` |
| `SCR-045` | **Record conversation** | <img src="screenshots/screens/45-record-conversation.png" width="110" alt="SCR-045 Record conversation" /> | Pemilik rekaman | Perekaman audio rapat dengan konfirmasi notice peserta terlebih dahulu. | Audio tersimpan lokal terenkripsi; proses AI hanya saat online. | ``recording`` | `SPEC_READY` |
| `SCR-046` | **Meeting minutes** | <img src="screenshots/screens/46-meeting-minutes.png" width="110" alt="SCR-046 Meeting minutes" /> | Pemilik / Shared ACL | Satu hasil notulen berisi **Action Plan**, **Ringkasan**, **Mind Map**, dan **Transkrip**. Edit PIC/tenggat/pengingat sebelum konfirmasi. | Create tugas idempotent (`UNIQUE(source_result_id, source_action_id)`). | ``POST /results/{id}/actions/confirm`` | `SPEC_READY` |
| `SCR-047` | **Announcements** | <img src="screenshots/screens/47-announcements.png" width="110" alt="SCR-047 Announcements" /> | Admin / Core | Pengumuman resmi satu arah untuk seluruh anggota workspace. | Mendukung pin & status dibaca. | `Matrix State/Message Event` | `SPEC_READY` |
| `SCR-048` | **Activity log** | <img src="screenshots/screens/48-activity-log.png" width="110" alt="SCR-048 Activity log" /> | Admin | Log aktivitas workspace, perubahan consent, peran, dan pemakaian kuota. | Append-only untuk auditability. | ``audit_log`` | `SPEC_READY` |
| `SCR-049` | **Directory** | <img src="screenshots/screens/49-directory.png" width="110" alt="SCR-049 Directory" /> | Anggota | Direktori anggota internal & lintas server Matrix untuk kolaborasi cepat. | Terintegrasi dengan `searchMatrixUsers()`. | ``user_directory`` | `LIVE_WEB` |

### 2.5 Modul Projects, Kanban & Analytics (14 Layar)

| ID | Layar | Preview | Aktor | Kebutuhan Fungsional & CTA | State / Offline / Error | Backend / API | Status |
|---|---|---|---|---|---|---|---|
| `SCR-050` | **My day** | <img src="screenshots/screens/50-my-day.png" width="110" alt="SCR-050 My day" /> | Pengguna | Filter tugas pribadi yang jatuh tempo hari ini (`Hari saya`). | Satu task ID terpadu di Board, My Day, Calendar, Gantt. | ``BoardScreen.tsx`` | `LIVE_WEB` |
| `SCR-051` | **Smart follow-up** | <img src="screenshots/screens/51-smart-follow-up.png" width="110" alt="SCR-051 Smart follow-up" /> | Pengguna | Daftar rekomendasi tindak lanjut otomatis dari pesan berpola tugas (`tolong`, `cek`, `buat`, `kirim`). | Memerlukan konfirmasi eksplisit sebelum masuk ke Board. | ``buddyPlan` / `buddyApply`` | `LIVE_WEB` |
| `SCR-052` | **Board** | <img src="screenshots/screens/52-board.png" width="110" alt="SCR-052 Board" /> | Anggota | Papan Kanban 4 kolom (`Rencana`, `Berjalan`, `Review`, `Selesai`) dengan warna semantik **Willow Hijau**. | Progress bar otomatis & tombol tambah/pindah tahap. | ``id.willow.task`` | `LIVE_WEB` |
| `SCR-053` | **Task list** | <img src="screenshots/screens/53-task-list.png" width="110" alt="SCR-053 Task list" /> | Anggota | Tampilan daftar tabular semua tugas lintas tahap & prioritas. | Mendukung pencarian dan pengurutan tenggat. | ``id.willow.task`` | `SPEC_READY` |
| `SCR-054` | **Task detail** | <img src="screenshots/screens/54-task-detail.png" width="110" alt="SCR-054 Task detail" /> | PIC / Anggota | Detail lengkap tugas, checklist langkah, PIC, due date, dan pengingat. | Perubahan step tersinkronisasi langsung ke state Matrix. | ``op: 'step' / 'review'`` | `LIVE_WEB` |
| `SCR-055` | **New task** | <img src="screenshots/screens/55-new-task.png" width="110" alt="SCR-055 New task" /> | Anggota | Modal pembuatan tugas baru (pribadi atau terkait ruang) lengkap dengan tenggat dan prioritas. | Validasi judul wajib; modal terpusat di desktop. | ``op: 'newTask'`` | `LIVE_WEB` |
| `SCR-056` | **Calendar** | <img src="screenshots/screens/56-calendar.png" width="110" alt="SCR-056 Calendar" /> | Anggota | Kalender tenggat tugas dan jadwal rapat bulanan/mingguan. | Menggunakan `task_id` yang sama dengan Board. | ``task.due_at`` | `SPEC_READY` |
| `SCR-057` | **Gantt** | <img src="screenshots/screens/57-gantt.png" width="110" alt="SCR-057 Gantt" /> | Admin / Core | Linimasa proyek visual berbasis dependensi dan rentang tanggal tugas. | Memakai data tugas terpadu workspace. | ``task`` | `SPEC_READY` |
| `SCR-058` | **Approvals** | <img src="screenshots/screens/58-approvals.png" width="110" alt="SCR-058 Approvals" /> | Admin / Reviewer | Persetujuan hasil tugas di kolom `Review` (Terima → `Selesai` / Kembalikan → `Berjalan`). | Didukung di `BoardScreen.tsx` lewat `handleReviewTask`. | ``op: 'review'`` | `LIVE_WEB` |
| `SCR-059` | **Analytics** | <img src="screenshots/screens/59-analytics.png" width="110" alt="SCR-059 Analytics" /> | Admin | Metrik penyelesaian tugas, beban kerja, dan penggunaan workspace. | Dilengkapi integrasi **PostHog** untuk event produk aman privasi. | `PostHog + `task`` | `SPEC_READY` |
| `SCR-060` | **Workload** | <img src="screenshots/screens/60-workload.png" width="110" alt="SCR-060 Workload" /> | Admin | Distribusi beban tugas per anggota inti untuk mencegah bottleneck. | Agregasi dari `task.pic_account_id`. | ``task`` | `SPEC_READY` |
| `SCR-061` | **Automation rules** | <img src="screenshots/screens/61-automation-rules.png" width="110" alt="SCR-061 Automation rules" /> | Admin | Aturan otomatis pemicu pengingat, eskalasi, atau transisi status tugas. | Terintegrasi dengan `DailyPrefs` (`quiet hours` & eskalasi). | ``id.willow.daily_prefs`` | `SPEC_READY` |
| `SCR-062` | **Portfolio** | <img src="screenshots/screens/62-portfolio.png" width="110" alt="SCR-062 Portfolio" /> | Admin | Ringkasan lintas banyak workspace/proyek dalam satu layar eksekutif. | Agregasi read-only per hak akses. | ``workspace_membership`` | `SPEC_READY` |
| `SCR-063` | **Forms** | <img src="screenshots/screens/63-forms.png" width="110" alt="SCR-063 Forms" /> | Anggota | Formulir intake permintaan pekerjaan yang otomatis menjadi tugas baru di `Rencana`. | Validasi field & idempotensi submit. | ``task`` | `SPEC_READY` |

### 2.6 Modul Office Suite & Drive (12 Layar)

| ID | Layar | Preview | Aktor | Kebutuhan Fungsional & CTA | State / Offline / Error | Backend / API | Status |
|---|---|---|---|---|---|---|---|
| `SCR-064` | **Drive** | <img src="screenshots/screens/64-drive.png" width="110" alt="SCR-064 Drive" /> | Anggota | Repositori dokumen workspace (Docs, Sheets, Slides, PDF) terhubung ke penyimpanan Matrix. | Metadata dicatat pada namespace `id.willow.office_file`. | ``id.willow.office_file`` | `SPEC_READY` |
| `SCR-065` | **Docs** | <img src="screenshots/screens/65-docs.png" width="110" alt="SCR-065 Docs" /> | Anggota | Editor dokumen kolaboratif untuk brief proyek, SOP, dan notulen. | Dukung export & riwayat revisi. | `Office Module` | `SPEC_READY` |
| `SCR-066` | **Sheets** | <img src="screenshots/screens/66-sheets.png" width="110" alt="SCR-066 Sheets" /> | Anggota | Spreadsheet ringan untuk anggaran, KPI, dan rumus dasar. | Dapat diekspor ke CSV/XLSX. | `Office Module` | `SPEC_READY` |
| `SCR-067` | **Slides** | <img src="screenshots/screens/67-slides.png" width="110" alt="SCR-067 Slides" /> | Anggota | Penyusun materi presentasi terintegrasi dengan aset workspace. | Terhubung ke `Presentation mode`. | `Office Module` | `SPEC_READY` |
| `SCR-068` | **File history** | <img src="screenshots/screens/68-file-history.png" width="110" alt="SCR-068 File history" /> | Anggota | Riwayat versi dokumen dan siapa yang melakukan perubahan terakhir. | Audit timestamp & diff ringkas. | ``id.willow.office_file`` | `SPEC_READY` |
| `SCR-069` | **File sharing** | <img src="screenshots/screens/69-file-sharing.png" width="110" alt="SCR-069 File sharing" /> | Pemilik / Admin | Atur tautan berbagi & izin `read`/`edit` per akun atau peran workspace. | Dicek pada setiap akses file. | ``result_acl`` | `SPEC_READY` |
| `SCR-070` | **File comments** | <img src="screenshots/screens/70-file-comments.png" width="110" alt="SCR-070 File comments" /> | Anggota | Komentar kontekstual pada dokumen/PDF/slide. | Terhubung ke notifikasi anggota terkait. | `Matrix Event Thread` | `SPEC_READY` |
| `SCR-071` | **PDF viewer** | <img src="screenshots/screens/71-pdf-viewer.png" width="110" alt="SCR-071 PDF viewer" /> | Anggota | Penampil file PDF langsung di dalam aplikasi tanpa keluar layar. | Mendukung media terunggah hingga 50 MB. | ``local_media_repository`` | `SPEC_READY` |
| `SCR-072` | **Templates** | <img src="screenshots/screens/72-templates.png" width="110" alt="SCR-072 Templates" /> | Semua | Pustaka template brief, notulen rapat, checklist proyek, dan laporan. | Mempercepat pembuatan dokumen standar. | `Office Templates` | `SPEC_READY` |
| `SCR-073` | **Import export** | <img src="screenshots/screens/73-import-export.png" width="110" alt="SCR-073 Import export" /> | Admin / Core | Impor dan ekspor data dokumen serta daftar tugas (JSON/CSV/PDF). | Respects tenant isolation & ACL. | `Office Module` | `SPEC_READY` |
| `SCR-074` | **Presentation mode** | <img src="screenshots/screens/74-presentation-mode.png" width="110" alt="SCR-074 Presentation mode" /> | Anggota | Mode layar penuh bebas distraksi untuk menyajikan deck saat panggilan Stream Video. | Kompatibel dengan fitur **Screen Share**. | `Stream + Slides` | `SPEC_READY` |
| `SCR-075` | **Scanner** | <img src="screenshots/screens/75-scanner.png" width="110" alt="SCR-075 Scanner" /> | Pengguna | Pemindai dokumen kamera menjadi PDF bersih untuk dibagikan ke ruang. | Menggunakan kamera perangkat. | `Camera + Media API` | `SPEC_READY` |

### 2.7 Modul AI Workbuddy & Ask Willow (10 Layar)

| ID | Layar | Preview | Aktor | Kebutuhan Fungsional & CTA | State / Offline / Error | Backend / API | Status |
|---|---|---|---|---|---|---|---|
| `SCR-076` | **Ask Willow** | <img src="screenshots/screens/76-ask-willow.png" width="110" alt="SCR-076 Ask Willow" /> | Anggota | Tanya jawab bahasa alami atas isi pesan yang memenuhi izin di `AI_WORKSPACE`. | Menolak query pada pesan `PRIVATE_ROOM` / `exclude_ai`. | ``op: 'ask'` (`AssistantScreen.tsx`)` | `LIVE_WEB` |
| `SCR-077` | **Ask history** | <img src="screenshots/screens/77-ask-history.png" width="110" alt="SCR-077 Ask history" /> | Pengguna | Riwayat pertanyaan dan jawaban Ask Willow sebelumnya. | Tersimpan sesuai kebijakan retensi. | `AI History Store` | `SPEC_READY` |
| `SCR-078` | **Workbuddy** | <img src="screenshots/screens/78-workbuddy.png" width="110" alt="SCR-078 Workbuddy" /> | Anggota | Layar **AI Workbuddy** lintas ruang: deteksi tindak lanjut & aksi terverifikasi. | Hanya memproses ruang dengan `AI_WORKSPACE` aktif. | ``AiWorkbuddyScreen.tsx`` | `LIVE_WEB` |
| `SCR-079` | **AI run** | <img src="screenshots/screens/79-ai-run.png" width="110" alt="SCR-079 AI run" /> | Anggota | Monitor eksekusi ekstraksi tugas / ringkasan AI secara real-time. | Menampilkan progres dan tombol batal aman. | ``note_job`` | `SPEC_READY` |
| `SCR-080` | **AI review** | <img src="screenshots/screens/80-ai-review.png" width="110" alt="SCR-080 AI review" /> | Anggota | Review usulan tugas/keputusan hasil AI sebelum diterapkan ke Board. | Human-in-the-loop: tidak ada auto-commit tanpa konfirmasi. | ``buddyApply`` | `LIVE_WEB` |
| `SCR-081` | **AI history** | <img src="screenshots/screens/81-ai-history.png" width="110" alt="SCR-081 AI history" /> | Anggota | Log seluruh proses AI yang pernah dijalankan beserta referensi sumbernya. | Tidak mencatat isi pesan privat yang dikecualikan. | ``note_job`` | `SPEC_READY` |
| `SCR-082` | **AI schedules** | <img src="screenshots/screens/82-ai-schedules.png" width="110" alt="SCR-082 AI schedules" /> | Admin / Core | Jadwal ringkasan harian (Catch Up pagi/malam) & jam tenang (`quiet hours`). | Diatur melalui modal `DailySheet`. | ``id.willow.daily_prefs`` | `LIVE_WEB` |
| `SCR-083` | **AI connectors** | <img src="screenshots/screens/83-ai-connectors.png" width="110" alt="SCR-083 AI connectors" /> | Admin | Integrasi konektor eksternal (Google Workspace, kalender, webhook). | Diaktifkan per workspace oleh admin. | `Integrations Config` | `SPEC_READY` |
| `SCR-084` | **AI settings** | <img src="screenshots/screens/84-ai-settings.png" width="110" alt="SCR-084 AI settings" /> | Admin / Pengguna | Konfigurasi preferensi model, bahasa output, dan batas isolasi privasi AI. | Memisahkan `PRIVATE_ROOM` dari pemrosesan AI. | ``id.willow.privacy_mode`` | `LIVE_WEB` |
| `SCR-085` | **AI usage** | <img src="screenshots/screens/85-ai-usage.png" width="110" alt="SCR-085 AI usage" /> | Admin / Pengguna | Ringkasan konsumsi menit Notulen AI (`used`, `held`, `remaining`, `reset_at`). | Tanpa menampilkan margin/biaya provider internal. | ``quota_bucket`` | `SPEC_READY` |

### 2.8 Modul Account, Billing & Devices (10 Layar)

| ID | Layar | Preview | Aktor | Kebutuhan Fungsional & CTA | State / Offline / Error | Backend / API | Status |
|---|---|---|---|---|---|---|---|
| `SCR-086` | **Profile** | <img src="screenshots/screens/86-profile.png" width="110" alt="SCR-086 Profile" /> | Semua | Tab **Saya**: profil `@user:server`, tombol **QR Willow**, tombol **Unduh Aplikasi Android (APK)** (~22 MB), menu pengaturan, dan keluar akun. | Layout lebar terpusat di desktop; link download langsung ke `/download/willow-v6.apk`. | ``MeScreen.tsx`` | `LIVE_WEB` |
| `SCR-087` | **Privacy** | <img src="screenshots/screens/87-privacy.png" width="110" alt="SCR-087 Privacy" /> | Semua | Pengaturan `PRIVATE_ROOM` default, verifikasi 2 langkah (2FA), dan info enkripsi Matrix v1.20. | Toggle lokal siap diikat ke server policy. | ``AccountSubScreens.tsx`` | `LIVE_WEB` |
| `SCR-088` | **Notifications** | <img src="screenshots/screens/88-notifications.png" width="110" alt="SCR-088 Notifications" /> | Semua | Atur notifikasi pesan, panggilan, tugas, dan jam tenang. | Terhubung ke `DailyPrefs`. | ``id.willow.daily_prefs`` | `LIVE_WEB` |
| `SCR-089` | **Devices** | <img src="screenshots/screens/89-devices.png" width="110" alt="SCR-089 Devices" /> | Semua | Layar **Perangkat & Sinkronisasi**: pemindai kamera QR Willow, input kode tautan 6 karakter, dan daftar perangkat aktif **real dari Synapse**. | Refresh otomatis setelah menyetujui login perangkat baru. | ``getDevices()` + `requestLoginToken()`` | `LIVE_WEB` |
| `SCR-090` | **Billing** | <img src="screenshots/screens/90-billing.png" width="110" alt="SCR-090 Billing" /> | Semua | Halaman **Paket & Kuota**: saldo pribadi terpisah (`Gratis Rp0` / `Pro Rp49.000` / `Team Rp199.000`), riwayat & pulihkan pembelian. | UI simulasi siap disambungkan ke API server. | ``subscription` + `quota_bucket`` | `LIVE_WEB` |
| `SCR-091` | **Checkout** | <img src="screenshots/screens/91-checkout.png" width="110" alt="SCR-091 Checkout" /> | Pembeli / Admin | Ringkasan pembayaran paket Pro/Team tanpa auto-charge bila kuota habis. | Status awal `pending`; tidak mengaktifkan paket sebelum verifikasi server. | ``payment`` | `LIVE_WEB` |
| `SCR-092` | **Payment history** | <img src="screenshots/screens/92-payment-history.png" width="110" alt="SCR-092 Payment history" /> | Pembeli / Admin | Riwayat transaksi yang hanya dapat dilihat oleh pembeli atau admin scope terkait. | Snapshot bertimestamp, tidak mengubah entitlement. | ``payment`` | `SPEC_READY` |
| `SCR-093` | **Storage** | <img src="screenshots/screens/93-storage.png" width="110" alt="SCR-093 Storage" /> | Pengguna | Ringkasan pemakaian ruang penyimpanan media & lampiran per ruang. | Opsi pembersihan cache lokal. | ``local_media_repository`` | `SPEC_READY` |
| `SCR-094` | **Appearance** | <img src="screenshots/screens/94-appearance.png" width="110" alt="SCR-094 Appearance" /> | Semua | Info tema **Willow Hijau** (`#00C853` / `#0B7A3E` / `#064E27`, **Plus Jakarta Sans**). | Konsisten 1-to-1 antara Web & Android APK. | ``index.css` & `Theme.kt`` | `LIVE_WEB` |
| `SCR-095` | **Support** | <img src="screenshots/screens/95-support.png" width="110" alt="SCR-095 Support" /> | Semua | Pusat bantuan, panduan cepat, dan kontak dukungan teknis Willow. | Tautan dokumentasi & pelaporan masalah. | `Static / Helpdesk` | `SPEC_READY` |

### 2.9 Modul Kontekstual Membership Beta V4 (12 Layar Tambahan)

| ID | Layar | Preview | Aktor | Kebutuhan Fungsional & CTA | State / Offline / Error | Backend / API | Status |
|---|---|---|---|---|---|---|---|
| `SCR-096` | **Undangan grup** | <img src="screenshots/screens/96-undangan-grup.png" width="110" alt="SCR-096 Undangan grup" /> | Penerima undangan | Halaman undangan eksternal ke grup sebagai tamu (`guest`) tanpa paywall, kartu kredit, atau syarat consent AI. | Link invalid/expired ditolak server; offline tidak konfirmasi masuk. | ``workspace_membership`` | `SPEC_READY` |
| `SCR-097` | **Login undangan** | <img src="screenshots/screens/97-login-undangan.png" width="110" alt="SCR-097 Login undangan" /> | Tamu belum login | Verifikasi nomor & OTP untuk langsung kembali ke chat grup setelah sukses. | Gunakan komponen OTP eksisting + return URL invite. | ``/api/auth/otp/*`` | `SPEC_READY` |
| `SCR-098` | **Rekaman tersimpan** | <img src="screenshots/screens/98-rekaman-tersimpan.png" width="110" alt="SCR-098 Rekaman tersimpan" /> | Pemilik / Shared ACL | Daftar rekaman audio & job notulen yang sama (tidak menggandakan job). CTA `Buat notulen` / `Buka notulen`. | Menampilkan snapshot lokal saat offline; share ACL wajib divalidasi. | ``recording` + `note_job`` | `SPEC_READY` |
| `SCR-099` | **Periksa kuota** | <img src="screenshots/screens/99-periksa-kuota.png" width="110" alt="SCR-099 Periksa kuota" /> | Pemilik / Core grant | Tampilkan durasi, pembayar, saldo, proyeksi sebelum reserve atomik. Tidak ada fallback otomatis ke saldo pribadi. | Ditolak jika offline atau `quote_version` stale. | ``POST /recordings/{id}/quote`` | `SPEC_READY` |
| `SCR-100` | **Status notulen** | <img src="screenshots/screens/100-status-notulen.png" width="110" alt="SCR-100 Status notulen" /> | Pemilik / Shared ACL | Alur status: `Mengunggah → Dalam antrean → Membuat notulen → Siap ditinjau`. Gagal terkonfirmasi tidak memotong kuota. | Reconnect dengan job ID yang sama; unknown ≠ gagal/refund. | ``GET /note-jobs/{id}`` | `SPEC_READY` |
| `SCR-101` | **Kuota tidak cukup** | <img src="screenshots/screens/101-kuota-tidak-cukup.png" width="110" alt="SCR-101 Kuota tidak cukup" /> | Pemilik | Tampilkan perbandingan eksplisit (mis. 24 vs 18 menit). CTA `Simpan rekaman` / `Lihat paket` atau `Hubungi admin`. | Rekaman tetap aman tersimpan tanpa debit. | ``409 QUOTA_INSUFFICIENT`` | `SPEC_READY` |
| `SCR-102` | **Pengaturan Team** | <img src="screenshots/screens/102-pengaturan-team.png" width="110" alt="SCR-102 Pengaturan Team" /> | Member / Admin | Saldo workspace bersama (`1.800 mnt`), status 5/5 kursi inti, dan undangan tamu gratis tanpa biaya kursi. | Aksi `Kelola tagihan` hanya tampil/aktif untuk `admin`. | ``workspace_membership` + `subscription`` | `SPEC_READY` |
| `SCR-103` | **Pilihan paket** | <img src="screenshots/screens/103-pilihan-paket.png" width="110" alt="SCR-103 Pilihan paket" /> | Personal / Admin Team | Pilihan paket sesuai scope: Gratis Rp0, Pro Rp49.000/bln, Team Rp199.000/bln/workspace (tanpa tahunan/top-up di beta). | Tidak menampilkan margin atau batas biaya provider. | ``subscription`` | `SPEC_READY` |
| `SCR-104` | **Status pembayaran** | <img src="screenshots/screens/104-status-pembayaran.png" width="110" alt="SCR-104 Status pembayaran" /> | Pembeli / Admin | Status verifikasi server: `pending` (paket lama), `verified` (aktif), atau `failed` (tidak berubah). CTA `Pulihkan pembelian`. | Unknown tetap rekonsiliasi, jangan ulang charge. | ``GET /payments/{id}`` | `LIVE_WEB` |
| `SCR-105` | **Kelola paket** | <img src="screenshots/screens/105-kelola-paket.png" width="110" alt="SCR-105 Kelola paket" /> | Pembeli Pro / Admin Team | Info periode aktif, tanggal berakhir, akses riwayat pembayaran, dan tombol `Batalkan paket`. | Offline tidak mengirim pembatalan; role revoked → read-only. | ``subscription`` | `SPEC_READY` |
| `SCR-106` | **Batalkan paket** | <img src="screenshots/screens/106-batalkan-paket.png" width="110" alt="SCR-106 Batalkan paket" /> | Pembeli Pro / Admin Team | Konfirmasi pembatalan di akhir periode dengan konsekuensi jelas (chat & hasil lama tetap bisa dibuka sesuai ACL). | Tidak mengubah paket pribadi anggota karena Team batal. | ``POST /subscriptions/{id}/cancel`` | `SPEC_READY` |
| `SCR-107` | **Notulen dibagikan** | <img src="screenshots/screens/107-notulen-dibagikan.png" width="110" alt="SCR-107 Notulen dibagikan" /> | Anggota / Tamu ACL | Baca hasil notulen yang dibagikan tanpa debit kuota. Jika ACL dicabut: `Kamu tidak lagi punya akses ke notulen ini`. | Jangan tampilkan cache sensitif saat izin gagal diverifikasi. | ``GET /results/{id}` + `result_acl`` | `SPEC_READY` |

---

## 3. Kontrak API & Katalog Error Standar

### 3.1 Endpoint Aktif (LIVE di `https://web.willowchat.biz.id`)

| Service | Method & Path | Fungsi |
|---|---|---|
| **Matrix Synapse** | `GET /_matrix/client/versions` | Cek versi spec & fitur eksperimental |
| **Matrix Synapse** | `GET /_matrix/client/v3/login` | Daftar flow login (`m.login.password`, `m.login.token`, `get_login_token: true`) |
| **Matrix Synapse** | `POST /_matrix/client/v3/login` | Login password / token (`m.login.token`) |
| **Matrix Synapse** | `POST /_matrix/client/v1/login/get_token` | Terbitkan token login sementara untuk QR Willow (MSC3882) |
| **Matrix Synapse** | `POST /_matrix/client/v3/register` | Registrasi akun Matrix baru |
| **Matrix Synapse** | `GET /_matrix/client/v3/devices` | Daftar perangkat aktif real |
| **Matrix Synapse** | `POST /_matrix/client/v3/user_directory/search` | Pencarian pengguna global seluruh dunia |
| **Matrix Synapse** | `GET /_matrix/client/v3/sync` | Sinkronisasi pesan, typing, receipt & state real-time |
| **`willow-auth`** | `GET /api/auth/health` | Health check & mode provider OTP |
| **`willow-auth`** | `GET /api/auth/public-config` | Runtime config publik (`posthogKey`, `posthogHost`) |
| **`willow-auth`** | `POST /api/auth/qr/create` | Buat challenge QR Willow + `pairCode` 6 karakter |
| **`willow-auth`** | `GET /api/auth/qr/inspect/:codeOrId` | Inspeksi tantangan dari perangkat yang sudah login (tanpa `secret`) |
| **`willow-auth`** | `POST /api/auth/qr/approve` | Setujui login dengan `m.login.token` |
| **`willow-auth`** | `POST /api/auth/qr/reject` | Tolak permintaan login QR |
| **`willow-auth`** | `GET /api/auth/qr/status/:challengeId` | Polling status (hapus *single-use* saat `approved`) |
| **`willow-auth`** | `POST /api/auth/otp/request` | Kirim kode OTP E.164 internasional (cooldown 30 dtk) |
| **`willow-auth`** | `POST /api/auth/otp/verify` | Verifikasi OTP via HMAC-SHA256 (maks. 5 salah) |
| **`stream-token`** | `GET /api/stream/health` | Health check Stream Video (`appId: 1741762`) |
| **`stream-token`** | `POST /api/stream/token` | Upsert user & terbitkan JWT HS256 Stream Video |
| **`stream-token`** | `POST /api/stream/provision-call-types` | Provision recording, captions, screen share, HLS/RTMP, dan SIP |

### 3.2 Endpoint Usulan Membership Beta V4 (`SPEC_READY`)
- `POST /recordings/{id}/quote` — estimasi kuota tanpa debit
- `POST /note-jobs` — reservasi kuota atomik & mulai job idempotent
- `GET /note-jobs/{id}` — polling status job berdasarkan `status_version`
- `GET /results/{id}` — baca hasil notulen (cek `result_acl`, tanpa debit)
- `POST /results/{id}/actions/confirm` — upsert Action Plan ke Unified To-do
- `POST /subscriptions/checkout`, `GET /payments/{id}`, `POST /purchases/restore`, `POST /subscriptions/{id}/cancel`

### 3.3 Katalog Error Standar

| HTTP | Kode Error | Kondisi | Pesan UI / Perilaku |
|---|---|---|---|
| `400` | `INVALID_INPUT` | Format E.164 / OTP / JSON tidak valid | Pesan validasi spesifik; tetap di form |
| `401` | `UNAUTHORIZED` | Token Matrix habis / tidak valid | Redirect aman ke layar login |
| `403` | `FORBIDDEN` / `ACL_REVOKED` | Secret QR salah atau izin hasil/billing dicabut | Tampilkan akses ditolak (bukan paywall) |
| `404` | `NOT_FOUND` / `CHALLENGE_EXPIRED` | Kode QR/OTP tidak ditemukan atau sudah dipakai | Minta buat kode baru |
| `409` | `QUOTA_INSUFFICIENT` | Saldo kuota tidak cukup untuk durasi rekaman | Tampilkan durasi vs saldo; simpan rekaman |
| `410` | `OTP_EXPIRED` | Kode OTP melewati batas 5 menit | Arahkan untuk kirim ulang kode |
| `429` | `M_LIMIT_EXCEEDED` | Rate limit Synapse `get_token` / resend OTP / 5× salah | Tampilkan sisa waktu tunggu |
| `502` | `UPSTREAM_FAILED` | Provider SMS / eksternal tidak merespons | Rollback challenge & beri opsi coba ulang |

---

## 4. Requirement Traceability Matrix (RTM)

Mengikuti format standar `references/rtm_format.md`.

### Business Requirements
| ID | Title | Description |
|---|---|---|
| `BR-001` | Autentikasi Global & QR | Pengguna seluruh dunia dapat masuk via nomor telepon E.164, password Matrix, atau QR Willow lintas perangkat |
| `BR-002` | Messaging Real-Time & Privat | Komunikasi 1-on-1 dan grup real-time dengan isolasi privasi `PRIVATE_ROOM` vs `AI_WORKSPACE` |
| `BR-003` | Calling & Video Calling | Panggilan suara/video lengkap dengan recording, captions, noise cancellation, screen share, HLS/RTMP, dan SIP |
| `BR-004` | Produktivitas & Kanban | Pesan di ruang kerja dapat diubah menjadi tugas Kanban (`Rencana`/`Berjalan`/`Review`/`Selesai`) |
| `BR-005` | Membership & Kuota Atomik | Sistem paket Gratis/Pro/Team tanpa double-debit, auto-charge, atau konversi tamu diam-diam |
| `BR-006` | Identitas Visual Konsisten | Tampilan Web & Android selaras dengan design system **Willow Hijau** (`Plus Jakarta Sans`) |
| `BR-007` | Observabilitas Aman Privasi | Pelacakan event penggunaan produk tanpa menyimpan isi chat, OTP, atau password |

### Design Solutions
| ID | Title | Source | Description |
|---|---|---|---|
| `DS-001` | `willow-v6-auth` QR Relay | `services/willow-auth/server.mjs` | Tantangan QR single-use + `m.login.token` Synapse |
| `DS-002` | Worldwide Country Picker & OTP | `countries.ts`, `CountryPickerModal.tsx` | 200+ negara E.164 + verifikasi HMAC-SHA256 |
| `DS-003` | `matrix-js-sdk` Realtime Engine | `apps/web/src/lib/matrixAdapter.ts` | `/sync`, typing, read receipt, media 50 MB, user search |
| `DS-004` | Stream Video Integration | `StreamCallOverlay.tsx`, `services/stream-token/` | JWT token App `1741762` & provision call types |
| `DS-005` | Willow Privacy & Kanban State | `matrixConfig.ts`, `BoardScreen.tsx` | Custom events `id.willow.room.kind`, `privacy_mode`, `task` |
| `DS-006` | Quota Ledger Schema | `docs/ERD.md` | Transaksi atomik `quota_bucket` + `quota_reservation` |
| `DS-007` | Willow Hijau Design Tokens | `index.css`, `Theme.kt` | Warna `#00C853`/`#0B7A3E`/`#064E27` & `Plus Jakarta Sans` |
| `DS-008` | PostHog Privacy-Safe Analytics | `apps/web/src/lib/posthog.ts` | `maskAllInputs: true` + runtime `/api/auth/public-config` |

### Test Cases
| ID | Title | Steps | Expected |
|---|---|---|---|
| `TC-001` | QR Willow E2E Single-Use | Create QR → Inspect → Synapse `get_token` → Approve → Poll status → Replay poll → `m.login.token` → `whoami` | Login sukses; replay mengembalikan `404` |
| `TC-002` | Worldwide OTP Verification | Request OTP `US` (+1) & `ID` (+62) → Kirim kode salah → Kirim kode benar | Kode salah `400`; kode benar `200 verified: true` |
| `TC-003` | Real-Time Chat & Media | Login `anna` & `rio` di 2 browser → Kirim teks, reaksi, file | Tersinkron instan < 1 dtk |
| `TC-004` | Stream Token & Provision | `GET /api/stream/health` → `POST /api/stream/token` → `POST /api/stream/provision-call-types` | Semua `HTTP 200`, JWT HS256 valid |
| `TC-005` | Privacy Isolation | Kirim pesan di `PRIVATE_ROOM` atau flag `exclude_ai` → Jalankan `Ask Willow` | Pesan tidak pernah diindeks/dijawab AI |
| `TC-006` | Kanban Board Flow | Tambah tugas → Pindah `Berjalan` → `Review` → Approve | Tugas berpindah ke `Selesai` & progress bar naik |
| `TC-007` | Web & Android Theme Parity | Cek CSS web & APK build (`testDebugUnitTest assembleDebug`) | Font `Plus Jakarta Sans` & exit code `0` |
| `TC-008` | PostHog Config Safety | `GET /api/auth/public-config` & cek source `posthog.ts` | `maskAllInputs: true`, `HTTP 200`, tanpa secret |

### Functional Requirements Traceability
| ID | BR | Title | Description | Design Solution | Test Case |
|---|---|---|---|---|---|
| `FR-001` | `BR-001` | Login QR Willow | Login lintas perangkat tanpa mengetik password | `DS-001` | `TC-001` |
| `FR-002` | `BR-001` | OTP Telepon Dunia | Registrasi/login memakai 200+ kode negara E.164 | `DS-002` | `TC-002` |
| `FR-003` | `BR-001` | Pencarian User Global | Temukan akun lokal & lintas server Matrix | `DS-003` | `TC-003` |
| `FR-004` | `BR-002` | Obrolan Real-Time & Media | Pesan, typing, receipt, pin, reaksi, upload 50 MB | `DS-003` | `TC-003` |
| `FR-005` | `BR-002` | Isolasi `PRIVATE_ROOM` | Larang pemrosesan AI pada ruang/pesan privat | `DS-005` | `TC-005` |
| `FR-006` | `BR-003` | Stream Voice/Video Call | Panggilan HD + Record, Captions, NC, Share, HLS/RTMP, SIP | `DS-004` | `TC-004` |
| `FR-007` | `BR-004` | Board Kanban & Approval | Papan 4 kolom dengan workflow review | `DS-005` | `TC-006` |
| `FR-008` | `BR-005` | Quota Ledger Atomik | Reserve/commit/release 1-to-1 per job notulen | `DS-006` | |
| `FR-009` | `BR-006` | Tema Willow Hijau | Palet hijau + `Plus Jakarta Sans` pada Web & Android | `DS-007` | `TC-007` |
| `FR-010` | `BR-007` | Analitik PostHog | Pelacakan event produk tanpa PII/konten chat | `DS-008` | `TC-008` |

---

## 5. Non-Functional Requirements, Gap Analysis & Keputusan Terbuka

### 5.1 Non-Functional Requirements
- **Latensi Pesan Real-Time:** < 500 ms antar perangkat via Matrix `/sync` & Redis 7.
- **Kapasitas Media:** Maksimum `50 MB` per unggahan (`client_max_body_size 50m` di Nginx).
- **Keamanan Transport:** HTTPS/TLS 1.2–1.3 (Let's Encrypt) wajib pada seluruh endpoint publik.
- **Isolasi Multi-Situs VPS:** Aplikasi Willow tidak pernah memodifikasi atau mengganggu situs lain di server (`games.willkincapital.com`, dll.).

### 5.2 Gap Analysis: `willow-hijau` vs 95 Core Screens
- Repo referensi [`hafidzbey/willow-hijau`](https://github.com/hafidzbey/willow-hijau) berisi **8 file layar inti** (`OnboardingScreens`, `ChatsScreen`, `ConversationScreen`, `WorkScreen`, `CallsScreen`, `ActiveCallScreen`, `AiWorkbuddyScreen`, `MeScreen`) berbasis **Firebase** — belum mencakup 95 layar penuh maupun backend Matrix/Stream.
- **Willow v6** mengadopsi 100% identitas visual `willow-hijau` di atas fondasi open-source **Matrix Synapse + Stream Video + `willow-auth` + PostHog**, dengan **38+ layar inti aktif live di Web** dan sisa layar terpetakan rapi pada katalog 107 layar di atas.

### 5.3 Keputusan Terbuka (`QUESTION_FOR_BA` / `ASSUMPTION`)
- `QUESTION_FOR_BA-01`: Angka batas kuota bulanan untuk fitur **Catch Up** belum ditetapkan (jangan tampilkan angka di UI).
- `QUESTION_FOR_BA-02`: Aturan pembulatan durasi rekaman (detik ke menit), timezone reset bulanan, dan masa retensi file audio/hasil notulen.
- `QUESTION_FOR_BA-03`: Provider SMS produksi (`OTP_EXSENDER_URL` + `OTP_EXSENDER_API_KEY`) untuk mengalihkan `willow-auth` dari `sandbox_preview` ke SMS nyata.
- `ASSUMPTION-01`: `VITE_PUBLIC_POSTHOG_KEY` dipasang di `/opt/willow-v6/infra/.env` setelah user mengonfirmasi host US (`us.i.posthog.com`) atau EU (`eu.i.posthog.com`).


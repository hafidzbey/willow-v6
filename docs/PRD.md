# Product Requirements Document (PRD) — Willow v6

**Versi:** 6.0.0-draft  
**Tanggal:** 2026-12-31  
**Status:** Active — Rebuild Total di atas Matrix Specification v1.20 & `element-hq`

---

## 1. Visi & Latar Belakang

**Willow v6** ("Mulai dari obrolan. Lanjutkan jadi pekerjaan.") adalah platform komunikasi dan kolaborasi kerja yang dibangun ulang dari nol dengan arsitektur **Matrix-first**:

- **Backend & Protokol Matang (`element-hq` + Matrix v1.20):** Alih-alih membangun dan memelihara backend messaging, sinkronisasi realtime, enkripsi E2EE (Olm/Megolm), federation, dan panggilan grup sendiri, Willow v6 menggunakan stack open-source **`element-hq`** yang mematuhi **[Matrix Specification v1.20](https://spec.matrix.org/v1.20/)**.
- **Frontend & Pengalaman Pengguna Khas Willow:**
  - **Web Client (`apps/web`):** Menggunakan desain & alur UI dari **Willow Messenger (`willow-v2`)** — React 19 + TypeScript + Vite + Tailwind CSS v4.
  - **Mobile Android (`apps/android`):** Menggunakan desain UI Jetpack Compose & domain model Kotlin dari **Willow Super-App (`willow-superapps`)** yang akan dihubungkan ke `matrix-rust-sdk`.

---

## 2. Arsitektur Sistem

```text
+-------------------------------------------------------------------+
|                        WILLOW v6 CLIENTS                          |
|  apps/web (React 19 + Tailwind v4 + matrix-js-sdk)                |
|  apps/android (Kotlin Jetpack Compose + matrix-rust-sdk)          |
+---------------------------------+---------------------------------+
                                  |
          Matrix Client-Server API (v1.20 / _matrix/client/v3/*)
          Custom Willow Events (id.willow.task, id.willow.meeting)
                                  |
                                  v
+-------------------------------------------------------------------+
|                    ELEMENT-HQ INFRASTRUCTURE                      |
|  - element-hq/synapse (Homeserver + Federation + Event Graph)     |
|  - PostgreSQL 16 (Synapse Event Store)                            |
|  - element-hq/matrix-authentication-service (OIDC / Auth)         |
|  - element-hq/element-call + LiveKit (MatrixRTC Voice/Video)      |
+-------------------------------------------------------------------+
```

### Mengapa Matrix v1.20 (`element-hq`)?
1. **Event Graph & Sync Teruji:** Sinkronisasi pesan, status baca (`m.receipt`), typing (`m.typing`), dan reaksi (`m.reaction`) ditangani oleh `/_matrix/client/v3/sync`.
2. **Ekstensibilitas Event (`id.willow.*`):** Sesuai bagian *Common Concepts → Namespacing* pada Matrix Spec v1.20, aplikasi dapat mengirim event kustom menggunakan konvensi Java package naming (`id.willow.*`) tanpa mengubah core homeserver.
3. **Keamanan & Privasi:** Dukungan bawaan untuk E2EE (Olm/Megolm) dan pemisahan ruang (`PRIVATE_ROOM` vs `AI_WORKSPACE`).
4. **Interoperabilitas & Federation:** Akun berformat `@user:domain` dan Room ID `!id:domain` siap terhubung ke ekosistem Matrix global.

---

## 3. Lingkup Fitur & Pemetaan ke Matrix v1.20

### 3.1 Autentikasi & Sesi (`AuthScreen`)
- **UI:** Login, Register, Demo/Quick Switcher (`@anna`, `@rio`, `@nara`).
- **Matrix v1.20 Mapping:**
  - `GET /_matrix/client/versions` — Verifikasi dukungan spec v1.20.
  - `POST /_matrix/client/v3/login` (`m.login.password` / SSO / MAS OIDC).
  - `POST /_matrix/client/v3/register` — Registrasi akun baru + pembuatan `device_id`.
  - `POST /_matrix/client/v3/logout` — Terminasi sesi & pembersihan kunci perangkat.

### 3.2 Daftar Percakapan & Obrolan Realtime (`ChatsScreen`, `ChatDetailScreen`)
- **UI:** Daftar ruang dengan filter (`Semua`, `Belum Dibaca`, `Favorit`, `Grup`, `Diarsipkan`, `Terkunci`), badge unread, balasan (reply), pin pesan, reaksi emoji, lampiran media, dan banner izin AI ruang kerja.
- **Matrix v1.20 Mapping:**
  - `GET /_matrix/client/v3/sync` — Long-polling timeline, room state, dan unread counts.
  - `PUT /_matrix/client/v3/rooms/{roomId}/send/m.room.message/{txnId}` — Kirim teks (`m.text`), file (`m.file`), gambar (`m.image`), audio (`m.audio`).
  - `PUT /_matrix/client/v3/rooms/{roomId}/send/m.reaction/{txnId}` — Reaksi emoji (MSC2677 / `m.annotation`).
  - `POST /_matrix/client/v3/rooms/{roomId}/receipt/m.read/{eventId}` — Read receipts.
  - `PUT /_matrix/client/v3/rooms/{roomId}/state/m.room.pinned_events` — Pin pesan penting.
  - `POST /_matrix/client/v3/createRoom` — Buat chat Personal, Group, Private Room, atau Workspace.

### 3.3 Papan Kanban & Hub Tugas (`BoardScreen`, `TodoHubScreen`)
- **UI:** Papan Kanban 4 kolom (`Rencana`, `Berjalan`, `Review`, `Selesai`), filter `Hari saya`, checklist langkah (`steps`), prioritas (`Tinggi`, `Biasa`, `Rendah`), status menunggu (`waiting`), persetujuan pemeriksa (`reviewer`), serta Hub Tugas lintas ruang kerja.
- **Matrix v1.20 Custom Events (`id.willow.*`):**
  - `id.willow.task` (State Event dengan `state_key: taskId` atau Timeline Event berelasi): menyimpan `title`, `stage`, `priority`, `owner`, `reviewer`, `due`, `steps[]`, `waiting`, `done`.
  - `id.willow.task.approval`: event persetujuan/revisi dari reviewer.
  - `id.willow.daily_prefs` (Account Data `PUT /_matrix/client/v3/user/{userId}/account_data/id.willow.daily_prefs`): preferensi rutinitas harian (jam mulai/selesai, eskalasi, zona waktu WITA/WIB).

### 3.4 Rapat, Polling, & Office Files (`Sheets`, `SuperAppModels`)
- **Matrix v1.20 Mapping:**
  - Polling: `m.poll.start`, `m.poll.response`, `m.poll.end` (atau `id.willow.poll`).
  - Jadwal Rapat & RSVP: `id.willow.meeting` (`title`, `start`, `end`, `people[]`, `rsvpByUser`).
  - Dokumen kolaboratif (`docx`/`xlsx`/`pptx`): `id.willow.office_file` + Media Repository (`/_matrix/media/v3/upload`).

### 3.5 Asisten Lokal & Privasi AI (`AssistantScreen`)
- **UI:** Pencarian lokal **Ask Willow** & konfirmasi usulan tugas **WorkBuddy**.
- **Aturan Privasi Wajib:**
  - Setiap ruang memiliki state event `id.willow.privacy_mode`: `PRIVATE_ROOM` (default, tanpa pemrosesan AI) atau `AI_WORKSPACE` (membutuhkan persetujuan eksplisit anggota ruang).
  - Konten di `PRIVATE_ROOM` **tidak boleh** dikirim ke layanan AI eksternal.

### 3.6 Panggilan Suara & Video (`CallsScreen`)
- **Matrix v1.20 + Element Call:** Menggunakan MatrixRTC (`org.matrix.msc3401.call` / `element-hq/element-call`) untuk panggilan 1:1 dan grup.

---

## 4. Roadmap Implementasi (Milestones)

| Milestone | Fokus | Deliverables |
|---|---|---|
| **M0 — Foundation & Infra** | Setup `willow-v6` & homeserver lokal | `infra/docker-compose.yml` (`synapse` + `postgres`), `apps/web` scaffold, `docs/PRD.md` |
| **M1 — Core Matrix Messenger** | Auth, Sync, & Chat Realtime di Web | Integrasi `matrix-js-sdk` pada `AuthScreen`, `ChatsScreen`, `ChatDetailScreen` |
| **M2 — Willow Workspaces & Kanban** | Task & Board di atas Matrix Events | Skema & adapter `id.willow.task`, `id.willow.daily_prefs` untuk `BoardScreen` & `TodoHubScreen` |
| **M3 — E2EE, Calls, & AI Guard** | Keamanan, RTC, & Ask Willow | Aktivasi Olm/Megolm, integrasi `element-call`, consent guard `PRIVATE_ROOM` vs `AI_WORKSPACE` |
| **M4 — Kotlin Android Client** | Mobile parity | Menghubungkan `apps/android` (`WillowModels.kt`, `SuperAppModels.kt`) ke `matrix-rust-sdk` |

---

## 5. Kriteria Sukses (Acceptance Criteria)
1. Homeserver `synapse` berjalan stabil dan merespons `GET /_matrix/client/versions` dengan dukungan v1.20.
2. Pengguna dapat login, membuat room, mengirim & menerima pesan realtime antar dua akun (`@anna` dan `@rio`) melalui Matrix Client-Server API.
3. Tugas yang dibuat dari pesan chat muncul di `BoardScreen` dan `TodoHubScreen` serta tersinkronisasi via event `id.willow.task`.
4. Ruang bertipe `PRIVATE_ROOM` terisolasi penuh dari pemrosesan AI.

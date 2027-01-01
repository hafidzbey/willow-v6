# Entity Relationship Diagram (ERD) — Willow v6

Dokumen ini disusun mengikuti standar **System Analyst** ([`rogasper/system-analyst-skill`](https://github.com/rogasper/system-analyst-skill) — `references/erd_format.md`) mencakup seluruh lapisan data **Willow v6** yang aktif di produksi VPS (`https://web.willowchat.biz.id`) maupun skema target **Membership Beta V4** (ledger kuota AI, langganan, rekaman, ACL, pembayaran, dan tugas).

---

## 1. Arsitektur 4 Lapisan Data Willow v6

Willow v6 memisahkan penyimpanan berdasarkan sifat konsistensi, kepemilikan protokol, dan kebutuhan privasi:

| Lapisan | Engine / Store | Tanggung Jawab Utama | Status |
|---|---|---|---|
| **Layer 1 — Messaging Core** | **PostgreSQL 16 (Matrix Synapse)** | Pengguna Matrix, perangkat, access token, ruang obrolan, membership, event timeline, state events, user directory, dan metadata media (`mxc://`). | `LIVE` di VPS (`willow-v6-postgres`) |
| **Layer 2 — Willow Custom Events** | **Matrix State & Account Data (`id.willow.*`)** | Klasifikasi ruang (`PRIVATE_ROOM` vs `AI_WORKSPACE`), persetujuan AI per anggota, tugas Kanban, notulen rapat, preferensi Daily Catch Up, dan metadata profil. | `LIVE` di VPS via Synapse |
| **Layer 3 — Membership Beta V4 & AI Ledger** | **PostgreSQL 16 (Relational Domain Schema)** | Akun stabil berbasis UUID, langganan (`FREE`/`PRO`/`TEAM`), kursi workspace, *quota bucket* & *quota reservation* atomik, job notulen AI, ACL hasil, pembayaran terverifikasi, tugas terdeduplikasi, dan audit log. | `SPEC_READY` (target backend billing/AI) |
| **Layer 4 — Ephemeral Auth & Calling State** | **`willow-auth` Memory Store + Redis 7 + Stream Video** | Tantangan QR Willow login (MSC3882, TTL 120 dtk, *single-use*), tantangan OTP internasional E.164 (TTL 300 dtk, HMAC-SHA256), pub/sub & cache Synapse via Redis 7, serta sesi panggilan Stream Video (App `1741762`). | `LIVE` di VPS |

---

## 2. Diagram ERD (Mermaid)

### 2.1 Diagram 1 — Matrix Synapse Core & Willow Custom State Events

```mermaid
erDiagram
    USERS ||--o{ DEVICES : owns
    USERS ||--o{ ACCESS_TOKENS : authenticates
    DEVICES ||--o{ ACCESS_TOKENS : scoped_to
    USERS ||--o{ ROOM_MEMBERSHIPS : joins
    ROOMS ||--o{ ROOM_MEMBERSHIPS : contains
    ROOMS ||--o{ EVENTS : stores_timeline
    EVENTS ||--o| STATE_EVENTS : promotes_state
    USERS ||--o{ USER_DIRECTORY : indexed_in
    USERS ||--o{ LOCAL_MEDIA_REPOSITORY : uploads
    ROOMS ||--o{ WILLOW_ROOM_KIND : classifies
    ROOMS ||--o{ WILLOW_PRIVACY_MODE : isolates_ai
    ROOMS ||--o{ WILLOW_TASK_EVENT : tracks_kanban
    USERS ||--o{ WILLOW_ACCOUNT_PROFILE : stores_meta

    USERS {
        varchar name PK "@user:web.willowchat.biz.id"
        text password_hash
        bigint creation_ts
        smallint admin
        smallint deactivated
        varchar user_type
    }
    DEVICES {
        varchar user_id PK
        varchar device_id PK
        text display_name
        text last_seen_ip
        bigint last_seen_ts
    }
    ACCESS_TOKENS {
        bigint id PK
        varchar user_id FK
        varchar device_id FK
        varchar token UK
        bigint valid_until_ms
    }
    ROOMS {
        varchar room_id PK "!room:web.willowchat.biz.id"
        boolean is_public
        varchar creator
        varchar room_version
    }
    ROOM_MEMBERSHIPS {
        bigint event_id PK
        varchar user_id FK
        varchar room_id FK
        varchar membership "join|invite|leave|ban"
        varchar sender
    }
    EVENTS {
        bigint stream_ordering PK
        varchar event_id UK
        varchar room_id FK
        varchar type "m.room.message|m.reaction|id.willow.*"
        varchar sender FK
        bigint origin_server_ts
        jsonb json
    }
    STATE_EVENTS {
        varchar event_id PK
        varchar room_id FK
        varchar type
        varchar state_key
    }
    USER_DIRECTORY {
        varchar user_id PK
        varchar room_id
        text display_name
        text avatar_url
    }
    LOCAL_MEDIA_REPOSITORY {
        varchar media_id PK
        varchar media_type
        bigint media_length
        varchar upload_name
        varchar user_id FK
        bigint created_ts
    }
    WILLOW_ROOM_KIND {
        varchar room_id PK
        varchar kind "Personal|Group|Private Room|Workspace"
    }
    WILLOW_PRIVACY_MODE {
        varchar room_id PK
        varchar mode "PRIVATE_ROOM|AI_WORKSPACE"
        jsonb consented_users
    }
    WILLOW_TASK_EVENT {
        varchar state_key PK "task_id"
        varchar room_id FK
        varchar tag "Tugas|Keputusan"
        varchar owner
        varchar stage "Rencana|Berjalan|Review|Selesai"
        varchar priority "Biasa|Tinggi|Mendesak"
        varchar due
    }
    WILLOW_ACCOUNT_PROFILE {
        varchar user_id PK
        varchar full_name
        varchar phone_e164
        varchar country_iso
        bigint updated_at
    }
```

### 2.2 Diagram 2 — Membership Beta V4, Quota Ledger, Recordings, ACL & Tasks

```mermaid
erDiagram
    ACCOUNT ||--o{ SUBSCRIPTION : sponsors
    ACCOUNT ||--o{ WORKSPACE_MEMBERSHIP : belongs_to
    ACCOUNT ||--o{ WORKSPACE_AI_CONSENT : grants
    ACCOUNT ||--o{ QUOTA_GRANT : receives
    ACCOUNT ||--o{ RECORDING : owns
    ACCOUNT ||--o{ PAYMENT : pays
    ACCOUNT ||--o{ AUDIT_LOG : triggers
    WORKSPACE_MEMBERSHIP }o--|| SUBSCRIPTION : scoped_by
    QUOTA_BUCKET ||--o{ QUOTA_RESERVATION : holds
    QUOTA_BUCKET ||--o{ NOTE_JOB : funds
    RECORDING ||--o{ NOTE_JOB : processed_by
    NOTE_JOB ||--o| QUOTA_RESERVATION : reserves_1_to_1
    NOTE_JOB ||--o{ RESULT_ACL : controls_visibility
    NOTE_JOB ||--o{ TASK : spawns_actions
    PAYMENT }o--|| SUBSCRIPTION : activates

    ACCOUNT {
        uuid account_id PK
        varchar matrix_user_id UK
        varchar phone_e164
        boolean phone_verified
        varchar country_iso
        varchar personal_plan_id "FREE|PRO"
        timestamp created_at
        timestamp updated_at
    }
    SUBSCRIPTION {
        uuid subscription_id PK
        varchar scope "personal|workspace"
        uuid scope_id
        varchar plan "FREE|PRO|TEAM"
        uuid sponsor_account_id FK
        varchar status "trial|active|cancel_scheduled|expired"
        timestamp current_period_start
        timestamp current_period_end
        boolean cancel_at_period_end
    }
    WORKSPACE_MEMBERSHIP {
        uuid workspace_id PK
        uuid account_id PK
        varchar role "admin|core|guest"
        varchar state "active|invited|revoked"
        timestamp joined_at
    }
    WORKSPACE_AI_CONSENT {
        uuid consent_id PK
        uuid workspace_id
        uuid account_id FK
        varchar scope "workspace_ai|recording"
        int version
        timestamp granted_at
        timestamp revoked_at
    }
    QUOTA_GRANT {
        uuid grant_id PK
        uuid workspace_id
        uuid account_id FK
        varchar capability "use_team_minutes"
        timestamp valid_until
        timestamp revoked_at
    }
    RECORDING {
        uuid recording_id PK
        uuid owner_id FK
        int duration_seconds_authoritative
        text storage_ref
        varchar consent_evidence_ref
        varchar status "local|uploaded|deleted"
        timestamp created_at
    }
    QUOTA_BUCKET {
        uuid quota_id PK
        uuid scope_id
        varchar type "TRIAL|PRO|TEAM"
        varchar period_id
        int capacity_seconds
        int committed_seconds
        int reserved_seconds
        timestamp reset_at
        int version
    }
    QUOTA_RESERVATION {
        uuid reservation_id PK
        uuid quota_id FK
        uuid job_id UK
        int amount_seconds
        varchar state "reserved|committed|released"
        timestamp expires_at
    }
    NOTE_JOB {
        uuid job_id PK
        uuid recording_id FK
        uuid source_quota_id FK
        uuid actor_id FK
        varchar idempotency_key UK
        varchar state "uploading|queued|processing|succeeded|failed"
        uuid result_id
        int status_version
        timestamp created_at
        timestamp updated_at
    }
    RESULT_ACL {
        uuid acl_id PK
        uuid result_id
        uuid viewer_account_id
        varchar workspace_role
        varchar permission "read|edit"
        timestamp granted_at
        timestamp revoked_at
    }
    PAYMENT {
        uuid payment_id PK
        uuid scope_id
        uuid buyer_id FK
        varchar provider_ref UK
        varchar idempotency_key UK
        int amount_idr
        varchar status "pending|verified|failed"
        timestamp verified_at
    }
    TASK {
        uuid task_id PK
        uuid workspace_id
        uuid owner_id FK
        uuid source_result_id
        varchar source_action_id
        uuid pic_account_id
        varchar stage "Rencana|Berjalan|Review|Selesai"
        timestamp due_at
        timestamp reminder_at
    }
    AUDIT_LOG {
        uuid log_id PK
        uuid actor_id FK
        varchar entity_type
        uuid entity_id
        varchar action
        jsonb metadata
        timestamp created_at
    }
```

### 2.3 Diagram 3 — Ephemeral QR Login (MSC3882), Worldwide OTP & Stream Video Calling

```mermaid
erDiagram
    USERS ||--o{ QR_LOGIN_CHALLENGE : approves
    USERS ||--o{ OTP_CHALLENGE : verifies_phone
    ROOMS ||--o{ STREAM_CALL_SESSION : hosts_call
    USERS ||--o{ STREAM_CALL_SESSION : joins_via_jwt

    QR_LOGIN_CHALLENGE {
        varchar challenge_id PK "16-byte hex"
        varchar pair_code UK "6-char uppercase XXX-XXX"
        varchar secret_hash "timingSafeEqual verified"
        varchar device_label
        varchar status "pending|approved|rejected|expired"
        text login_token "single-use m.login.token"
        varchar homeserver_url
        varchar user_id FK
        bigint expires_at
    }
    OTP_CHALLENGE {
        varchar challenge_id PK "16-byte hex"
        varchar phone_e164 "ITU-T E.164 worldwide"
        varchar country_iso "ISO 3166-1 alpha-2"
        varchar code_hmac_sha256 "HMAC-SHA256 w/ runtime pepper"
        int attempts "max 5"
        bigint expires_at
    }
    STREAM_CALL_SESSION {
        varchar call_id PK "sanitized room_id"
        varchar call_type "default (Stream App 1741762)"
        varchar initiated_by FK
        varchar kind "voice|video"
        boolean recording_enabled
        boolean captions_enabled
        boolean noise_cancel_enabled
        boolean hls_or_rtmp_active
        bigint started_at
    }
```

---

## 3. Spesifikasi Tabel Lengkap

Format kolom mengikuti standar `references/erd_format.md`: `Column | Index | Type Data | Nullable | Function Field | Default | Notes`.

### 3.1 Layer 1 — Matrix Synapse Core Tables (`LIVE` di `willow-v6-postgres`)

## Table: `users`

| Column | Index | Type Data | Nullable | Function Field | Default | Notes |
|---|---|---|---|---|---|---|
| `name` | true | `varchar(255)` | F | PK Matrix User ID | — | Format `@username:web.willowchat.biz.id` |
| `password_hash` | false | `text` | T | Hash password bcrypt/argon2 | `null` | Null untuk akun SSO/guest |
| `creation_ts` | true | `bigint` | F | Unix timestamp registrasi | — | — |
| `admin` | false | `smallint` | F | Flag admin homeserver | `0` | `0` = normal, `1` = admin |
| `deactivated` | false | `smallint` | F | Flag akun nonaktif | `0` | `1` jika akun dihapus/dinonaktifkan |
| `user_type` | false | `varchar(32)` | T | Jenis akun | `null` | `null` \| `bot` \| `support` |

**Relationships:** `users.name` ← `devices.user_id`, `access_tokens.user_id`, `room_memberships.user_id`, `events.sender`
**Indexes:** PK `(name)`, idx `(creation_ts)`

## Table: `devices`

| Column | Index | Type Data | Nullable | Function Field | Default | Notes |
|---|---|---|---|---|---|---|
| `user_id` | true | `varchar(255)` | F | FK pemilik sesi | — | Ref `users.name` |
| `device_id` | true | `varchar(64)` | F | ID perangkat unik per user | — | Muncul di menu **Perangkat & Sinkronisasi** |
| `display_name` | false | `text` | T | Label perangkat | `null` | Contoh: `Willow v6 Web`, `Willow v6 Web (QR)` |
| `last_seen_ip` | false | `text` | T | IP terakhir akses | `null` | Diperbarui lewat Nginx `X-Real-IP` |
| `last_seen_ts` | true | `bigint` | T | Waktu aktif terakhir (ms) | `null` | Epoch ms |

**Relationships:** `devices.user_id` → `users.name`; `devices.(user_id, device_id)` ← `access_tokens.(user_id, device_id)`
**Indexes:** PK `(user_id, device_id)`, idx `(last_seen_ts)`

## Table: `access_tokens`

| Column | Index | Type Data | Nullable | Function Field | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | true | `bigint` | F | PK sequence token | — | — |
| `user_id` | true | `varchar(255)` | F | FK user | — | Ref `users.name` |
| `device_id` | true | `varchar(64)` | T | FK device | `null` | Ref `devices.device_id` |
| `token` | true | `varchar(512)` | F | Bearer access token | — | UNIQUE, dicabut saat `logout` |
| `valid_until_ms` | false | `bigint` | T | Masa kedaluwarsa opsional | `null` | Epoch ms |

**Relationships:** `access_tokens.user_id` → `users.name`, `access_tokens.device_id` → `devices.device_id`
**Indexes:** PK `(id)`, UK `(token)`, idx `(user_id, device_id)`

## Table: `rooms`

| Column | Index | Type Data | Nullable | Function Field | Default | Notes |
|---|---|---|---|---|---|---|
| `room_id` | true | `varchar(255)` | F | PK Room ID Matrix | — | Format `!id:web.willowchat.biz.id` |
| `is_public` | true | `boolean` | F | Apakah masuk direktori publik | `false` | Default ruang privat |
| `creator` | false | `varchar(255)` | T | User pembuat ruang | `null` | Ref `users.name` |
| `room_version` | false | `varchar(16)` | F | Versi spec ruang Matrix | `'10'` | Kompatibel Matrix v1.20 |

**Relationships:** `rooms.room_id` ← `room_memberships.room_id`, `events.room_id`, `state_events.room_id`
**Indexes:** PK `(room_id)`, idx `(is_public)`

## Table: `room_memberships`

| Column | Index | Type Data | Nullable | Function Field | Default | Notes |
|---|---|---|---|---|---|---|
| `event_id` | true | `varchar(255)` | F | PK event membership | — | Ref `events.event_id` |
| `user_id` | true | `varchar(255)` | F | Anggota ruang | — | Ref `users.name` |
| `room_id` | true | `varchar(255)` | F | Ruang tujuan | — | Ref `rooms.room_id` |
| `membership` | true | `varchar(16)` | F | Status keanggotaan | — | `join` \| `invite` \| `leave` \| `ban` \| `knock` |
| `sender` | false | `varchar(255)` | F | Pengundang/pengubah | — | Ref `users.name` |

**Relationships:** `room_memberships.user_id` → `users.name`, `room_memberships.room_id` → `rooms.room_id`
**Indexes:** PK `(event_id)`, idx `(room_id, user_id, membership)`

## Table: `events`

| Column | Index | Type Data | Nullable | Function Field | Default | Notes |
|---|---|---|---|---|---|---|
| `stream_ordering` | true | `bigint` | F | Urutan sinkronisasi `/sync` | — | PK internal stream |
| `event_id` | true | `varchar(255)` | F | ID event Matrix unik | — | UNIQUE (`$event...`) |
| `room_id` | true | `varchar(255)` | F | FK ruang | — | Ref `rooms.room_id` |
| `type` | true | `varchar(128)` | F | Tipe event | — | `m.room.message`, `m.reaction`, `id.willow.*` |
| `sender` | true | `varchar(255)` | F | FK pengirim | — | Ref `users.name` |
| `origin_server_ts` | true | `bigint` | F | Waktu kirim server asal | — | Epoch ms |
| `json` | false | `jsonb` | F | Payload event lengkap | — | Mendukung `id.willow.exclude_ai` |

**Relationships:** `events.room_id` → `rooms.room_id`, `events.sender` → `users.name`
**Indexes:** PK `(stream_ordering)`, UK `(event_id)`, idx `(room_id, origin_server_ts)`

## Table: `state_events`

| Column | Index | Type Data | Nullable | Function Field | Default | Notes |
|---|---|---|---|---|---|---|
| `event_id` | true | `varchar(255)` | F | PK state event | — | Ref `events.event_id` |
| `room_id` | true | `varchar(255)` | F | FK ruang | — | Ref `rooms.room_id` |
| `type` | true | `varchar(128)` | F | Namespace tipe state | — | `m.room.name`, `m.room.pinned_events`, `id.willow.room.kind`, `id.willow.privacy_mode`, `id.willow.task` |
| `state_key` | true | `varchar(255)` | F | Key unik per tipe state | `''` | Untuk `id.willow.task` berisi `task_id` |

**Relationships:** `state_events.event_id` → `events.event_id`, `state_events.room_id` → `rooms.room_id`
**Indexes:** PK `(event_id)`, idx `(room_id, type, state_key)`

## Table: `user_directory`

| Column | Index | Type Data | Nullable | Function Field | Default | Notes |
|---|---|---|---|---|---|---|
| `user_id` | true | `varchar(255)` | F | PK pengguna terindeks | — | Digunakan oleh `searchMatrixUsers()` |
| `room_id` | false | `varchar(255)` | T | Ruang sumber penemuan | `null` | — |
| `display_name` | true | `text` | T | Nama tampilan | `null` | Pencarian global seluruh dunia |
| `avatar_url` | false | `text` | T | URI avatar `mxc://` | `null` | Dikonversi via `mxcUrlToHttp()` |

**Relationships:** `user_directory.user_id` → `users.name`
**Indexes:** PK `(user_id)`, GIN/full-text idx `(display_name)`

## Table: `local_media_repository`

| Column | Index | Type Data | Nullable | Function Field | Default | Notes |
|---|---|---|---|---|---|---|
| `media_id` | true | `varchar(64)` | F | PK ID media Matrix | — | Path di `/data/media_store` |
| `media_type` | false | `varchar(128)` | T | MIME type | `null` | `image/png`, `application/pdf`, dll. |
| `media_length` | false | `bigint` | T | Ukuran bytes | `null` | Limit Nginx `client_max_body_size 50m` |
| `upload_name` | false | `text` | T | Nama file asli | `null` | — |
| `user_id` | true | `varchar(255)` | T | FK pengunggah | `null` | Ref `users.name` |
| `created_ts` | true | `bigint` | F | Waktu unggah | — | Epoch ms |

**Relationships:** `local_media_repository.user_id` → `users.name`
**Indexes:** PK `(media_id)`, idx `(user_id, created_ts)`

---

### 3.2 Layer 3 — Membership Beta V4 & AI Quota Ledger Tables (`SPEC_READY`)

## Table: `account`

| Column | Index | Type Data | Nullable | Function Field | Default | Notes |
|---|---|---|---|---|---|---|
| `account_id` | true | `uuid` | F | PK stabil akun Willow | `gen_random_uuid()` | Nomor HP bukan PK agar aman saat ganti nomor |
| `matrix_user_id` | true | `varchar(255)` | F | Relasi ke Matrix Synapse | — | UNIQUE (`@user:web.willowchat.biz.id`) |
| `phone_e164` | true | `varchar(20)` | T | Nomor telepon E.164 global | `null` | Format `^\+[1-9]\d{6,14}$` |
| `phone_verified` | false | `boolean` | F | Status verifikasi OTP | `false` | — |
| `country_iso` | false | `varchar(4)` | T | Kode negara ISO alpha-2 | `null` | Contoh: `ID`, `SG`, `US`, `JP` |
| `personal_plan_id` | false | `varchar(16)` | F | Paket pribadi | `'FREE'` | Enum: `FREE` \| `PRO` |
| `created_at` | false | `timestamp` | F | Audit dibuat | `current_timestamp` | — |
| `updated_at` | false | `timestamp` | F | Audit diperbarui | `current_timestamp` | — |

**Relationships:** `account.account_id` ← `subscription.sponsor_account_id`, `workspace_membership.account_id`, `recording.owner_id`, `payment.buyer_id`
**Indexes:** PK `(account_id)`, UK `(matrix_user_id)`, idx `(phone_e164)`

## Table: `subscription`

| Column | Index | Type Data | Nullable | Function Field | Default | Notes |
|---|---|---|---|---|---|---|
| `subscription_id` | true | `uuid` | F | PK langganan | `gen_random_uuid()` | — |
| `scope` | true | `varchar(16)` | F | Cakupan paket | — | Enum: `personal` \| `workspace` |
| `scope_id` | true | `uuid` | F | ID akun atau workspace | — | — |
| `plan` | false | `varchar(16)` | F | Tier paket | `'FREE'` | Enum: `FREE` \| `PRO` \| `TEAM` |
| `sponsor_account_id` | true | `uuid` | F | Pembayar/admin pemilik | — | Ref `account.account_id` |
| `status` | true | `varchar(24)` | F | Status server-authoritative | `'trial'` | Enum: `trial` \| `active` \| `cancel_scheduled` \| `expired` |
| `current_period_start` | false | `timestamp` | T | Awal periode berjalan | `null` | — |
| `current_period_end` | false | `timestamp` | T | Akhir periode berjalan | `null` | Aktif hingga akhir periode saat cancel |
| `cancel_at_period_end` | false | `boolean` | F | Penjadwalan berhenti | `false` | Tidak ada auto-charge |

**Relationships:** `subscription.sponsor_account_id` → `account.account_id`
**Indexes:** PK `(subscription_id)`, idx `(scope, scope_id, status)`

## Table: `workspace_membership`

| Column | Index | Type Data | Nullable | Function Field | Default | Notes |
|---|---|---|---|---|---|---|
| `workspace_id` | true | `uuid` | F | PK bagian 1 (workspace) | — | — |
| `account_id` | true | `uuid` | F | PK bagian 2 (anggota) | — | Ref `account.account_id` |
| `role` | true | `varchar(16)` | F | Peran independen | `'guest'` | Enum: `admin` \| `core` \| `guest` (maks. 5 `core` pada Team) |
| `state` | true | `varchar(16)` | F | Status keanggotaan | `'active'` | Enum: `active` \| `invited` \| `revoked` |
| `joined_at` | false | `timestamp` | F | Waktu bergabung | `current_timestamp` | Tamu gratis & tidak mengurangi kursi inti |

**Relationships:** `workspace_membership.account_id` → `account.account_id`
**Indexes:** PK `(workspace_id, account_id)`, idx `(workspace_id, role, state)`

## Table: `workspace_ai_consent`

| Column | Index | Type Data | Nullable | Function Field | Default | Notes |
|---|---|---|---|---|---|---|
| `consent_id` | true | `uuid` | F | PK persetujuan AI | `gen_random_uuid()` | — |
| `workspace_id` | true | `uuid` | F | Workspace terkait | — | — |
| `account_id` | true | `uuid` | F | Pemberi izin | — | Ref `account.account_id` |
| `scope` | false | `varchar(32)` | F | Cakupan izin | — | Enum: `workspace_ai` \| `recording` |
| `version` | false | `int` | F | Versi kebijakan izin | `1` | — |
| `granted_at` | false | `timestamp` | F | Waktu diberikan | `current_timestamp` | — |
| `revoked_at` | false | `timestamp` | T | Waktu dicabut | `null` | Hak baca chat ≠ hak memakai kuota |

**Relationships:** `workspace_ai_consent.account_id` → `account.account_id`
**Indexes:** PK `(consent_id)`, idx `(workspace_id, account_id, scope)`

## Table: `quota_grant`

| Column | Index | Type Data | Nullable | Function Field | Default | Notes |
|---|---|---|---|---|---|---|
| `grant_id` | true | `uuid` | F | PK grant kuota | `gen_random_uuid()` | — |
| `workspace_id` | true | `uuid` | F | Workspace pemberi kuota | — | — |
| `account_id` | true | `uuid` | F | Anggota inti penerima | — | Ref `account.account_id` |
| `capability` | false | `varchar(32)` | F | Hak konsumsi kuota | `'use_team_minutes'` | Tidak memberi akses chat / share |
| `valid_until` | false | `timestamp` | T | Batas waktu grant | `null` | — |
| `revoked_at` | false | `timestamp` | T | Waktu pencabutan | `null` | — |

**Relationships:** `quota_grant.account_id` → `account.account_id`
**Indexes:** PK `(grant_id)`, idx `(workspace_id, account_id)`

## Table: `recording`

| Column | Index | Type Data | Nullable | Function Field | Default | Notes |
|---|---|---|---|---|---|---|
| `recording_id` | true | `uuid` | F | PK rekaman audio | `gen_random_uuid()` | Private secara default |
| `owner_id` | true | `uuid` | F | Pemilik rekaman | — | Ref `account.account_id` |
| `duration_seconds_authoritative` | false | `int` | F | Durasi resmi dari server | — | Klien tidak boleh memalsukan durasi |
| `storage_ref` | false | `text` | F | Referensi objek terenkripsi | — | — |
| `consent_evidence_ref` | false | `varchar(255)` | F | Bukti pemberitahuan peserta | — | Wajib sebelum proses AI |
| `status` | true | `varchar(16)` | F | Status file audio | `'local'` | Enum: `local` \| `uploaded` \| `deleted` |
| `created_at` | false | `timestamp` | F | Audit dibuat | `current_timestamp` | — |

**Relationships:** `recording.owner_id` → `account.account_id`; `recording.recording_id` ← `note_job.recording_id`
**Indexes:** PK `(recording_id)`, idx `(owner_id, status)`

## Table: `quota_bucket`

| Column | Index | Type Data | Nullable | Function Field | Default | Notes |
|---|---|---|---|---|---|---|
| `quota_id` | true | `uuid` | F | PK bucket kuota | `gen_random_uuid()` | — |
| `scope_id` | true | `uuid` | F | ID akun atau workspace | — | — |
| `type` | true | `varchar(16)` | F | Jenis kuota | — | Enum: `TRIAL` (1800 dtk, tak reset) \| `PRO` (21600 dtk) \| `TEAM` (108000 dtk) |
| `period_id` | true | `varchar(32)` | F | Identitas periode | — | Contoh: `2027-01` atau `trial-once` |
| `capacity_seconds` | false | `int` | F | Kapasitas total (detik) | — | CHECK `capacity_seconds >= 0` |
| `committed_seconds` | false | `int` | F | Kuota final terpakai | `0` | CHECK `committed_seconds >= 0` |
| `reserved_seconds` | false | `int` | F | Kuota sedang ditahan | `0` | CHECK `committed_seconds + reserved_seconds <= capacity_seconds` |
| `reset_at` | false | `timestamp` | T | Waktu reset periode | `null` | `null` untuk `TRIAL` |
| `version` | false | `int` | F | Optimistic lock version | `1` | Validasi `quote_version` saat reserve |

**Relationships:** `quota_bucket.quota_id` ← `quota_reservation.quota_id`, `note_job.source_quota_id`
**Indexes:** PK `(quota_id)`, UK `(scope_id, type, period_id)`

## Table: `quota_reservation`

| Column | Index | Type Data | Nullable | Function Field | Default | Notes |
|---|---|---|---|---|---|---|
| `reservation_id` | true | `uuid` | F | PK reservasi | `gen_random_uuid()` | — |
| `quota_id` | true | `uuid` | F | FK bucket sumber | — | Ref `quota_bucket.quota_id` |
| `job_id` | true | `uuid` | F | FK job AI (1-to-1) | — | UNIQUE, cegah double debit |
| `amount_seconds` | false | `int` | F | Jumlah detik ditahan | — | > 0 |
| `state` | true | `varchar(16)` | F | Status reservasi | `'reserved'` | Enum: `reserved` \| `committed` \| `released` |
| `expires_at` | true | `timestamp` | F | Batas waktu rekonsiliasi | — | Tidak auto-release jika status unknown |

**Relationships:** `quota_reservation.quota_id` → `quota_bucket.quota_id`, `quota_reservation.job_id` → `note_job.job_id`
**Indexes:** PK `(reservation_id)`, UK `(job_id)`, idx `(quota_id, state)`

## Table: `note_job`

| Column | Index | Type Data | Nullable | Function Field | Default | Notes |
|---|---|---|---|---|---|---|
| `job_id` | true | `uuid` | F | PK job Notulen AI | `gen_random_uuid()` | — |
| `recording_id` | true | `uuid` | F | FK rekaman | — | Ref `recording.recording_id` |
| `source_quota_id` | true | `uuid` | F | FK bucket pembayar | — | Ref `quota_bucket.quota_id` (tidak fallback otomatis) |
| `actor_id` | true | `uuid` | F | Pengaju job | — | Ref `account.account_id` |
| `idempotency_key` | true | `varchar(128)` | F | Kunci idempotensi | — | UNIQUE, retry kembalikan job yang sama |
| `state` | true | `varchar(16)` | F | Status job backend | `'uploading'` | Enum: `uploading` \| `queued` \| `processing` \| `succeeded` \| `failed` |
| `result_id` | true | `uuid` | T | ID hasil notulen | `null` | Satu hasil berisi Action Plan, Ringkasan, Mind Map, Transkrip |
| `status_version` | false | `int` | F | Versi status UI | `1` | Cegah overwrite status usang |
| `created_at` | false | `timestamp` | F | Audit dibuat | `current_timestamp` | — |
| `updated_at` | false | `timestamp` | F | Audit diperbarui | `current_timestamp` | — |

**Relationships:** `note_job.recording_id` → `recording.recording_id`, `note_job.source_quota_id` → `quota_bucket.quota_id`, `note_job.actor_id` → `account.account_id`
**Indexes:** PK `(job_id)`, UK `(idempotency_key)`, idx `(actor_id, state)`

## Table: `result_acl`

| Column | Index | Type Data | Nullable | Function Field | Default | Notes |
|---|---|---|---|---|---|---|
| `acl_id` | true | `uuid` | F | PK ACL hasil notulen | `gen_random_uuid()` | — |
| `result_id` | true | `uuid` | F | ID hasil notulen | — | Dicek setiap `GET /results/{id}` |
| `viewer_account_id` | true | `uuid` | T | Viewer spesifik | `null` | Ref `account.account_id` |
| `workspace_role` | false | `varchar(16)` | T | Role workspace opsional | `null` | `admin` \| `core` \| `guest` |
| `permission` | false | `varchar(8)` | F | Hak akses | `'read'` | Enum: `read` \| `edit` |
| `granted_at` | false | `timestamp` | F | Waktu diberikan | `current_timestamp` | — |
| `revoked_at` | false | `timestamp` | T | Waktu dicabut | `null` | Jika dicabut, tampilkan pesan akses ditolak (bukan paywall) |

**Relationships:** `result_acl.viewer_account_id` → `account.account_id`
**Indexes:** PK `(acl_id)`, idx `(result_id, viewer_account_id)`

## Table: `payment`

| Column | Index | Type Data | Nullable | Function Field | Default | Notes |
|---|---|---|---|---|---|---|
| `payment_id` | true | `uuid` | F | PK transaksi | `gen_random_uuid()` | — |
| `scope_id` | true | `uuid` | F | Scope pribadi/workspace | — | — |
| `buyer_id` | true | `uuid` | F | Pembeli/admin | — | Ref `account.account_id` |
| `provider_ref` | true | `varchar(128)` | F | Referensi payment gateway | — | UNIQUE |
| `idempotency_key` | true | `varchar(128)` | F | Cegah double tap charge | — | UNIQUE |
| `amount_idr` | false | `int` | F | Nominal IDR | — | `49000` (Pro) \| `199000` (Team) |
| `status` | true | `varchar(16)` | F | Status verifikasi server | `'pending'` | Enum: `pending` \| `verified` \| `failed` |
| `verified_at` | false | `timestamp` | T | Waktu callback sah | `null` | Paket aktif hanya jika `verified` |

**Relationships:** `payment.buyer_id` → `account.account_id`
**Indexes:** PK `(payment_id)`, UK `(provider_ref)`, UK `(idempotency_key)`

## Table: `task`

| Column | Index | Type Data | Nullable | Function Field | Default | Notes |
|---|---|---|---|---|---|---|
| `task_id` | true | `uuid` | F | PK tugas terpadu | `gen_random_uuid()` | Satu ID untuk Board/My Day/Calendar/Gantt |
| `workspace_id` | true | `uuid` | T | Workspace (null = pribadi) | `null` | — |
| `owner_id` | true | `uuid` | F | Pembuat tugas | — | Ref `account.account_id` |
| `source_result_id` | true | `uuid` | T | ID hasil notulen asal | `null` | Nullable untuk tugas manual |
| `source_action_id` | true | `varchar(64)` | T | ID item Action Plan asal | `null` | UNIQUE `(source_result_id, source_action_id)` |
| `pic_account_id` | true | `uuid` | T | Penanggung jawab | `null` | Tidak boleh dikarang AI |
| `stage` | true | `varchar(16)` | F | Kolom Kanban | `'Rencana'` | `Rencana` \| `Berjalan` \| `Review` \| `Selesai` |
| `due_at` | true | `timestamp` | T | Tenggat waktu | `null` | — |
| `reminder_at` | false | `timestamp` | T | Jadwal pengingat | `null` | — |

**Relationships:** `task.owner_id` → `account.account_id`, `task.pic_account_id` → `account.account_id`
**Indexes:** PK `(task_id)`, UK `(source_result_id, source_action_id)`, idx `(workspace_id, stage)`

## Table: `audit_log`

| Column | Index | Type Data | Nullable | Function Field | Default | Notes |
|---|---|---|---|---|---|---|
| `log_id` | true | `uuid` | F | PK audit | `gen_random_uuid()` | Append-only |
| `actor_id` | true | `uuid` | T | Pelaku aksi | `null` | Ref `account.account_id` |
| `entity_type` | true | `varchar(64)` | F | Jenis entitas | — | `subscription`, `quota_bucket`, `payment`, `result_acl` |
| `entity_id` | true | `uuid` | F | ID entitas terdampak | — | — |
| `action` | false | `varchar(64)` | F | Aksi yang dijalankan | — | `reserve`, `commit`, `release`, `cancel_schedule`, dll. |
| `metadata` | false | `jsonb` | T | Detail perubahan | `null` | Tanpa menyimpan rahasia/isi chat privat |
| `created_at` | true | `timestamp` | F | Timestamp kejadian | `current_timestamp` | — |

**Relationships:** `audit_log.actor_id` → `account.account_id`
**Indexes:** PK `(log_id)`, idx `(entity_type, entity_id, created_at)`

---

### 3.3 Layer 4 — Runtime Ephemeral Auth & Stream Calling (`LIVE` di `willow-v6-auth` & `willow-v6-stream-token`)

## Table: `qr_login_challenge` (In-Memory Map, TTL 120s)

| Column | Index | Type Data | Nullable | Function Field | Default | Notes |
|---|---|---|---|---|---|---|
| `challenge_id` | true | `varchar(32)` | F | PK 16-byte hex ID | — | Dipakai di `?qr_login=<challenge_id>` |
| `pair_code` | true | `varchar(6)` | F | Kode tautan manual | — | UNIQUE aktif, alfabet bebas ambigu (`ABCDEFGHJKLMNPQRSTUVWXYZ23456789`) |
| `secret` | false | `varchar(64)` | F | Secret polling perangkat baru | — | Dicek via `crypto.timingSafeEqual`, tidak pernah bocor di `/inspect` |
| `device_label` | false | `varchar(80)` | F | Label browser/OS | — | Contoh: `Willow Web (Chrome · macOS)` |
| `status` | false | `varchar(16)` | F | Status tantangan | `'pending'` | `pending` \| `approved` \| `rejected` \| `expired` |
| `login_token` | false | `text` | T | Matrix `m.login.token` | `null` | Dihapus segera setelah diambil (*single-use*) |
| `homeserver_url` | false | `varchar(255)` | T | URL homeserver approver | `null` | Validasi `^https?://` |
| `user_id` | false | `varchar(255)` | T | Matrix user approver | `null` | Validasi `^@` |
| `expires_at` | true | `bigint` | F | Epoch ms kedaluwarsa | `now + 120000` | Diperpanjang `60s` saat `approved` |

## Table: `otp_challenge` (In-Memory Map, TTL 300s)

| Column | Index | Type Data | Nullable | Function Field | Default | Notes |
|---|---|---|---|---|---|---|
| `challenge_id` | true | `varchar(32)` | F | PK tantangan OTP | — | 16-byte hex |
| `phone` | true | `varchar(20)` | F | Nomor telepon E.164 global | — | Cooldown resend 30 detik/nomor |
| `country_iso` | false | `varchar(4)` | F | Kode negara ISO | — | 200+ negara & wilayah |
| `code_hash` | false | `bytea` | F | HMAC-SHA256(`challengeId:code`) | — | Tidak menyimpan kode plaintext di state verifikasi |
| `attempts` | false | `int` | F | Counter gagal verifikasi | `0` | Maks. 5 kali lalu dihapus |
| `expires_at` | true | `bigint` | F | Epoch ms kedaluwarsa | `now + 300000` | 5 menit |

---

## 4. Invariant & Aturan Integritas Data

1. **Integritas Kuota Atomik:** `committed_seconds >= 0`, `reserved_seconds >= 0`, dan `committed_seconds + reserved_seconds <= capacity_seconds`. Seluruh reservasi dan update `quota_bucket` dieksekusi dalam **satu transaksi DB** dengan penguncian baris (`FOR UPDATE` atau conditional update).
2. **Idempotensi Job & Tugas:** `note_job.idempotency_key` bersifat `UNIQUE`, `quota_reservation.job_id` bersifat `UNIQUE`, dan `task` menerapkan `UNIQUE(source_result_id, source_action_id)` agar klik ulang atau retry jaringan tidak mendebit ganda atau menggandakan tugas.
3. **Isolasi Privasi `PRIVATE_ROOM` vs `AI_WORKSPACE`:** Pesan pada `PRIVATE_ROOM` atau pesan dengan atribut `id.willow.exclude_ai: true` **dilarang keras** diproses AI Workbuddy / Catch Up. Hak baca chat, hak memakai kuota Team, izin AI consent, dan hak admin tagihan diperiksa secara independen.
4. **Keamanan Auth:** Tidak ada kode OTP hardcoded di kode klien maupun server. Kode QR login (`m.login.token`) bersifat **single-use** dan dihapus dari memori pada pembacaan `approved` pertama. Secret (`STREAM_API_SECRET`, `.env`, signing key) tidak pernah disimpan di repositori Git.
5. **Konkurensi Lintas Periode:** Jika periode langganan berganti saat `note_job` masih `pending`/`processing`, job tetap terikat pada `quota_bucket` periode asal sampai status terminal (`succeeded` → `committed` atau `failed` → `released`).

---

## 5. DBML Lengkap (Siap Tempel di [dbdiagram.io](https://dbdiagram.io))

```dbml
Table users {
  name varchar(255) [pk]
  password_hash text
  creation_ts bigint [not null]
  admin smallint [not null, default: 0]
  deactivated smallint [not null, default: 0]
  user_type varchar(32)
}

Table devices {
  user_id varchar(255) [not null]
  device_id varchar(64) [not null]
  display_name text
  last_seen_ip text
  last_seen_ts bigint

  indexes {
    (user_id, device_id) [pk]
  }
}

Table access_tokens {
  id bigint [pk]
  user_id varchar(255) [not null]
  device_id varchar(64)
  token varchar(512) [not null, unique]
  valid_until_ms bigint
}

Table rooms {
  room_id varchar(255) [pk]
  is_public boolean [not null, default: false]
  creator varchar(255)
  room_version varchar(16) [not null, default: '10']
}

Table room_memberships {
  event_id varchar(255) [pk]
  user_id varchar(255) [not null]
  room_id varchar(255) [not null]
  membership varchar(16) [not null]
  sender varchar(255) [not null]
}

Table events {
  stream_ordering bigint [pk]
  event_id varchar(255) [not null, unique]
  room_id varchar(255) [not null]
  type varchar(128) [not null]
  sender varchar(255) [not null]
  origin_server_ts bigint [not null]
  json jsonb [not null]
}

Table state_events {
  event_id varchar(255) [pk]
  room_id varchar(255) [not null]
  type varchar(128) [not null]
  state_key varchar(255) [not null, default: '']
}

Table user_directory {
  user_id varchar(255) [pk]
  room_id varchar(255)
  display_name text
  avatar_url text
}

Table local_media_repository {
  media_id varchar(64) [pk]
  media_type varchar(128)
  media_length bigint
  upload_name text
  user_id varchar(255)
  created_ts bigint [not null]
}

Table account {
  account_id uuid [pk]
  matrix_user_id varchar(255) [not null, unique]
  phone_e164 varchar(20)
  phone_verified boolean [not null, default: false]
  country_iso varchar(4)
  personal_plan_id varchar(16) [not null, default: 'FREE']
  created_at timestamp [not null]
  updated_at timestamp [not null]
}

Table subscription {
  subscription_id uuid [pk]
  scope varchar(16) [not null]
  scope_id uuid [not null]
  plan varchar(16) [not null, default: 'FREE']
  sponsor_account_id uuid [not null]
  status varchar(24) [not null, default: 'trial']
  current_period_start timestamp
  current_period_end timestamp
  cancel_at_period_end boolean [not null, default: false]
}

Table workspace_membership {
  workspace_id uuid [not null]
  account_id uuid [not null]
  role varchar(16) [not null, default: 'guest']
  state varchar(16) [not null, default: 'active']
  joined_at timestamp [not null]

  indexes {
    (workspace_id, account_id) [pk]
  }
}

Table workspace_ai_consent {
  consent_id uuid [pk]
  workspace_id uuid [not null]
  account_id uuid [not null]
  scope varchar(32) [not null]
  version int [not null, default: 1]
  granted_at timestamp [not null]
  revoked_at timestamp
}

Table quota_grant {
  grant_id uuid [pk]
  workspace_id uuid [not null]
  account_id uuid [not null]
  capability varchar(32) [not null, default: 'use_team_minutes']
  valid_until timestamp
  revoked_at timestamp
}

Table recording {
  recording_id uuid [pk]
  owner_id uuid [not null]
  duration_seconds_authoritative int [not null]
  storage_ref text [not null]
  consent_evidence_ref varchar(255) [not null]
  status varchar(16) [not null, default: 'local']
  created_at timestamp [not null]
}

Table quota_bucket {
  quota_id uuid [pk]
  scope_id uuid [not null]
  type varchar(16) [not null]
  period_id varchar(32) [not null]
  capacity_seconds int [not null]
  committed_seconds int [not null, default: 0]
  reserved_seconds int [not null, default: 0]
  reset_at timestamp
  version int [not null, default: 1]

  indexes {
    (scope_id, type, period_id) [unique]
  }
}

Table note_job {
  job_id uuid [pk]
  recording_id uuid [not null]
  source_quota_id uuid [not null]
  actor_id uuid [not null]
  idempotency_key varchar(128) [not null, unique]
  state varchar(16) [not null, default: 'uploading']
  result_id uuid
  status_version int [not null, default: 1]
  created_at timestamp [not null]
  updated_at timestamp [not null]
}

Table quota_reservation {
  reservation_id uuid [pk]
  quota_id uuid [not null]
  job_id uuid [not null, unique]
  amount_seconds int [not null]
  state varchar(16) [not null, default: 'reserved']
  expires_at timestamp [not null]
}

Table result_acl {
  acl_id uuid [pk]
  result_id uuid [not null]
  viewer_account_id uuid
  workspace_role varchar(16)
  permission varchar(8) [not null, default: 'read']
  granted_at timestamp [not null]
  revoked_at timestamp
}

Table payment {
  payment_id uuid [pk]
  scope_id uuid [not null]
  buyer_id uuid [not null]
  provider_ref varchar(128) [not null, unique]
  idempotency_key varchar(128) [not null, unique]
  amount_idr int [not null]
  status varchar(16) [not null, default: 'pending']
  verified_at timestamp
}

Table task {
  task_id uuid [pk]
  workspace_id uuid
  owner_id uuid [not null]
  source_result_id uuid
  source_action_id varchar(64)
  pic_account_id uuid
  stage varchar(16) [not null, default: 'Rencana']
  due_at timestamp
  reminder_at timestamp

  indexes {
    (source_result_id, source_action_id) [unique]
  }
}

Table audit_log {
  log_id uuid [pk]
  actor_id uuid
  entity_type varchar(64) [not null]
  entity_id uuid [not null]
  action varchar(64) [not null]
  metadata jsonb
  created_at timestamp [not null]
}

Ref: devices.user_id > users.name
Ref: access_tokens.user_id > users.name
Ref: access_tokens.device_id > devices.device_id
Ref: room_memberships.user_id > users.name
Ref: room_memberships.room_id > rooms.room_id
Ref: events.room_id > rooms.room_id
Ref: events.sender > users.name
Ref: state_events.event_id > events.event_id
Ref: state_events.room_id > rooms.room_id
Ref: user_directory.user_id > users.name
Ref: local_media_repository.user_id > users.name
Ref: account.matrix_user_id - users.name
Ref: subscription.sponsor_account_id > account.account_id
Ref: workspace_membership.account_id > account.account_id
Ref: workspace_ai_consent.account_id > account.account_id
Ref: quota_grant.account_id > account.account_id
Ref: recording.owner_id > account.account_id
Ref: note_job.recording_id > recording.recording_id
Ref: note_job.source_quota_id > quota_bucket.quota_id
Ref: note_job.actor_id > account.account_id
Ref: quota_reservation.quota_id > quota_bucket.quota_id
Ref: quota_reservation.job_id - note_job.job_id
Ref: result_acl.viewer_account_id > account.account_id
Ref: payment.buyer_id > account.account_id
Ref: task.owner_id > account.account_id
Ref: task.pic_account_id > account.account_id
Ref: audit_log.actor_id > account.account_id
```

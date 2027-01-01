<div align="center">

<img src="apps/web/public/logo.svg" width="88" height="88" alt="Willow Logo" />

# Willow v6 — *The Only Message That Works.*

**Super-App Komunikasi Real-Time, Video Calling HD, AI Workbuddy & Produktivitas Tim**  
Dibangun di atas backend terpadu **NestJS `/v1` REST + `/ws` WebSocket**, **PostgreSQL 16 (Prisma ORM)**, **Redis 7**, **Stream Video (App `1741762`)**, **QR Willow Login (Redis 120s + Rate Limit)**, **PostHog**, dan identitas visual **Willow Hijau** (`Plus Jakarta Sans`).

[![Web Live](https://img.shields.io/badge/Web_Live-web.willowchat.biz.id-00C853?style=for-the-badge)](https://web.willowchat.biz.id)
[![Android APK](https://img.shields.io/badge/Android_APK-Download_v6.0-0B7A3E?style=for-the-badge)](https://web.willowchat.biz.id/download/willow-v6.apk)
[![Backend API](https://img.shields.io/badge/Backend-NestJS_%2Fv1_%2B_%2Fws-064E27?style=for-the-badge)](https://web.willowchat.biz.id/v1/health/ready)
[![Stream Video](https://img.shields.io/badge/Stream_Video-App_1741762-1D6CE0?style=for-the-badge)](docs/STREAM_VIDEO_INTEGRATION.md)
[![FSD Screens](https://img.shields.io/badge/FSD_Gallery-95_Core_%2B_12_Beta_V4-00C853?style=for-the-badge)](docs/FSD_95_SCREENS.md)

[🌐 Buka Web App Live](https://web.willowchat.biz.id) · [📱 Unduh APK Android (~22 MB)](https://web.willowchat.biz.id/download/willow-v6.apk) · [📄 FSD 95 Layar & RTM](docs/FSD_95_SCREENS.md) · [🗂️ ERD & DBML Lengkap](docs/ERD.md) · [🔐 Catatan Google Sign-In](docs/GOOGLE_SIGNIN_INTEGRATION.md)

</div>

---

## 🚀 Coba Langsung (Live Production)

- **Web App:** [`https://web.willowchat.biz.id`](https://web.willowchat.biz.id)
- **Android APK (Kotlin + Jetpack Compose, Tema & Font Willow Hijau):** [`https://web.willowchat.biz.id/download/willow-v6.apk`](https://web.willowchat.biz.id/download/willow-v6.apk)
- **Health Check API:** [`https://web.willowchat.biz.id/v1/health/ready`](https://web.willowchat.biz.id/v1/health/ready)
- **Cara Masuk (Staging):**
  - Gunakan nomor telepon dari **200+ negara seluruh dunia** via alur **OTP** (`/v1/auth/otp/request` → `/v1/auth/otp/verify`). Di lingkungan staging saat ini (`OTP_PROVIDER=console`), kode OTP staging ditampilkan di petunjuk UI / respons server development.
  - Atau pindai **QR Willow** (`/v1/auth/qr/*`) / masukkan kode tautan 6 karakter (`XXX-XXX`, alfabet tanpa `0/1/I/O`, berlaku **120 detik**, sekali pakai).
  - *Catatan:* Matrix/Synapse dan `willow-auth` lama sudah **dipensiunkan sepenuhnya** — Web, Android, dan backend kini memakai satu sumber data terpadu NestJS + PostgreSQL + Redis.

---

## 📸 Showcase Aplikasi Live (Produksi `web.willowchat.biz.id`)

| Welcome & QR CTA | Pemilih Negara Global (200+) | Login QR Willow (Redis 120s) | Obrolan Real-Time (`/v1` + `/ws`) |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/live/01-live-welcome.png" width="260" alt="Live Welcome" /> | <img src="docs/screenshots/live/02-live-phone-global.png" width="260" alt="Live Country Picker" /> | <img src="docs/screenshots/live/03-live-qr-login.png" width="260" alt="Live QR Login" /> | <img src="docs/screenshots/live/04-live-chats.png" width="260" alt="Live Chats" /> |

| Jelajah (Status, WillowPay, Mini Apps) | Panggilan (Stream Video) | Ruang Kerja & Kanban | Saya (Profil, QR & Download APK) |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/live/05-live-explore.png" width="260" alt="Live Explore" /> | <img src="docs/screenshots/live/06-live-calls.png" width="260" alt="Live Calls" /> | <img src="docs/screenshots/live/07-live-work.png" width="260" alt="Live Work" /> | <img src="docs/screenshots/live/08-live-me.png" width="260" alt="Live Me" /> |

---

## 🖼️ Galeri Presentasi Lengkap: 95 Layar Inti + 12 Layar Membership Beta V4

Seluruh **107 tangkapan layar** diambil langsung dari master spesifikasi [`willow-membership-beta.html`](docs/reference-html/willow-membership-beta.html) untuk keperluan presentasi produk & engineering. Spesifikasi fungsional, aktor, state, API, dan RTM lengkap tersedia di [**`docs/FSD_95_SCREENS.md`**](docs/FSD_95_SCREENS.md).

| # | Modul | Jumlah Layar | Rentang ID |
|---|---|---|---|
| 1 | **Onboarding** | 10 | `SCR-001` – `SCR-010` |
| 2 | **Messenger** | 17 | `SCR-011` – `SCR-027` |
| 3 | **Calls** | 7 | `SCR-028` – `SCR-034` |
| 4 | **Workspace** | 15 | `SCR-035` – `SCR-049` |
| 5 | **Projects** | 14 | `SCR-050` – `SCR-063` |
| 6 | **Office** | 12 | `SCR-064` – `SCR-075` |
| 7 | **AI** | 10 | `SCR-076` – `SCR-085` |
| 8 | **Account (Core)** | 10 | `SCR-086` – `SCR-095` |
| **Core** | **Subtotal Core Screens** | **95** | **`SCR-001` – `SCR-095`** |
| + | **Membership Beta V4 Contextual** | 12 | `SCR-096` – `SCR-107` |
| **Total** | **Seluruh Layar Terdokumentasi** | **107** | **`SCR-001` – `SCR-107`** |


### Onboarding (10 Layar · SCR-001 – SCR-010)

| **SCR-001 · Welcome** | **SCR-002 · Phone number** | **SCR-003 · OTP** | **SCR-004 · Profile setup** |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/screens/01-welcome.png" width="180" alt="SCR-001 Welcome" /> | <img src="docs/screenshots/screens/02-phone-number.png" width="180" alt="SCR-002 Phone number" /> | <img src="docs/screenshots/screens/03-otp.png" width="180" alt="SCR-003 OTP" /> | <img src="docs/screenshots/screens/04-profile-setup.png" width="180" alt="SCR-004 Profile setup" /> |

| **SCR-005 · Sync contacts** | **SCR-006 · Account recovery** | **SCR-007 · Change number** | **SCR-008 · Two-step verification** |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/screens/05-sync-contacts.png" width="180" alt="SCR-005 Sync contacts" /> | <img src="docs/screenshots/screens/06-account-recovery.png" width="180" alt="SCR-006 Account recovery" /> | <img src="docs/screenshots/screens/07-change-number.png" width="180" alt="SCR-007 Change number" /> | <img src="docs/screenshots/screens/08-two-step-verification.png" width="180" alt="SCR-008 Two-step verification" /> |

| **SCR-009 · Restore backup** | **SCR-010 · QR login** |   |   |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/screens/09-restore-backup.png" width="180" alt="SCR-009 Restore backup" /> | <img src="docs/screenshots/screens/10-qr-login.png" width="180" alt="SCR-010 QR login" /> |   |   |


### Messenger (17 Layar · SCR-011 – SCR-027)

| **SCR-011 · Chats** | **SCR-012 · Willow assistant** | **SCR-013 · New chat** | **SCR-014 · Personal chat** |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/screens/11-chats.png" width="180" alt="SCR-011 Chats" /> | <img src="docs/screenshots/screens/12-willow-assistant.png" width="180" alt="SCR-012 Willow assistant" /> | <img src="docs/screenshots/screens/13-new-chat.png" width="180" alt="SCR-013 New chat" /> | <img src="docs/screenshots/screens/14-personal-chat.png" width="180" alt="SCR-014 Personal chat" /> |

| **SCR-015 · Group chat** | **SCR-016 · Private room** | **SCR-017 · Message actions** | **SCR-018 · Create group** |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/screens/15-group-chat.png" width="180" alt="SCR-015 Group chat" /> | <img src="docs/screenshots/screens/16-private-room.png" width="180" alt="SCR-016 Private room" /> | <img src="docs/screenshots/screens/17-message-actions.png" width="180" alt="SCR-017 Message actions" /> | <img src="docs/screenshots/screens/18-create-group.png" width="180" alt="SCR-018 Create group" /> |

| **SCR-019 · Contact info** | **SCR-020 · Group info** | **SCR-021 · Archived chats** | **SCR-022 · Starred messages** |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/screens/19-contact-info.png" width="180" alt="SCR-019 Contact info" /> | <img src="docs/screenshots/screens/20-group-info.png" width="180" alt="SCR-020 Group info" /> | <img src="docs/screenshots/screens/21-archived-chats.png" width="180" alt="SCR-021 Archived chats" /> | <img src="docs/screenshots/screens/22-starred-messages.png" width="180" alt="SCR-022 Starred messages" /> |

| **SCR-023 · Shared media** | **SCR-024 · Attachments** | **SCR-025 · Camera** | **SCR-026 · Poll** |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/screens/23-shared-media.png" width="180" alt="SCR-023 Shared media" /> | <img src="docs/screenshots/screens/24-attachments.png" width="180" alt="SCR-024 Attachments" /> | <img src="docs/screenshots/screens/25-camera.png" width="180" alt="SCR-025 Camera" /> | <img src="docs/screenshots/screens/26-poll.png" width="180" alt="SCR-026 Poll" /> |

| **SCR-027 · Search** |   |   |   |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/screens/27-search.png" width="180" alt="SCR-027 Search" /> |   |   |   |


<details>
<summary><strong>📂 Calls (7 Layar · SCR-028 – SCR-034) — Klik untuk membuka seluruh screenshot</strong></summary>

| **SCR-028 · Calls** | **SCR-029 · Incoming call** | **SCR-030 · Voice call** | **SCR-031 · Video call** |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/screens/28-calls.png" width="180" alt="SCR-028 Calls" /> | <img src="docs/screenshots/screens/29-incoming-call.png" width="180" alt="SCR-029 Incoming call" /> | <img src="docs/screenshots/screens/30-voice-call.png" width="180" alt="SCR-030 Voice call" /> | <img src="docs/screenshots/screens/31-video-call.png" width="180" alt="SCR-031 Video call" /> |

| **SCR-032 · Group call** | **SCR-033 · Call participants** | **SCR-034 · Voice note** |   |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/screens/32-group-call.png" width="180" alt="SCR-032 Group call" /> | <img src="docs/screenshots/screens/33-call-participants.png" width="180" alt="SCR-033 Call participants" /> | <img src="docs/screenshots/screens/34-voice-note.png" width="180" alt="SCR-034 Voice note" /> |   |

</details>


<details>
<summary><strong>📂 Workspace (15 Layar · SCR-035 – SCR-049) — Klik untuk membuka seluruh screenshot</strong></summary>

| **SCR-035 · Workspaces** | **SCR-036 · Activate workspace** | **SCR-037 · Workspace home** | **SCR-038 · Members** |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/screens/35-workspaces.png" width="180" alt="SCR-035 Workspaces" /> | <img src="docs/screenshots/screens/36-activate-workspace.png" width="180" alt="SCR-036 Activate workspace" /> | <img src="docs/screenshots/screens/37-workspace-home.png" width="180" alt="SCR-037 Workspace home" /> | <img src="docs/screenshots/screens/38-members.png" width="180" alt="SCR-038 Members" /> |

| **SCR-039 · Roles** | **SCR-040 · AI consent** | **SCR-041 · Catch Up** | **SCR-042 · Decisions** |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/screens/39-roles.png" width="180" alt="SCR-039 Roles" /> | <img src="docs/screenshots/screens/40-ai-consent.png" width="180" alt="SCR-040 AI consent" /> | <img src="docs/screenshots/screens/41-catch-up.png" width="180" alt="SCR-041 Catch Up" /> | <img src="docs/screenshots/screens/42-decisions.png" width="180" alt="SCR-042 Decisions" /> |

| **SCR-043 · Memory** | **SCR-044 · Meetings** | **SCR-045 · Record conversation** | **SCR-046 · Meeting minutes** |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/screens/43-memory.png" width="180" alt="SCR-043 Memory" /> | <img src="docs/screenshots/screens/44-meetings.png" width="180" alt="SCR-044 Meetings" /> | <img src="docs/screenshots/screens/45-record-conversation.png" width="180" alt="SCR-045 Record conversation" /> | <img src="docs/screenshots/screens/46-meeting-minutes.png" width="180" alt="SCR-046 Meeting minutes" /> |

| **SCR-047 · Announcements** | **SCR-048 · Activity log** | **SCR-049 · Directory** |   |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/screens/47-announcements.png" width="180" alt="SCR-047 Announcements" /> | <img src="docs/screenshots/screens/48-activity-log.png" width="180" alt="SCR-048 Activity log" /> | <img src="docs/screenshots/screens/49-directory.png" width="180" alt="SCR-049 Directory" /> |   |

</details>


<details>
<summary><strong>📂 Projects (14 Layar · SCR-050 – SCR-063) — Klik untuk membuka seluruh screenshot</strong></summary>

| **SCR-050 · My day** | **SCR-051 · Smart follow-up** | **SCR-052 · Board** | **SCR-053 · Task list** |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/screens/50-my-day.png" width="180" alt="SCR-050 My day" /> | <img src="docs/screenshots/screens/51-smart-follow-up.png" width="180" alt="SCR-051 Smart follow-up" /> | <img src="docs/screenshots/screens/52-board.png" width="180" alt="SCR-052 Board" /> | <img src="docs/screenshots/screens/53-task-list.png" width="180" alt="SCR-053 Task list" /> |

| **SCR-054 · Task detail** | **SCR-055 · New task** | **SCR-056 · Calendar** | **SCR-057 · Gantt** |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/screens/54-task-detail.png" width="180" alt="SCR-054 Task detail" /> | <img src="docs/screenshots/screens/55-new-task.png" width="180" alt="SCR-055 New task" /> | <img src="docs/screenshots/screens/56-calendar.png" width="180" alt="SCR-056 Calendar" /> | <img src="docs/screenshots/screens/57-gantt.png" width="180" alt="SCR-057 Gantt" /> |

| **SCR-058 · Approvals** | **SCR-059 · Analytics** | **SCR-060 · Workload** | **SCR-061 · Automation rules** |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/screens/58-approvals.png" width="180" alt="SCR-058 Approvals" /> | <img src="docs/screenshots/screens/59-analytics.png" width="180" alt="SCR-059 Analytics" /> | <img src="docs/screenshots/screens/60-workload.png" width="180" alt="SCR-060 Workload" /> | <img src="docs/screenshots/screens/61-automation-rules.png" width="180" alt="SCR-061 Automation rules" /> |

| **SCR-062 · Portfolio** | **SCR-063 · Forms** |   |   |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/screens/62-portfolio.png" width="180" alt="SCR-062 Portfolio" /> | <img src="docs/screenshots/screens/63-forms.png" width="180" alt="SCR-063 Forms" /> |   |   |

</details>


<details>
<summary><strong>📂 Office (12 Layar · SCR-064 – SCR-075) — Klik untuk membuka seluruh screenshot</strong></summary>

| **SCR-064 · Drive** | **SCR-065 · Docs** | **SCR-066 · Sheets** | **SCR-067 · Slides** |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/screens/64-drive.png" width="180" alt="SCR-064 Drive" /> | <img src="docs/screenshots/screens/65-docs.png" width="180" alt="SCR-065 Docs" /> | <img src="docs/screenshots/screens/66-sheets.png" width="180" alt="SCR-066 Sheets" /> | <img src="docs/screenshots/screens/67-slides.png" width="180" alt="SCR-067 Slides" /> |

| **SCR-068 · File history** | **SCR-069 · File sharing** | **SCR-070 · File comments** | **SCR-071 · PDF viewer** |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/screens/68-file-history.png" width="180" alt="SCR-068 File history" /> | <img src="docs/screenshots/screens/69-file-sharing.png" width="180" alt="SCR-069 File sharing" /> | <img src="docs/screenshots/screens/70-file-comments.png" width="180" alt="SCR-070 File comments" /> | <img src="docs/screenshots/screens/71-pdf-viewer.png" width="180" alt="SCR-071 PDF viewer" /> |

| **SCR-072 · Templates** | **SCR-073 · Import export** | **SCR-074 · Presentation mode** | **SCR-075 · Scanner** |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/screens/72-templates.png" width="180" alt="SCR-072 Templates" /> | <img src="docs/screenshots/screens/73-import-export.png" width="180" alt="SCR-073 Import export" /> | <img src="docs/screenshots/screens/74-presentation-mode.png" width="180" alt="SCR-074 Presentation mode" /> | <img src="docs/screenshots/screens/75-scanner.png" width="180" alt="SCR-075 Scanner" /> |

</details>


<details>
<summary><strong>📂 AI (10 Layar · SCR-076 – SCR-085) — Klik untuk membuka seluruh screenshot</strong></summary>

| **SCR-076 · Ask Willow** | **SCR-077 · Ask history** | **SCR-078 · Workbuddy** | **SCR-079 · AI run** |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/screens/76-ask-willow.png" width="180" alt="SCR-076 Ask Willow" /> | <img src="docs/screenshots/screens/77-ask-history.png" width="180" alt="SCR-077 Ask history" /> | <img src="docs/screenshots/screens/78-workbuddy.png" width="180" alt="SCR-078 Workbuddy" /> | <img src="docs/screenshots/screens/79-ai-run.png" width="180" alt="SCR-079 AI run" /> |

| **SCR-080 · AI review** | **SCR-081 · AI history** | **SCR-082 · AI schedules** | **SCR-083 · AI connectors** |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/screens/80-ai-review.png" width="180" alt="SCR-080 AI review" /> | <img src="docs/screenshots/screens/81-ai-history.png" width="180" alt="SCR-081 AI history" /> | <img src="docs/screenshots/screens/82-ai-schedules.png" width="180" alt="SCR-082 AI schedules" /> | <img src="docs/screenshots/screens/83-ai-connectors.png" width="180" alt="SCR-083 AI connectors" /> |

| **SCR-084 · AI settings** | **SCR-085 · AI usage** |   |   |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/screens/84-ai-settings.png" width="180" alt="SCR-084 AI settings" /> | <img src="docs/screenshots/screens/85-ai-usage.png" width="180" alt="SCR-085 AI usage" /> |   |   |

</details>


<details>
<summary><strong>📂 Account (10 Layar · SCR-086 – SCR-095) — Klik untuk membuka seluruh screenshot</strong></summary>

| **SCR-086 · Profile** | **SCR-087 · Privacy** | **SCR-088 · Notifications** | **SCR-089 · Devices** |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/screens/86-profile.png" width="180" alt="SCR-086 Profile" /> | <img src="docs/screenshots/screens/87-privacy.png" width="180" alt="SCR-087 Privacy" /> | <img src="docs/screenshots/screens/88-notifications.png" width="180" alt="SCR-088 Notifications" /> | <img src="docs/screenshots/screens/89-devices.png" width="180" alt="SCR-089 Devices" /> |

| **SCR-090 · Billing** | **SCR-091 · Checkout** | **SCR-092 · Payment history** | **SCR-093 · Storage** |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/screens/90-billing.png" width="180" alt="SCR-090 Billing" /> | <img src="docs/screenshots/screens/91-checkout.png" width="180" alt="SCR-091 Checkout" /> | <img src="docs/screenshots/screens/92-payment-history.png" width="180" alt="SCR-092 Payment history" /> | <img src="docs/screenshots/screens/93-storage.png" width="180" alt="SCR-093 Storage" /> |

| **SCR-094 · Appearance** | **SCR-095 · Support** |   |   |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/screens/94-appearance.png" width="180" alt="SCR-094 Appearance" /> | <img src="docs/screenshots/screens/95-support.png" width="180" alt="SCR-095 Support" /> |   |   |

</details>


<details>
<summary><strong>📂 Membership Beta V4 (12 Layar · SCR-096 – SCR-107) — Klik untuk membuka seluruh screenshot</strong></summary>

| **SCR-096 · Undangan grup** | **SCR-097 · Login undangan** | **SCR-098 · Rekaman tersimpan** | **SCR-099 · Periksa kuota** |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/screens/96-undangan-grup.png" width="180" alt="SCR-096 Undangan grup" /> | <img src="docs/screenshots/screens/97-login-undangan.png" width="180" alt="SCR-097 Login undangan" /> | <img src="docs/screenshots/screens/98-rekaman-tersimpan.png" width="180" alt="SCR-098 Rekaman tersimpan" /> | <img src="docs/screenshots/screens/99-periksa-kuota.png" width="180" alt="SCR-099 Periksa kuota" /> |

| **SCR-100 · Status notulen** | **SCR-101 · Kuota tidak cukup** | **SCR-102 · Pengaturan Team** | **SCR-103 · Pilihan paket** |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/screens/100-status-notulen.png" width="180" alt="SCR-100 Status notulen" /> | <img src="docs/screenshots/screens/101-kuota-tidak-cukup.png" width="180" alt="SCR-101 Kuota tidak cukup" /> | <img src="docs/screenshots/screens/102-pengaturan-team.png" width="180" alt="SCR-102 Pengaturan Team" /> | <img src="docs/screenshots/screens/103-pilihan-paket.png" width="180" alt="SCR-103 Pilihan paket" /> |

| **SCR-104 · Status pembayaran** | **SCR-105 · Kelola paket** | **SCR-106 · Batalkan paket** | **SCR-107 · Notulen dibagikan** |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/screens/104-status-pembayaran.png" width="180" alt="SCR-104 Status pembayaran" /> | <img src="docs/screenshots/screens/105-kelola-paket.png" width="180" alt="SCR-105 Kelola paket" /> | <img src="docs/screenshots/screens/106-batalkan-paket.png" width="180" alt="SCR-106 Batalkan paket" /> | <img src="docs/screenshots/screens/107-notulen-dibagikan.png" width="180" alt="SCR-107 Notulen dibagikan" /> |

</details>


---

## 🛠️ Tech Stack Lengkap, Alasan Pemilihan & Cara Kerjanya

| Lapisan | Teknologi | Alasan Pemilihan | Status |
|---|---|---|---|
| **Backend API & Realtime** | **NestJS + TypeScript** (`apps/api`, REST `:4000` + WebSocket `:4001`) | Satu sumber data terpadu untuk Web & Android dengan validasi Zod, kontrak OpenAPI (190 rute), *single-flight* refresh token, dan kontrol akses berbasis matriks (`AuthzService`). | `LIVE` di VPS |
| **Database Utama** | **PostgreSQL 16 + Prisma ORM** (`packages/database`) | ACID-compliant, migrasi berversi (`prisma migrate deploy`, 10 migrasi aktif), isolasi tenant berbasis filter SQL eksplisit. | `LIVE` di VPS |
| **Cache, QR & Rate Limit** | **Redis 7** (`redis:7-alpine`) | Penyimpanan challenge QR login (TTL 120 detik, single-use), *fixed-window rate limiting*, serta kesiapan Pub/Sub lintas instance. | `LIVE` di VPS |
| **Web Client** | **React 19 + Vite 8 + TypeScript + Tailwind CSS 4** | Terhubung langsung ke NestJS `/v1` + `/ws` (`willowApiAdapter.ts`), `@stream-io/video-react-sdk`, tanpa beban `matrix-js-sdk`/WASM, dan identitas visual **Willow Hijau** (`Plus Jakarta Sans`). | `LIVE` di VPS |
| **Android Client** | **Kotlin + Jetpack Compose + Material 3 (Gradle)** | Client native (`WillowApiClient`, `WillowRealtimeClient`, penyimpanan token terenkripsi Keystore AES-256-GCM) selaras dengan tema **Willow Hijau**. | `APK v6.0` (perlu rebuild untuk WS Bearer header) |
| **Voice & Video Call** | **Stream Video SDK (App `1741762`)** + **`willow-v6-stream-token`** | Mendukung recording 1080p, live transcription & closed captions, noise cancellation (Krisp), screen sharing, HLS/RTMP broadcast, dan SIP phone dial-in lintas platform. | `LIVE` di VPS |
| **Product Analytics** | **PostHog** (`posthog-js` + `@posthog/react`) | Analitik produk & session replay dengan **`maskAllInputs: true`** agar OTP, token, dan isi chat tetap rahasia. | `READY` (menunggu key `phc_...`) |
| **Google Sign-In** | **Audit & Rencana Integrasi OAuth** | Audit kondisi awal repo `willow-hijau` terdokumentasi di [`docs/GOOGLE_SIGNIN_INTEGRATION.md`](docs/GOOGLE_SIGNIN_INTEGRATION.md). | `SPEC_READY` |
| **Reverse Proxy & TLS** | **Nginx + Let's Encrypt** | Routing bersih ke 5 container lokal, auto-HTTPS, dan isolasi penuh dari situs lain di VPS (mis. `games.willkincapital.com`). | `LIVE` di VPS |
| **Orkestrasi** | **Docker Compose** | Deployment konsisten, rebuild per service cepat, & mudah di-rollback di VPS Ubuntu 24.04. | `LIVE` di VPS |

---

## ⚙️ Arsitektur Sistem & Cara Kerja Setiap Stack

```mermaid
flowchart TB
    subgraph Clients["Clients (Willow Hijau · Plus Jakarta Sans)"]
        Web["Web App (React 19 + Vite 8 + willowApiAdapter)"]
        Android["Android App (Kotlin Compose · OkHttp REST + WS)"]
    end

    subgraph Edge["VPS Edge (79.182.32.155 · Ubuntu 24.04)"]
        Nginx["Nginx Reverse Proxy + TLS Let's Encrypt"]
    end

    subgraph Services["Docker Compose Network (/opt/willow-v6/infra)"]
        WebC["willow-v6-web (:3100)"]
        API["willow-v6-api (:4000 REST · :4001 WS)"]
        StreamTok["willow-v6-stream-token (:4200)"]
        PG[("willow-v6-postgres (PG 16)")]
        Redis[("willow-v6-redis (Redis 7)")]
    end

    subgraph Cloud["External Cloud APIs"]
        StreamCloud["Stream Video Edge (App 1741762)"]
        PostHog["PostHog Cloud (masked)"]
    end

    Web --> Nginx
    Android --> Nginx
    Nginx -->|"/"| WebC
    Nginx -->|"/v1/*"| API
    Nginx -->|"/ws"| API
    Nginx -->|"/api/stream/*"| StreamTok
    API --> PG
    API --> Redis
    Web -->|"WebRTC Media"| StreamCloud
    StreamTok -->|"Sign JWT & Provision"| StreamCloud
    Web -.->|"Masked Events"| PostHog
```

### 1. Messaging Real-Time & Auth (`/v1` REST + `/ws` WebSocket)
- Web (`apps/web/src/lib/willowApiAdapter.ts`) dan Android (`WillowApiClient.kt` + `WillowRealtimeClient.kt`) berkomunikasi ke satu backend NestJS `/v1` + `/ws`.
- Refresh token menggunakan pola **single-flight** (tidak menghapus sesi pada error sementara `5xx`/`429`, hanya pada `401`/`403` eksplisit).
- **WebSocket Auth:** Gateway `apps/api/src/realtime/realtime.gateway.ts` memprioritaskan header `Authorization: Bearer <accessToken>` (dipakai Android terbaru agar token tidak muncul di URL/log proxy), dengan fallback `?token=` khusus browser WebSocket API & APK lama. Koneksi tanpa token atau sesi tidak aktif langsung ditutup dengan close code **`4401`**.
- *Catatan Keamanan:* Pesan saat ini memakai isolasi privasi aplikasi (`PRIVATE_ROOM` vs `AI_WORKSPACE`), **bukan** full E2EE Signal/MLS.

### 2. Login QR Willow Lintas Perangkat (Redis 120s + Pertahanan QRLJacking)
```mermaid
sequenceDiagram
    participant NewWeb as Browser Baru (Belum Login)
    participant API as willow-v6-api (:4000)
    participant Redis as willow-v6-redis
    participant Phone as Perangkat Sudah Login

    NewWeb->>API: POST /v1/auth/qr/create { deviceLabel }
    API->>Redis: Simpan UUID challenge + pairCode 6 char (TTL 120s) + createdAt + userAgent
    API-->>NewWeb: { challengeId, pairCode, secret, qrPayload, createdAt, expiresAt }
    NewWeb->>NewWeb: Render QR + Kode 6 Karakter (XXX-XXX, tanpa 0/1/I/O)
    Phone->>API: GET /v1/auth/qr/inspect?codeOrId=... (Bearer token, rate-limited)
    API-->>Phone: { deviceLabel, userAgent, ip, createdAt, expiresAt }
    Phone->>API: POST /v1/auth/qr/approve { codeOrId } (konfirmasi eksplisit)
    API->>Redis: Ubah status → approved & HAPUS qr_pair instan (single-use)
    NewWeb->>API: GET /v1/auth/qr/status?id=...&secret=...
    API-->>NewWeb: { status: approved, auth } & HAPUS challenge (single-use)
```
- Client (`apps/web/src/lib/qrValidation.ts`) memvalidasi UUID kanonis, memeriksa `url.origin` terhadap `https://web.willowchat.biz.id`, dan membatasi `localhost` hanya saat `DEV`.
- Server (`QrAuthService`) menegakkan format ketat (`400 QR_INVALID_FORMAT` untuk `ABC-123` atau URL mentah), TTL **120 detik**, invalidasi instan `pairCode` saat `approve`/`reject`, dan *rate limit* per user & IP.

### 3. Nomor Telepon Seluruh Dunia & OTP Server
- Pengguna memilih dari **200+ negara & wilayah** (`apps/web/src/data/countries.ts`) dengan normalisasi **ITU-T E.164**.
- Pada mode staging saat ini `OTP_PROVIDER=console` digunakan (tanpa bypass hardcoded di kode).

### 4. Matriks Otorisasi & Hierarki Role (`apps/api/src/authz/`)
- `resolveGroupRole()` mewajibkan daftar `participantIds` aktif dan mengembalikan `null` untuk non-anggota (termasuk `createdById` legacy yang sudah keluar).
- Semua helper `*Allows()` fail-closed (`?.includes(action) ?? false`) terhadap `null` maupun role tak dikenal.
- `canManageMember(actor, target, newRole?)` mencegah `ADMIN` menghapus `OWNER` atau sesama `ADMIN`, serta mencegah promosi ke `OWNER`, baik di `OrganizationsService.removeMember()` maupun `GroupsService.removeMember()` / `changeRole()`.

### 5. Voice & Video Calling (`Stream Video App 1741762` + `willow-v6-stream-token`)
- Saat pengguna menekan tombol panggilan suara/video, Web memanggil `POST /api/stream/token` ke VPS.
- `willow-v6-stream-token` melakukan `upsertUsers` ke Stream dan menandatangani **JWT HS256** menggunakan `STREAM_API_SECRET` yang hanya tersimpan di `.env` VPS (`chmod 600`).
- Mendukung **recording 1080p**, **transcription & closed captions**, **noise cancellation**, **screen sharing**, **HLS & RTMP broadcasting**, dan **SIP phone dial-in**.

### 6. Isolasi Privasi (`PRIVATE_ROOM` vs `AI_WORKSPACE`) & PostHog
- Ruang bertipe `PRIVATE_ROOM` dipisahkan dari alur AI.
- Analitik **PostHog** membungkus aplikasi dengan `<PostHogProvider>`, mengaktifkan `session_recording: { maskAllInputs: true }`, serta membaca konfigurasi publik dari `GET /v1/auth/public-config`.

---

## 🗂️ Ringkasan Entity Relationship Diagram (ERD)

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : owns
    USERS ||--o{ DEVICES : registers
    USERS ||--o{ ORGANIZATION_MEMBERS : joins_org
    ORGANIZATIONS ||--o{ WORKSPACES : contains
    WORKSPACES ||--o{ CONVERSATIONS : hosts
    USERS ||--o{ CONVERSATION_MEMBERS : joins_room
    CONVERSATIONS ||--o{ MESSAGES : stores
    CONVERSATIONS ||--o| GROUPS : extends
    GROUPS ||--o{ GROUP_MEMBERS : assigns_role
    USERS ||--o{ TASKS : assigned
```

> 👉 Lihat spesifikasi domain & skema DBML lengkap di [**`docs/ERD.md`**](docs/ERD.md) dan skema aktif Prisma di `packages/database/prisma/schema.prisma`.

---

## 🚢 Panduan Deployment VPS (`willow-staging-01`)

### Topologi Server Produksi
- **Host:** `willow-staging-01` (Ubuntu 24.04 LTS · Region Jakarta)
- **Direktori Aplikasi:** `/opt/willow-v6/`
- **File Rahasia:** `/opt/willow-v6/infra/.env` (`chmod 600`, **tidak pernah di-commit ke Git**)
- **Isolasi Situs Lain:** Situs lain pada VPS (`games.willkincapital.com`) **tidak disentuh** dan terpisah penuh di konfigurasi Nginx sendiri.

### Daftar Container Docker (5 Container Aktif)

| Container | Image | Port Internal | Fungsi |
|---|---|---|---|
| `willow-v6-postgres` | `postgres:16-alpine` | `5432/tcp` (internal) | Database PostgreSQL 16 (`willow`) |
| `willow-v6-redis` | `redis:7-alpine` | `6379/tcp` (internal) | Cache, QR challenge & rate limiting |
| `willow-v6-api` | `infra-api` (NestJS Node 20) | `127.0.0.1:4000` (REST) · `:4001` (WS) | Backend REST `/v1` & WebSocket `/ws` |
| `willow-v6-stream-token` | `infra-stream-token` (Node 22 Alpine) | `127.0.0.1:4200` | Penandatangan JWT & provisioning Stream Video |
| `willow-v6-web` | `infra-web` (Nginx Alpine SPA) | `127.0.0.1:3100` | Frontend Willow Web (`React 19 + Vite 8`) |

### Tabel Routing Nginx (`/etc/nginx/sites-available/willow-web`, HTTPS 443)

| Path | Target | Catatan |
|---|---|---|
| `/v1/` | `http://127.0.0.1:4000` | REST API NestJS |
| `/ws` | `http://127.0.0.1:4001` | WebSocket Realtime Gateway |
| `/api/stream/` | `http://127.0.0.1:4200` | Token JWT & provisioning Stream Video |
| `/download/` | `/opt/willow-v6/downloads/` | Distribusi APK Android (`Content-Disposition: attachment`) |
| `/` | `http://127.0.0.1:3100` | Willow Web SPA |

### Perintah Update & Verifikasi Produksi

```bash
# 1. Tarik perubahan terbaru & rebuild service terkait
git -C /opt/willow-v6 pull origin main
docker compose --env-file /opt/willow-v6/infra/.env -f /opt/willow-v6/infra/docker-compose.vps.yml up -d --build api web

# 2. Verifikasi endpoint live
curl -sf https://web.willowchat.biz.id/v1/health/ready
curl -sf https://web.willowchat.biz.id/api/stream/health
curl -sI https://web.willowchat.biz.id/download/willow-v6.apk | head -n 5
```

---

## 📁 Struktur Repositori

```text
willow-v6/
├── apps/
│   ├── api/                       # NestJS REST (/v1) + WebSocket (/ws) + OpenAPI + Vitest
│   ├── web/                       # React 19 + Vite 8 + willowApiAdapter + Stream Video + PostHog
│   └── android/                   # Kotlin Jetpack Compose (Gradle) · OkHttp REST/WS · Willow Hijau
├── packages/
│   ├── config/                    # Validasi environment (@willow/config)
│   ├── database/                  # Prisma schema & migrasi berversi (@willow/database)
│   └── types/                     # Kontrak & Zod schema bersama (@willow/types)
├── services/
│   └── stream-token/              # Stream Video JWT Token & Call Type Provisioner (App 1741762)
├── infra/
│   ├── docker-compose.yml         # Template lokal
│   ├── Caddyfile                  # Template reverse proxy
│   └── deploy-vps.sh              # Script bootstrap VPS
└── docs/
    ├── FSD_95_SCREENS.md          # FSD lengkap 107 layar + API + Error Catalog + RTM
    ├── ERD.md                     # ERD Mermaid + spesifikasi tabel + DBML
    ├── GOOGLE_SIGNIN_INTEGRATION.md # Audit willow-hijau & rencana OAuth
    ├── STREAM_VIDEO_INTEGRATION.md  # Dokumentasi fitur Stream Video App 1741762
    ├── PRD.md                     # Product Requirements Document dasar
    ├── reference-html/            # Master referensi HTML (willow-membership-beta.html)
    └── screenshots/
        ├── live/                  # 8 screenshot aplikasi produksi web.willowchat.biz.id
        └── screens/               # 107 screenshot presentasi (95 core + 12 Membership Beta V4)
```

---

## 💻 Pengembangan & Pengujian Lokal

```bash
# Backend API (typecheck, build, pure unit tests)
pnpm --filter @willow/api typecheck && pnpm --filter @willow/api build
cd apps/api && pnpm exec vitest run test/authz-actions.spec.ts test/qr-auth.spec.ts test/openapi-contract.spec.ts test/realtime-contract.spec.ts

# Web App
cd apps/web
npm install
npm run dev       # http://localhost:3000
npm run lint      # tsc --noEmit
npm run build     # vite build

# Android App
cd apps/android
./gradlew testDebugUnitTest --tests "com.willow.app.network.WillowApiClientTest" --no-daemon

# Stream Token Service
node services/stream-token/server.mjs
```

---

## ✅ Status QA Saat Ini

- **Teruji Otomatis & Smoke Test Live:**
  - `apps/api`: `typecheck`, `build`, `openapi-contract.spec.ts` (4/4), `qr-auth.spec.ts` (6/6), `realtime-contract.spec.ts` (2/2), `authz-actions.spec.ts` (9/9) — **21/21 PASS**.
  - `apps/web`: `npm run lint && npm run build` — **exit 0**; uji edge case `validateQrInput` — **13/13 PASS**.
  - `apps/android`: `WillowApiClientTest` (single-flight latch, WS `UNDISPATCHED`, standalone close `4401`, Bearer header, timeouts, expiry fixtures) — **17/17 PASS**.
  - **Live Browser QA (`https://web.willowchat.biz.id`, Desktop 1280×712 & Mobile 390×844):** Welcome screen, pemilih 219 negara (`+62` s.d. global), QR Willow Login (`CBU-C4B`, gambar QR 234×234, countdown aktif mulai `120 detik`), dan nol console error JS.
  - **Live API/WS Smoke Test (VPS):** `/v1/health/ready` (`database: ok`, `rateLimiting: ok`), alur QR `create → inspect → approve → status → replay 404`, penolakan `ABC-123` & URL asing (`400`), WS `Authorization: Bearer` header & fallback `?token=` & reject tanpa token (`4401`), serta `games.willkincapital.com` tetap tidak tersentuh (`HTTP 302`).
- **Belum Dijalankan / Pending:**
  - QA E2E langsung di **2 HP fisik Android** (chat + panggilan suara/video + QR lintas perangkat).
  - Rebuild & publikasi ulang APK download terbaru agar menyertakan WS `Authorization: Bearer` header.
  - Tes integrasi DB (`authz-roles.spec.ts`, `groups.spec.ts`, `tenancy-api.spec.ts`) di CI dengan `TEST_DATABASE_URL` aktif.
  - Konfigurasi key produksi **PostHog** (`phc_...`) dan provider SMS/WhatsApp OTP produksi.


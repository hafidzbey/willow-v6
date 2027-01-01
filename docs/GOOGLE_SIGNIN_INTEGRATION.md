# Audit & Panduan Integrasi Sign in with Google — Willow v6

Dokumen ini menjawab hasil audit **Sign in with Google** pada repo referensi [`hafidzbey/willow-hijau`](https://github.com/hafidzbey/willow-hijau) sekaligus panduan arsitektur resmi untuk mengintegrasikannya secara native ke backend **Matrix Synapse (`https://web.willowchat.biz.id`)** milik **Willow v6**.

---

## 1. Hasil Audit Repo `hafidzbey/willow-hijau`

| Komponen | Status di `willow-hijau` | Temuan Teknis |
|---|---|---|
| Kode klien Android (`AuthHelper.kt`) | **Ada (belum terkonfigurasi)** | Menggunakan Android `CredentialManager` + `GetGoogleIdOption` / `GetSignInWithGoogleOption` lalu menukar token ke `Firebase.auth.signInWithCredential(GoogleAuthProvider.getCredential(token, null))`. |
| `google-services.json` | **Tidak ada** | File konfigurasi Firebase / Google OAuth tidak tersedia di repositori. |
| `R.string.default_web_client_id` | **Tidak ada** | `app/src/main/res/values/strings.xml` hanya berisi `<string name="app_name">Willow</string>`. Saat dijalankan, `AuthHelper.kt` akan menangkap exception dan mengembalikan error `"Google Sign-In configuration missing: default_web_client_id not found."` |
| Backend target | **Firebase Auth (bukan Matrix)** | `willow-hijau` adalah prototipe AI Studio Android berbasis Firebase (`firestore_database_id: ai-studio-android-willow-...`). Untuk **Willow v6** yang berjalan di **Matrix Synapse**, login Google harus melalui **Matrix Synapse OIDC SSO (`oidc_providers`)** — **bukan** Firebase Auth. |

> **Kesimpulan:** Tombol dan helper Google Sign-In di `willow-hijau` **belum bisa langsung jalan** karena belum memiliki `google-services.json` maupun `default_web_client_id`, dan masih mengarah ke Firebase. Untuk produksi Willow v6, pendekatan terbaik dan resmi sesuai standar `element-hq` / Matrix Spec v1.20 adalah **Matrix Synapse OIDC SSO**.

---

## 2. Arsitektur Integrasi untuk Willow v6 (Matrix Synapse OIDC SSO)

Dengan OIDC di Synapse, baik **Willow Web** maupun **Willow Android Kotlin** masuk ke akun Matrix yang sama, tanpa perlu mempertahankan dua sistem autentikasi (Firebase + Synapse).

```mermaid
sequenceDiagram
    actor User as Pengguna (Web / Android)
    participant App as Willow Web / Android
    participant Synapse as Matrix Synapse (VPS)
    participant Google as Google OAuth 2.0

    User->>App: Klik "Lanjutkan dengan Google"
    App->>Synapse: Redirect / CustomTab ke /_matrix/client/v3/login/sso/redirect/oidc-google?redirectUrl=...
    Synapse->>Google: Authorization Request (client_id, scope=openid email profile, state, PKCE)
    Google-->>User: Layar Persetujuan Akun Google
    User->>Google: Pilih akun & setujui
    Google->>Synapse: GET /_synapse/client/oidc/callback?code=...&state=...
    Synapse->>Google: Tukar authorization code -> ID Token & profile
    Synapse->>Synapse: Mapping user (@nama:web.willowchat.biz.id) & terbitkan loginToken sementara
    Synapse-->>App: Redirect ke https://web.willowchat.biz.id/?loginToken=...
    App->>Synapse: POST /_matrix/client/v3/login { type: "m.login.token", token: loginToken }
    Synapse-->>App: { access_token, user_id, device_id }
    App->>App: Simpan sesi Matrix & mulai real-time sync
```

---

## 3. Langkah Konfigurasi Google Cloud Console

1. Buka [Google Cloud Console → APIs & Services → OAuth consent screen](https://console.cloud.google.com/apis/credentials/consent):
   - Pilih **External**, isi App name **`Willow`**, Support email, dan Authorized domain **`willowchat.biz.id`**.
   - Scopes minimal: `openid`, `email`, `profile`.
2. Buka **Credentials → Create Credentials → OAuth client ID**:
   - **Untuk Web / Synapse OIDC (`Web application`):**
     - Name: `Willow v6 Synapse OIDC`
     - Authorized JavaScript origins: `https://web.willowchat.biz.id`
     - **Authorized redirect URIs (WAJIB persis):**
       ```
       https://web.willowchat.biz.id/_synapse/client/oidc/callback
       ```
     - Catat `Client ID` dan `Client Secret` (simpan hanya di `.env` / `homeserver.yaml` VPS, **jangan commit ke Git**).
   - **Untuk Android Native (`Android` — opsional jika memakai `CredentialManager`):**
     - Package name: `com.willow.app.v6`
     - SHA-1 fingerprint dari keystore debug/release Android Anda.

---

## 4. Konfigurasi Synapse (`homeserver.yaml` di VPS)

Tambahkan blok berikut pada `/opt/willow-v6/infra/synapse/homeserver.yaml` (ganti placeholder dengan nilai asli dari Google Cloud Console):

```yaml
oidc_providers:
  - idp_id: google
    idp_name: "Google"
    discover: true
    issuer: "https://accounts.google.com"
    client_id: "<GOOGLE_OAUTH_CLIENT_ID>"
    client_secret: "<GOOGLE_OAUTH_CLIENT_SECRET>"
    scopes: ["openid", "profile", "email"]
    authorization_endpoint: "https://accounts.google.com/o/oauth2/v2/auth"
    token_endpoint: "https://oauth2.googleapis.com/token"
    userinfo_endpoint: "https://openidconnect.googleapis.com/v1/userinfo"
    user_mapping_provider:
      config:
        localpart_template: "{{ user.email.split('@')[0] | lower | regex_replace('[^a-z0-9._=-]', '_') }}"
        display_name_template: "{{ user.name }}"
    allow_existing_users: true
    backchannel_logout_enabled: false

sso:
  client_whitelist:
    - "https://web.willowchat.biz.id/"
    - "willow://auth/sso"
```

Setelah diedit, restart container Synapse:

```bash
docker compose --env-file /opt/willow-v6/infra/.env -f /opt/willow-v6/infra/docker-compose.vps.yml restart synapse
```

Verifikasi bahwa `m.login.sso` dengan `identity_providers: [{ id: "oidc-google", name: "Google" }]` aktif:

```bash
curl -s https://web.willowchat.biz.id/_matrix/client/v3/login | jq .
```

> Nginx `/etc/nginx/sites-available/willow-web` **sudah** mem-proxy `/_synapse/client` ke Synapse (`127.0.0.1:8008`), sehingga endpoint callback `/_synapse/client/oidc/callback` langsung siap tanpa perubahan Nginx tambahan.

---

## 5. Cara Wiring di Willow Web & Android Kotlin

### 5.1 Willow Web (`apps/web/src/components/AuthScreen.tsx` & `App.tsx`)
1. Tambahkan tombol **"Lanjutkan dengan Google"** yang mengarahkan browser ke:
   ```ts
   const redirectUrl = `${window.location.origin}/`
   window.location.href = `${homeserver}/_matrix/client/v3/login/sso/redirect/oidc-google?redirectUrl=${encodeURIComponent(redirectUrl)}`
   ```
2. Di `App.tsx`, baca query param `?loginToken=...` (mirip mekanisme `?qr_login=...` yang sudah aktif), bersihkan URL via `window.history.replaceState`, lalu panggil `handleAuthenticateToken(loginToken, homeserver)` yang sudah memakai `m.login.token` di `matrixAdapter.ts`!

### 5.2 Willow Android Kotlin (`apps/android`)
Tersedia dua opsi:
- **Opsi A (Paling Cepat & Konsisten dengan Matrix):** Buka URL SSO Synapse menggunakan **Chrome Custom Tabs (`CustomTabsIntent`)** dengan `redirectUrl=willow://auth/sso`, tangkap deep-link `loginToken` di `MainActivity` via `intent-filter`, lalu tukar ke `POST /_matrix/client/v3/login` (`m.login.token`).
- **Opsi B (Native Google One Tap dari `willow-hijau`):** Pertahankan `CredentialManager` dari `AuthHelper.kt` untuk mengambil `GoogleIdToken`, kirim token tersebut ke `services/willow-auth` (`POST /api/auth/google`), validasi via `google-auth-library` / Google `tokeninfo`, lalu terbitkan sesi Matrix Synapse.

---

## 6. Checklist Keamanan
- Simpan `client_secret` hanya di server VPS (`chmod 600`), **jangan pernah commit ke GitHub**.
- Gunakan `client_whitelist` ketat pada `sso:` agar tidak terjadi *open redirect* pencurian `loginToken`.
- `loginToken` Matrix bersifat **sekali pakai** dan kedaluwarsa cepat.

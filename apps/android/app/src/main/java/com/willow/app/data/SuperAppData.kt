package com.willow.app.data

import com.willow.app.model.*

object SuperAppData {
    val defaultAccounts: List<AccountProfile> = listOf(
        AccountProfile(
            id = "acc-primary",
            displayName = "Eka Putri",
            username = "eka",
            phone = "+6281200000001",
            bio = "Kepala Program Industri · Starfindo",
            twoStepEnabled = false,
            passkeyEnabled = true,
            isVerified = true,
        ),
        AccountProfile(
            id = "acc-secondary",
            displayName = "Alya Rahmawati",
            username = "alya",
            phone = "+6281100000001",
            bio = "Ketua Bidang Ekspor · DPP ASKI",
            twoStepEnabled = true,
            twoStepPin = "258014",
            passkeyEnabled = false,
            isVerified = true,
        ),
    )

    val defaultStatuses: List<StatusUpdate> = listOf(
        StatusUpdate(
            id = "st-1",
            authorName = "Fajar Nugroho",
            authorId = "fajar",
            kind = StatusKind.TEXT,
            text = "Selesai meeting dengan PT Tekstil Mandiri — pilot OptiFlow siap jalan Q1 2027!",
            colorIndex = 0,
            at = "12 mnt lalu",
            viewers = 14,
            reactions = listOf("🔥", "👏"),
        ),
        StatusUpdate(
            id = "st-2",
            authorName = "Gita Larasati",
            authorId = "gita",
            kind = StatusKind.MUSIC,
            text = "Kurasi 12 startup batch Q4 beres hari ini ☕",
            colorIndex = 1,
            at = "1 jam lalu",
            viewers = 9,
            musicTitle = "Senja di Sudirman · Lo-Fi Mix",
        ),
        StatusUpdate(
            id = "st-3",
            authorName = "Citra Dewi",
            authorId = "citra",
            kind = StatusKind.VOICE,
            text = "Rekaman suara singkat checklist pengiriman sampel Panama",
            colorIndex = 2,
            at = "3 jam lalu",
            viewers = 21,
            reactions = listOf("👍"),
        ),
        StatusUpdate(
            id = "st-4",
            authorName = "Daniel Tan",
            authorId = "daniel",
            kind = StatusKind.TEXT,
            text = "Check-in dari Singapura. Ada update harga buyer baru di ruang tim.",
            colorIndex = 3,
            at = "5 jam lalu",
            viewers = 18,
            linkPreview = "willow.app/events/woc-panama",
        ),
    )

    val defaultChannels: List<ChannelItem> = listOf(
        ChannelItem(
            id = "ch-willow",
            name = "Willow Official",
            description = "Pembaruan produk, keamanan, dan tips AI Workspace.",
            category = "Teknologi",
            followers = 18420,
            isPublic = true,
            isVerified = true,
            isFollowing = true,
            inviteCode = "WLW-CH-OFFICIAL",
            posts = listOf(
                ChannelPost(
                    id = "cp-1",
                    text = "Baru: Ringkasan percakapan & smart reply kini didukung Gemini AI melalui Firebase AI Logic dengan kontrol kill-switch penuh.",
                    at = "Hari ini · 08:30",
                    likes = 412,
                    views = 6320,
                ),
                ChannelPost(
                    id = "cp-2",
                    text = "Fitur favorit mana yang paling membantu tim Anda minggu ini?",
                    at = "Kemarin · 15:10",
                    likes = 189,
                    views = 4210,
                    hasPoll = true,
                    pollQuestion = "Ringkasan AI / Poling Grup / Status Tim / QRIS",
                ),
            ),
        ),
        ChannelItem(
            id = "ch-ekspor",
            name = "Info Ekspor & Kopi Nusantara",
            description = "Regulasi ekspor, logistik, dan harga FOB harian.",
            category = "Bisnis",
            followers = 7350,
            isPublic = true,
            isVerified = true,
            isFollowing = true,
            inviteCode = "WLW-CH-EKSPOR",
            posts = listOf(
                ChannelPost(
                    id = "cp-3",
                    text = "Update phytosanitary Panama: dokumen karantina wajib diajukan minimal 5 hari kerja sebelum kedatangan sampel.",
                    at = "2 jam lalu",
                    likes = 96,
                    views = 1840,
                ),
                ChannelPost(
                    id = "cp-4",
                    text = "Voice brief mingguan: tren permintaan Arabika Gayo Q4 2026.",
                    at = "2 hari lalu",
                    likes = 74,
                    views = 1520,
                    voiceDurationSec = 115,
                ),
            ),
        ),
        ChannelItem(
            id = "ch-startup",
            name = "Radar Startup Industri",
            description = "Sinyal pendanaan, pilot manufaktur, dan kurasi B2B.",
            category = "Industri",
            followers = 3980,
            isPublic = false,
            isVerified = false,
            isFollowing = false,
            inviteCode = "WLW-CH-RADAR",
            posts = listOf(
                ChannelPost(
                    id = "cp-5",
                    text = "3 startup supply chain AI dengan pilot aktif di pabrik tekstil Jawa Barat.",
                    at = "3 hari lalu",
                    likes = 58,
                    views = 910,
                ),
            ),
        ),
    )

    val defaultCommunities: List<CommunityItem> = listOf(
        CommunityItem(
            id = "com-starfindo",
            name = "Komunitas Starfindo 2026",
            description = "Induk seluruh ruang kerja business matching, kurasi startup, dan investor.",
            memberCount = 128,
            subgroups = listOf("Business Matching — Batch Q4", "Kurasi AI & Manufaktur", "Ruang Investor", "Logistik & MoU"),
            announcement = "Kick-off evaluasi pilot Q1 2027 dilaksanakan Jumat pukul 10:00 WIB.",
            upcomingEvent = "Demo Day Batch Q4 · 14 Jan 2027",
            inviteCode = "WLW-COM-SF",
        ),
        CommunityItem(
            id = "com-aski",
            name = "Jaringan Eksportir ASKI",
            description = "Koordinasi koperasi, sertifikasi COO/phytosanitary, dan pameran internasional.",
            memberCount = 245,
            subgroups = listOf("Persiapan WoC Panama 2026", "Dokumen & Bea Cukai", "Buyer Asia & Eropa"),
            announcement = "Pastikan seluruh sampel telah mengantongi COO Form D sebelum 1 Oktober.",
            upcomingEvent = "World of Coffee Panama · 23–25 Okt 2026",
            inviteCode = "WLW-COM-ASKI",
        ),
    )

    val defaultCalls: List<CallRecord> = listOf(
        CallRecord("c1", "Fajar Nugroho", CallKind.VIDEO, CallDirection.INCOMING, "Hari ini · 09:42", "12:18"),
        CallRecord("c2", "Business Matching — Batch Q4", CallKind.GROUP_VOICE, CallDirection.OUTGOING, "Kemarin · 16:00", "38:04", joinableLink = "willow.app/call/batch-q4"),
        CallRecord("c3", "Rina Kusuma", CallKind.VOICE, CallDirection.MISSED, "26 Agu · 19:21", "Tak terjawab"),
        CallRecord("c4", "Tim Ekspor ASKI", CallKind.GROUP_VIDEO, CallDirection.INCOMING, "25 Agu · 10:15", "24:55", joinableLink = "willow.app/call/aski-sync"),
    )

    val defaultLinkedDevices: List<LinkedDevice> = listOf(
        LinkedDevice("dev-1", "Android Phone (Perangkat Ini)", "Android 16", "Aktif sekarang", "Jakarta, ID", current = true),
        LinkedDevice("dev-2", "Willow Web · Chrome", "Web Browser", "18 menit lalu", "Jakarta, ID"),
        LinkedDevice("dev-3", "Willow Desktop · macOS", "macOS Sequoia", "Kemarin · 21:05", "Bandung, ID"),
        LinkedDevice("dev-4", "Willow Desktop · Windows", "Windows 11", "3 hari lalu", "Surabaya, ID"),
    )

    val defaultTransactions: List<PaymentTransaction> = listOf(
        PaymentTransaction("tx-1", "Kedai Kopi Starfindo", "QRIS · Starfindo", 52_000, false, "QRIS", "Hari ini · 08:12", "Berhasil", "WLP-261226-01"),
        PaymentTransaction("tx-2", "Reimbursement Transport", "Fajar Nugroho", 250_000, true, "Transfer Willow", "Kemarin · 17:45", "Berhasil", "WLP-251226-08"),
        PaymentTransaction("tx-3", "Patungan Makan Siang Tim", "Gita Larasati", 85_000, false, "Split Bill", "24 Des · 12:30", "Berhasil", "WLP-241226-12"),
        PaymentTransaction("tx-4", "Top Up Saldo WillowPay", "BCA Virtual Account", 1_000_000, true, "Bank", "22 Des · 19:10", "Berhasil", "WLP-221226-04"),
    )

    val defaultEmojis: List<String> = listOf("❤️", "👍", "😂", "😮", "😢", "🙏", "🔥", "🎉", "✅", "🚀", "☕", "💡")
    val defaultStickers: List<Pair<String, String>> = listOf(
        "🚀" to "Gaspol!",
        "✅" to "Setuju",
        "☕" to "Ngopi dulu",
        "🔥" to "Mantap!",
        "🙏" to "Makasih",
        "📌" to "Dicatat",
        "🎯" to "Fokus",
        "🤝" to "Deal!",
    )

    val defaultGifs: List<String> = listOf(
        "[GIF: Tepuk tangan meriah 👏]",
        "[GIF: Kopi mengepul pagi ☕]",
        "[GIF: Mengetik cepat 💻]",
        "[GIF: Oke siap laksanakan 👍]",
    )

    val aiAgentPresets: List<AiAgentPreset> = listOf(
        AiAgentPreset("assistant", "Asisten Pribadi", "Produktif", "Kamu adalah asisten pribadi Willow dalam Bahasa Indonesia yang ringkas, jelas, dan membantu merencanakan pesan, tugas, serta ide."),
        AiAgentPreset("meeting", "Notulen Rapat", "Kerja", "Kamu adalah asisten notulen rapat. Susun ringkasan eksekutif, poin keputusan, dan daftar tindak lanjut lengkap dengan penanggung jawab."),
        AiAgentPreset("translator", "Penerjemah Bisnis", "Bahasa", "Kamu adalah penerjemah profesional multibahasa (Indonesia, Inggris, Mandarin, Jepang, Arab). Terjemahkan dengan nada sopan dan alami."),
        AiAgentPreset("knowledge", "Analis Dokumen", "Riset", "Kamu membantu menganalisis dokumen, kontrak, dan proposal bisnis dengan menyoroti angka penting, risiko, dan pertanyaan lanjutan."),
    )

    val architectureServices: List<ApiServiceSpec> = listOf(
        ApiServiceSpec("REST & WebSocket Gateway", "API", "Spesifikasi", "Port 4000 / 4001 · auth JWT & rate limiting"),
        ApiServiceSpec("Messaging, Group & Sync Service", "Core", "Prototipe Lokal", "Disimulasikan di WillowStore; siap terhubung API"),
        ApiServiceSpec("Firebase AI Logic (Gemini)", "AI Cloud", "Aktif", "gemini-4-hydrogen + gemini-3.5-flash-lite + App Check"),
        ApiServiceSpec("Image/Sticker AI (Nano Banana)", "AI Cloud", "Aktif", "gemini-nano-banana-2.1 (butuh Blaze plan)"),
        ApiServiceSpec("Encryption & Key Verification", "Security", "Simulasi UI", "Klaim E2EE jujur; Signal/MLS belum dipasang di klien"),
        ApiServiceSpec("Voice/Video SFU (LiveKit)", "Calls", "Simulasi UI", "Kontrol panggilan & PiP lokal; SFU server eksternal"),
        ApiServiceSpec("Push Gateway (FCM / APNs)", "Notifications", "Spesifikasi", "Butuh konfigurasi kredensial server produksi"),
        ApiServiceSpec("Object Storage & Media CDN", "Storage", "Spesifikasi", "S3-compatible endpoint & CDN di backend"),
        ApiServiceSpec("PostgreSQL Replication & Queue", "Infra", "Spesifikasi", "Redis queue, horizontal scaling, monitoring & DR"),
        ApiServiceSpec("Payments / QRIS Rails", "Fintech", "Sandbox", "Simulasi saldo & QRIS; butuh mitra lisensi produksi"),
        ApiServiceSpec("Bot API, Webhooks & MCP", "Developer", "Sandbox", "Kunci API demo, webhook URL & ekstensi mini-app"),
        ApiServiceSpec("Cross-Platform Clients", "Multi-Device", "Android Aktif", "iOS, Web, Windows & macOS tersedia di daftar perangkat tertaut"),
    )
}

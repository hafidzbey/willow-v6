package com.willow.app.data

import com.willow.app.model.*

object ScenarioData {
    val starfindo = Scenario(
        id = ScenarioId.STARFINDO,
        organization = "Starfindo",
        workspace = "Program Industri & Business Matching 2026–2029",
        tagline = "Siklus business matching berjalan kontinu · tanpa tanggal acara",
        badgeLabel = "Pilot pertama",
        badgeTone = BadgeTone.LEAF,
        people = listOf(
            Person("eka", "Eka Putri", "EP", DemoRole.ORG_OWNER, "Kepala Program Industri", "+6281200000001", "eka", online = true, onWillow = true),
            Person("fajar", "Fajar Nugroho", "FN", DemoRole.ORG_ADMIN, "Business Matching", "+6281200000002", "fajar", online = true, onWillow = true),
            Person("gita", "Gita Larasati", "GL", DemoRole.WORKSPACE_ADMIN, "Kurasi Startup", "+6281200000003", "gita", online = true, onWillow = true),
            Person("hendra", "Hendra Wijaya", "HW", DemoRole.MEMBER, "Kemitraan", "+6281200000004", "hendra", online = false, onWillow = true),
            Person("investor", "Rina Kusuma", "RK", DemoRole.GUEST, "Investor — Nusantara Ventures", "+6281200009999", "rina.k", online = false, onWillow = true),
            Person("pabrik", "Pak Yusuf", "PY", DemoRole.MEMBER, "PT Tekstil Mandiri", "+6281200008888", "", online = false, onWillow = false),
        ),
        conversations = listOf(
            Conversation("sf-main", "Business Matching — Batch Q4", ConversationScope.ORGANIZATION, PrivacyMode.AI_WORKSPACE, listOf("eka", "fajar", "gita", "hendra"), lastReadSeq = 7, pinned = true),
            Conversation("sf-investor", "Nusantara Ventures — Ruang Investor", ConversationScope.ORGANIZATION, PrivacyMode.AI_WORKSPACE, listOf("eka", "fajar", "investor"), lastReadSeq = 2, guestHistoryFromSeq = 1),
            Conversation("sf-scoring", "Penilaian Internal Startup", ConversationScope.ORGANIZATION, PrivacyMode.PRIVATE_ROOM, listOf("eka", "gita"), lastReadSeq = 2),
            Conversation("sf-personal", "Fajar Nugroho", ConversationScope.PERSONAL, PrivacyMode.PRIVATE_ROOM, listOf("eka", "fajar"), lastReadSeq = 1),
        ),
        attachments = listOf(
            Attachment("s-need", "Kebutuhan PT Tekstil Mandiri.pdf", AttachmentKind.PDF, "198 KB", AttachmentProcessing.READY, pages = 4, summary = "Butuh sistem prediksi permintaan dan optimasi inventori. Anggaran Rp800 juta, target implementasi Q1 2027."),
            Attachment("s-deck", "Deck OptiFlow AI.pdf", AttachmentKind.PDF, "3,1 MB", AttachmentProcessing.READY, pages = 18, summary = "Startup optimasi rantai pasok, 3 klien manufaktur, ARR Rp2,4 miliar."),
            Attachment("s-score", "Matriks Penilaian Startup Q4.xlsx", AttachmentKind.SHEET, "62 KB", AttachmentProcessing.READY, summary = "Penilaian 12 startup pada 6 kriteria. OptiFlow tertinggi dengan skor 84."),
            Attachment("s-mou", "Draft MoU Starfindo — OptiFlow.pdf", AttachmentKind.PDF, "241 KB", AttachmentProcessing.READY, pages = 6, summary = "Draft MoU pendampingan 6 bulan, revenue share 5%."),
            Attachment("s-voice", "Catatan suara Fajar — hasil meeting", AttachmentKind.VOICE, "2,4 MB", AttachmentProcessing.PROCESSING, durationSec = 96),
        ),
        messages = listOf(
            Message("sm1", "sf-main", 1, "eka", "09:00", MessageKind.TEXT, "PT Tekstil Mandiri masuk sebagai kebutuhan industri baru. Mereka kesulitan prediksi permintaan dan inventori menumpuk.", MessageState.READ),
            Message("sm2", "sf-main", 2, "eka", "09:02", MessageKind.FILE, "Kebutuhan PT Tekstil Mandiri.pdf", MessageState.READ, attachmentId = "s-need"),
            Message("sm3", "sf-main", 3, "gita", "10:15", MessageKind.TEXT, "Saya kurasi 12 startup yang relevan. Tiga teratas: OptiFlow AI, SupplyKita, dan Gudang Pintar.", MessageState.READ),
            Message("sm4", "sf-main", 4, "gita", "10:16", MessageKind.FILE, "Matriks Penilaian Startup Q4.xlsx", MessageState.READ, attachmentId = "s-score"),
            Message("sm5", "sf-main", 5, "fajar", "13:40", MessageKind.TEXT, "OptiFlow skor tertinggi 84. Mereka sudah punya 3 klien manufaktur, ARR Rp2,4 miliar.", MessageState.READ),
            Message("sm6", "sf-main", 6, "eka", "14:00", MessageKind.TEXT, "Kita pilih OptiFlow AI untuk business matching dengan PT Tekstil Mandiri. @fajar tolong atur meeting minggu depan.", MessageState.READ, mentions = listOf("fajar")),
            Message("sm7", "sf-main", 7, "fajar", "16:30", MessageKind.TEXT, "Meeting sudah jalan. Pak Yusuf tertarik, tapi minta pilot 3 bulan dulu sebelum kontrak penuh.", MessageState.READ),
            Message("sm8", "sf-main", 8, "fajar", "16:32", MessageKind.VOICE, "Catatan suara — 1:36", MessageState.READ, attachmentId = "s-voice"),
            Message("sm9", "sf-main", 9, "hendra", "09:10", MessageKind.TEXT, "Kalau pilot 3 bulan, MoU perlu direvisi. Revenue share 5% terlalu tinggi untuk fase pilot.", MessageState.READ),
            Message("sm10", "sf-main", 10, "hendra", "09:12", MessageKind.FILE, "Draft MoU Starfindo — OptiFlow.pdf", MessageState.READ, attachmentId = "s-mou"),
            Message("sm11", "sf-main", 11, "eka", "11:00", MessageKind.TEXT, "Setuju. Revenue share fase pilot kita turunkan ke 2%, naik ke 5% setelah kontrak penuh.", MessageState.READ),
            Message("sm12", "sf-main", 12, "fajar", "08:20", MessageKind.TEXT, "Perlu persetujuan anggaran pendampingan Rp120 juta untuk fase pilot.", MessageState.DELIVERED),
            Message("si1", "sf-investor", 1, "fajar", "10:00", MessageKind.TEXT, "Bu Rina, ini ruang untuk diskusi pipeline Q4.", MessageState.READ),
            Message("si2", "sf-investor", 2, "investor", "20:00", MessageKind.TEXT, "Terima kasih. Saya tertarik dengan OptiFlow. Bisa dikirim deck-nya?", MessageState.READ),
            Message("si3", "sf-investor", 3, "eka", "09:00", MessageKind.TEXT, "Kami kirim setelah konfirmasi dari founder OptiFlow.", MessageState.DELIVERED),
            Message("ss1", "sf-scoring", 1, "gita", "11:00", MessageKind.TEXT, "Catatan internal: SupplyKita cash runway tinggal 4 bulan. Jangan dimasukkan ke matching dulu.", MessageState.READ),
            Message("ss2", "sf-scoring", 2, "eka", "11:05", MessageKind.TEXT, "Setuju. Ruang ini Private Room, tidak diproses AI.", MessageState.READ),
            Message("sp1", "sf-personal", 1, "fajar", "07:30", MessageKind.TEXT, "Bu Eka, besok saya cuti setengah hari ya.", MessageState.READ),
        ),
        tasks = listOf(
            TaskItem(
                "st1", "Atur meeting OptiFlow AI dengan PT Tekstil Mandiri",
                status = TaskStatus.DONE, priority = TaskPriority.HIGH, assigneeId = "fajar", dueAt = "2026-08-26",
                sourceMessageId = "sm6", aiProposed = true, createdById = "eka", createdAt = "2026-08-22",
                events = listOf(
                    TaskEvent("22 Agu", "eka", "Dikonfirmasi dari usulan Willow"),
                    TaskEvent("22 Agu", "fajar", "Diterima"),
                    TaskEvent("26 Agu", "fajar", "Selesai — meeting terlaksana"),
                ),
            ),
            TaskItem(
                "st2", "Revisi MoU: revenue share fase pilot 2%",
                status = TaskStatus.IN_PROGRESS, priority = TaskPriority.HIGH, assigneeId = "hendra", dueAt = "2026-09-03",
                sourceMessageId = "sm11", aiProposed = true, createdById = "eka", createdAt = "2026-08-27",
                events = listOf(
                    TaskEvent("27 Agu", "eka", "Dikonfirmasi dari usulan Willow"),
                    TaskEvent("27 Agu", "hendra", "Diterima"),
                ),
            ),
            TaskItem(
                "st3", "Susun rencana pilot 3 bulan OptiFlow × Tekstil Mandiri",
                status = TaskStatus.ACCEPTED, priority = TaskPriority.NORMAL, assigneeId = "fajar", dueAt = "2026-09-10",
                sourceMessageId = "sm7", aiProposed = true, createdById = "fajar", createdAt = "2026-08-26",
                events = listOf(
                    TaskEvent("26 Agu", "fajar", "Dikonfirmasi dari usulan Willow"),
                ),
            ),
            TaskItem(
                "st4", "Kirim deck OptiFlow ke Nusantara Ventures",
                status = TaskStatus.BLOCKED, priority = TaskPriority.NORMAL, assigneeId = "eka",
                sourceMessageId = "si3", aiProposed = false, createdById = "eka", createdAt = "2026-08-27",
                events = listOf(
                    TaskEvent("27 Agu", "eka", "Dibuat manual"),
                    TaskEvent("27 Agu", "eka", "Diblokir — menunggu izin founder OptiFlow"),
                ),
            ),
        ),
        reminders = listOf(
            ReminderItem("sr1", "Tenggat revisi MoU OptiFlow", ReminderTargetKind.PERSON, "hendra", "1 Sep 2026 · 09:00", ReminderStatus.PENDING, "st2", "eka"),
            ReminderItem("sr2", "Follow up izin founder OptiFlow untuk deck", ReminderTargetKind.SELF, null, "29 Agu 2026 · 09:00", ReminderStatus.PENDING, "st4", "eka"),
            ReminderItem("sr3", "Review rencana pilot bersama tim", ReminderTargetKind.GROUP, null, "8 Sep 2026 · 10:00", ReminderStatus.PENDING, null, "fajar"),
        ),
        decisions = listOf(
            DecisionItem("sd1", "OptiFlow AI dipilih untuk business matching dengan PT Tekstil Mandiri.", DecisionStatus.CONFIRMED, "sm6", "eka", "22 Agu 2026", rationale = "Skor kurasi tertinggi (84) dan sudah punya 3 klien manufaktur."),
            DecisionItem("sd2", "Revenue share fase pilot 2%, naik ke 5% setelah kontrak penuh.", DecisionStatus.CONFIRMED, "sm11", "eka", "27 Agu 2026"),
            DecisionItem("sd3", "Revenue share 5% berlaku sejak awal kerja sama.", DecisionStatus.SUPERSEDED, "sm10", supersededById = "sd2", rationale = "Digantikan setelah PT Tekstil Mandiri meminta fase pilot 3 bulan."),
            DecisionItem("sd4", "Pilot berjalan 3 bulan sebelum kontrak penuh.", DecisionStatus.PROPOSED, "sm7"),
        ),
        approvals = listOf(
            ApprovalRequest("sap1", "Anggaran pendampingan fase pilot", "Rp120 juta untuk pendampingan 3 bulan OptiFlow × PT Tekstil Mandiri.", "fajar", "eka", ApprovalStatus.PENDING, "Rp120.000.000", "sm12"),
            ApprovalRequest("sap2", "Pemilihan OptiFlow AI untuk matching", "Berdasarkan matriks penilaian Q4, skor 84 dari 100.", "gita", "eka", ApprovalStatus.APPROVED, sourceMessageId = "sm5", decidedAt = "22 Agu 2026"),
            ApprovalRequest("sap3", "Berbagi deck OptiFlow ke investor eksternal", "Permintaan dari Nusantara Ventures.", "fajar", "eka", ApprovalStatus.REVISION_REQUESTED, sourceMessageId = "si2", decidedAt = "27 Agu 2026", note = "Perlu izin tertulis dari founder OptiFlow lebih dahulu."),
        ),
        notifications = listOf(
            NotificationItem("sn1", NotificationKind.APPROVAL, "Menunggu persetujuan Anda", "Anggaran pendampingan fase pilot Rp120 juta", "28 Agu 2026 · 08:22", false, targetTab = "tasks"),
            NotificationItem("sn2", NotificationKind.MENTION, "Anda disebut oleh Eka Putri", "@fajar tolong atur meeting minggu depan.", "22 Agu 2026 · 14:00", true, targetChatId = "sf-main"),
            NotificationItem("sn3", NotificationKind.TASK, "Tugas berjalan", "Revisi MoU: revenue share fase pilot 2%", "27 Agu 2026 · 11:30", true, targetTab = "tasks"),
            NotificationItem("sn4", NotificationKind.ORG, "Tamu bergabung", "Rina Kusuma bergabung ke Ruang Investor", "25 Agu 2026 · 10:00", true),
        ),
        audit = listOf(
            AuditEntry("28 Agu", "fajar", "approval.requested", "Anggaran pendampingan Rp120 juta"),
            AuditEntry("27 Agu", "eka", "decision.confirmed", "Revenue share pilot 2%"),
            AuditEntry("27 Agu", "eka", "approval.revision_requested", "Berbagi deck ke investor eksternal"),
            AuditEntry("25 Agu", "fajar", "guest.invited", "Rina Kusuma ke Ruang Investor"),
        ),
        brief = listOf(
            BriefSection("decisions", "Keputusan", listOf(
                BriefItem("OptiFlow AI dipilih untuk matching dengan PT Tekstil Mandiri.", listOf(
                    Citation(messageId = "sm6", excerpt = "Kita pilih OptiFlow AI untuk business matching…"),
                    Citation(attachmentId = "s-score", excerpt = "Matriks Penilaian Startup Q4.xlsx — skor 84"),
                )),
                BriefItem("Revenue share fase pilot 2%, naik ke 5% setelah kontrak penuh.", listOf(
                    Citation(messageId = "sm11", excerpt = "Revenue share fase pilot kita turunkan ke 2%…"),
                )),
            )),
            BriefSection("tasks", "Tugas", listOf(
                BriefItem("Hendra merevisi MoU sebelum 3 September.", listOf(Citation(messageId = "sm11", excerpt = "Setuju. Revenue share fase pilot kita turunkan ke 2%…"))),
                BriefItem("Fajar menyusun rencana pilot 3 bulan.", listOf(Citation(messageId = "sm7", excerpt = "Pak Yusuf tertarik, tapi minta pilot 3 bulan dulu…"))),
            )),
            BriefSection("approvals", "Perlu persetujuan", listOf(
                BriefItem("Anggaran pendampingan Rp120 juta menunggu keputusan Eka.", listOf(Citation(messageId = "sm12", excerpt = "Perlu persetujuan anggaran pendampingan Rp120 juta…"))),
            ), phaseTag = 2),
            BriefSection("risks", "Risiko", listOf(
                BriefItem("Pilot 3 bulan menunda pendapatan penuh dan mengubah struktur MoU.", listOf(Citation(messageId = "sm9", excerpt = "Kalau pilot 3 bulan, MoU perlu direvisi…"))),
            )),
            BriefSection("questions", "Belum terjawab", listOf(
                BriefItem("Izin founder OptiFlow untuk berbagi deck ke investor belum diperoleh.", listOf(Citation(messageId = "si3", excerpt = "Kami kirim setelah konfirmasi dari founder OptiFlow."))),
            )),
            BriefSection("files", "Dokumen", listOf(
                BriefItem("Draft MoU Starfindo — OptiFlow.pdf siap dicari.", listOf(Citation(attachmentId = "s-mou", excerpt = "Revenue share 5%, pendampingan 6 bulan"))),
                BriefItem("Catatan suara hasil meeting masih diproses.", listOf(Citation(attachmentId = "s-voice", excerpt = "Transkripsi sedang berjalan"))),
            )),
            BriefSection("context", "Konteks", listOf(
                BriefItem("PT Tekstil Mandiri butuh prediksi permintaan dan optimasi inventori, anggaran Rp800 juta.", listOf(Citation(attachmentId = "s-need", excerpt = "Kebutuhan PT Tekstil Mandiri.pdf — hal. 2"))),
            )),
        ),
        unanswerable = listOf(
            "Berapa valuasi terakhir OptiFlow?",
            "Siapa investor lain yang sudah masuk?",
            "Berapa target jumlah matching tahun ini?",
        ),
        knowledgeAnswers = listOf(
            KnowledgeAnswer(
                "Kenapa OptiFlow yang dipilih?",
                "OptiFlow AI memperoleh skor kurasi tertinggi, 84 dari 100, dan sudah memiliki tiga klien manufaktur dengan ARR Rp2,4 miliar.",
                listOf(
                    Citation(messageId = "sm5", excerpt = "OptiFlow skor tertinggi 84. Mereka sudah punya 3 klien manufaktur, ARR Rp2,4 miliar."),
                    Citation(attachmentId = "s-score", excerpt = "Matriks Penilaian Startup Q4.xlsx"),
                ),
            ),
            KnowledgeAnswer(
                "Berapa revenue share untuk fase pilot?",
                "2% selama fase pilot, naik menjadi 5% setelah kontrak penuh.",
                listOf(Citation(messageId = "sm11", excerpt = "Revenue share fase pilot kita turunkan ke 2%, naik ke 5% setelah kontrak penuh.")),
            ),
            KnowledgeAnswer(
                "Apa kebutuhan PT Tekstil Mandiri?",
                "Sistem prediksi permintaan dan optimasi inventori. Anggaran Rp800 juta dengan target implementasi Q1 2027.",
                listOf(
                    Citation(attachmentId = "s-need", excerpt = "Kebutuhan PT Tekstil Mandiri.pdf — hal. 1–2"),
                    Citation(messageId = "sm1", excerpt = "Mereka kesulitan prediksi permintaan dan inventori menumpuk."),
                ),
            ),
        ),
        taskProposalQuote = "“Pak Yusuf tertarik, tapi minta pilot 3 bulan dulu sebelum kontrak penuh.”",
        taskProposalTitle = "Susun rencana pilot 3 bulan",
        taskProposalAssigneeId = "fajar",
        taskProposalDue = "2026-09-10",
    )

    val aski = Scenario(
        id = ScenarioId.ASKI,
        organization = "DPP ASKI",
        workspace = "Ekspor & Kemitraan Internasional",
        tagline = "Persiapan World of Coffee Panama · 23–25 Oktober 2026",
        badgeLabel = "Uji kegunaan",
        badgeTone = BadgeTone.AMBER,
        people = listOf(
            Person("alya", "Alya Rahmawati", "AR", DemoRole.ORG_OWNER, "Ketua Bidang Ekspor", "+6281100000001", "alya", online = true, onWillow = true),
            Person("budi", "Budi Santoso", "BS", DemoRole.ORG_ADMIN, "Dokumen & Sertifikasi", "+6281100000002", "budi", online = true, onWillow = true),
            Person("citra", "Citra Dewi", "CD", DemoRole.WORKSPACE_ADMIN, "Operasional Event", "+6281100000003", "citra", online = false, onWillow = true),
            Person("daniel", "Daniel Tan", "DT", DemoRole.MEMBER, "Buyer Relations, Singapura", "+6581100000004", "daniel", online = true, onWillow = true),
            Person("maria", "Maria Delgado", "MD", DemoRole.GUEST, "Buyer — Panama Coffee Co.", "+50761000001", "maria.d", online = false, onWillow = true),
            Person("rudi", "Rudi Hartono", "RH", DemoRole.MEMBER, "Koperasi Gayo", "+6281100000009", "", online = false, onWillow = false),
        ),
        conversations = listOf(
            Conversation("aski-main", "Persiapan WoC Panama 2026", ConversationScope.ORGANIZATION, PrivacyMode.AI_WORKSPACE, listOf("alya", "budi", "citra", "daniel"), lastReadSeq = 8, pinned = true),
            Conversation("aski-buyer", "Panama Coffee Co. — Ruang Buyer", ConversationScope.ORGANIZATION, PrivacyMode.AI_WORKSPACE, listOf("alya", "daniel", "maria"), lastReadSeq = 3, guestHistoryFromSeq = 2),
            Conversation("aski-internal", "Harga & Margin (Internal)", ConversationScope.ORGANIZATION, PrivacyMode.PRIVATE_ROOM, listOf("alya", "budi"), lastReadSeq = 2),
            Conversation("aski-personal", "Budi Santoso", ConversationScope.PERSONAL, PrivacyMode.PRIVATE_ROOM, listOf("alya", "budi"), lastReadSeq = 2),
        ),
        attachments = listOf(
            Attachment("a-quote", "Quotation Gayo Arabica Q4 2026.pdf", AttachmentKind.PDF, "284 KB", AttachmentProcessing.READY, pages = 3, summary = "Penawaran 12 ton Gayo Arabica, Rp145.000/kg FOB Belawan, berlaku 30 hari."),
            Attachment("a-coo", "Draft Certificate of Origin.pdf", AttachmentKind.PDF, "156 KB", AttachmentProcessing.READY, pages = 2, summary = "Draft COO Form D, menunggu tanda tangan Kadin."),
            Attachment("a-cost", "Rincian Biaya Booth Panama.xlsx", AttachmentKind.SHEET, "48 KB", AttachmentProcessing.READY, summary = "Total USD 14.200 termasuk booth 9m², sewa alat, dan pengiriman sampel."),
            Attachment("a-phyto", "Phytosanitary Requirement Panama.pdf", AttachmentKind.PDF, "512 KB", AttachmentProcessing.PROCESSING, pages = 11),
            Attachment("a-voice", "Catatan suara Citra — logistik sampel", AttachmentKind.VOICE, "1,2 MB", AttachmentProcessing.READY, durationSec = 47, summary = "Sampel harus tiba di Panama maksimal 10 Oktober; bea cukai minta 5 hari kerja."),
        ),
        messages = listOf(
            Message("m1", "aski-main", 1, "alya", "09:12", MessageKind.TEXT, "Tim, World of Coffee Panama dikonfirmasi 23–25 Oktober 2026 di Panama Convention Center. Kita mulai persiapan dari sekarang.", MessageState.READ),
            Message("m2", "aski-main", 2, "citra", "09:20", MessageKind.TEXT, "Sudah saya susun rincian biaya booth-nya. Booth 9m² di hall utama.", MessageState.READ),
            Message("m3", "aski-main", 3, "citra", "09:21", MessageKind.FILE, "Rincian Biaya Booth Panama.xlsx", MessageState.READ, attachmentId = "a-cost"),
            Message("m4", "aski-main", 4, "alya", "10:02", MessageKind.TEXT, "Total USD 14.200 masih di dalam anggaran. Saya setujui booth 9m² di hall utama.", MessageState.READ),
            Message("m5", "aski-main", 5, "budi", "10:40", MessageKind.TEXT, "@citra dokumen phytosanitary Panama beda dengan EU. Saya unggah persyaratannya, tolong dicek untuk pengiriman sampel.", MessageState.READ, mentions = listOf("citra")),
            Message("m6", "aski-main", 6, "budi", "10:41", MessageKind.FILE, "Phytosanitary Requirement Panama.pdf", MessageState.READ, attachmentId = "a-phyto"),
            Message("m7", "aski-main", 7, "citra", "08:15", MessageKind.VOICE, "Catatan suara — 0:47", MessageState.READ, attachmentId = "a-voice"),
            Message("m8", "aski-main", 8, "daniel", "11:30", MessageKind.TEXT, "Panama Coffee Co. minta quotation Gayo Arabica sebelum akhir bulan. Mereka juga tanya soal pertemuan lanjutan di Miami.", MessageState.READ),
            Message("m9", "aski-main", 9, "alya", "09:05", MessageKind.TEXT, "@budi tolong siapkan quotation Gayo Arabica untuk Panama Coffee Co. sebelum 5 September ya.", MessageState.READ, mentions = listOf("budi")),
            Message("m10", "aski-main", 10, "budi", "09:40", MessageKind.FILE, "Quotation Gayo Arabica Q4 2026.pdf", MessageState.READ, attachmentId = "a-quote"),
            Message("m11", "aski-main", 11, "budi", "09:41", MessageKind.TEXT, "Harga yang kita ajukan Rp145.000/kg FOB Belawan, berlaku 30 hari.", MessageState.READ),
            Message("m12", "aski-main", 12, "citra", "14:20", MessageKind.TEXT, "Sampel harus sudah di Panama paling lambat 10 Oktober. Bea cukai minta 5 hari kerja, jadi pengiriman terakhir 1 Oktober.", MessageState.READ),
            Message("m13", "aski-main", 13, "alya", "15:00", MessageKind.TEXT, "Agenda Miami dan Washington DC belum dikunci. Saya akan konfirmasi setelah bicara dengan atase perdagangan.", MessageState.DELIVERED),
            Message("m14", "aski-main", 14, "daniel", "08:10", MessageKind.TEXT, "Ada permintaan diskon 8% dari Panama Coffee Co. untuk kontrak 12 ton. Perlu persetujuan.", MessageState.DELIVERED),
            Message("b1", "aski-buyer", 1, "daniel", "16:00", MessageKind.TEXT, "Ruang ini kita pakai untuk koordinasi dengan Panama Coffee Co.", MessageState.READ),
            Message("b2", "aski-buyer", 2, "alya", "10:00", MessageKind.TEXT, "Selamat datang Maria. Quotation menyusul minggu ini.", MessageState.READ),
            Message("b3", "aski-buyer", 3, "maria", "21:30", MessageKind.TEXT, "Terima kasih. Kami tertarik kontrak 12 ton, dengan pengiriman pertama Desember.", MessageState.READ),
            Message("b4", "aski-buyer", 4, "maria", "07:45", MessageKind.TEXT, "Apakah memungkinkan diskon 8% untuk volume ini?", MessageState.DELIVERED),
            Message("i1", "aski-internal", 1, "alya", "08:30", MessageKind.TEXT, "Margin kita di Rp145.000 masih 18%. Diskon 8% membuatnya turun ke 11%.", MessageState.READ),
            Message("i2", "aski-internal", 2, "budi", "08:35", MessageKind.TEXT, "Masih bisa, tapi jangan di bawah itu. Ruangan ini Private Room jadi tidak diproses AI.", MessageState.READ),
            Message("p1", "aski-personal", 1, "budi", "07:00", MessageKind.TEXT, "Bu, saya izin telat hari ini, antar anak dulu.", MessageState.READ),
            Message("p2", "aski-personal", 2, "alya", "07:02", MessageKind.TEXT, "Silakan, tidak apa-apa.", MessageState.READ),
        ),
        tasks = listOf(
            TaskItem(
                "t1", "Siapkan quotation Gayo Arabica untuk Panama Coffee Co.",
                status = TaskStatus.DONE, priority = TaskPriority.HIGH, assigneeId = "budi", dueAt = "2026-09-05",
                sourceMessageId = "m9", aiProposed = true, createdById = "alya", createdAt = "2026-08-26",
                events = listOf(
                    TaskEvent("26 Agu", "alya", "Dikonfirmasi dari usulan Willow"),
                    TaskEvent("26 Agu", "budi", "Diterima"),
                    TaskEvent("26 Agu", "budi", "Selesai — quotation dikirim"),
                ),
            ),
            TaskItem(
                "t2", "Cek persyaratan phytosanitary Panama untuk pengiriman sampel",
                status = TaskStatus.IN_PROGRESS, priority = TaskPriority.HIGH, assigneeId = "citra", dueAt = "2026-09-15",
                sourceMessageId = "m5", aiProposed = true, createdById = "budi", createdAt = "2026-08-24",
                events = listOf(
                    TaskEvent("24 Agu", "budi", "Dikonfirmasi dari usulan Willow"),
                    TaskEvent("24 Agu", "citra", "Diterima"),
                ),
            ),
            TaskItem(
                "t3", "Kirim sampel ke Panama sebelum 1 Oktober",
                status = TaskStatus.ACCEPTED, priority = TaskPriority.HIGH, assigneeId = "citra", dueAt = "2026-10-01",
                sourceMessageId = "m12", aiProposed = true, createdById = "citra", createdAt = "2026-08-27",
                events = listOf(
                    TaskEvent("27 Agu", "citra", "Dikonfirmasi dari usulan Willow"),
                ),
            ),
            TaskItem(
                "t4", "Konfirmasi agenda Miami & Washington DC",
                status = TaskStatus.BLOCKED, priority = TaskPriority.NORMAL, assigneeId = "alya",
                sourceMessageId = "m13", aiProposed = false, createdById = "alya", createdAt = "2026-08-27",
                events = listOf(
                    TaskEvent("27 Agu", "alya", "Dibuat manual"),
                    TaskEvent("27 Agu", "alya", "Diblokir — menunggu atase perdagangan"),
                ),
            ),
            TaskItem(
                "t5", "Tanda tangan Kadin untuk Certificate of Origin",
                status = TaskStatus.ACCEPTED, priority = TaskPriority.NORMAL, assigneeId = "budi", dueAt = "2026-08-26",
                sourceMessageId = "m10", aiProposed = false, createdById = "budi", createdAt = "2026-08-20",
                events = listOf(
                    TaskEvent("20 Agu", "budi", "Dibuat manual"),
                ),
            ),
        ),
        reminders = listOf(
            ReminderItem("r1", "Pengiriman sampel terakhir ke Panama", ReminderTargetKind.GROUP, null, "28 Sep 2026 · 09:00", ReminderStatus.PENDING, "t3", "citra"),
            ReminderItem("r2", "Tindak lanjut diskon Panama Coffee Co.", ReminderTargetKind.PERSON, "daniel", "30 Agu 2026 · 09:00", ReminderStatus.PENDING, null, "alya"),
            ReminderItem("r3", "Cek status COO di Kadin", ReminderTargetKind.SELF, null, "27 Agu 2026 · 14:00", ReminderStatus.SENT, "t5", "budi"),
        ),
        decisions = listOf(
            DecisionItem("d1", "Menggunakan booth 9m² di hall utama World of Coffee Panama, anggaran USD 14.200.", DecisionStatus.CONFIRMED, "m4", "alya", "24 Agu 2026", rationale = "Masih dalam anggaran dan posisi hall utama strategis."),
            DecisionItem("d2", "Harga penawaran Gayo Arabica Rp145.000/kg FOB Belawan, berlaku 30 hari.", DecisionStatus.CONFIRMED, "m11", "alya", "26 Agu 2026"),
            DecisionItem("d3", "Batas akhir pengiriman sampel ke Panama adalah 1 Oktober 2026.", DecisionStatus.PROPOSED, "m12"),
            DecisionItem("d4", "Harga penawaran Gayo Arabica Rp150.000/kg.", DecisionStatus.SUPERSEDED, "m11", supersededById = "d2", rationale = "Digantikan setelah perhitungan ulang biaya logistik."),
        ),
        approvals = listOf(
            ApprovalRequest("ap1", "Diskon 8% untuk kontrak 12 ton Panama Coffee Co.", "Margin turun dari 18% ke 11%. Permintaan datang langsung dari buyer.", "daniel", "alya", ApprovalStatus.PENDING, "Rp133.400/kg efektif", "m14"),
            ApprovalRequest("ap2", "Anggaran booth World of Coffee Panama", "USD 14.200 termasuk booth 9m², sewa alat, dan pengiriman sampel.", "citra", "alya", ApprovalStatus.APPROVED, "USD 14.200", "m3", "24 Agu 2026"),
        ),
        notifications = listOf(
            NotificationItem("n1", NotificationKind.APPROVAL, "Menunggu persetujuan Anda", "Diskon 8% untuk kontrak 12 ton Panama Coffee Co.", "28 Agu 2026 · 08:12", false, targetTab = "tasks"),
            NotificationItem("n2", NotificationKind.MENTION, "Anda disebut oleh Budi Santoso", "@citra dokumen phytosanitary Panama beda dengan EU…", "24 Agu 2026 · 10:40", true, targetChatId = "aski-main"),
            NotificationItem("n3", NotificationKind.REMINDER, "Pengingat", "Cek status COO di Kadin", "27 Agu 2026 · 14:00", true),
            NotificationItem("n4", NotificationKind.TASK, "Tugas jatuh tempo", "Tanda tangan Kadin untuk Certificate of Origin — terlambat 2 hari", "28 Agu 2026 · 06:00", false, targetTab = "tasks"),
        ),
        audit = listOf(
            AuditEntry("28 Agu", "daniel", "approval.requested", "Diskon 8% Panama Coffee Co."),
            AuditEntry("26 Agu", "alya", "decision.confirmed", "Harga Gayo Arabica Rp145.000/kg"),
            AuditEntry("25 Agu", "alya", "guest.invited", "Maria Delgado ke Ruang Buyer, tanpa riwayat sebelum bergabung"),
            AuditEntry("24 Agu", "alya", "workspace.ai.enabled", "AI Workspace diaktifkan untuk Persiapan WoC Panama"),
        ),
        brief = listOf(
            BriefSection("decisions", "Keputusan", listOf(
                BriefItem("Booth 9m² di hall utama, anggaran USD 14.200 disetujui.", listOf(Citation(messageId = "m4", excerpt = "Total USD 14.200 masih di dalam anggaran. Saya setujui booth 9m²…"))),
                BriefItem("Harga penawaran Gayo Arabica Rp145.000/kg FOB Belawan, berlaku 30 hari.", listOf(
                    Citation(messageId = "m11", excerpt = "Harga yang kita ajukan Rp145.000/kg FOB Belawan…"),
                    Citation(attachmentId = "a-quote", excerpt = "Quotation Gayo Arabica Q4 2026.pdf, hal. 1"),
                )),
            )),
            BriefSection("tasks", "Tugas", listOf(
                BriefItem("Citra mengirim sampel ke Panama sebelum 1 Oktober.", listOf(Citation(messageId = "m12", excerpt = "Sampel harus sudah di Panama paling lambat 10 Oktober…"))),
                BriefItem("Citra memeriksa persyaratan phytosanitary Panama.", listOf(Citation(messageId = "m5", excerpt = "@citra dokumen phytosanitary Panama beda dengan EU…"))),
            )),
            BriefSection("approvals", "Perlu persetujuan", listOf(
                BriefItem("Diskon 8% untuk kontrak 12 ton menunggu keputusan Alya.", listOf(Citation(messageId = "m14", excerpt = "Ada permintaan diskon 8% dari Panama Coffee Co…"))),
            ), phaseTag = 2),
            BriefSection("risks", "Risiko", listOf(
                BriefItem("Diskon 8% menurunkan margin dari 18% ke 11%.", listOf(Citation(messageId = "m14", excerpt = "Ada permintaan diskon 8% dari Panama Coffee Co…"))),
                BriefItem("Dokumen phytosanitary belum selesai diproses, sementara batas kirim sampel 1 Oktober.", listOf(Citation(messageId = "m12", excerpt = "jadi pengiriman terakhir 1 Oktober"))),
            )),
            BriefSection("questions", "Belum terjawab", listOf(
                BriefItem("Tanggal pertemuan Miami dan Washington DC belum dikunci.", listOf(Citation(messageId = "m13", excerpt = "Agenda Miami dan Washington DC belum dikunci…"))),
            )),
            BriefSection("files", "Dokumen", listOf(
                BriefItem("Quotation Gayo Arabica Q4 2026.pdf — siap dicari.", listOf(Citation(attachmentId = "a-quote", excerpt = "Rp145.000/kg FOB Belawan, berlaku 30 hari"))),
                BriefItem("Phytosanitary Requirement Panama.pdf — masih diproses.", listOf(Citation(attachmentId = "a-phyto", excerpt = "11 halaman, sedang diproses"))),
            )),
            BriefSection("context", "Konteks", listOf(
                BriefItem("World of Coffee Panama berlangsung 23–25 Oktober 2026 di Panama Convention Center.", listOf(Citation(messageId = "m1", excerpt = "dikonfirmasi 23–25 Oktober 2026 di Panama Convention Center"))),
            )),
        ),
        unanswerable = listOf(
            "Berapa biaya visa untuk tim yang berangkat?",
            "Siapa kompetitor kita di hall utama?",
            "Berapa target penjualan tahun depan?",
        ),
        knowledgeAnswers = listOf(
            KnowledgeAnswer(
                "Berapa harga yang kita tawarkan ke Panama Coffee Co.?",
                "Rp145.000 per kilogram, FOB Belawan, berlaku 30 hari sejak penawaran.",
                listOf(
                    Citation(messageId = "m11", excerpt = "Harga yang kita ajukan Rp145.000/kg FOB Belawan, berlaku 30 hari."),
                    Citation(attachmentId = "a-quote", excerpt = "Quotation Gayo Arabica Q4 2026.pdf — hal. 1"),
                ),
            ),
            KnowledgeAnswer(
                "Kapan batas akhir pengiriman sampel?",
                "1 Oktober 2026. Sampel harus tiba di Panama paling lambat 10 Oktober, dan bea cukai memerlukan 5 hari kerja.",
                listOf(
                    Citation(messageId = "m12", excerpt = "Sampel harus sudah di Panama paling lambat 10 Oktober… pengiriman terakhir 1 Oktober."),
                    Citation(attachmentId = "a-voice", excerpt = "Catatan suara Citra — 0:47"),
                ),
            ),
            KnowledgeAnswer(
                "Berapa anggaran booth?",
                "USD 14.200, mencakup booth 9m², sewa alat, dan pengiriman sampel. Sudah disetujui.",
                listOf(
                    Citation(attachmentId = "a-cost", excerpt = "Rincian Biaya Booth Panama.xlsx"),
                    Citation(messageId = "m4", excerpt = "Total USD 14.200 masih di dalam anggaran."),
                ),
            ),
        ),
        taskProposalQuote = "“Sampel harus sudah di Panama paling lambat 10 Oktober… pengiriman terakhir 1 Oktober.”",
        taskProposalTitle = "Kirim sampel ke Panama sebelum 1 Oktober",
        taskProposalAssigneeId = "citra",
        taskProposalDue = "2026-10-01",
    )

    val allScenarios: List<Scenario> = listOf(starfindo, aski)

    fun get(id: ScenarioId): Scenario = when (id) {
        ScenarioId.STARFINDO -> starfindo
        ScenarioId.ASKI -> aski
    }

    val miniApps: List<MiniAppItem> = listOf(
        MiniAppItem(
            id = "id.willow.miniapp.coffee",
            name = "Kedai Kopi Starfindo",
            developer = "PT Starfindo Digital",
            category = "Belanja",
            description = "Pemesanan kopi nusantara dan pembayaran QRIS instan.",
            version = "1.0.0",
            isCoffeeDemo = true,
        ),
        MiniAppItem(
            id = "app-absensi",
            name = "Absensi & Cuti Tim",
            developer = "Willow Systems",
            category = "Kerja",
            description = "Pencatatan kehadiran kantor dan pengajuan cuti instan.",
            version = "1.2.0",
        ),
        MiniAppItem(
            id = "app-katering",
            name = "Katering Kantor & Makan Siang",
            developer = "Kantin Berkah",
            category = "Belanja",
            description = "Pesan menu makan siang dan bayar patungan bersama tim.",
            version = "2.0.1",
        ),
        MiniAppItem(
            id = "app-tiket",
            name = "Reservasi Ruang Rapat",
            developer = "Facility Operations",
            category = "Kerja",
            description = "Booking proyektor dan ruang meeting kantor secara realtime.",
            version = "1.0.4",
        ),
        MiniAppItem(
            id = "app-kalkulator",
            name = "Kalkulator Pajak PPh 21",
            developer = "Tax Helper ID",
            category = "Alat",
            description = "Hitung estimasi pajak penghasilan dan potongan BPJS cepat.",
            version = "1.1.0",
        ),
    )

    val coffeeMenu: List<CoffeeMenuItem> = listOf(
        CoffeeMenuItem("espresso-gayo", "Espresso Single Origin Gayo", 24_000),
        CoffeeMenuItem("cold-brew-toraja", "Cold Brew Arabika Toraja", 28_000),
    )
}

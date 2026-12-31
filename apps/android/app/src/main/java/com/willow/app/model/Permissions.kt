package com.willow.app.model

enum class DemoAction(val key: String, val label: String) {
    ORG_READ("org.read", "Melihat informasi dasar organisasi"),
    ORG_MEMBERS_MANAGE("org.members.manage", "Kelola anggota organisasi"),
    ORG_DIRECTORY_READ("org.directory.read", "Lihat direktori"),
    ORG_AUDIT_READ("org.audit.read", "Baca audit log"),
    ORG_RETENTION_MANAGE("org.retention.manage", "Mengubah kebijakan retensi data"),
    WORKSPACE_POLICY_MANAGE("workspace.policy.manage", "Ubah kebijakan workspace"),
    WORKSPACE_MEMBERS_MANAGE("workspace.members.manage", "Menambah dan menghapus anggota workspace"),
    CONVERSATION_READ("conversation.read", "Baca percakapan"),
    CONVERSATION_POST("conversation.post", "Mengirim pesan baru"),
    AI_INVOKE("ai.invoke", "Jalankan AI"),
    AI_CONSENT_GRANT("ai.consent.grant", "Memberi atau mencabut izin pemrosesan AI"),
    AI_KILL_SWITCH_TOGGLE("ai.killSwitch.toggle", "Emergency AI kill switch"),
    TASK_CREATE("task.create", "Membuat tugas baru"),
    TASK_ASSIGN("task.assign", "Menugaskan anggota ke tugas"),
    DECISION_CONFIRM("decision.confirm", "Konfirmasi keputusan"),
    APPROVAL_DECIDE("approval.decide", "Putuskan persetujuan"),
}

data class PermissionExplanation(
    val action: DemoAction,
    val summary: String,
    val why: String,
    val example: String,
)

object Permissions {
    private val grants: Map<DemoRole, Set<DemoAction>> = mapOf(
        DemoRole.ORG_OWNER to DemoAction.entries.toSet(),
        DemoRole.ORG_ADMIN to (DemoAction.entries.toSet() - DemoAction.ORG_RETENTION_MANAGE),
        DemoRole.WORKSPACE_ADMIN to setOf(
            DemoAction.ORG_READ,
            DemoAction.ORG_DIRECTORY_READ,
            DemoAction.WORKSPACE_POLICY_MANAGE,
            DemoAction.WORKSPACE_MEMBERS_MANAGE,
            DemoAction.CONVERSATION_READ,
            DemoAction.CONVERSATION_POST,
            DemoAction.AI_INVOKE,
            DemoAction.AI_CONSENT_GRANT,
            DemoAction.AI_KILL_SWITCH_TOGGLE,
            DemoAction.TASK_CREATE,
            DemoAction.TASK_ASSIGN,
            DemoAction.DECISION_CONFIRM,
            DemoAction.APPROVAL_DECIDE,
        ),
        DemoRole.MEMBER to setOf(
            DemoAction.ORG_READ,
            DemoAction.ORG_DIRECTORY_READ,
            DemoAction.CONVERSATION_READ,
            DemoAction.CONVERSATION_POST,
            DemoAction.AI_INVOKE,
            DemoAction.AI_CONSENT_GRANT,
            DemoAction.TASK_CREATE,
        ),
        DemoRole.GUEST to setOf(
            DemoAction.CONVERSATION_READ,
            DemoAction.CONVERSATION_POST,
        ),
    )

    fun can(role: DemoRole, action: DemoAction): Boolean =
        grants[role]?.contains(action) == true

    val matrixRows: List<DemoAction> = listOf(
        DemoAction.ORG_MEMBERS_MANAGE,
        DemoAction.ORG_DIRECTORY_READ,
        DemoAction.ORG_AUDIT_READ,
        DemoAction.WORKSPACE_POLICY_MANAGE,
        DemoAction.CONVERSATION_READ,
        DemoAction.AI_INVOKE,
        DemoAction.AI_KILL_SWITCH_TOGGLE,
        DemoAction.DECISION_CONFIRM,
        DemoAction.APPROVAL_DECIDE,
    )

    val explanations: List<PermissionExplanation> = listOf(
        PermissionExplanation(
            DemoAction.ORG_READ,
            "Melihat informasi dasar organisasi",
            "Setiap anggota perlu tahu nama, deskripsi, dan pengaturan dasar organisasi tempat mereka bekerja.",
            "Melihat nama organisasi, jumlah anggota, dan workspace yang tersedia.",
        ),
        PermissionExplanation(
            DemoAction.ORG_MEMBERS_MANAGE,
            "Mengundang, menghapus, dan mengubah peran anggota",
            "Hanya pemilik dan admin yang dapat mengubah keanggotaan, untuk menjaga keamanan organisasi.",
            "Mengundang rekan baru, menaikkan peran anggota menjadi admin, atau menghapus anggota keluar.",
        ),
        PermissionExplanation(
            DemoAction.ORG_DIRECTORY_READ,
            "Melihat direktori anggota organisasi",
            "Direktori menunjukkan siapa saja yang bergabung. Tamu tidak melihatnya untuk melindungi privasi anggota.",
            "Mencari nomor telepon atau jabatan rekan kerja di direktori organisasi.",
        ),
        PermissionExplanation(
            DemoAction.ORG_AUDIT_READ,
            "Membaca log audit organisasi",
            "Audit log mencatat perubahan keanggotaan dan pengaturan untuk kepatuhan dan investigasi.",
            "Melihat siapa yang mengubah kebijakan retensi atau menghapus anggota.",
        ),
        PermissionExplanation(
            DemoAction.ORG_RETENTION_MANAGE,
            "Mengubah kebijakan retensi data",
            "Mengontrol berapa lama pesan dan file disimpan, untuk kepatuhan regulasi dan pengelolaan data.",
            "Mengubah masa simpan pesan dari 1 tahun menjadi 90 hari.",
        ),
        PermissionExplanation(
            DemoAction.WORKSPACE_POLICY_MANAGE,
            "Mengubah kebijakan AI dan pengaturan workspace",
            "Workspace admin dapat mengatur apakah AI aktif, siapa yang bisa mengundang tamu, dan batasan lainnya.",
            "Mengaktifkan atau menonaktifkan AI untuk workspace tertentu.",
        ),
        PermissionExplanation(
            DemoAction.WORKSPACE_MEMBERS_MANAGE,
            "Menambah dan menghapus anggota workspace",
            "Mengontrol siapa yang dapat mengakses workspace dan ruangan di dalamnya.",
            "Menambahkan anggota baru ke workspace atau mengeluarkan anggota yang tidak aktif.",
        ),
        PermissionExplanation(
            DemoAction.CONVERSATION_READ,
            "Membaca pesan di percakapan",
            "Izin dasar untuk melihat dan mencari pesan di ruangan yang dapat diakses.",
            "Membaca riwayat obrolan, mencari pesan lama, dan melihat lampiran.",
        ),
        PermissionExplanation(
            DemoAction.CONVERSATION_POST,
            "Mengirim pesan baru",
            "Izin untuk berpartisipasi aktif dalam percakapan, bukan hanya membaca.",
            "Mengetik dan mengirim pesan, membalas, serta melampirkan file.",
        ),
        PermissionExplanation(
            DemoAction.AI_INVOKE,
            "Menjalankan AI untuk ringkasan, pencarian, dan tanya jawab",
            "Akses ke fitur AI Willow. Tamu tidak bisa karena mereka belum menyetujui kebijakan AI organisasi.",
            "Meminta Willow meringkas percakapan, menanyakan dokumen, atau mendeteksi tugas.",
        ),
        PermissionExplanation(
            DemoAction.AI_CONSENT_GRANT,
            "Memberi atau mencabut izin pemrosesan AI untuk dirimu",
            "Setiap orang berhak memutuskan apakah percakapan mereka boleh diproses AI atau tidak.",
            "Menyetujui pemrosesan AI di workspace, atau mencabutnya kapan saja.",
        ),
        PermissionExplanation(
            DemoAction.AI_KILL_SWITCH_TOGGLE,
            "Mematikan AI darurat untuk organisasi atau workspace",
            "Saklar darurat untuk menghentikan semua pemrosesan AI jika diperlukan — misalnya saat terjadi insiden data.",
            "Mematikan AI global karena ada kebocoran data yang sedang diinvestigasi.",
        ),
        PermissionExplanation(
            DemoAction.TASK_CREATE,
            "Membuat tugas baru",
            "Anggota dapat membuat tugas dari percakapan. Semua tugas terlihat oleh anggota tersebut.",
            "Membuat tugas \"Siapkan draft MoU\" dari hasil diskusi di ruangan.",
        ),
        PermissionExplanation(
            DemoAction.TASK_ASSIGN,
            "Menugaskan anggota ke tugas",
            "Admin dan pemilik dapat menugaskan anggota ke tugas, sementara anggota hanya bisa ditugaskan.",
            "Menugaskan Budi untuk mereview dokumen yang sudah selesai.",
        ),
        PermissionExplanation(
            DemoAction.DECISION_CONFIRM,
            "Mengonfirmasi keputusan yang terdeteksi AI",
            "AI mendeteksi keputusan dari percakapan. Konfirmasi dibutuhkan agar keputusan tercatat resmi.",
            "Mengonfirmasi \"Kita sepakat harga jual Rp 50.000\" sebagai keputusan resmi.",
        ),
        PermissionExplanation(
            DemoAction.APPROVAL_DECIDE,
            "Menyetujui atau menolak permintaan persetujuan",
            "Alur approval membutuhkan wewenang untuk memutuskan. Tidak semua anggota bisa menyetujui pengeluaran.",
            "Menyetujui permohonan pembelian software senilai Rp 2 juta.",
        ),
    )

    fun roleToPersonId(scenarioId: ScenarioId, role: DemoRole): String = when (scenarioId) {
        ScenarioId.ASKI -> when (role) {
            DemoRole.ORG_OWNER -> "alya"
            DemoRole.ORG_ADMIN -> "budi"
            DemoRole.WORKSPACE_ADMIN -> "citra"
            DemoRole.MEMBER -> "daniel"
            DemoRole.GUEST -> "maria"
        }
        ScenarioId.STARFINDO -> when (role) {
            DemoRole.ORG_OWNER -> "eka"
            DemoRole.ORG_ADMIN -> "fajar"
            DemoRole.WORKSPACE_ADMIN -> "gita"
            DemoRole.MEMBER -> "hendra"
            DemoRole.GUEST -> "investor"
        }
    }
}

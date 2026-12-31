package com.willow.app.model

enum class ScenarioId(val key: String) {
    ASKI("aski"),
    STARFINDO("starfindo");

    companion object {
        fun fromKey(key: String?): ScenarioId = entries.firstOrNull { it.key == key } ?: STARFINDO
    }
}

enum class DemoRole(val key: String, val label: String) {
    ORG_OWNER("ORG_OWNER", "Pemilik Organisasi"),
    ORG_ADMIN("ORG_ADMIN", "Admin Organisasi"),
    WORKSPACE_ADMIN("WORKSPACE_ADMIN", "Admin Workspace"),
    MEMBER("MEMBER", "Anggota"),
    GUEST("GUEST", "Tamu");

    val shortLabel: String get() = label.substringBefore(" ")

    companion object {
        fun fromKey(key: String?): DemoRole = entries.firstOrNull { it.key == key } ?: ORG_OWNER
    }
}

enum class PrivacyMode { PRIVATE_ROOM, AI_WORKSPACE }
enum class ConversationScope { PERSONAL, ORGANIZATION }
enum class MessageState { PENDING, SENT, DELIVERED, READ, FAILED }
enum class MessageKind { TEXT, FILE, VOICE, SYSTEM }
enum class AttachmentKind(val label: String) {
    PDF("PDF"),
    SHEET("Spreadsheet"),
    IMAGE("Gambar"),
    VOICE("Catatan suara"),
    DOC("Dokumen"),
}
enum class AttachmentProcessing(val label: String) {
    QUEUED("menunggu"),
    PROCESSING("sedang diproses"),
    READY("siap dicari"),
    FAILED("gagal diproses"),
}
enum class TaskStatus(val label: String) {
    PROPOSED("Diusulkan"),
    ACCEPTED("Diterima"),
    IN_PROGRESS("Berjalan"),
    BLOCKED("Terhambat"),
    DONE("Selesai"),
    CANCELLED("Dibatalkan");

    companion object {
        fun fromName(name: String?): TaskStatus = entries.firstOrNull { it.name == name } ?: ACCEPTED
    }
}
enum class TaskPriority { LOW, NORMAL, HIGH }
enum class ReminderTargetKind { SELF, PERSON, GROUP }
enum class ReminderStatus(val label: String) {
    PENDING("menunggu"),
    SENT("terkirim"),
    SNOOZED("ditunda"),
    CANCELLED("dibatalkan"),
}
enum class DecisionStatus(val label: String) {
    PROPOSED("diusulkan"),
    CONFIRMED("dikonfirmasi"),
    SUPERSEDED("digantikan"),
    REVOKED("dicabut"),
}
enum class ApprovalStatus(val label: String) {
    PENDING("menunggu"),
    APPROVED("disetujui"),
    REJECTED("ditolak"),
    REVISION_REQUESTED("minta revisi");

    companion object {
        fun fromName(name: String?): ApprovalStatus = entries.firstOrNull { it.name == name } ?: PENDING
    }
}
enum class NotificationKind(val label: String) {
    MENTION("Sebutan"),
    TASK("Tugas"),
    REMINDER("Pengingat"),
    APPROVAL("Persetujuan"),
    SECURITY("Keamanan"),
    ORG("Organisasi"),
}
enum class ConsentKind(val label: String) {
    AI_PROCESSING("Pemrosesan AI"),
    CONTACT_SYNC("Sinkronisasi kontak"),
    DATA_RETENTION("Retensi data"),
    DATA_EXPORT("Ekspor data"),
    ACCOUNT_DELETION("Penghapusan akun");

    companion object {
        fun fromName(name: String?): ConsentKind = entries.firstOrNull { it.name == name } ?: AI_PROCESSING
    }
}
enum class ConsentAction(val label: String) {
    GRANTED("Memberi izin"),
    REVOKED("Mencabut izin"),
    REQUESTED("Meminta");

    companion object {
        fun fromName(name: String?): ConsentAction = entries.firstOrNull { it.name == name } ?: GRANTED
    }
}
enum class Discoverability(val key: String, val label: String) {
    EVERYONE("EVERYONE", "Semua orang"),
    CONTACTS("CONTACTS", "Hanya kontak saya"),
    NOBODY("NOBODY", "Tidak ada");

    companion object {
        fun fromKey(key: String?): Discoverability = entries.firstOrNull { it.key == key } ?: CONTACTS
    }
}

enum class BadgeTone { NEUTRAL, IRIS, LEAF, AMBER, CORAL, SIGNAL }

data class Person(
    val id: String,
    val name: String,
    val initials: String,
    val role: DemoRole,
    val title: String,
    val phone: String,
    val username: String,
    val online: Boolean,
    val onWillow: Boolean,
)

data class Attachment(
    val id: String,
    val name: String,
    val kind: AttachmentKind,
    val size: String,
    val processing: AttachmentProcessing,
    val pages: Int? = null,
    val durationSec: Int? = null,
    val summary: String? = null,
)

data class Message(
    val id: String,
    val conversationId: String,
    val seq: Int,
    val authorId: String,
    val at: String,
    val kind: MessageKind,
    val body: String,
    val state: MessageState,
    val replyToId: String? = null,
    val mentions: List<String> = emptyList(),
    val attachmentId: String? = null,
    val excludedFromAi: Boolean = false,
)

data class Conversation(
    val id: String,
    val title: String,
    val scope: ConversationScope,
    val privacyMode: PrivacyMode,
    val memberIds: List<String>,
    val lastReadSeq: Int,
    val muted: Boolean = false,
    val pinned: Boolean = false,
    val guestHistoryFromSeq: Int? = null,
)

data class TaskEvent(
    val at: String,
    val actorId: String,
    val text: String,
)

data class TaskItem(
    val id: String,
    val title: String,
    val notes: String? = null,
    val status: TaskStatus,
    val priority: TaskPriority,
    val assigneeId: String? = null,
    val dueAt: String? = null,
    val sourceMessageId: String? = null,
    val aiProposed: Boolean,
    val createdById: String,
    val createdAt: String,
    val events: List<TaskEvent>,
)

data class ReminderItem(
    val id: String,
    val body: String,
    val targetKind: ReminderTargetKind,
    val targetId: String? = null,
    val remindAt: String,
    val status: ReminderStatus,
    val taskId: String? = null,
    val createdById: String,
)

data class DecisionItem(
    val id: String,
    val statement: String,
    val status: DecisionStatus,
    val proposedFromMessageId: String,
    val confirmedById: String? = null,
    val confirmedAt: String? = null,
    val supersededById: String? = null,
    val rationale: String? = null,
)

data class ApprovalRequest(
    val id: String,
    val title: String,
    val detail: String,
    val requestedById: String,
    val approverId: String,
    val status: ApprovalStatus,
    val amount: String? = null,
    val sourceMessageId: String? = null,
    val decidedAt: String? = null,
    val note: String? = null,
)

data class Citation(
    val messageId: String? = null,
    val attachmentId: String? = null,
    val excerpt: String,
)

data class BriefItem(
    val text: String,
    val citations: List<Citation>,
)

data class BriefSection(
    val key: String,
    val label: String,
    val items: List<BriefItem>,
    val phaseTag: Int? = null,
)

data class NotificationItem(
    val id: String,
    val kind: NotificationKind,
    val title: String,
    val body: String,
    val at: String,
    val read: Boolean,
    val targetChatId: String? = null,
    val targetTab: String? = null,
)

data class AuditEntry(
    val at: String,
    val actorId: String,
    val action: String,
    val detail: String,
)

data class ConsentRecord(
    val id: String,
    val kind: ConsentKind,
    val action: ConsentAction,
    val at: String,
    val contextLabel: String? = null,
    val policyVersion: String? = null,
    val note: String? = null,
)

data class FeatureKillSwitches(
    val summary: Boolean = false,
    val extraction: Boolean = false,
    val retrieval: Boolean = false,
    val transcription: Boolean = false,
)

data class ProviderKillSwitches(
    val primary: Boolean = false,
    val fallback: Boolean = false,
)

data class KillSwitches(
    val globalAi: Boolean = false,
    val organizationAi: Boolean = false,
    val workspaceAi: Boolean = false,
    val features: FeatureKillSwitches = FeatureKillSwitches(),
    val providers: ProviderKillSwitches = ProviderKillSwitches(),
)

data class KnowledgeAnswer(
    val question: String,
    val answer: String,
    val citations: List<Citation>,
)

data class Scenario(
    val id: ScenarioId,
    val organization: String,
    val workspace: String,
    val tagline: String,
    val badgeLabel: String,
    val badgeTone: BadgeTone,
    val people: List<Person>,
    val conversations: List<Conversation>,
    val messages: List<Message>,
    val attachments: List<Attachment>,
    val tasks: List<TaskItem>,
    val reminders: List<ReminderItem>,
    val decisions: List<DecisionItem>,
    val approvals: List<ApprovalRequest>,
    val notifications: List<NotificationItem>,
    val audit: List<AuditEntry>,
    val brief: List<BriefSection>,
    val unanswerable: List<String>,
    val knowledgeAnswers: List<KnowledgeAnswer>,
    val taskProposalQuote: String,
    val taskProposalTitle: String,
    val taskProposalAssigneeId: String,
    val taskProposalDue: String,
)

data class MiniAppItem(
    val id: String,
    val name: String,
    val developer: String,
    val category: String,
    val description: String,
    val version: String,
    val isCoffeeDemo: Boolean = false,
)

data class CoffeeMenuItem(
    val id: String,
    val name: String,
    val priceIdr: Int,
)

data class TaskOverride(
    val status: TaskStatus? = null,
    val assigneeId: String? = null,
)

data class ApprovalOverride(
    val status: ApprovalStatus,
    val note: String? = null,
)

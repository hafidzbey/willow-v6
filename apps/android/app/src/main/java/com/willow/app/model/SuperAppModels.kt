package com.willow.app.model

enum class AppThemeMode(val label: String) {
    SYSTEM("Ikuti Sistem"),
    LIGHT("Terang"),
    DARK("Gelap"),
}

enum class ChatWallpaper(val label: String) {
    DEFAULT("Default"),
    IRIS_MIST("Hijau Lembut"),
    MINT_LEAF("Daun Segar"),
    SKY_CLOUD("Awan Biru"),
    WARM_SAND("Pasir Hangat"),
    MIDNIGHT("Malam Tenang"),
}

enum class FontScaleOption(val label: String, val scale: Float) {
    SMALL("Kecil", 0.90f),
    NORMAL("Normal", 1.00f),
    LARGE("Besar", 1.12f),
}

enum class AppLanguage(val label: String, val code: String) {
    ID("Bahasa Indonesia", "id"),
    EN("English", "en"),
}

enum class PrivacyAudience(val label: String) {
    EVERYONE("Semua orang"),
    CONTACTS("Kontak saya"),
    NOBODY("Tidak ada"),
}

enum class DisappearingTimer(val label: String, val hours: Int) {
    OFF("Mati", 0),
    DAY_1("24 jam", 24),
    DAY_7("7 hari", 168),
    DAY_90("90 hari", 2160),
}

enum class BackupFrequency(val label: String) {
    OFF("Manual"),
    DAILY("Harian"),
    WEEKLY("Mingguan"),
    MONTHLY("Bulanan"),
}

enum class ChatFilter(val label: String) {
    ALL("Semua"),
    UNREAD("Belum Dibaca"),
    FAVORITES("Favorit"),
    GROUPS("Grup"),
    ARCHIVED("Diarsipkan"),
    LOCKED("Terkunci"),
}

enum class StatusKind(val label: String) {
    TEXT("Teks"),
    PHOTO("Foto"),
    VIDEO("Video"),
    VOICE("Suara"),
    MUSIC("Musik"),
}

enum class CallDirection(val label: String) {
    INCOMING("Masuk"),
    OUTGOING("Keluar"),
    MISSED("Tak Terjawab"),
}

enum class CallKind(val label: String) {
    VOICE("Suara"),
    VIDEO("Video"),
    GROUP_VOICE("Suara Grup"),
    GROUP_VIDEO("Video Grup"),
}

enum class RsvpStatus(val label: String) {
    NONE("Belum RSVP"),
    GOING("Hadir"),
    MAYBE("Mungkin"),
    DECLINED("Berhalangan"),
}

data class AccountProfile(
    val id: String,
    val displayName: String,
    val username: String,
    val phone: String,
    val bio: String,
    val photoUri: String? = null,
    val twoStepEnabled: Boolean = false,
    val twoStepPin: String = "",
    val passkeyEnabled: Boolean = false,
    val isVerified: Boolean = true,
)

data class PollOption(
    val id: String,
    val label: String,
    val voters: List<String> = emptyList(),
)

data class PollItem(
    val id: String,
    val conversationId: String,
    val question: String,
    val allowMultiple: Boolean = false,
    val anonymous: Boolean = false,
    val options: List<PollOption>,
    val createdBy: String,
    val createdAt: String,
)

data class EventItem(
    val id: String,
    val conversationId: String,
    val title: String,
    val date: String,
    val time: String,
    val location: String,
    val rsvpByUser: Map<String, RsvpStatus> = emptyMap(),
    val reminderEnabled: Boolean = true,
    val cancelled: Boolean = false,
    val createdBy: String,
)

data class ExtraRichMessageData(
    val editedBody: String? = null,
    val deleted: Boolean = false,
    val forwardedFrom: String? = null,
    val reactions: Map<String, Int> = emptyMap(),
    val myReactions: Set<String> = emptySet(),
    val viewOnce: Boolean = false,
    val viewOnceOpened: Boolean = false,
    val stickerEmoji: String? = null,
    val locationLabel: String? = null,
    val liveLocationMinutes: Int? = null,
    val contactCardName: String? = null,
    val contactCardPhone: String? = null,
    val mediaUri: String? = null,
    val mediaCaption: String? = null,
    val hdMedia: Boolean = false,
    val voiceDurationSec: Int? = null,
    val voiceTranscript: String? = null,
    val pollId: String? = null,
    val eventId: String? = null,
    val translation: String? = null,
    val expiresLabel: String? = null,
)

data class CustomGroupChat(
    val id: String,
    val title: String,
    val description: String,
    val memberIds: List<String>,
    val adminIds: List<String>,
    val communityId: String? = null,
    val announceOnly: Boolean = false,
    val inviteCode: String = "WLW-GRP-2026",
    val memberApprovalRequired: Boolean = false,
    val createdAt: String = "Hari ini",
)

data class StatusUpdate(
    val id: String,
    val authorName: String,
    val authorId: String,
    val kind: StatusKind,
    val text: String,
    val colorIndex: Int = 0,
    val at: String,
    val expiresIn: String = "23 jam lagi",
    val viewers: Int = 0,
    val reactions: List<String> = emptyList(),
    val audience: PrivacyAudience = PrivacyAudience.CONTACTS,
    val muted: Boolean = false,
    val musicTitle: String? = null,
    val linkPreview: String? = null,
)

data class ChannelPost(
    val id: String,
    val text: String,
    val at: String,
    val likes: Int = 0,
    val views: Int = 0,
    val hasPoll: Boolean = false,
    val pollQuestion: String? = null,
    val voiceDurationSec: Int? = null,
)

data class ChannelItem(
    val id: String,
    val name: String,
    val description: String,
    val category: String,
    val followers: Int,
    val isPublic: Boolean = true,
    val isVerified: Boolean = false,
    val isFollowing: Boolean = false,
    val inviteCode: String,
    val posts: List<ChannelPost> = emptyList(),
)

data class CommunityItem(
    val id: String,
    val name: String,
    val description: String,
    val memberCount: Int,
    val subgroups: List<String>,
    val announcement: String,
    val upcomingEvent: String? = null,
    val inviteCode: String,
)

data class CallRecord(
    val id: String,
    val title: String,
    val kind: CallKind,
    val direction: CallDirection,
    val at: String,
    val durationLabel: String,
    val encrypted: Boolean = true,
    val joinableLink: String? = null,
)

data class LinkedDevice(
    val id: String,
    val name: String,
    val platform: String,
    val lastActive: String,
    val location: String,
    val current: Boolean = false,
)

data class PaymentTransaction(
    val id: String,
    val title: String,
    val counterparty: String,
    val amountIdr: Long,
    val incoming: Boolean,
    val method: String,
    val at: String,
    val status: String,
    val refCode: String,
)

data class PrivacySecurityConfig(
    val lastSeenPrivacy: PrivacyAudience = PrivacyAudience.CONTACTS,
    val onlinePrivacy: PrivacyAudience = PrivacyAudience.EVERYONE,
    val photoPrivacy: PrivacyAudience = PrivacyAudience.EVERYONE,
    val aboutPrivacy: PrivacyAudience = PrivacyAudience.CONTACTS,
    val statusPrivacy: PrivacyAudience = PrivacyAudience.CONTACTS,
    val groupInvitePrivacy: PrivacyAudience = PrivacyAudience.CONTACTS,
    val readReceipts: Boolean = true,
    val silenceUnknownCallers: Boolean = true,
    val protectCallIp: Boolean = true,
    val linkPreviewPrivacy: Boolean = true,
    val screenshotProtection: Boolean = false,
    val biometricLock: Boolean = false,
    val blockUnknownUsers: Boolean = false,
    val spamDetection: Boolean = true,
    val suspiciousLinkDetection: Boolean = true,
    val advancedChatPrivacy: Boolean = true,
    val encryptedBackup: Boolean = true,
    val autoBackupFrequency: BackupFrequency = BackupFrequency.DAILY,
    val autoDownloadWifiOnly: Boolean = true,
    val hapticFeedback: Boolean = true,
    val notifMessageSound: Boolean = true,
    val notifVibrate: Boolean = true,
    val notifPreview: Boolean = true,
    val notifMentionsOnly: Boolean = false,
    val notifDndRespect: Boolean = true,
    val backupLastAt: String = "Hari ini, 06:00",
    val storageUsedMb: Int = 412,
    val duplicateMediaMb: Int = 48,
)

data class CustomContact(
    val id: String,
    val name: String,
    val nickname: String = "",
    val phone: String,
    val username: String = "",
    val about: String = "Tersedia di Willow",
    val favorite: Boolean = false,
    val blocked: Boolean = false,
)

data class ApiServiceSpec(
    val name: String,
    val category: String,
    val status: String,
    val detail: String,
)

data class AiAgentPreset(
    val id: String,
    val name: String,
    val role: String,
    val systemPrompt: String,
)

package com.willow.app.network

import java.io.IOException
import java.util.Locale

/**
 * Structured HTTP error raised by [WillowApiClient] when the Willow NestJS API rejects a request.
 */
class WillowApiException(
    val statusCode: Int,
    val errorCode: String?,
    override val message: String,
    val correlationId: String? = null,
) : IOException(message)

// --- Strict Fail-Safe Wire Enums ---

enum class ApiPrivacyMode {
    PRIVATE_ROOM,
    AI_WORKSPACE,
    ;

    companion object {
        /** Unknown or missing wire values fail closed to the strictest mode ([PRIVATE_ROOM]). */
        fun fromWire(raw: String?): ApiPrivacyMode = when (raw?.trim()?.uppercase(Locale.ROOT)) {
            "AI_WORKSPACE" -> AI_WORKSPACE
            else -> PRIVATE_ROOM
        }
    }
}

enum class ApiConversationScope {
    PERSONAL,
    ORGANIZATION,
    ;

    companion object {
        /** Unknown or missing wire values default to the narrowest scope ([PERSONAL]). */
        fun fromWire(raw: String?): ApiConversationScope = when (raw?.trim()?.uppercase(Locale.ROOT)) {
            "ORGANIZATION" -> ORGANIZATION
            else -> PERSONAL
        }
    }
}

enum class ApiGroupRole {
    OWNER,
    ADMIN,
    MEMBER,
    GUEST,
    ;

    companion object {
        /**
         * Returns `null` when absent/blank; unknown non-blank roles default to least-privileged [GUEST]
         * so a new server role never accidentally grants elevated client UI privileges.
         */
        fun fromWire(raw: String?): ApiGroupRole? {
            val normalized = raw?.trim()?.uppercase(Locale.ROOT).orEmpty()
            if (normalized.isEmpty()) return null
            return when (normalized) {
                "OWNER" -> OWNER
                "ADMIN" -> ADMIN
                "MEMBER" -> MEMBER
                "GUEST" -> GUEST
                else -> GUEST
            }
        }
    }
}

// --- Auth & User DTOs ---

data class OtpRequestResponse(
    val otpToken: String,
    val expiresAt: String,
    val devCode: String? = null,
) {
    override fun toString(): String =
        "OtpRequestResponse(otpToken=***, expiresAt=$expiresAt, devCode=${if (devCode != null) "***" else "null"})"
}

data class DeviceInfoPayload(
    val installationId: String,
    val platform: String = "android",
    val model: String? = null,
    val osVersion: String? = null,
    val appVersion: String? = null,
    val pushToken: String? = null,
) {
    override fun toString(): String =
        "DeviceInfoPayload(installationId=$installationId, platform=$platform, model=$model, osVersion=$osVersion, appVersion=$appVersion, pushToken=${if (pushToken != null) "***" else "null"})"
}

data class AuthTokens(
    val accessToken: String,
    val refreshToken: String,
    val accessTokenExpiresAt: String,
    val refreshTokenExpiresAt: String,
) {
    override fun toString(): String =
        "AuthTokens(accessToken=***, refreshToken=***, accessTokenExpiresAt=$accessTokenExpiresAt, refreshTokenExpiresAt=$refreshTokenExpiresAt)"
}

data class PublicUserDto(
    val id: String,
    val displayName: String,
    val username: String?,
    val photoUrl: String?,
    val bio: String?,
    val lastSeenAt: String?,
    val isOnline: Boolean,
)

data class AuthResultDto(
    val tokens: AuthTokens,
    val user: PublicUserDto,
    val isNewUser: Boolean,
)

data class CurrentUserDto(
    val id: String,
    val displayName: String,
    val username: String?,
    val photoUrl: String?,
    val bio: String?,
    val lastSeenAt: String?,
    val isOnline: Boolean,
    val phoneE164: String,
    val language: String,
    val timezone: String,
)

// --- Conversations & Messaging DTOs ---

data class ConversationMemberSummaryDto(
    val userId: String,
    val displayName: String,
    val photoUrl: String?,
)

data class ConversationParticipantDto(
    val userId: String,
    val displayName: String,
    val username: String?,
    val photoUrl: String?,
    val joinedAt: String,
)

data class ConversationLastMessageDto(
    val id: String,
    val senderId: String?,
    val body: String,
    val seq: Int,
    val createdAt: String,
    val deletedAt: String? = null,
) {
    val isDeleted: Boolean get() = !deletedAt.isNullOrBlank()
}

data class ConversationCallerCursorDto(
    val lastReadSeq: Int,
    val unread: Int,
)

data class ConversationSummaryDto(
    val id: String,
    val type: String,
    val scope: ApiConversationScope,
    val privacyMode: ApiPrivacyMode,
    val organizationId: String?,
    val workspaceId: String?,
    val title: String?,
    val lastSeq: Int,
    val lastReadSeq: Int,
    val unread: Int,
    val lastMessageAt: String?,
    val members: List<ConversationMemberSummaryDto>,
    val lastMessage: ConversationLastMessageDto?,
)

data class ConversationDetailDto(
    val id: String,
    val scope: ApiConversationScope,
    val type: String,
    val title: String?,
    val organizationId: String?,
    val workspaceId: String?,
    val privacyMode: ApiPrivacyMode,
    val lastSeq: Int,
    val createdAt: String,
    val updatedAt: String,
    val participants: List<ConversationParticipantDto>,
    val lastMessage: ConversationLastMessageDto?,
    val callerCursor: ConversationCallerCursorDto?,
)

data class RemoteMessageDto(
    val id: String,
    val conversationId: String,
    val seq: Int,
    val clientMessageId: String,
    val senderId: String?,
    val type: String,
    val body: String?,
    val replyToId: String?,
    val editedAt: String?,
    val deletedAt: String?,
    val createdAt: String,
)

data class MessagePageDto(
    val items: List<RemoteMessageDto>,
    val nextCursor: Int?,
)

data class SendMessageResultDto(
    val message: RemoteMessageDto,
    val deduplicated: Boolean,
)

data class ConversationEventItemDto(
    val id: String,
    val type: String,
    val actorId: String?,
    val subjectUserId: String?,
    val createdAt: String,
)

sealed interface ConversationSyncEntryDto {
    val seq: Int

    data class MessageEntry(
        override val seq: Int,
        val message: RemoteMessageDto,
    ) : ConversationSyncEntryDto

    data class EventEntry(
        override val seq: Int,
        val event: ConversationEventItemDto,
    ) : ConversationSyncEntryDto
}

data class ConversationSyncPageDto(
    val entries: List<ConversationSyncEntryDto>,
    val latestSeq: Int,
    val hasMore: Boolean,
)

// --- Groups DTOs ---

data class GroupSummaryDto(
    val id: String,
    val conversationId: String,
    val name: String,
    val description: String?,
    val photoUrl: String?,
    val memberCount: Int,
    val myRole: ApiGroupRole?,
    val lastSeq: Int,
    val lastReadSeq: Int,
    val unread: Int,
    val lastMessageAt: String?,
    val createdAt: String,
)

data class GroupsListDto(
    val groups: List<GroupSummaryDto>,
    val count: Int,
)

data class GroupDetailDto(
    val id: String,
    val conversationId: String,
    val name: String,
    val description: String?,
    val photoUrl: String?,
    val memberCount: Int,
    val myRole: ApiGroupRole?,
)

// --- Media DTOs ---

data class MediaUploadRequest(
    val filename: String,
    val mimeType: String,
    val base64Data: String? = null,
    val sizeBytes: Long? = null,
    val sha256: String? = null,
    val conversationId: String? = null,
) {
    override fun toString(): String =
        "MediaUploadRequest(filename=$filename, mimeType=$mimeType, base64Data=${if (base64Data != null) "<redacted:${base64Data.length} chars>" else "null"}, sizeBytes=$sizeBytes, sha256=$sha256, conversationId=$conversationId)"
}

data class MediaUploadResultDto(
    val id: String,
    val url: String,
    val filename: String,
    val mimeType: String,
    val sizeBytes: Long,
    val sha256: String,
)

data class MediaDownloadDto(
    val bytes: ByteArray,
    val contentType: String?,
    val contentDisposition: String?,
) {
    override fun toString(): String =
        "MediaDownloadDto(bytes=<${bytes.size} bytes>, contentType=$contentType, contentDisposition=$contentDisposition)"

    override fun equals(other: Any?): Boolean {
        if (this === other) return true
        if (other !is MediaDownloadDto) return false
        return bytes.contentEquals(other.bytes) &&
            contentType == other.contentType &&
            contentDisposition == other.contentDisposition
    }

    override fun hashCode(): Int {
        var result = bytes.contentHashCode()
        result = 31 * result + (contentType?.hashCode() ?: 0)
        result = 31 * result + (contentDisposition?.hashCode() ?: 0)
        return result
    }
}

data class MediaStreamResultDto(
    val bytesWritten: Long,
    val contentType: String?,
    val contentDisposition: String?,
)

// --- Notifications DTOs ---

data class RemoteNotificationDto(
    val id: String,
    val kind: String,
    val category: String,
    val type: String,
    val title: String,
    val body: String,
    val at: String,
    val read: Boolean,
    val href: String?,
    val entityType: String?,
    val entityId: String?,
)

data class MarkAllNotificationsReadResultDto(
    val updatedCount: Int,
)

data class RegisterDeviceResultDto(
    val registered: Boolean,
)

package com.willow.app.network

import com.willow.app.BuildConfig
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID
import java.util.concurrent.TimeUnit

/**
 * Typed HTTP client for the Willow NestJS REST API (`/v1`).
 *
 * Features:
 * - Automatically attaches `Authorization: Bearer <accessToken>` on authenticated endpoints.
 * - Automatically attaches a unique `X-Correlation-Id` UUID header on every request.
 * - Single-flight 401 refresh token rotation guarded by a coroutine [Mutex], preventing parallel
 *   requests from racing to consume the same single-use refresh token.
 */
class WillowApiClient(
    baseUrl: String = BuildConfig.WILLOW_API_BASE_URL,
    private val tokenStore: AuthTokenStore,
    private val httpClient: OkHttpClient = defaultHttpClient(),
    private val ioDispatcher: CoroutineDispatcher = Dispatchers.IO,
    private val onSessionExpired: (() -> Unit)? = null,
    private val correlationIdGenerator: () -> String = { UUID.randomUUID().toString() },
) {
    private val normalizedBaseUrl: HttpUrl = baseUrl.trimEnd('/').toHttpUrl()
    private val refreshMutex = Mutex()

    // --- Authentication ---

    suspend fun requestOtp(
        phone: String,
        country: String? = "ID",
    ): OtpRequestResponse {
        val body = JSONObject().apply {
            put("phone", phone.trim())
            if (!country.isNullOrBlank()) {
                put("country", country.trim().uppercase())
            }
        }
        val json = executeJsonObject(
            method = "POST",
            url = endpoint("auth", "otp", "request"),
            body = body,
            authenticated = false,
        )
        return OtpRequestResponse(
            otpToken = json.getString("otpToken"),
            expiresAt = json.getString("expiresAt"),
            devCode = json.optNullableString("devCode"),
        )
    }

    suspend fun verifyOtp(
        otpToken: String,
        code: String,
        device: DeviceInfoPayload = defaultDeviceInfo(),
    ): AuthResultDto {
        val deviceJson = JSONObject().apply {
            put("installationId", device.installationId)
            put("platform", device.platform)
            device.model?.let { put("model", it) }
            device.osVersion?.let { put("osVersion", it) }
            device.appVersion?.let { put("appVersion", it) }
            device.pushToken?.let { put("pushToken", it) }
        }
        val body = JSONObject().apply {
            put("otpToken", otpToken)
            put("code", code)
            put("device", deviceJson)
        }
        val json = executeJsonObject(
            method = "POST",
            url = endpoint("auth", "otp", "verify"),
            body = body,
            authenticated = false,
        )
        val tokens = parseAuthTokens(json)
        tokenStore.saveTokens(tokens)
        return AuthResultDto(
            tokens = tokens,
            user = parsePublicUser(json.getJSONObject("user")),
            isNewUser = json.optBoolean("isNewUser", false),
        )
    }

    suspend fun refreshTokens(): AuthTokens = refreshMutex.withLock {
        performRefreshUnlocked()
    }

    suspend fun logout() {
        val refreshToken = tokenStore.getRefreshToken()
        try {
            if (!refreshToken.isNullOrBlank()) {
                val body = JSONObject().apply {
                    put("refreshToken", refreshToken)
                }
                executeUnit(
                    method = "POST",
                    url = endpoint("auth", "logout"),
                    body = body,
                    authenticated = true,
                    allowRefreshRetry = false,
                )
            }
        } finally {
            tokenStore.clearTokens()
        }
    }

    // --- Users ---

    suspend fun getMe(): CurrentUserDto {
        val json = executeJsonObject(
            method = "GET",
            url = endpoint("users", "me"),
            authenticated = true,
        )
        return CurrentUserDto(
            id = json.getString("id"),
            displayName = json.getString("displayName"),
            username = json.optNullableString("username"),
            photoUrl = json.optNullableString("photoUrl"),
            bio = json.optNullableString("bio"),
            lastSeenAt = json.optNullableString("lastSeenAt"),
            isOnline = json.optBoolean("isOnline", false),
            phoneE164 = json.optString("phoneE164", ""),
            language = json.optString("language", "id"),
            timezone = json.optString("timezone", "Asia/Jakarta"),
        )
    }

    // --- Conversations & Messaging ---

    suspend fun listConversations(): List<ConversationSummaryDto> {
        val arr = executeJsonArray(
            method = "GET",
            url = endpoint("conversations"),
            authenticated = true,
        )
        return buildList {
            for (i in 0 until arr.length()) {
                add(parseConversationSummary(arr.getJSONObject(i)))
            }
        }
    }

    suspend fun createConversation(
        scope: String,
        privacyMode: String = "PRIVATE_ROOM",
        memberIds: List<String>,
        workspaceId: String? = null,
        title: String? = null,
    ): JSONObject {
        val body = JSONObject().apply {
            put("scope", scope)
            put("privacyMode", privacyMode)
            put("memberIds", JSONArray(memberIds))
            if (!workspaceId.isNullOrBlank()) put("workspaceId", workspaceId)
            if (!title.isNullOrBlank()) put("title", title.trim())
        }
        return executeJsonObject(
            method = "POST",
            url = endpoint("conversations"),
            body = body,
            authenticated = true,
        )
    }

    suspend fun getConversation(conversationId: String): ConversationDetailDto {
        val json = executeJsonObject(
            method = "GET",
            url = endpoint("conversations", conversationId),
            authenticated = true,
        )
        return parseConversationDetail(json)
    }

    suspend fun listMessages(
        conversationId: String,
        beforeSeq: Int? = null,
        limit: Int = 50,
    ): MessagePageDto {
        val url = endpoint("conversations", conversationId, "messages") {
            if (beforeSeq != null) addQueryParameter("beforeSeq", beforeSeq.toString())
            addQueryParameter("limit", limit.toString())
        }
        val json = executeJsonObject(
            method = "GET",
            url = url,
            authenticated = true,
        )
        val itemsArr = json.optJSONArray("items") ?: JSONArray()
        val items = buildList {
            for (i in 0 until itemsArr.length()) {
                add(parseMessage(itemsArr.getJSONObject(i)))
            }
        }
        val nextCursor = if (json.isNull("nextCursor") || !json.has("nextCursor")) null else json.optInt("nextCursor")
        return MessagePageDto(items = items, nextCursor = nextCursor)
    }

    suspend fun sendMessage(
        conversationId: String,
        body: String,
        clientMessageId: String = UUID.randomUUID().toString(),
        replyToId: String? = null,
    ): SendMessageResultDto {
        val payload = JSONObject().apply {
            put("clientMessageId", clientMessageId)
            put("body", body)
            if (!replyToId.isNullOrBlank()) put("replyToId", replyToId)
        }
        val json = executeJsonObject(
            method = "POST",
            url = endpoint("conversations", conversationId, "messages"),
            body = payload,
            authenticated = true,
        )
        return SendMessageResultDto(
            message = parseMessage(json.getJSONObject("message")),
            deduplicated = json.optBoolean("deduplicated", false),
        )
    }

    suspend fun getConversationEvents(
        conversationId: String,
        sinceSeq: Int = 0,
    ): ConversationSyncPageDto {
        val url = endpoint("conversations", conversationId, "events") {
            addQueryParameter("sinceSeq", sinceSeq.coerceAtLeast(0).toString())
        }
        val json = executeJsonObject(
            method = "GET",
            url = url,
            authenticated = true,
        )
        val entriesArr = json.optJSONArray("entries") ?: JSONArray()
        val entries = buildList {
            for (i in 0 until entriesArr.length()) {
                val entryObj = entriesArr.getJSONObject(i)
                val seq = entryObj.getInt("seq")
                when (entryObj.optString("kind")) {
                    "message" -> {
                        add(
                            ConversationSyncEntryDto.MessageEntry(
                                seq = seq,
                                message = parseMessage(entryObj.getJSONObject("message")),
                            )
                        )
                    }
                    "event" -> {
                        val ev = entryObj.getJSONObject("event")
                        add(
                            ConversationSyncEntryDto.EventEntry(
                                seq = seq,
                                event = ConversationEventItemDto(
                                    id = ev.getString("id"),
                                    type = ev.getString("type"),
                                    actorId = ev.optNullableString("actorId"),
                                    subjectUserId = ev.optNullableString("subjectUserId"),
                                    createdAt = ev.getString("createdAt"),
                                ),
                            )
                        )
                    }
                }
            }
        }
        return ConversationSyncPageDto(
            entries = entries,
            latestSeq = json.optInt("latestSeq", 0),
            hasMore = json.optBoolean("hasMore", false),
        )
    }

    // --- Groups ---

    suspend fun listGroups(limit: Int = 50): GroupsListDto {
        val url = endpoint("groups") {
            addQueryParameter("limit", limit.toString())
        }
        val json = executeJsonObject(
            method = "GET",
            url = url,
            authenticated = true,
        )
        val groupsArr = json.optJSONArray("groups") ?: JSONArray()
        val groups = buildList {
            for (i in 0 until groupsArr.length()) {
                val g = groupsArr.getJSONObject(i)
                add(
                    GroupSummaryDto(
                        id = g.getString("id"),
                        conversationId = g.getString("conversationId"),
                        name = g.getString("name"),
                        description = g.optNullableString("description"),
                        photoUrl = g.optNullableString("photoUrl"),
                        memberCount = g.optInt("memberCount", 0),
                        myRole = g.optNullableString("myRole"),
                        lastSeq = g.optInt("lastSeq", 0),
                        lastReadSeq = g.optInt("lastReadSeq", 0),
                        unread = g.optInt("unread", 0),
                        lastMessageAt = g.optNullableString("lastMessageAt"),
                        createdAt = g.getString("createdAt"),
                    )
                )
            }
        }
        return GroupsListDto(groups = groups, count = json.optInt("count", groups.size))
    }

    suspend fun createGroup(
        name: String,
        memberIds: List<String> = emptyList(),
    ): GroupDetailDto {
        val payload = JSONObject().apply {
            put("name", name.trim())
            put("memberIds", JSONArray(memberIds))
        }
        val json = executeJsonObject(
            method = "POST",
            url = endpoint("groups"),
            body = payload,
            authenticated = true,
        )
        return GroupDetailDto(
            id = json.getString("id"),
            conversationId = json.getString("conversationId"),
            name = json.getString("name"),
            description = json.optNullableString("description"),
            photoUrl = json.optNullableString("photoUrl"),
            memberCount = json.optInt("memberCount", json.optJSONArray("members")?.length() ?: 0),
            myRole = json.optNullableString("myRole"),
        )
    }

    // --- Media ---

    suspend fun uploadMedia(request: MediaUploadRequest): MediaUploadResultDto {
        val payload = JSONObject().apply {
            put("filename", request.filename)
            put("mimeType", request.mimeType)
            request.base64Data?.let { put("base64Data", it) }
            request.sizeBytes?.let { put("sizeBytes", it) }
            request.sha256?.let { put("sha256", it) }
            request.conversationId?.let { put("conversationId", it) }
        }
        val json = executeJsonObject(
            method = "POST",
            url = endpoint("media", "upload"),
            body = payload,
            authenticated = true,
        )
        return MediaUploadResultDto(
            id = json.getString("id"),
            url = json.getString("url"),
            filename = json.getString("filename"),
            mimeType = json.getString("mimeType"),
            sizeBytes = json.getInt("sizeBytes"),
            sha256 = json.getString("sha256"),
        )
    }

    suspend fun downloadMedia(fileId: String): MediaDownloadDto =
        executeRaw(
            method = "GET",
            url = endpoint("media", "files", fileId),
            body = null,
            authenticated = true,
            acceptHeader = "*/*",
        ) { response ->
            MediaDownloadDto(
                bytes = response.body?.bytes() ?: ByteArray(0),
                contentType = response.header("Content-Type"),
                contentDisposition = response.header("Content-Disposition"),
            )
        }

    // --- Notifications ---

    suspend fun listNotifications(): List<RemoteNotificationDto> {
        val arr = executeJsonArray(
            method = "GET",
            url = endpoint("notifications"),
            authenticated = true,
        )
        return buildList {
            for (i in 0 until arr.length()) {
                val n = arr.getJSONObject(i)
                add(
                    RemoteNotificationDto(
                        id = n.getString("id"),
                        kind = n.optString("kind", n.optString("category", "reminder")),
                        category = n.optString("category", n.optString("kind", "reminder")),
                        type = n.optString("type", "REMINDER"),
                        title = n.optString("title", ""),
                        body = n.optString("body", ""),
                        at = n.optString("at", ""),
                        read = n.optBoolean("read", false),
                        href = n.optNullableString("href"),
                        entityType = n.optNullableString("entityType"),
                        entityId = n.optNullableString("entityId"),
                    )
                )
            }
        }
    }

    suspend fun markAllNotificationsRead(): MarkAllNotificationsReadResultDto {
        val json = executeJsonObject(
            method = "POST",
            url = endpoint("notifications", "mark-all-read"),
            body = JSONObject(),
            authenticated = true,
        )
        return MarkAllNotificationsReadResultDto(
            updatedCount = json.optInt("updatedCount", 0),
        )
    }

    suspend fun registerNotificationDevice(
        token: String,
        platform: String = "ANDROID",
    ): RegisterDeviceResultDto {
        val payload = JSONObject().apply {
            put("token", token)
            put("platform", platform.uppercase())
        }
        val json = executeJsonObject(
            method = "POST",
            url = endpoint("notifications", "devices"),
            body = payload,
            authenticated = true,
        )
        return RegisterDeviceResultDto(
            registered = json.optBoolean("registered", false),
        )
    }

    fun defaultDeviceInfo(): DeviceInfoPayload = DeviceInfoPayload(
        installationId = tokenStore.getInstallationId(),
        platform = "android",
        appVersion = BuildConfig.VERSION_NAME,
    )

    // --- Core Execution & Single-Flight 401 Rotation ---

    private fun endpoint(
        vararg segments: String,
        query: (HttpUrl.Builder.() -> Unit)? = null,
    ): HttpUrl {
        val builder = normalizedBaseUrl.newBuilder()
        segments.forEach { builder.addPathSegment(it) }
        query?.invoke(builder)
        return builder.build()
    }

    private suspend fun executeJsonObject(
        method: String,
        url: HttpUrl,
        body: JSONObject? = null,
        authenticated: Boolean,
        allowRefreshRetry: Boolean = true,
    ): JSONObject = executeRaw(
        method = method,
        url = url,
        body = body?.toString()?.toRequestBody(JSON_MEDIA_TYPE),
        authenticated = authenticated,
        allowRefreshRetry = allowRefreshRetry,
    ) { response ->
        val raw = response.body?.string().orEmpty()
        if (raw.isBlank()) JSONObject() else JSONObject(raw)
    }

    private suspend fun executeJsonArray(
        method: String,
        url: HttpUrl,
        body: JSONObject? = null,
        authenticated: Boolean,
        allowRefreshRetry: Boolean = true,
    ): JSONArray = executeRaw(
        method = method,
        url = url,
        body = body?.toString()?.toRequestBody(JSON_MEDIA_TYPE),
        authenticated = authenticated,
        allowRefreshRetry = allowRefreshRetry,
    ) { response ->
        val raw = response.body?.string().orEmpty()
        if (raw.isBlank()) JSONArray() else JSONArray(raw)
    }

    private suspend fun executeUnit(
        method: String,
        url: HttpUrl,
        body: JSONObject? = null,
        authenticated: Boolean,
        allowRefreshRetry: Boolean = true,
    ) {
        executeRaw(
            method = method,
            url = url,
            body = body?.toString()?.toRequestBody(JSON_MEDIA_TYPE),
            authenticated = authenticated,
            allowRefreshRetry = allowRefreshRetry,
        ) { Unit }
    }

    private suspend fun <T> executeRaw(
        method: String,
        url: HttpUrl,
        body: RequestBody?,
        authenticated: Boolean,
        allowRefreshRetry: Boolean = true,
        acceptHeader: String = "application/json",
        parser: (Response) -> T,
    ): T {
        val initialToken = if (authenticated) tokenStore.getAccessToken() else null
        val firstCorrelationId = correlationIdGenerator()
        val firstRequest = buildRequest(
            method = method,
            url = url,
            body = body,
            accessToken = initialToken,
            correlationId = firstCorrelationId,
            acceptHeader = acceptHeader,
        )

        val firstOutcome = withContext(ioDispatcher) {
            httpClient.newCall(firstRequest).execute().use { response ->
                if (response.isSuccessful) {
                    RequestOutcome.Success(parser(response))
                } else if (response.code == 401 && authenticated && allowRefreshRetry) {
                    RequestOutcome.Unauthorized(parseError(response, firstCorrelationId))
                } else {
                    RequestOutcome.Failure(parseError(response, firstCorrelationId))
                }
            }
        }

        return when (firstOutcome) {
            is RequestOutcome.Success -> firstOutcome.value
            is RequestOutcome.Failure -> throw firstOutcome.error
            is RequestOutcome.Unauthorized -> {
                val rotatedAccessToken = rotateTokensSingleFlight(initialToken)
                val retryCorrelationId = correlationIdGenerator()
                val retryRequest = buildRequest(
                    method = method,
                    url = url,
                    body = body,
                    accessToken = rotatedAccessToken,
                    correlationId = retryCorrelationId,
                    acceptHeader = acceptHeader,
                )
                withContext(ioDispatcher) {
                    httpClient.newCall(retryRequest).execute().use { retryResponse ->
                        if (retryResponse.isSuccessful) {
                            parser(retryResponse)
                        } else {
                            throw parseError(retryResponse, retryCorrelationId)
                        }
                    }
                }
            }
        }
    }

    /**
     * Ensures at most one `/auth/refresh` call is in flight at any time.
     * If another coroutine already rotated the token while we were waiting on [refreshMutex],
     * reuse that fresh access token instead of reusing the already-consumed refresh token.
     */
    private suspend fun rotateTokensSingleFlight(failedAccessToken: String?): String =
        refreshMutex.withLock {
            val currentAccessToken = tokenStore.getAccessToken()
            if (!currentAccessToken.isNullOrBlank() && currentAccessToken != failedAccessToken) {
                return@withLock currentAccessToken
            }
            val rotated = performRefreshUnlocked()
            rotated.accessToken
        }

    private suspend fun performRefreshUnlocked(): AuthTokens {
        val currentRefreshToken = tokenStore.getRefreshToken()
        if (currentRefreshToken.isNullOrBlank()) {
            tokenStore.clearTokens()
            onSessionExpired?.invoke()
            throw WillowApiException(
                statusCode = 401,
                errorCode = "NO_REFRESH_TOKEN",
                message = "Session expired and no refresh token is available.",
            )
        }

        val correlationId = correlationIdGenerator()
        val payload = JSONObject().apply {
            put("refreshToken", currentRefreshToken)
        }
        val request = buildRequest(
            method = "POST",
            url = endpoint("auth", "refresh"),
            body = payload.toString().toRequestBody(JSON_MEDIA_TYPE),
            accessToken = null,
            correlationId = correlationId,
            acceptHeader = "application/json",
        )

        return withContext(ioDispatcher) {
            httpClient.newCall(request).execute().use { response ->
                if (!response.isSuccessful) {
                    tokenStore.clearTokens()
                    onSessionExpired?.invoke()
                    throw parseError(response, correlationId)
                }
                val raw = response.body?.string().orEmpty()
                val tokens = parseAuthTokens(JSONObject(raw))
                tokenStore.saveTokens(tokens)
                tokens
            }
        }
    }

    private fun buildRequest(
        method: String,
        url: HttpUrl,
        body: RequestBody?,
        accessToken: String?,
        correlationId: String,
        acceptHeader: String,
    ): Request {
        val builder = Request.Builder()
            .url(url)
            .header(HEADER_CORRELATION_ID, correlationId)
            .header("Accept", acceptHeader)

        if (!accessToken.isNullOrBlank()) {
            builder.header("Authorization", "Bearer $accessToken")
        }

        val finalBody = when {
            body != null -> body
            method == "POST" || method == "PUT" || method == "PATCH" -> ByteArray(0).toRequestBody(null)
            else -> null
        }

        return builder.method(method, finalBody).build()
    }

    private fun parseError(response: Response, fallbackCorrelationId: String): WillowApiException {
        val rawBody = runCatching { response.body?.string() }.getOrNull().orEmpty()
        val headerCorrelationId = response.header(HEADER_CORRELATION_ID) ?: fallbackCorrelationId
        val parsed = runCatching { JSONObject(rawBody) }.getOrNull()
        val errorObj = parsed?.optJSONObject("error") ?: parsed
        val code = errorObj?.optNullableString("code")
        val message = errorObj?.optNullableString("message")
            ?: rawBody.takeIf { it.isNotBlank() }
            ?: "HTTP ${response.code} ${response.message}"
        return WillowApiException(
            statusCode = response.code,
            errorCode = code,
            message = message,
            correlationId = headerCorrelationId,
        )
    }

    // --- JSON Parsers ---

    private fun parseAuthTokens(json: JSONObject): AuthTokens = AuthTokens(
        accessToken = json.getString("accessToken"),
        refreshToken = json.getString("refreshToken"),
        accessTokenExpiresAt = json.getString("accessTokenExpiresAt"),
        refreshTokenExpiresAt = json.getString("refreshTokenExpiresAt"),
    )

    private fun parsePublicUser(json: JSONObject): PublicUserDto = PublicUserDto(
        id = json.getString("id"),
        displayName = json.getString("displayName"),
        username = json.optNullableString("username"),
        photoUrl = json.optNullableString("photoUrl"),
        bio = json.optNullableString("bio"),
        lastSeenAt = json.optNullableString("lastSeenAt"),
        isOnline = json.optBoolean("isOnline", false),
    )

    private fun parseLastMessage(json: JSONObject?): ConversationLastMessageDto? {
        if (json == null) return null
        return ConversationLastMessageDto(
            id = json.getString("id"),
            senderId = json.optString("senderId", ""),
            body = json.optString("body", ""),
            seq = json.optInt("seq", 0),
            createdAt = json.getString("createdAt"),
        )
    }

    private fun parseConversationSummary(json: JSONObject): ConversationSummaryDto {
        val membersArr = json.optJSONArray("members") ?: JSONArray()
        val members = buildList {
            for (i in 0 until membersArr.length()) {
                val m = membersArr.getJSONObject(i)
                add(
                    ConversationMemberSummaryDto(
                        userId = m.getString("userId"),
                        displayName = m.getString("displayName"),
                        photoUrl = m.optNullableString("photoUrl"),
                    )
                )
            }
        }
        return ConversationSummaryDto(
            id = json.getString("id"),
            type = json.optString("type", "DIRECT"),
            scope = json.optString("scope", "PERSONAL"),
            privacyMode = json.optString("privacyMode", "PRIVATE_ROOM"),
            organizationId = json.optNullableString("organizationId"),
            workspaceId = json.optNullableString("workspaceId"),
            title = json.optNullableString("title"),
            lastSeq = json.optInt("lastSeq", 0),
            lastReadSeq = json.optInt("lastReadSeq", 0),
            unread = json.optInt("unread", 0),
            lastMessageAt = json.optNullableString("lastMessageAt"),
            members = members,
            lastMessage = parseLastMessage(json.optJSONObject("lastMessage")),
        )
    }

    private fun parseConversationDetail(json: JSONObject): ConversationDetailDto {
        val participantsArr = json.optJSONArray("participants") ?: JSONArray()
        val participants = buildList {
            for (i in 0 until participantsArr.length()) {
                val p = participantsArr.getJSONObject(i)
                add(
                    ConversationParticipantDto(
                        userId = p.getString("userId"),
                        displayName = p.getString("displayName"),
                        username = p.optNullableString("username"),
                        photoUrl = p.optNullableString("photoUrl"),
                        joinedAt = p.getString("joinedAt"),
                    )
                )
            }
        }
        val cursorObj = json.optJSONObject("callerCursor")
        val cursor = cursorObj?.let {
            ConversationCallerCursorDto(
                lastReadSeq = it.optInt("lastReadSeq", 0),
                unread = it.optInt("unread", 0),
            )
        }
        return ConversationDetailDto(
            id = json.getString("id"),
            scope = json.optString("scope", "PERSONAL"),
            type = json.optString("type", "DIRECT"),
            title = json.optNullableString("title"),
            organizationId = json.optNullableString("organizationId"),
            workspaceId = json.optNullableString("workspaceId"),
            privacyMode = json.optString("privacyMode", "PRIVATE_ROOM"),
            lastSeq = json.optInt("lastSeq", 0),
            createdAt = json.getString("createdAt"),
            updatedAt = json.getString("updatedAt"),
            participants = participants,
            lastMessage = parseLastMessage(json.optJSONObject("lastMessage")),
            callerCursor = cursor,
        )
    }

    private fun parseMessage(json: JSONObject): RemoteMessageDto = RemoteMessageDto(
        id = json.getString("id"),
        conversationId = json.getString("conversationId"),
        seq = json.getInt("seq"),
        clientMessageId = json.optString("clientMessageId", ""),
        senderId = json.optNullableString("senderId"),
        type = json.optString("type", "TEXT"),
        body = json.optNullableString("body"),
        replyToId = json.optNullableString("replyToId"),
        editedAt = json.optNullableString("editedAt"),
        deletedAt = json.optNullableString("deletedAt"),
        createdAt = json.getString("createdAt"),
    )

    private sealed interface RequestOutcome<out T> {
        data class Success<T>(val value: T) : RequestOutcome<T>
        data class Unauthorized(val error: WillowApiException) : RequestOutcome<Nothing>
        data class Failure(val error: WillowApiException) : RequestOutcome<Nothing>
    }

    companion object {
        const val HEADER_CORRELATION_ID = "X-Correlation-Id"
        private val JSON_MEDIA_TYPE = "application/json; charset=utf-8".toMediaType()

        fun defaultHttpClient(): OkHttpClient = OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
            .build()
    }
}

private fun JSONObject.optNullableString(key: String): String? =
    if (!has(key) || isNull(key)) null else optString(key)

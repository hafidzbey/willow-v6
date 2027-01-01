package com.willow.app.network

import com.willow.app.BuildConfig
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import okhttp3.Call
import okhttp3.Callback
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.asRequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.io.OutputStream
import java.util.UUID
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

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
            devCode = if (BuildConfig.DEBUG) json.optNullableString("devCode") else null,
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

    suspend fun logout() = refreshMutex.withLock {
        try {
            val initialRefreshToken = tokenStore.getRefreshToken()
            if (!initialRefreshToken.isNullOrBlank()) {
                val logoutCall: suspend (String) -> Unit = { rt ->
                    executeUnit(
                        method = "POST",
                        url = endpoint("auth", "logout"),
                        body = JSONObject().apply { put("refreshToken", rt) },
                        authenticated = true,
                        allowRefreshRetry = false,
                    )
                }
                try {
                    logoutCall(initialRefreshToken)
                } catch (e: WillowApiException) {
                    if (e.statusCode == 401) {
                        val refreshed = try {
                            performRefreshUnlocked(notifyOnAuthFailure = false)
                        } catch (ce: CancellationException) {
                            throw ce
                        } catch (_: WillowApiException) {
                            null
                        }
                        if (refreshed != null) {
                            try {
                                logoutCall(refreshed.refreshToken)
                            } catch (ce: CancellationException) {
                                throw ce
                            } catch (_: WillowApiException) {
                                // Best-effort revocation; local tokens are cleared in finally.
                            }
                        }
                    } else {
                        throw e
                    }
                }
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
        scope: ApiConversationScope,
        privacyMode: ApiPrivacyMode = ApiPrivacyMode.PRIVATE_ROOM,
        memberIds: List<String>,
        workspaceId: String? = null,
        title: String? = null,
    ): JSONObject {
        val body = JSONObject().apply {
            put("scope", scope.name)
            put("privacyMode", privacyMode.name)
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
                        myRole = ApiGroupRole.fromWire(g.optNullableString("myRole")),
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
            myRole = ApiGroupRole.fromWire(json.optNullableString("myRole")),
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
            sizeBytes = json.getLong("sizeBytes"),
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

    /** Streams a remote media file directly to [output] without buffering the full payload in RAM. */
    suspend fun downloadMediaTo(fileId: String, output: OutputStream): MediaStreamResultDto =
        executeRaw(
            method = "GET",
            url = endpoint("media", "files", fileId),
            body = null,
            authenticated = true,
            acceptHeader = "*/*",
        ) { response ->
            val bytesWritten = response.body?.byteStream()?.use { input ->
                input.copyTo(output)
            } ?: 0L
            MediaStreamResultDto(
                bytesWritten = bytesWritten,
                contentType = response.header("Content-Type"),
                contentDisposition = response.header("Content-Disposition"),
            )
        }

    /** Streams [file] via multipart/form-data to avoid Base64 heap inflation on large uploads. */
    suspend fun uploadMediaMultipart(
        filename: String,
        mimeType: String,
        file: File,
        conversationId: String? = null,
    ): MediaUploadResultDto {
        val mediaType = runCatching { mimeType.toMediaType() }.getOrNull()
        val multipart = MultipartBody.Builder()
            .setType(MultipartBody.FORM)
            .addFormDataPart("filename", filename)
            .addFormDataPart("mimeType", mimeType)
            .apply {
                if (!conversationId.isNullOrBlank()) {
                    addFormDataPart("conversationId", conversationId)
                }
            }
            .addFormDataPart("file", filename, file.asRequestBody(mediaType))
            .build()
        val json = executeRaw(
            method = "POST",
            url = endpoint("media", "upload"),
            body = multipart,
            authenticated = true,
        ) { response ->
            val raw = response.body?.string().orEmpty()
            if (raw.isBlank()) JSONObject() else JSONObject(raw)
        }
        return MediaUploadResultDto(
            id = json.getString("id"),
            url = json.getString("url"),
            filename = json.getString("filename"),
            mimeType = json.getString("mimeType"),
            sizeBytes = json.getLong("sizeBytes"),
            sha256 = json.getString("sha256"),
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

        val firstOutcome = executeCallForOutcome(
            request = firstRequest,
            correlationId = firstCorrelationId,
            authenticated = authenticated,
            allowRefreshRetry = allowRefreshRetry,
            parser = parser,
        )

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
                val retryOutcome = executeCallForOutcome(
                    request = retryRequest,
                    correlationId = retryCorrelationId,
                    authenticated = authenticated,
                    allowRefreshRetry = false,
                    parser = parser,
                )
                when (retryOutcome) {
                    is RequestOutcome.Success -> retryOutcome.value
                    is RequestOutcome.Unauthorized -> throw retryOutcome.error
                    is RequestOutcome.Failure -> throw retryOutcome.error
                }
            }
        }
    }

    private suspend fun <T> executeCallForOutcome(
        request: Request,
        correlationId: String,
        authenticated: Boolean,
        allowRefreshRetry: Boolean,
        parser: (Response) -> T,
    ): RequestOutcome<T> {
        var lastStatus = 0
        var lastCorrelationId = correlationId
        return try {
            val response = httpClient.newCall(request).awaitResponse()
            withContext(ioDispatcher) {
                response.use { res ->
                    lastStatus = res.code
                    lastCorrelationId = res.header(HEADER_CORRELATION_ID) ?: correlationId
                    if (res.isSuccessful) {
                        RequestOutcome.Success(parser(res))
                    } else if (res.code == 401 && authenticated && allowRefreshRetry) {
                        RequestOutcome.Unauthorized(parseError(res, correlationId))
                    } else {
                        RequestOutcome.Failure(parseError(res, correlationId))
                    }
                }
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: WillowApiException) {
            throw e
        } catch (e: JSONException) {
            throw WillowApiException(
                statusCode = lastStatus,
                errorCode = "INVALID_RESPONSE",
                message = "Invalid JSON response from server.",
                correlationId = lastCorrelationId,
            )
        } catch (e: IOException) {
            throw WillowApiException(
                statusCode = 0,
                errorCode = "NETWORK_ERROR",
                message = e.message?.takeIf { it.isNotBlank() } ?: "Network request failed.",
                correlationId = lastCorrelationId,
            )
        }
    }

    private suspend fun Call.awaitResponse(): Response =
        suspendCancellableCoroutine { continuation ->
            continuation.invokeOnCancellation {
                cancel()
            }
            enqueue(object : Callback {
                override fun onFailure(call: Call, e: IOException) {
                    if (continuation.isActive) {
                        continuation.resumeWithException(e)
                    }
                }

                override fun onResponse(call: Call, response: Response) {
                    if (continuation.isActive) {
                        continuation.resume(response)
                    } else {
                        response.close()
                    }
                }
            })
        }

    /**
     * Ensures at most one `/auth/refresh` call is in flight at any time.
     * - If another coroutine already rotated the token while we waited on [refreshMutex],
     *   reuse that fresh access token instead of reusing the already-consumed refresh token.
     * - If another coroutine already cleared the session after a rejected refresh, fail fast
     *   with `SESSION_EXPIRED` without firing [onSessionExpired] repeatedly.
     */
    private suspend fun rotateTokensSingleFlight(failedAccessToken: String?): String =
        refreshMutex.withLock {
            val currentAccessToken = tokenStore.getAccessToken()
            if (!currentAccessToken.isNullOrBlank() && currentAccessToken != failedAccessToken) {
                return@withLock currentAccessToken
            }
            if (currentAccessToken.isNullOrBlank() && !failedAccessToken.isNullOrBlank()) {
                throw WillowApiException(
                    statusCode = 401,
                    errorCode = "SESSION_EXPIRED",
                    message = "Session already expired.",
                )
            }
            val rotated = performRefreshUnlocked()
            rotated.accessToken
        }

    private suspend fun performRefreshUnlocked(
        notifyOnAuthFailure: Boolean = true,
    ): AuthTokens {
        val currentRefreshToken = tokenStore.getRefreshToken()
        if (currentRefreshToken.isNullOrBlank()) {
            tokenStore.clearTokens()
            if (notifyOnAuthFailure) {
                onSessionExpired?.invoke()
            }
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

        var lastStatus = 0
        var lastCorrelationId = correlationId
        return try {
            val response = httpClient.newCall(request).awaitResponse()
            withContext(ioDispatcher) {
                response.use { res ->
                    lastStatus = res.code
                    lastCorrelationId = res.header(HEADER_CORRELATION_ID) ?: correlationId
                    if (!res.isSuccessful) {
                        val error = parseError(res, correlationId)
                        // Clear tokens ONLY when the server explicitly rejects the refresh credential.
                        // Transient 5xx/429 outages must not force users through OTP again.
                        if (res.code == 401 || res.code == 403) {
                            tokenStore.clearTokens()
                            if (notifyOnAuthFailure) {
                                onSessionExpired?.invoke()
                            }
                        }
                        throw error
                    }
                    val raw = res.body?.string().orEmpty()
                    val tokens = parseAuthTokens(JSONObject(raw))
                    tokenStore.saveTokens(tokens)
                    tokens
                }
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: WillowApiException) {
            throw e
        } catch (e: JSONException) {
            throw WillowApiException(
                statusCode = lastStatus,
                errorCode = "INVALID_RESPONSE",
                message = "Invalid JSON response from server.",
                correlationId = lastCorrelationId,
            )
        } catch (e: IOException) {
            throw WillowApiException(
                statusCode = 0,
                errorCode = "NETWORK_ERROR",
                message = e.message?.takeIf { it.isNotBlank() } ?: "Network request failed.",
                correlationId = lastCorrelationId,
            )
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
        val contentType = response.header("Content-Type").orEmpty()
        val parsed = runCatching { JSONObject(rawBody) }.getOrNull()
        val errorObj = parsed?.optJSONObject("error") ?: parsed
        val code = errorObj?.optNullableString("code")
        val isHtml = contentType.contains("text/html", ignoreCase = true) ||
            rawBody.trimStart().startsWith("<")
        val fallbackHttpMessage = "HTTP ${response.code} ${response.message}".trim()
        val message = errorObj?.optNullableString("message")
            ?: rawBody.takeIf { it.isNotBlank() && !isHtml && it.length <= MAX_RAW_ERROR_LENGTH }
            ?: fallbackHttpMessage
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
            senderId = json.optNullableString("senderId")?.takeIf { it.isNotBlank() },
            body = json.optString("body", ""),
            seq = json.optInt("seq", 0),
            createdAt = json.getString("createdAt"),
            deletedAt = json.optNullableString("deletedAt"),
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
            scope = ApiConversationScope.fromWire(json.optNullableString("scope")),
            privacyMode = ApiPrivacyMode.fromWire(json.optNullableString("privacyMode")),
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
            scope = ApiConversationScope.fromWire(json.optNullableString("scope")),
            type = json.optString("type", "DIRECT"),
            title = json.optNullableString("title"),
            organizationId = json.optNullableString("organizationId"),
            workspaceId = json.optNullableString("workspaceId"),
            privacyMode = ApiPrivacyMode.fromWire(json.optNullableString("privacyMode")),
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
        private const val MAX_RAW_ERROR_LENGTH = 240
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

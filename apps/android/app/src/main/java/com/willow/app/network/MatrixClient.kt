package com.willow.app.network

import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.Locale
import java.util.UUID

/**
 * Structured error thrown when a Matrix homeserver returns a non-2xx HTTP response
 * or an unparseable (e.g. HTML 502 gateway) payload.
 */
class MatrixException(
    val status: Int,
    val errcode: String,
    message: String,
    val retryAfterMs: Long? = null,
    val uiaSession: String? = null,
    val uiaStages: List<List<String>> = emptyList(),
) : IOException(message) {
    val isUnknownToken: Boolean get() = errcode == "M_UNKNOWN_TOKEN"
    val isRateLimited: Boolean get() = status == 429 || errcode == "M_LIMIT_EXCEEDED"
}

/**
 * Lightweight Matrix Specification v1.20 Client-Server API adapter for Willow Android.
 *
 * SECURITY NOTICE: This client sends plaintext `m.room.message` events protected by
 * HTTPS/TLS in transit ONLY. It does NOT implement Megolm/Olm end-to-end encryption
 * (E2EE) — homeserver administrators can read message contents. Never claim E2EE
 * in the UI while using this adapter. Full E2EE requires migrating to
 * `matrix-rust-sdk` (`org.matrix.rustcomponents:sdk-android`).
 */
object MatrixClient {
    const val DEFAULT_HOMESERVER = "https://web.willowchat.biz.id"
    const val STREAM_APP_ID = "1741762"
    const val DEFAULT_SYNC_TIMEOUT_MS = 30_000L

    private const val CONNECT_TIMEOUT_MS = 15_000
    private const val DEFAULT_READ_TIMEOUT_MS = 20_000
    private const val SYNC_READ_TIMEOUT_BUFFER_MS = 15_000L

    data class MatrixSession(
        val homeserverUrl: String,
        val userId: String,
        val accessToken: String,
        val deviceId: String? = null,
    ) {
        override fun toString(): String =
            "MatrixSession(homeserverUrl=$homeserverUrl, userId=$userId, deviceId=$deviceId, accessToken=***)"
    }

    /** Generates a unique transaction ID once per outbound message; reuse it on retries. */
    fun newTxnId(): String = UUID.randomUUID().toString()

    suspend fun login(
        username: String,
        password: String,
        homeserverUrl: String = DEFAULT_HOMESERVER,
        deviceId: String? = null,
        ioDispatcher: CoroutineDispatcher = Dispatchers.IO,
    ): MatrixSession = withContext(ioDispatcher) {
        val payload = JSONObject().apply {
            put("type", "m.login.password")
            put("identifier", JSONObject().apply {
                put("type", "m.id.user")
                put("user", username.trim())
            })
            put("password", password)
            put("initial_device_display_name", "Willow v6 Android")
            if (!deviceId.isNullOrBlank()) {
                put("device_id", deviceId)
            }
        }
        val res = request(homeserverUrl, "/_matrix/client/v3/login", "POST", payload)
        parseSession(homeserverUrl, res)
    }

    /**
     * Registers a new Matrix account using Matrix Spec v1.20 User-Interactive Authentication (UIA).
     *
     * Sends an initial request without `auth`; if the server responds with HTTP 401 and lists a
     * flow consisting solely of `m.login.dummy`, completes that stage automatically. Otherwise
     * throws [MatrixException] with `uiaSession` and `uiaStages` so callers can handle other flows.
     *
     * SECURITY NOTE: Allowing `m.login.dummy` without verification on Synapse permits open
     * sign-ups. Before public launch, lock Synapse to `registration_shared_secret` or
     * `registration_requires_token: true`.
     */
    suspend fun register(
        username: String,
        password: String,
        homeserverUrl: String = DEFAULT_HOMESERVER,
        deviceId: String? = null,
        ioDispatcher: CoroutineDispatcher = Dispatchers.IO,
    ): MatrixSession = withContext(ioDispatcher) {
        val cleanUser = username
            .trim()
            .removePrefix("@")
            .substringBefore(":")
            .lowercase(Locale.ROOT)
        require(cleanUser.isNotBlank()) { "Username cannot be blank" }

        val basePayload = JSONObject().apply {
            put("username", cleanUser)
            put("password", password)
            put("initial_device_display_name", "Willow v6 Android")
            if (!deviceId.isNullOrBlank()) {
                put("device_id", deviceId)
            }
        }

        val initial = executeRawRequest(
            baseUrl = homeserverUrl,
            path = "/_matrix/client/v3/register",
            method = "POST",
            body = basePayload,
            token = null,
            readTimeoutMs = DEFAULT_READ_TIMEOUT_MS,
        )

        if (initial.code in 200..299 && initial.json != null) {
            return@withContext parseSession(homeserverUrl, initial.json)
        }

        if (initial.code == 401 && initial.json != null) {
            val uiaSession = initial.json.optString("session").takeIf { it.isNotBlank() }
            val flows = parseUiaFlows(initial.json)
            val supportsDummyOnly = flows.any { it.size == 1 && it[0] == "m.login.dummy" }

            if (supportsDummyOnly) {
                val auth = JSONObject().apply {
                    put("type", "m.login.dummy")
                    if (uiaSession != null) {
                        put("session", uiaSession)
                    }
                }
                val completedPayload = JSONObject(basePayload.toString()).apply {
                    put("auth", auth)
                }
                val res = request(
                    homeserverUrl,
                    "/_matrix/client/v3/register",
                    "POST",
                    completedPayload,
                )
                return@withContext parseSession(homeserverUrl, res)
            }

            throw MatrixException(
                status = initial.code,
                errcode = initial.json.optString("errcode").ifBlank { "M_UIA_REQUIRED" },
                message = initial.json.optString("error").ifBlank {
                    "Additional authentication required to register (Matrix HTTP 401)"
                },
                retryAfterMs = initial.json.optRetryAfterMs(),
                uiaSession = uiaSession,
                uiaStages = flows,
            )
        }

        throw buildMatrixException(initial)
    }

    suspend fun logout(
        session: MatrixSession,
        ioDispatcher: CoroutineDispatcher = Dispatchers.IO,
    ): Unit = withContext(ioDispatcher) {
        request(
            session.homeserverUrl,
            "/_matrix/client/v3/logout",
            "POST",
            JSONObject(),
            session.accessToken,
        )
    }

    /**
     * Creates a private room using the `private_chat` preset so invited members do NOT
     * automatically receive creator/admin power levels (`trusted_private_chat` grants PL 100).
     */
    suspend fun createRoom(
        session: MatrixSession,
        name: String,
        inviteUserIds: List<String>,
        ioDispatcher: CoroutineDispatcher = Dispatchers.IO,
    ): String = withContext(ioDispatcher) {
        val payload = JSONObject().apply {
            put("name", name)
            put("preset", "private_chat")
            put("invite", JSONArray(inviteUserIds))
        }
        val res = request(
            session.homeserverUrl,
            "/_matrix/client/v3/createRoom",
            "POST",
            payload,
            session.accessToken,
        )
        res.getString("room_id")
    }

    /**
     * Sends a plaintext `m.room.message` event. Callers must generate [txnId] once per
     * logical message (e.g. via [newTxnId]) and pass the same value on every retry to
     * guarantee server-side idempotency.
     */
    suspend fun sendTextMessage(
        session: MatrixSession,
        roomId: String,
        body: String,
        txnId: String,
        ioDispatcher: CoroutineDispatcher = Dispatchers.IO,
    ): String = withContext(ioDispatcher) {
        require(txnId.isNotBlank()) { "txnId must not be blank" }
        val encodedRoom = URLEncoder.encode(roomId, "UTF-8")
        val encodedTxnId = URLEncoder.encode(txnId, "UTF-8")
        val payload = JSONObject().apply {
            put("msgtype", "m.text")
            put("body", body)
        }
        val res = request(
            session.homeserverUrl,
            "/_matrix/client/v3/rooms/$encodedRoom/send/m.room.message/$encodedTxnId",
            "PUT",
            payload,
            session.accessToken,
        )
        res.getString("event_id")
    }

    /**
     * Performs Matrix `/sync` long polling (default 30s) with an HTTP read timeout larger than
     * [timeoutMs] so the server can return cleanly before the socket times out.
     */
    suspend fun sync(
        session: MatrixSession,
        since: String? = null,
        timeoutMs: Long = DEFAULT_SYNC_TIMEOUT_MS,
        ioDispatcher: CoroutineDispatcher = Dispatchers.IO,
    ): JSONObject = withContext(ioDispatcher) {
        val safeTimeout = timeoutMs.coerceAtLeast(0L)
        val readTimeoutMs = (safeTimeout + SYNC_READ_TIMEOUT_BUFFER_MS)
            .coerceAtMost(Int.MAX_VALUE.toLong())
            .toInt()
        val query = buildString {
            append("?timeout=").append(safeTimeout)
            if (!since.isNullOrBlank()) {
                append("&since=").append(URLEncoder.encode(since, "UTF-8"))
            }
        }
        request(
            baseUrl = session.homeserverUrl,
            path = "/_matrix/client/v3/sync$query",
            method = "GET",
            body = null,
            token = session.accessToken,
            readTimeoutMs = readTimeoutMs,
        )
    }

    private data class RawResponse(
        val code: Int,
        val json: JSONObject?,
    )

    private fun parseSession(homeserverUrl: String, res: JSONObject): MatrixSession =
        MatrixSession(
            homeserverUrl = homeserverUrl,
            userId = res.getString("user_id"),
            accessToken = res.getString("access_token"),
            deviceId = res.optString("device_id").takeIf { it.isNotBlank() },
        )

    private fun parseUiaFlows(json: JSONObject): List<List<String>> {
        val flowsArray = json.optJSONArray("flows") ?: return emptyList()
        val result = ArrayList<List<String>>(flowsArray.length())
        for (i in 0 until flowsArray.length()) {
            val flowObj = flowsArray.optJSONObject(i) ?: continue
            val stagesArray = flowObj.optJSONArray("stages") ?: continue
            val stages = ArrayList<String>(stagesArray.length())
            for (j in 0 until stagesArray.length()) {
                val stage = stagesArray.optString(j)
                if (stage.isNotBlank()) stages.add(stage)
            }
            if (stages.isNotEmpty()) result.add(stages)
        }
        return result
    }

    private fun JSONObject.optRetryAfterMs(): Long? =
        if (has("retry_after_ms") && !isNull("retry_after_ms")) {
            optLong("retry_after_ms")
        } else {
            null
        }

    private fun buildMatrixException(raw: RawResponse): MatrixException {
        val json = raw.json
        val errcode = json?.optString("errcode").orEmpty()
        val message = json?.optString("error").orEmpty().ifBlank { "Matrix HTTP ${raw.code}" }
        val uiaSession = json?.optString("session")?.takeIf { it.isNotBlank() }
        val uiaStages = if (json != null) parseUiaFlows(json) else emptyList()
        return MatrixException(
            status = raw.code,
            errcode = errcode,
            message = message,
            retryAfterMs = json?.optRetryAfterMs(),
            uiaSession = uiaSession,
            uiaStages = uiaStages,
        )
    }

    private fun request(
        baseUrl: String,
        path: String,
        method: String,
        body: JSONObject?,
        token: String? = null,
        readTimeoutMs: Int = DEFAULT_READ_TIMEOUT_MS,
    ): JSONObject {
        val raw = executeRawRequest(baseUrl, path, method, body, token, readTimeoutMs)
        if (raw.code !in 200..299 || raw.json == null) {
            throw buildMatrixException(raw)
        }
        return raw.json
    }

    private fun executeRawRequest(
        baseUrl: String,
        path: String,
        method: String,
        body: JSONObject?,
        token: String?,
        readTimeoutMs: Int,
    ): RawResponse {
        val conn = (URL("${baseUrl.trimEnd('/')}$path").openConnection() as HttpURLConnection)
        try {
            conn.requestMethod = method
            conn.connectTimeout = CONNECT_TIMEOUT_MS
            conn.readTimeout = readTimeoutMs
            conn.setRequestProperty("Content-Type", "application/json")
            if (!token.isNullOrBlank()) {
                conn.setRequestProperty("Authorization", "Bearer $token")
            }
            if (body != null) {
                conn.doOutput = true
                conn.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val text = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }.orEmpty()
            val json = runCatching { JSONObject(text.ifBlank { "{}" }) }.getOrNull()
            return RawResponse(code = code, json = json)
        } finally {
            conn.disconnect()
        }
    }
}

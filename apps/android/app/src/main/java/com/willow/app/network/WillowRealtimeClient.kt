package com.willow.app.network

import com.willow.app.BuildConfig
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject
import java.util.Collections
import java.util.LinkedHashSet
import java.util.concurrent.TimeUnit
import kotlin.math.min

enum class RealtimeConnectionState {
    DISCONNECTED,
    CONNECTING,
    CONNECTED,
    RECONNECTING,
    SESSION_REVOKED,
}

sealed interface WillowRealtimeEvent {
    val eventId: String
    val serverTime: String

    data class MessageCreated(
        override val eventId: String,
        val conversationId: String,
        val messageId: String,
        val senderId: String?,
        val conversationSeq: Int?,
        override val serverTime: String,
    ) : WillowRealtimeEvent

    data class MessageUpdated(
        override val eventId: String,
        val conversationId: String,
        val messageId: String,
        val conversationSeq: Int?,
        override val serverTime: String,
    ) : WillowRealtimeEvent

    data class MessageDeleted(
        override val eventId: String,
        val conversationId: String,
        val messageId: String,
        val conversationSeq: Int?,
        override val serverTime: String,
    ) : WillowRealtimeEvent

    /**
     * Emitted when the gateway refuses a `conversation.subscribe` for a room the caller is not
     * permitted to read. The socket and session stay alive for all other rooms.
     */
    data class SubscriptionRefused(
        override val eventId: String,
        val conversationId: String,
        val reason: String,
        override val serverTime: String,
    ) : WillowRealtimeEvent

    /**
     * Emitted when the gateway reports `security.session_revoked`.
     * When [terminalSessionRevocation] is true (e.g. session revoked or close code 4401), the
     * client halts reconnection and clears/notifies session revocation.
     */
    data class SessionRevoked(
        override val eventId: String,
        val userId: String?,
        val sessionId: String?,
        val reason: String,
        val terminalSessionRevocation: Boolean,
        override val serverTime: String,
    ) : WillowRealtimeEvent

    data class Unknown(
        override val eventId: String,
        val type: String,
        val conversationId: String?,
        val rawPayload: String,
        override val serverTime: String,
    ) : WillowRealtimeEvent
}

/**
 * OkHttp WebSocket client for the Willow Realtime Gateway.
 *
 * Connects to `${wsUrl}` with an `Authorization: Bearer <accessToken>` upgrade header, manages
 * `conversation.subscribe` / `conversation.unsubscribe`, handles `message.created`,
 * `message.updated`, `message.deleted`, `conversation.subscription_refused` (keeping socket &
 * session open), and `security.session_revoked` (close code `4401` halts reconnect immediately),
 * with exponential backoff on transient network disconnects.
 */
class WillowRealtimeClient(
    private val wsUrl: String = BuildConfig.WILLOW_WS_URL,
    private val tokenProvider: () -> String?,
    private val httpClient: OkHttpClient = defaultWebSocketClient(),
    private val scope: CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.IO),
    private val initialBackoffMs: Long = 1_000L,
    private val maxBackoffMs: Long = 30_000L,
    private val onSessionRevoked: ((reason: String) -> Unit)? = null,
) {
    private val lock = Any()
    private val subscribedConversations = LinkedHashSet<String>()
    private val seenEventIds: MutableSet<String> = Collections.synchronizedSet(LinkedHashSet())

    private var activeSocket: WebSocket? = null
    private var reconnectJob: Job? = null
    private var shouldReconnect: Boolean = false
    private var sessionRevoked: Boolean = false
    private var currentBackoffMs: Long = initialBackoffMs

    private val _connectionState = MutableStateFlow(RealtimeConnectionState.DISCONNECTED)
    val connectionState: StateFlow<RealtimeConnectionState> = _connectionState.asStateFlow()

    private val _events = MutableSharedFlow<WillowRealtimeEvent>(extraBufferCapacity = 64)
    val events: SharedFlow<WillowRealtimeEvent> = _events.asSharedFlow()

    fun connect() {
        synchronized(lock) {
            if (activeSocket != null &&
                (_connectionState.value == RealtimeConnectionState.CONNECTED ||
                    _connectionState.value == RealtimeConnectionState.CONNECTING)
            ) {
                return
            }
            shouldReconnect = true
            sessionRevoked = false
            currentBackoffMs = initialBackoffMs
            reconnectJob?.cancel()
            reconnectJob = null
            openSocketLocked()
        }
    }

    fun disconnect() {
        val socketToClose: WebSocket?
        synchronized(lock) {
            shouldReconnect = false
            reconnectJob?.cancel()
            reconnectJob = null
            socketToClose = activeSocket
            activeSocket = null
            if (_connectionState.value != RealtimeConnectionState.SESSION_REVOKED) {
                _connectionState.value = RealtimeConnectionState.DISCONNECTED
            }
        }
        socketToClose?.close(NORMAL_CLOSE_CODE, "client disconnect")
    }

    fun subscribe(conversationId: String) {
        if (conversationId.isBlank()) return
        val socket: WebSocket?
        synchronized(lock) {
            subscribedConversations.add(conversationId)
            socket = if (_connectionState.value == RealtimeConnectionState.CONNECTED) activeSocket else null
        }
        socket?.let { sendConversationFrame(it, "conversation.subscribe", conversationId) }
    }

    fun unsubscribe(conversationId: String) {
        if (conversationId.isBlank()) return
        val socket: WebSocket?
        synchronized(lock) {
            subscribedConversations.remove(conversationId)
            socket = if (_connectionState.value == RealtimeConnectionState.CONNECTED) activeSocket else null
        }
        socket?.let { sendConversationFrame(it, "conversation.unsubscribe", conversationId) }
    }

    fun activeSubscriptions(): Set<String> = synchronized(lock) { subscribedConversations.toSet() }

    private fun openSocketLocked() {
        val token = tokenProvider()
        if (token.isNullOrBlank()) {
            shouldReconnect = false
            _connectionState.value = RealtimeConnectionState.DISCONNECTED
            return
        }

        _connectionState.value = RealtimeConnectionState.CONNECTING
        val request = Request.Builder()
            .url(normalizeWsUrl(wsUrl))
            .header("Authorization", "Bearer $token")
            .build()

        val socket = httpClient.newWebSocket(request, SocketListener())
        activeSocket = socket
    }

    private fun sendConversationFrame(socket: WebSocket, type: String, conversationId: String) {
        val frame = JSONObject().apply {
            put("type", type)
            put("payload", JSONObject().apply {
                put("conversationId", conversationId)
            })
        }
        socket.send(frame.toString())
    }

    private fun scheduleReconnectLocked() {
        if (!shouldReconnect || sessionRevoked) return
        if (reconnectJob?.isActive == true) return
        val delayMs = currentBackoffMs
        currentBackoffMs = min(currentBackoffMs * 2L, maxBackoffMs)
        _connectionState.value = RealtimeConnectionState.RECONNECTING
        reconnectJob = scope.launch {
            delay(delayMs)
            synchronized(lock) {
                reconnectJob = null
                if (shouldReconnect && !sessionRevoked && activeSocket == null) {
                    openSocketLocked()
                }
            }
        }
    }

    private fun handleSessionRevoked(reason: String, closeSocket: Boolean) {
        val shouldNotify: Boolean
        val socketToClose: WebSocket?
        synchronized(lock) {
            shouldNotify = !sessionRevoked
            sessionRevoked = true
            shouldReconnect = false
            reconnectJob?.cancel()
            reconnectJob = null
            socketToClose = if (closeSocket) activeSocket else null
            if (closeSocket) activeSocket = null
            _connectionState.value = RealtimeConnectionState.SESSION_REVOKED
        }
        socketToClose?.close(SESSION_REVOKED_CLOSE_CODE, reason.take(120))
        if (shouldNotify) {
            onSessionRevoked?.invoke(reason)
        }
    }

    private fun handleIncomingText(text: String) {
        val envelope = runCatching { JSONObject(text) }.getOrNull() ?: return
        val type = envelope.optString("type", "")
        if (type.isBlank()) return

        val eventId = envelope.optString("eventId", "")
        if (eventId.isNotBlank() && eventId != "local") {
            synchronized(seenEventIds) {
                if (!seenEventIds.add(eventId)) return
                if (seenEventIds.size > MAX_SEEN_EVENT_IDS) {
                    val oldest = seenEventIds.firstOrNull()
                    if (oldest != null) seenEventIds.remove(oldest)
                }
            }
        }

        val serverTime = envelope.optString("serverTime", "")
        val envelopeConvId = envelope.optNullableString("conversationId")
        val conversationSeq = if (envelope.has("conversationSeq") && !envelope.isNull("conversationSeq")) {
            envelope.optInt("conversationSeq")
        } else {
            null
        }
        val payload = envelope.optJSONObject("payload") ?: JSONObject()

        when (type) {
            "message.created" -> {
                val convId = payload.optNullableString("conversationId") ?: envelopeConvId ?: return
                val messageId = payload.optNullableString("messageId") ?: return
                _events.tryEmit(
                    WillowRealtimeEvent.MessageCreated(
                        eventId = eventId,
                        conversationId = convId,
                        messageId = messageId,
                        senderId = payload.optNullableString("senderId"),
                        conversationSeq = conversationSeq,
                        serverTime = serverTime,
                    )
                )
            }

            "message.updated" -> {
                val convId = payload.optNullableString("conversationId") ?: envelopeConvId ?: return
                val messageId = payload.optNullableString("messageId") ?: return
                _events.tryEmit(
                    WillowRealtimeEvent.MessageUpdated(
                        eventId = eventId,
                        conversationId = convId,
                        messageId = messageId,
                        conversationSeq = conversationSeq,
                        serverTime = serverTime,
                    )
                )
            }

            "message.deleted" -> {
                val convId = payload.optNullableString("conversationId") ?: envelopeConvId ?: return
                val messageId = payload.optNullableString("messageId") ?: return
                _events.tryEmit(
                    WillowRealtimeEvent.MessageDeleted(
                        eventId = eventId,
                        conversationId = convId,
                        messageId = messageId,
                        conversationSeq = conversationSeq,
                        serverTime = serverTime,
                    )
                )
            }

            "conversation.subscription_refused" -> {
                val convId = payload.optNullableString("conversationId") ?: envelopeConvId ?: ""
                val reason = payload.optString("reason", "not permitted")
                if (convId.isNotBlank()) {
                    synchronized(lock) {
                        subscribedConversations.remove(convId)
                    }
                }
                // Deliberately keep socket & session open — refusal is scoped to one room only.
                _events.tryEmit(
                    WillowRealtimeEvent.SubscriptionRefused(
                        eventId = eventId,
                        conversationId = convId,
                        reason = reason,
                        serverTime = serverTime,
                    )
                )
            }

            "security.session_revoked" -> {
                val userId = payload.optNullableString("userId")
                val sessionId = payload.optNullableString("sessionId")
                val reason = payload.optString("reason", "session revoked")
                val isRoomRemovalOnly = reason.lowercase() in ROOM_REMOVAL_ONLY_REASONS
                val isTerminal = !isRoomRemovalOnly

                _events.tryEmit(
                    WillowRealtimeEvent.SessionRevoked(
                        eventId = eventId,
                        userId = userId,
                        sessionId = sessionId,
                        reason = reason,
                        terminalSessionRevocation = isTerminal,
                        serverTime = serverTime,
                    )
                )

                if (isTerminal) {
                    handleSessionRevoked(reason = reason, closeSocket = false)
                }
            }

            else -> {
                _events.tryEmit(
                    WillowRealtimeEvent.Unknown(
                        eventId = eventId,
                        type = type,
                        conversationId = envelopeConvId ?: payload.optNullableString("conversationId"),
                        rawPayload = payload.toString(),
                        serverTime = serverTime,
                    )
                )
            }
        }
    }

    private inner class SocketListener : WebSocketListener() {
        override fun onOpen(webSocket: WebSocket, response: Response) {
            val toSubscribe: List<String>
            synchronized(lock) {
                if (activeSocket !== webSocket) return
                currentBackoffMs = initialBackoffMs
                _connectionState.value = RealtimeConnectionState.CONNECTED
                toSubscribe = subscribedConversations.toList()
            }
            toSubscribe.forEach { conversationId ->
                sendConversationFrame(webSocket, "conversation.subscribe", conversationId)
            }
        }

        override fun onMessage(webSocket: WebSocket, text: String) {
            if (synchronized(lock) { activeSocket !== webSocket }) return
            handleIncomingText(text)
        }

        override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
            if (code == SESSION_REVOKED_CLOSE_CODE) {
                handleSessionRevoked(
                    reason = reason.ifBlank { "session is not active" },
                    closeSocket = false,
                )
            }
            webSocket.close(code, reason)
        }

        override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
            if (code == SESSION_REVOKED_CLOSE_CODE) {
                synchronized(lock) {
                    if (activeSocket === webSocket) activeSocket = null
                }
                handleSessionRevoked(
                    reason = reason.ifBlank { "session is not active" },
                    closeSocket = false,
                )
                return
            }

            synchronized(lock) {
                if (activeSocket !== webSocket) return
                activeSocket = null
                if (sessionRevoked) {
                    _connectionState.value = RealtimeConnectionState.SESSION_REVOKED
                } else if (shouldReconnect) {
                    scheduleReconnectLocked()
                } else {
                    _connectionState.value = RealtimeConnectionState.DISCONNECTED
                }
            }
        }

        override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
            synchronized(lock) {
                if (activeSocket !== webSocket) return
                activeSocket = null
                if (sessionRevoked) {
                    _connectionState.value = RealtimeConnectionState.SESSION_REVOKED
                } else if (shouldReconnect) {
                    scheduleReconnectLocked()
                } else {
                    _connectionState.value = RealtimeConnectionState.DISCONNECTED
                }
            }
        }
    }

    companion object {
        const val NORMAL_CLOSE_CODE = 1000
        const val SESSION_REVOKED_CLOSE_CODE = 4401
        private const val MAX_SEEN_EVENT_IDS = 512
        private val ROOM_REMOVAL_ONLY_REASONS = setOf(
            "membership ended",
            "removed from conversation",
            "removed from group",
        )

        fun defaultWebSocketClient(): OkHttpClient = OkHttpClient.Builder()
            .pingInterval(25, TimeUnit.SECONDS)
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(0, TimeUnit.MILLISECONDS)
            .build()

        internal fun normalizeWsUrl(rawWsUrl: String): String {
            val trimmed = rawWsUrl.trim()
            val (httpScheme, wsScheme) = when {
                trimmed.startsWith("wss://", ignoreCase = true) -> "https://" to "wss://"
                trimmed.startsWith("ws://", ignoreCase = true) -> "http://" to "ws://"
                trimmed.startsWith("https://", ignoreCase = true) -> "https://" to "wss://"
                trimmed.startsWith("http://", ignoreCase = true) -> "http://" to "ws://"
                else -> "https://" to "wss://"
            }
            val withoutScheme = trimmed
                .removePrefix("wss://")
                .removePrefix("ws://")
                .removePrefix("https://")
                .removePrefix("http://")
            val httpUrl = (httpScheme + withoutScheme).toHttpUrl()
                .newBuilder()
                .removeAllQueryParameters("token")
                .build()
                .toString()
            return wsScheme + httpUrl.removePrefix(httpScheme)
        }
    }
}

private fun JSONObject.optNullableString(key: String): String? =
    if (!has(key) || isNull(key)) null else optString(key)

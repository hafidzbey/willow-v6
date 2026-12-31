package com.willow.app.network

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import okhttp3.OkHttpClient
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

class WillowApiClientTest {
    private lateinit var server: MockWebServer
    private lateinit var tokenStore: InMemoryAuthTokenStore
    private lateinit var apiClient: WillowApiClient

    @Before
    fun setUp() {
        server = MockWebServer()
        server.start()
        tokenStore = InMemoryAuthTokenStore(installationId = "11111111-1111-4111-8111-111111111111")
        apiClient = WillowApiClient(
            baseUrl = server.url("/v1").toString(),
            tokenStore = tokenStore,
            httpClient = OkHttpClient.Builder().build(),
        )
    }

    @After
    fun tearDown() {
        server.shutdown()
    }

    @Test
    fun otpRequestAndVerifyFlowPersistsTokensAndSendsCorrelationId() = runBlocking {
        server.enqueue(
            MockResponse()
                .setResponseCode(200)
                .addHeader("Content-Type", "application/json")
                .setBody(
                    """
                    {
                      "otpToken": "otp-tok-123",
                      "expiresAt": "2026-12-26T10:20:00.000Z",
                      "devCode": "123456"
                    }
                    """.trimIndent()
                )
        )
        server.enqueue(
            MockResponse()
                .setResponseCode(200)
                .addHeader("Content-Type", "application/json")
                .setBody(
                    """
                    {
                      "accessToken": "access-initial",
                      "refreshToken": "refresh-initial",
                      "accessTokenExpiresAt": "2026-12-26T10:35:00.000Z",
                      "refreshTokenExpiresAt": "2027-01-25T10:20:00.000Z",
                      "isNewUser": true,
                      "user": {
                        "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
                        "displayName": "Nadia",
                        "username": "nadia",
                        "photoUrl": null,
                        "bio": "Operations lead",
                        "lastSeenAt": null,
                        "isOnline": true
                      }
                    }
                    """.trimIndent()
                )
        )

        val otpResponse = apiClient.requestOtp(phone = "081234567890", country = "id")
        assertEquals("otp-tok-123", otpResponse.otpToken)
        assertEquals("123456", otpResponse.devCode)

        val verifyResult = apiClient.verifyOtp(
            otpToken = otpResponse.otpToken,
            code = "123456",
            device = DeviceInfoPayload(
                installationId = tokenStore.getInstallationId(),
                platform = "android",
                model = "Pixel 9",
            ),
        )
        assertTrue(verifyResult.isNewUser)
        assertEquals("Nadia", verifyResult.user.displayName)
        assertEquals("access-initial", tokenStore.getAccessToken())
        assertEquals("refresh-initial", tokenStore.getRefreshToken())

        val req1 = server.takeRequest()
        assertEquals("POST", req1.method)
        assertEquals("/v1/auth/otp/request", req1.path)
        assertFalse(req1.getHeader(WillowApiClient.HEADER_CORRELATION_ID).isNullOrBlank())
        assertNull(req1.getHeader("Authorization"))
        val req1Json = JSONObject(req1.body.readUtf8())
        assertEquals("081234567890", req1Json.getString("phone"))
        assertEquals("ID", req1Json.getString("country"))

        val req2 = server.takeRequest()
        assertEquals("POST", req2.method)
        assertEquals("/v1/auth/otp/verify", req2.path)
        assertFalse(req2.getHeader(WillowApiClient.HEADER_CORRELATION_ID).isNullOrBlank())
        val req2Json = JSONObject(req2.body.readUtf8())
        assertEquals("otp-tok-123", req2Json.getString("otpToken"))
        assertEquals("123456", req2Json.getString("code"))
        assertEquals("11111111-1111-4111-8111-111111111111", req2Json.getJSONObject("device").getString("installationId"))
    }

    @Test
    fun singleFlight401RefreshRotationExecutesRefreshOnceForConcurrentRequests() = runBlocking {
        tokenStore.saveTokens(
            AuthTokens(
                accessToken = "expired-access-token",
                refreshToken = "refresh-v1",
                accessTokenExpiresAt = "2026-12-26T10:00:00.000Z",
                refreshTokenExpiresAt = "2027-01-25T10:00:00.000Z",
            )
        )

        val refreshCalls = AtomicInteger(0)
        val meCalls = AtomicInteger(0)

        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                return when (request.path) {
                    "/v1/auth/refresh" -> {
                        val callNum = refreshCalls.incrementAndGet()
                        val body = JSONObject(request.body.readUtf8())
                        assertEquals("refresh-v1", body.getString("refreshToken"))
                        // Small delay so the second concurrent coroutine awaits the same mutex lock.
                        Thread.sleep(60)
                        MockResponse()
                            .setResponseCode(200)
                            .setBody(
                                """
                                {
                                  "accessToken": "fresh-access-token-$callNum",
                                  "refreshToken": "refresh-v2-$callNum",
                                  "accessTokenExpiresAt": "2026-12-26T11:00:00.000Z",
                                  "refreshTokenExpiresAt": "2027-01-25T11:00:00.000Z"
                                }
                                """.trimIndent()
                            )
                    }

                    "/v1/users/me" -> {
                        meCalls.incrementAndGet()
                        val auth = request.getHeader("Authorization")
                        if (auth == "Bearer fresh-access-token-1") {
                            MockResponse()
                                .setResponseCode(200)
                                .setBody(
                                    """
                                    {
                                      "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
                                      "displayName": "Nadia",
                                      "username": "nadia",
                                      "photoUrl": null,
                                      "bio": null,
                                      "lastSeenAt": null,
                                      "isOnline": true,
                                      "phoneE164": "+6281234567890",
                                      "language": "id",
                                      "timezone": "Asia/Jakarta"
                                    }
                                    """.trimIndent()
                                )
                        } else {
                            MockResponse()
                                .setResponseCode(401)
                                .setBody("""{"error":{"code":"UNAUTHENTICATED","message":"Access token expired"}}""")
                        }
                    }

                    else -> MockResponse().setResponseCode(404)
                }
            }
        }

        val results = listOf(
            async(Dispatchers.IO) { apiClient.getMe() },
            async(Dispatchers.IO) { apiClient.getMe() },
        ).awaitAll()

        assertEquals(2, results.size)
        assertEquals("Nadia", results[0].displayName)
        assertEquals("Nadia", results[1].displayName)
        assertEquals("Single-flight refresh must only hit /auth/refresh once", 1, refreshCalls.get())
        assertEquals("fresh-access-token-1", tokenStore.getAccessToken())
        assertEquals("refresh-v2-1", tokenStore.getRefreshToken())
        assertTrue(meCalls.get() >= 3)
    }

    @Test
    fun getConversationByIdParsesParticipantsLastMessageAndCallerCursor() = runBlocking {
        tokenStore.saveTokens(
            AuthTokens(
                accessToken = "live-token",
                refreshToken = "live-refresh",
                accessTokenExpiresAt = "2026-12-26T11:00:00.000Z",
                refreshTokenExpiresAt = "2027-01-25T11:00:00.000Z",
            )
        )

        val convId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
        server.enqueue(
            MockResponse()
                .setResponseCode(200)
                .setBody(
                    """
                    {
                      "id": "$convId",
                      "scope": "ORGANIZATION",
                      "type": "GROUP",
                      "title": "Operasional Gudang",
                      "organizationId": "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
                      "workspaceId": "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
                      "privacyMode": "AI_WORKSPACE",
                      "lastSeq": 42,
                      "createdAt": "2026-12-20T08:00:00.000Z",
                      "updatedAt": "2026-12-26T09:00:00.000Z",
                      "participants": [
                        {
                          "userId": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
                          "displayName": "Nadia",
                          "username": "nadia",
                          "photoUrl": "https://cdn.willow.id/nadia.jpg",
                          "joinedAt": "2026-12-20T08:00:00.000Z"
                        }
                      ],
                      "lastMessage": {
                        "id": "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
                        "senderId": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
                        "body": "Batch pengiriman sudah siap",
                        "seq": 42,
                        "createdAt": "2026-12-26T09:00:00.000Z"
                      },
                      "callerCursor": {
                        "lastReadSeq": 40,
                        "unread": 2
                      }
                    }
                    """.trimIndent()
                )
        )

        val detail = apiClient.getConversation(convId)
        assertEquals(convId, detail.id)
        assertEquals("Operasional Gudang", detail.title)
        assertEquals("AI_WORKSPACE", detail.privacyMode)
        assertEquals(42, detail.lastSeq)
        assertEquals(1, detail.participants.size)
        assertEquals("Nadia", detail.participants.first().displayName)
        assertEquals("Batch pengiriman sudah siap", detail.lastMessage?.body)
        assertEquals(40, detail.callerCursor?.lastReadSeq)
        assertEquals(2, detail.callerCursor?.unread)

        val req = server.takeRequest()
        assertEquals("GET", req.method)
        assertEquals("/v1/conversations/$convId", req.path)
        assertEquals("Bearer live-token", req.getHeader("Authorization"))
        assertFalse(req.getHeader(WillowApiClient.HEADER_CORRELATION_ID).isNullOrBlank())
    }

    @Test
    fun markAllNotificationsReadPostsToExpectedEndpointAndReturnsCount() = runBlocking {
        tokenStore.saveTokens(
            AuthTokens(
                accessToken = "notif-token",
                refreshToken = "notif-refresh",
                accessTokenExpiresAt = "2026-12-26T11:00:00.000Z",
                refreshTokenExpiresAt = "2027-01-25T11:00:00.000Z",
            )
        )

        server.enqueue(
            MockResponse()
                .setResponseCode(200)
                .setBody("""{"updatedCount": 7}""")
        )

        val result = apiClient.markAllNotificationsRead()
        assertEquals(7, result.updatedCount)

        val req = server.takeRequest()
        assertEquals("POST", req.method)
        assertEquals("/v1/notifications/mark-all-read", req.path)
        assertEquals("Bearer notif-token", req.getHeader("Authorization"))
        assertFalse(req.getHeader(WillowApiClient.HEADER_CORRELATION_ID).isNullOrBlank())
    }

    @Test
    fun realtimeSubscriptionRefusedKeepsSocketAndSessionOpen() = runBlocking {
        val serverSocketRef = CopyOnWriteArrayList<WebSocket>()
        val receivedClientFrames = CopyOnWriteArrayList<String>()
        val subscribeLatch = CountDownLatch(2)

        server.enqueue(
            MockResponse().withWebSocketUpgrade(object : WebSocketListener() {
                override fun onOpen(webSocket: WebSocket, response: Response) {
                    serverSocketRef.add(webSocket)
                }

                override fun onMessage(webSocket: WebSocket, text: String) {
                    receivedClientFrames.add(text)
                    val parsed = JSONObject(text)
                    val convId = parsed.getJSONObject("payload").getString("conversationId")
                    if (convId == "forbidden-room") {
                        webSocket.send(
                            """
                            {
                              "eventId": "local",
                              "type": "conversation.subscription_refused",
                              "schemaVersion": 1,
                              "serverTime": "2026-12-26T10:15:00.000Z",
                              "conversationId": "forbidden-room",
                              "payload": {
                                "conversationId": "forbidden-room",
                                "reason": "not permitted"
                              }
                            }
                            """.trimIndent()
                        )
                    } else if (convId == "allowed-room") {
                        webSocket.send(
                            """
                            {
                              "eventId": "evt-msg-1",
                              "type": "message.created",
                              "schemaVersion": 1,
                              "serverTime": "2026-12-26T10:15:01.000Z",
                              "conversationId": "allowed-room",
                              "conversationSeq": 12,
                              "payload": {
                                "conversationId": "allowed-room",
                                "messageId": "msg-100",
                                "senderId": "user-2"
                              }
                            }
                            """.trimIndent()
                        )
                    }
                    subscribeLatch.countDown()
                }

                override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                    webSocket.close(code, reason)
                }
            })
        )

        val revokedReasons = CopyOnWriteArrayList<String>()
        val testScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
        val receivedEvents = CopyOnWriteArrayList<WillowRealtimeEvent>()
        val wsHttpClient = OkHttpClient.Builder().build()

        val wsUrl = server.url("/").toString().replaceFirst("http://", "ws://")
        val realtimeClient = WillowRealtimeClient(
            wsUrl = wsUrl,
            tokenProvider = { "valid-ws-token" },
            httpClient = wsHttpClient,
            scope = testScope,
            initialBackoffMs = 50L,
            maxBackoffMs = 200L,
            onSessionRevoked = { revokedReasons.add(it) },
        )

        val collectorJob = testScope.launch {
            realtimeClient.events.collect { receivedEvents.add(it) }
        }

        try {
            realtimeClient.connect()
            withTimeout(5_000L) {
                realtimeClient.connectionState.first { it == RealtimeConnectionState.CONNECTED }
            }

            realtimeClient.subscribe("forbidden-room")
            realtimeClient.subscribe("allowed-room")
            assertTrue("Expected both subscribe frames to reach server", subscribeLatch.await(5, TimeUnit.SECONDS))

            withTimeout(5_000L) {
                while (receivedEvents.size < 2) {
                    kotlinx.coroutines.delay(25)
                }
            }

            val refused = receivedEvents.filterIsInstance<WillowRealtimeEvent.SubscriptionRefused>().firstOrNull()
            assertNotNull("Expected SubscriptionRefused event", refused)
            assertEquals("forbidden-room", refused?.conversationId)
            assertEquals("not permitted", refused?.reason)

            val created = receivedEvents.filterIsInstance<WillowRealtimeEvent.MessageCreated>().firstOrNull()
            assertNotNull("Socket must remain open and still receive events for allowed rooms", created)
            assertEquals("allowed-room", created?.conversationId)
            assertEquals("msg-100", created?.messageId)
            assertEquals(12, created?.conversationSeq)

            assertEquals(RealtimeConnectionState.CONNECTED, realtimeClient.connectionState.value)
            assertTrue("subscription_refused must NOT revoke the session", revokedReasons.isEmpty())
            assertFalse("forbidden-room should be dropped from active subscriptions", "forbidden-room" in realtimeClient.activeSubscriptions())
            assertTrue("allowed-room should remain subscribed", "allowed-room" in realtimeClient.activeSubscriptions())

            val handshake = server.takeRequest(5, TimeUnit.SECONDS)
            assertNotNull(handshake)
            assertEquals("valid-ws-token", handshake?.requestUrl?.queryParameter("token"))
        } finally {
            collectorJob.cancel()
            realtimeClient.disconnect()
            serverSocketRef.forEach { it.close(1000, "test done") }
            wsHttpClient.dispatcher.executorService.shutdown()
            wsHttpClient.connectionPool.evictAll()
            testScope.cancel()
        }
    }

    @Test
    fun realtimeSessionRevokedAndClose4401StopsReconnect() = runBlocking {
        val upgradeAttempts = AtomicInteger(0)

        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                upgradeAttempts.incrementAndGet()
                return MockResponse().withWebSocketUpgrade(object : WebSocketListener() {
                    override fun onOpen(webSocket: WebSocket, response: Response) {
                        webSocket.send(
                            """
                            {
                              "eventId": "local",
                              "type": "security.session_revoked",
                              "schemaVersion": 1,
                              "serverTime": "2026-12-26T10:16:00.000Z",
                              "payload": {
                                "userId": "user-1",
                                "sessionId": "sess-99",
                                "reason": "session revoked"
                              }
                            }
                            """.trimIndent()
                        )
                        webSocket.close(WillowRealtimeClient.SESSION_REVOKED_CLOSE_CODE, "session is not active")
                    }
                })
            }
        }

        val revokedReasons = CopyOnWriteArrayList<String>()
        val receivedEvents = CopyOnWriteArrayList<WillowRealtimeEvent>()
        val testScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

        val wsUrl = server.url("/").toString().replaceFirst("http://", "ws://")
        val realtimeClient = WillowRealtimeClient(
            wsUrl = wsUrl,
            tokenProvider = { "revoked-ws-token" },
            httpClient = OkHttpClient.Builder().build(),
            scope = testScope,
            initialBackoffMs = 30L,
            maxBackoffMs = 100L,
            onSessionRevoked = { revokedReasons.add(it) },
        )

        val collectorJob = testScope.launch {
            realtimeClient.events.collect { receivedEvents.add(it) }
        }

        try {
            realtimeClient.connect()

            withTimeout(5_000L) {
                realtimeClient.connectionState.first { it == RealtimeConnectionState.SESSION_REVOKED }
            }

            // Wait longer than multiple backoff windows to verify no reconnect is ever attempted.
            kotlinx.coroutines.delay(250)

            assertEquals(RealtimeConnectionState.SESSION_REVOKED, realtimeClient.connectionState.value)
            assertEquals("Close 4401 / session_revoked must prevent reconnects", 1, upgradeAttempts.get())
            assertEquals("onSessionRevoked callback should fire exactly once", 1, revokedReasons.size)
            assertEquals("session revoked", revokedReasons.first())

            val revokedEvent = receivedEvents.filterIsInstance<WillowRealtimeEvent.SessionRevoked>().firstOrNull()
            assertNotNull(revokedEvent)
            assertTrue(revokedEvent!!.terminalSessionRevocation)
            assertEquals("sess-99", revokedEvent.sessionId)
        } finally {
            collectorJob.cancel()
            realtimeClient.disconnect()
            testScope.cancel()
        }
    }
}

package com.willow.app.network

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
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
    private lateinit var apiHttpClient: OkHttpClient
    private lateinit var apiClient: WillowApiClient

    private fun shutdownHttpClient(client: OkHttpClient) {
        client.dispatcher.executorService.shutdown()
        client.connectionPool.evictAll()
    }

    @Before
    fun setUp() {
        server = MockWebServer()
        server.start()
        tokenStore = InMemoryAuthTokenStore(installationId = "11111111-1111-4111-8111-111111111111")
        apiHttpClient = OkHttpClient.Builder().build()
        apiClient = WillowApiClient(
            baseUrl = server.url("/v1").toString(),
            tokenStore = tokenStore,
            httpClient = apiHttpClient,
        )
    }

    @After
    fun tearDown() {
        shutdownHttpClient(apiHttpClient)
        server.shutdown()
    }

    @Test(timeout = 10_000)
    fun otpRequestAndVerifyFlowPersistsTokensAndSendsCorrelationId() = runBlocking {
        server.enqueue(
            MockResponse()
                .setResponseCode(200)
                .addHeader("Content-Type", "application/json")
                .setBody(
                    """
                    {
                      "otpToken": "otp-tok-123",
                      "expiresAt": "$FUTURE_OTP_EXPIRY",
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
                      "accessTokenExpiresAt": "$FUTURE_ACCESS_EXPIRY",
                      "refreshTokenExpiresAt": "$FUTURE_REFRESH_EXPIRY",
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

        val req1 = server.takeRequest(5, TimeUnit.SECONDS)
        assertNotNull(req1)
        assertEquals("POST", req1!!.method)
        assertEquals("/v1/auth/otp/request", req1.path)
        assertFalse(req1.getHeader(WillowApiClient.HEADER_CORRELATION_ID).isNullOrBlank())
        assertNull(req1.getHeader("Authorization"))
        val req1Json = JSONObject(req1.body.readUtf8())
        assertEquals("081234567890", req1Json.getString("phone"))
        assertEquals("ID", req1Json.getString("country"))

        val req2 = server.takeRequest(5, TimeUnit.SECONDS)
        assertNotNull(req2)
        assertEquals("POST", req2!!.method)
        assertEquals("/v1/auth/otp/verify", req2.path)
        assertFalse(req2.getHeader(WillowApiClient.HEADER_CORRELATION_ID).isNullOrBlank())
        val req2Json = JSONObject(req2.body.readUtf8())
        assertEquals("otp-tok-123", req2Json.getString("otpToken"))
        assertEquals("123456", req2Json.getString("code"))
        assertEquals("11111111-1111-4111-8111-111111111111", req2Json.getJSONObject("device").getString("installationId"))
    }

    @Test(timeout = 10_000)
    fun singleFlight401RefreshRotationExecutesRefreshOnceForConcurrentRequests() = runBlocking {
        tokenStore.saveTokens(
            AuthTokens(
                accessToken = "expired-access-token",
                refreshToken = "refresh-v1",
                accessTokenExpiresAt = PAST_ACCESS_EXPIRY,
                refreshTokenExpiresAt = FUTURE_REFRESH_EXPIRY,
            )
        )

        val bothExpired = CountDownLatch(2)
        val refreshTokensSent = CopyOnWriteArrayList<String>()
        val refreshCalls = AtomicInteger(0)
        val meCalls = AtomicInteger(0)

        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                return when (request.path) {
                    "/v1/auth/refresh" -> {
                        val callNum = refreshCalls.incrementAndGet()
                        refreshTokensSent.add(JSONObject(request.body.readUtf8()).getString("refreshToken"))
                        // Small delay so the second concurrent coroutine awaits the same mutex lock.
                        Thread.sleep(60)
                        MockResponse()
                            .setResponseCode(200)
                            .setBody(
                                """
                                {
                                  "accessToken": "fresh-access-token-$callNum",
                                  "refreshToken": "refresh-v2-$callNum",
                                  "accessTokenExpiresAt": "$FUTURE_ACCESS_EXPIRY",
                                  "refreshTokenExpiresAt": "$FUTURE_REFRESH_EXPIRY"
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
                            // Hold both initial requests until both have arrived and received 401 together.
                            bothExpired.countDown()
                            bothExpired.await(2, TimeUnit.SECONDS)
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
        assertEquals("Both initial requests must collide on 401", 0L, bothExpired.count)
        assertEquals("Single-flight refresh must only hit /auth/refresh once", 1, refreshCalls.get())
        assertEquals(listOf("refresh-v1"), refreshTokensSent.toList())
        assertEquals("fresh-access-token-1", tokenStore.getAccessToken())
        assertEquals("refresh-v2-1", tokenStore.getRefreshToken())
        assertEquals("Expected 2x 401 + 2x retry", 4, meCalls.get())
    }

    @Test(timeout = 10_000)
    fun getConversationByIdParsesParticipantsLastMessageAndCallerCursor() = runBlocking {
        tokenStore.saveTokens(
            AuthTokens(
                accessToken = "live-token",
                refreshToken = "live-refresh",
                accessTokenExpiresAt = FUTURE_ACCESS_EXPIRY,
                refreshTokenExpiresAt = FUTURE_REFRESH_EXPIRY,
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
        assertEquals(ApiConversationScope.ORGANIZATION, detail.scope)
        assertEquals(ApiPrivacyMode.AI_WORKSPACE, detail.privacyMode)
        assertEquals(42, detail.lastSeq)
        assertEquals(1, detail.participants.size)
        assertEquals("Nadia", detail.participants.first().displayName)
        assertEquals("Batch pengiriman sudah siap", detail.lastMessage?.body)
        assertEquals(40, detail.callerCursor?.lastReadSeq)
        assertEquals(2, detail.callerCursor?.unread)

        val req = server.takeRequest(5, TimeUnit.SECONDS)
        assertNotNull(req)
        assertEquals("GET", req!!.method)
        assertEquals("/v1/conversations/$convId", req.path)
        assertEquals("Bearer live-token", req.getHeader("Authorization"))
        assertFalse(req.getHeader(WillowApiClient.HEADER_CORRELATION_ID).isNullOrBlank())
    }

    @Test(timeout = 10_000)
    fun markAllNotificationsReadPostsToExpectedEndpointAndReturnsCount() = runBlocking {
        tokenStore.saveTokens(
            AuthTokens(
                accessToken = "notif-token",
                refreshToken = "notif-refresh",
                accessTokenExpiresAt = FUTURE_ACCESS_EXPIRY,
                refreshTokenExpiresAt = FUTURE_REFRESH_EXPIRY,
            )
        )

        server.enqueue(
            MockResponse()
                .setResponseCode(200)
                .setBody("""{"updatedCount": 7}""")
        )

        val result = apiClient.markAllNotificationsRead()
        assertEquals(7, result.updatedCount)

        val req = server.takeRequest(5, TimeUnit.SECONDS)
        assertNotNull(req)
        assertEquals("POST", req!!.method)
        assertEquals("/v1/notifications/mark-all-read", req.path)
        assertEquals("Bearer notif-token", req.getHeader("Authorization"))
        assertFalse(req.getHeader(WillowApiClient.HEADER_CORRELATION_ID).isNullOrBlank())
    }

    @Test(timeout = 10_000)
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

        val collectorJob = testScope.launch(start = CoroutineStart.UNDISPATCHED) {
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
            assertEquals("Bearer valid-ws-token", handshake?.getHeader("Authorization"))
            assertNull("Access token must not be sent in WS query string", handshake?.requestUrl?.queryParameter("token"))
        } finally {
            collectorJob.cancel()
            realtimeClient.disconnect()
            serverSocketRef.forEach { it.close(1000, "test done") }
            shutdownHttpClient(wsHttpClient)
            testScope.cancel()
        }
    }

    @Test(timeout = 10_000)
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
        val wsHttpClient = OkHttpClient.Builder().build()

        val wsUrl = server.url("/").toString().replaceFirst("http://", "ws://")
        val realtimeClient = WillowRealtimeClient(
            wsUrl = wsUrl,
            tokenProvider = { "revoked-ws-token" },
            httpClient = wsHttpClient,
            scope = testScope,
            initialBackoffMs = 30L,
            maxBackoffMs = 100L,
            onSessionRevoked = { revokedReasons.add(it) },
        )

        val collectorJob = testScope.launch(start = CoroutineStart.UNDISPATCHED) {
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
            shutdownHttpClient(wsHttpClient)
            testScope.cancel()
        }
    }

    @Test(timeout = 10_000)
    fun realtimeClose4401AloneStopsReconnectAndRevokesSession() = runBlocking {
        val upgradeAttempts = AtomicInteger(0)

        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                upgradeAttempts.incrementAndGet()
                return MockResponse().withWebSocketUpgrade(object : WebSocketListener() {
                    override fun onOpen(webSocket: WebSocket, response: Response) {
                        // Close with 4401 ONLY — no security.session_revoked event frame.
                        webSocket.close(WillowRealtimeClient.SESSION_REVOKED_CLOSE_CODE, "session is not active")
                    }
                })
            }
        }

        val revokedReasons = CopyOnWriteArrayList<String>()
        val receivedEvents = CopyOnWriteArrayList<WillowRealtimeEvent>()
        val testScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
        val wsHttpClient = OkHttpClient.Builder().build()

        val wsUrl = server.url("/").toString().replaceFirst("http://", "ws://")
        val realtimeClient = WillowRealtimeClient(
            wsUrl = wsUrl,
            tokenProvider = { "revoked-ws-token" },
            httpClient = wsHttpClient,
            scope = testScope,
            initialBackoffMs = 30L,
            maxBackoffMs = 100L,
            onSessionRevoked = { revokedReasons.add(it) },
        )

        val collectorJob = testScope.launch(start = CoroutineStart.UNDISPATCHED) {
            realtimeClient.events.collect { receivedEvents.add(it) }
        }

        try {
            realtimeClient.connect()

            withTimeout(5_000L) {
                realtimeClient.connectionState.first { it == RealtimeConnectionState.SESSION_REVOKED }
            }

            kotlinx.coroutines.delay(250)

            assertEquals(RealtimeConnectionState.SESSION_REVOKED, realtimeClient.connectionState.value)
            assertEquals("Close 4401 alone must prevent reconnects", 1, upgradeAttempts.get())
            assertEquals("onSessionRevoked callback should fire exactly once", 1, revokedReasons.size)
            assertEquals("session is not active", revokedReasons.first())
            assertTrue(receivedEvents.filterIsInstance<WillowRealtimeEvent.SessionRevoked>().isEmpty())
        } finally {
            collectorJob.cancel()
            realtimeClient.disconnect()
            shutdownHttpClient(wsHttpClient)
            testScope.cancel()
        }
    }

    @Test(timeout = 10_000)
    fun refreshServer500And502DoesNotClearTokensOrTriggerSessionExpired() = runBlocking {
        val expiredCount = AtomicInteger(0)
        val httpClient = OkHttpClient.Builder().build()
        val client = WillowApiClient(
            baseUrl = server.url("/v1").toString(),
            tokenStore = tokenStore,
            httpClient = httpClient,
            onSessionExpired = { expiredCount.incrementAndGet() },
        )
        tokenStore.saveTokens(
            AuthTokens(
                accessToken = "stale-access",
                refreshToken = "still-valid-refresh",
                accessTokenExpiresAt = PAST_ACCESS_EXPIRY,
                refreshTokenExpiresAt = FUTURE_REFRESH_EXPIRY,
            )
        )

        try {
            server.enqueue(MockResponse().setResponseCode(500).setBody("""{"error":{"code":"INTERNAL","message":"DB down"}}"""))
            try {
                client.refreshTokens()
                org.junit.Assert.fail("Expected WillowApiException for HTTP 500")
            } catch (e: WillowApiException) {
                assertEquals(500, e.statusCode)
            }
            assertEquals("stale-access", tokenStore.getAccessToken())
            assertEquals("still-valid-refresh", tokenStore.getRefreshToken())
            assertEquals(0, expiredCount.get())

            server.enqueue(
                MockResponse()
                    .setResponseCode(502)
                    .addHeader("Content-Type", "text/html")
                    .setBody("<html><body>502 Bad Gateway</body></html>")
            )
            try {
                client.refreshTokens()
                org.junit.Assert.fail("Expected WillowApiException for HTTP 502")
            } catch (e: WillowApiException) {
                assertEquals(502, e.statusCode)
                assertFalse(e.message.contains("<html>"))
            }
            assertEquals("stale-access", tokenStore.getAccessToken())
            assertEquals("still-valid-refresh", tokenStore.getRefreshToken())
            assertEquals(0, expiredCount.get())
        } finally {
            shutdownHttpClient(httpClient)
        }
    }

    @Test(timeout = 10_000)
    fun parallel401RequestsWhenRefreshReturns401TriggerSessionExpiredExactlyOnce() = runBlocking {
        val expiredCount = AtomicInteger(0)
        val refreshCalls = AtomicInteger(0)
        val meCalls = AtomicInteger(0)
        val allExpired = CountDownLatch(3)
        val refreshTokensSent = CopyOnWriteArrayList<String>()
        val httpClient = OkHttpClient.Builder().build()
        val client = WillowApiClient(
            baseUrl = server.url("/v1").toString(),
            tokenStore = tokenStore,
            httpClient = httpClient,
            onSessionExpired = { expiredCount.incrementAndGet() },
        )
        tokenStore.saveTokens(
            AuthTokens(
                accessToken = "expired-access",
                refreshToken = "revoked-refresh",
                accessTokenExpiresAt = PAST_ACCESS_EXPIRY,
                refreshTokenExpiresAt = FUTURE_REFRESH_EXPIRY,
            )
        )

        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                return when (request.path) {
                    "/v1/users/me" -> {
                        meCalls.incrementAndGet()
                        allExpired.countDown()
                        allExpired.await(2, TimeUnit.SECONDS)
                        MockResponse()
                            .setResponseCode(401)
                            .setBody("""{"error":{"code":"UNAUTHORIZED","message":"Expired"}}""")
                    }

                    "/v1/auth/refresh" -> {
                        refreshCalls.incrementAndGet()
                        refreshTokensSent.add(JSONObject(request.body.readUtf8()).getString("refreshToken"))
                        Thread.sleep(60)
                        MockResponse()
                            .setResponseCode(401)
                            .setBody("""{"error":{"code":"INVALID_REFRESH","message":"Revoked"}}""")
                    }

                    else -> MockResponse().setResponseCode(404)
                }
            }
        }

        try {
            val outcomes = listOf(
                async(Dispatchers.IO) { runCatching { client.getMe() } },
                async(Dispatchers.IO) { runCatching { client.getMe() } },
                async(Dispatchers.IO) { runCatching { client.getMe() } },
            ).awaitAll()

            assertTrue(outcomes.all { it.isFailure && it.exceptionOrNull() is WillowApiException })
            assertEquals("All 3 requests must collide on 401", 0L, allExpired.count)
            assertEquals("Refresh should only execute once when rejected", 1, refreshCalls.get())
            assertEquals(listOf("revoked-refresh"), refreshTokensSent.toList())
            assertEquals("Must not loop retry after refresh 401", 3, meCalls.get())
            assertEquals("onSessionExpired must fire exactly once", 1, expiredCount.get())
            assertNull(tokenStore.getAccessToken())
            assertNull(tokenStore.getRefreshToken())
        } finally {
            shutdownHttpClient(httpClient)
        }
    }

    @Test(timeout = 10_000)
    fun logoutSerializesWithRefreshAndRevokesTokenEvenWhenAccessTokenExpired() = runBlocking {
        val expiredCount = AtomicInteger(0)
        val logoutTokens = CopyOnWriteArrayList<String>()
        val httpClient = OkHttpClient.Builder().build()
        val client = WillowApiClient(
            baseUrl = server.url("/v1").toString(),
            tokenStore = tokenStore,
            httpClient = httpClient,
            onSessionExpired = { expiredCount.incrementAndGet() },
        )
        tokenStore.saveTokens(
            AuthTokens(
                accessToken = "expired-access",
                refreshToken = "refresh-v1",
                accessTokenExpiresAt = PAST_ACCESS_EXPIRY,
                refreshTokenExpiresAt = FUTURE_REFRESH_EXPIRY,
            )
        )

        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                return when (request.path) {
                    "/v1/auth/logout" -> {
                        val auth = request.getHeader("Authorization")
                        if (auth == "Bearer expired-access") {
                            MockResponse().setResponseCode(401).setBody("""{"error":{"code":"UNAUTHORIZED","message":"Expired"}}""")
                        } else {
                            val rt = JSONObject(request.body.readUtf8()).getString("refreshToken")
                            logoutTokens.add(rt)
                            MockResponse().setResponseCode(200).setBody("{}")
                        }
                    }

                    "/v1/auth/refresh" -> MockResponse()
                        .setResponseCode(200)
                        .setBody(
                            """
                            {
                              "accessToken": "fresh-access",
                              "refreshToken": "refresh-v2",
                              "accessTokenExpiresAt": "$FUTURE_ACCESS_EXPIRY",
                              "refreshTokenExpiresAt": "$FUTURE_REFRESH_EXPIRY"
                            }
                            """.trimIndent()
                        )

                    else -> MockResponse().setResponseCode(404)
                }
            }
        }

        try {
            client.logout()
            assertEquals(listOf("refresh-v2"), logoutTokens)
            assertNull(tokenStore.getAccessToken())
            assertNull(tokenStore.getRefreshToken())
            assertEquals(0, expiredCount.get())
        } finally {
            shutdownHttpClient(httpClient)
        }
    }

    @Test(timeout = 10_000)
    fun html502ErrorResponseDoesNotLeakRawHtmlIntoExceptionMessage() = runBlocking {
        server.enqueue(
            MockResponse()
                .setResponseCode(502)
                .addHeader("Content-Type", "text/html; charset=utf-8")
                .setBody("<!DOCTYPE html><html><head><title>502</title></head><body>Bad Gateway</body></html>")
        )

        try {
            apiClient.requestOtp("+6281234567890")
            org.junit.Assert.fail("Expected WillowApiException")
        } catch (e: WillowApiException) {
            assertEquals(502, e.statusCode)
            assertFalse(e.message.contains("<html", ignoreCase = true))
            assertTrue(e.message.contains("502"))
        }
    }

    @Test(timeout = 10_000)
    fun malformedJsonAndNetworkFailureWrapIntoWillowApiException() = runBlocking {
        server.enqueue(MockResponse().setResponseCode(200).setBody("not-json{{{"))
        try {
            apiClient.requestOtp("+6281234567890")
            org.junit.Assert.fail("Expected WillowApiException for malformed JSON")
        } catch (e: WillowApiException) {
            assertEquals(200, e.statusCode)
            assertEquals("INVALID_RESPONSE", e.errorCode)
        }

        val deadPortServer = MockWebServer()
        deadPortServer.start()
        val deadUrl = deadPortServer.url("/v1").toString()
        deadPortServer.shutdown()
        val offlineHttpClient = OkHttpClient.Builder().build()
        val offlineClient = WillowApiClient(
            baseUrl = deadUrl,
            tokenStore = tokenStore,
            httpClient = offlineHttpClient,
        )
        try {
            offlineClient.requestOtp("+6281234567890")
            org.junit.Assert.fail("Expected WillowApiException for network failure")
        } catch (e: WillowApiException) {
            assertEquals(0, e.statusCode)
            assertEquals("NETWORK_ERROR", e.errorCode)
        } finally {
            shutdownHttpClient(offlineHttpClient)
        }
    }

    @Test(timeout = 10_000)
    fun downloadMediaToStreamsBytesToOutputStreamAndAuthTokensRedactsToString() = runBlocking {
        val tokens = AuthTokens(
            accessToken = "super-secret-access",
            refreshToken = "super-secret-refresh",
            accessTokenExpiresAt = FUTURE_ACCESS_EXPIRY,
            refreshTokenExpiresAt = FUTURE_REFRESH_EXPIRY,
        )
        val rendered = tokens.toString()
        assertFalse(rendered.contains("super-secret-access"))
        assertFalse(rendered.contains("super-secret-refresh"))
        assertTrue(rendered.contains("accessToken=***"))
        assertTrue(rendered.contains("refreshToken=***"))

        tokenStore.saveTokens(tokens)
        val payloadBytes = "willow-streaming-media-payload".toByteArray(Charsets.UTF_8)
        server.enqueue(
            MockResponse()
                .setResponseCode(200)
                .addHeader("Content-Type", "application/octet-stream")
                .addHeader("Content-Disposition", "attachment; filename=\"test.bin\"")
                .setBody(String(payloadBytes, Charsets.UTF_8))
        )

        val out = java.io.ByteArrayOutputStream()
        val result = apiClient.downloadMediaTo("file-123", out)
        assertEquals(payloadBytes.size.toLong(), result.bytesWritten)
        assertEquals("application/octet-stream", result.contentType)
        assertEquals("attachment; filename=\"test.bin\"", result.contentDisposition)
        assertEquals("willow-streaming-media-payload", out.toString("UTF-8"))
    }

    @Test
    fun sensitiveDtosRedactSecretsAndPayloadsInToString() {
        val otp = OtpRequestResponse(otpToken = "otp-secret", expiresAt = "2027-01-01T00:00:00Z", devCode = "654321")
        assertFalse(otp.toString().contains("otp-secret"))
        assertFalse(otp.toString().contains("654321"))
        assertTrue(otp.toString().contains("otpToken=***"))
        assertTrue(otp.toString().contains("devCode=***"))

        val device = DeviceInfoPayload(installationId = "inst-1", pushToken = "fcm-super-secret")
        assertFalse(device.toString().contains("fcm-super-secret"))
        assertTrue(device.toString().contains("pushToken=***"))

        val authResult = AuthResultDto(
            tokens = AuthTokens("acc-secret", "ref-secret", "t1", "t2"),
            user = PublicUserDto("u1", "Anna", "anna", null, null, null, true),
            isNewUser = false,
        )
        assertFalse(authResult.toString().contains("acc-secret"))
        assertFalse(authResult.toString().contains("ref-secret"))

        val upload = MediaUploadRequest(
            filename = "video.mp4",
            mimeType = "video/mp4",
            base64Data = "AAAA_VERY_LARGE_BASE64_PAYLOAD_BBBB",
            sizeBytes = 3_500_000_000L,
        )
        assertFalse(upload.toString().contains("AAAA_VERY_LARGE_BASE64_PAYLOAD_BBBB"))
        assertTrue(upload.toString().contains("<redacted:"))

        val download = MediaDownloadDto(ByteArray(12), "application/octet-stream", null)
        assertTrue(download.toString().contains("<12 bytes>"))
    }

    @Test
    fun wireEnumsFailClosedToStrictestDefaults() {
        assertEquals(ApiPrivacyMode.PRIVATE_ROOM, ApiPrivacyMode.fromWire(null))
        assertEquals(ApiPrivacyMode.PRIVATE_ROOM, ApiPrivacyMode.fromWire("SOMETHING_NEW"))
        assertEquals(ApiPrivacyMode.AI_WORKSPACE, ApiPrivacyMode.fromWire("ai_workspace"))

        assertEquals(ApiConversationScope.PERSONAL, ApiConversationScope.fromWire(null))
        assertEquals(ApiConversationScope.PERSONAL, ApiConversationScope.fromWire("UNKNOWN"))
        assertEquals(ApiConversationScope.ORGANIZATION, ApiConversationScope.fromWire("ORGANIZATION"))

        assertNull(ApiGroupRole.fromWire(null))
        assertNull(ApiGroupRole.fromWire("   "))
        assertEquals(ApiGroupRole.GUEST, ApiGroupRole.fromWire("SUPERADMIN"))
        assertEquals(ApiGroupRole.ADMIN, ApiGroupRole.fromWire("admin"))
    }

    @Test
    fun conversationLastMessageParsesNullableSenderIdAndDeletedAt() = runBlocking {
        tokenStore.saveTokens(AuthTokens("t", "r", "e1", "e2"))
        server.enqueue(
            MockResponse()
                .setResponseCode(200)
                .setBody(
                    """
                    {
                      "id": "conv-1",
                      "scope": "PERSONAL",
                      "type": "DIRECT",
                      "privacyMode": "PRIVATE_ROOM",
                      "lastSeq": 5,
                      "createdAt": "2027-01-01T00:00:00Z",
                      "updatedAt": "2027-01-01T00:05:00Z",
                      "participants": [],
                      "lastMessage": {
                        "id": "msg-5",
                        "senderId": null,
                        "body": "",
                        "seq": 5,
                        "createdAt": "2027-01-01T00:05:00Z",
                        "deletedAt": "2027-01-01T00:06:00Z"
                      }
                    }
                    """.trimIndent()
                )
        )

        val detail = apiClient.getConversation("conv-1")
        assertNotNull(detail.lastMessage)
        assertNull(detail.lastMessage!!.senderId)
        assertEquals("2027-01-01T00:06:00Z", detail.lastMessage!!.deletedAt)
        assertTrue(detail.lastMessage!!.isDeleted)
    }

    @Test
    fun uploadMediaParsesSizeBytesGreaterThanIntMaxValue() = runBlocking {
        tokenStore.saveTokens(AuthTokens("t", "r", "e1", "e2"))
        val largeSize = 3_500_000_000L
        server.enqueue(
            MockResponse()
                .setResponseCode(200)
                .setBody(
                    """
                    {
                      "id": "media-big",
                      "url": "https://cdn.willow.test/big.mp4",
                      "filename": "big.mp4",
                      "mimeType": "video/mp4",
                      "sizeBytes": $largeSize,
                      "sha256": "abc123"
                    }
                    """.trimIndent()
                )
        )

        val result = apiClient.uploadMedia(
            MediaUploadRequest(
                filename = "big.mp4",
                mimeType = "video/mp4",
                sizeBytes = largeSize,
            )
        )
        assertEquals(largeSize, result.sizeBytes)
    }

    private companion object {
        const val PAST_ACCESS_EXPIRY = "2020-01-01T00:00:00.000Z"
        const val FUTURE_OTP_EXPIRY = "2099-01-01T00:10:00.000Z"
        const val FUTURE_ACCESS_EXPIRY = "2099-01-01T01:00:00.000Z"
        const val FUTURE_REFRESH_EXPIRY = "2099-02-01T00:00:00.000Z"
    }
}

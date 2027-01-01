package com.willow.app.network

import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test
import java.net.URLDecoder

class MatrixClientTest {
    private lateinit var server: MockWebServer
    private lateinit var baseUrl: String
    private lateinit var session: MatrixClient.MatrixSession

    @Before
    fun setUp() {
        server = MockWebServer()
        server.start()
        baseUrl = server.url("/").toString().trimEnd('/')
        session = MatrixClient.MatrixSession(
            homeserverUrl = baseUrl,
            userId = "@anna:willow.test",
            accessToken = "syt_super_secret_token_value",
            deviceId = "DEV_EXISTING_01",
        )
    }

    @After
    fun tearDown() {
        server.shutdown()
    }

    @Test
    fun matrixSessionToStringRedactsAccessToken() {
        val text = session.toString()
        assertFalse(text.contains("syt_super_secret_token_value"))
        assertTrue(text.contains("accessToken=***"))
        assertTrue(text.contains("@anna:willow.test"))
        assertTrue(text.contains("DEV_EXISTING_01"))
    }

    @Test
    fun createRoomUsesPrivateChatPreset() = runBlocking {
        server.enqueue(
            MockResponse()
                .setResponseCode(200)
                .setBody("""{"room_id":"!room123:willow.test"}"""),
        )

        val roomId = MatrixClient.createRoom(
            session = session,
            name = "Tim Desain",
            inviteUserIds = listOf("@rio:willow.test"),
        )

        assertEquals("!room123:willow.test", roomId)
        val req = server.takeRequest()
        assertEquals("POST", req.method)
        assertEquals("/_matrix/client/v3/createRoom", req.path)
        assertEquals("Bearer syt_super_secret_token_value", req.getHeader("Authorization"))
        val body = JSONObject(req.body.readUtf8())
        assertEquals("private_chat", body.getString("preset"))
        assertEquals("Tim Desain", body.getString("name"))
    }

    @Test
    fun nonJsonHtml502ThrowsMatrixExceptionWithoutJsonCrash() = runBlocking {
        server.enqueue(
            MockResponse()
                .setResponseCode(502)
                .setHeader("Content-Type", "text/html")
                .setBody("<html><body>502 Bad Gateway</body></html>"),
        )

        try {
            MatrixClient.sync(session)
            fail("Expected MatrixException for HTTP 502 HTML response")
        } catch (e: MatrixException) {
            assertEquals(502, e.status)
            assertEquals("", e.errcode)
            assertEquals("Matrix HTTP 502", e.message)
        }
    }

    @Test
    fun matrixErrorsPreserveStatusErrcodeAndRetryAfterMs() = runBlocking {
        server.enqueue(
            MockResponse()
                .setResponseCode(401)
                .setBody("""{"errcode":"M_UNKNOWN_TOKEN","error":"Invalid access token"}"""),
        )

        try {
            MatrixClient.sync(session)
            fail("Expected MatrixException for M_UNKNOWN_TOKEN")
        } catch (e: MatrixException) {
            assertEquals(401, e.status)
            assertEquals("M_UNKNOWN_TOKEN", e.errcode)
            assertEquals("Invalid access token", e.message)
            assertTrue(e.isUnknownToken)
            assertFalse(e.isRateLimited)
        }

        server.enqueue(
            MockResponse()
                .setResponseCode(429)
                .setBody("""{"errcode":"M_LIMIT_EXCEEDED","error":"Too Many Requests","retry_after_ms":2500}"""),
        )

        try {
            MatrixClient.sendTextMessage(session, "!room:willow.test", "Halo", "txn-rate-limit")
            fail("Expected MatrixException for M_LIMIT_EXCEEDED")
        } catch (e: MatrixException) {
            assertEquals(429, e.status)
            assertEquals("M_LIMIT_EXCEEDED", e.errcode)
            assertEquals(2500L, e.retryAfterMs)
            assertTrue(e.isRateLimited)
        }
    }

    @Test
    fun sendTextMessageReusesCallerProvidedTxnIdAcrossRetries() = runBlocking {
        val txnId = MatrixClient.newTxnId()
        server.enqueue(MockResponse().setResponseCode(502).setBody("<html>Bad Gateway</html>"))
        server.enqueue(MockResponse().setResponseCode(200).setBody("""{"event_id":"${'$'}ev1"}"""))

        try {
            MatrixClient.sendTextMessage(session, "!room:willow.test", "Halo dunia", txnId)
            fail("Expected first attempt to fail")
        } catch (e: MatrixException) {
            assertEquals(502, e.status)
        }

        val eventId = MatrixClient.sendTextMessage(session, "!room:willow.test", "Halo dunia", txnId)
        assertEquals("${'$'}ev1", eventId)

        val firstReq = server.takeRequest()
        val secondReq = server.takeRequest()
        assertEquals(firstReq.path, secondReq.path)
        assertTrue(firstReq.path!!.endsWith("/send/m.room.message/$txnId"))
    }

    @Test
    fun syncUses30SecondLongPollingByDefaultAndEncodesSince() = runBlocking {
        server.enqueue(
            MockResponse()
                .setResponseCode(200)
                .setBody("""{"next_batch":"s2_next"}"""),
        )

        val res = MatrixClient.sync(session, since = "s1/token+plus")
        assertEquals("s2_next", res.getString("next_batch"))
        val req = server.takeRequest()
        assertEquals("GET", req.method)
        assertTrue(req.path!!.startsWith("/_matrix/client/v3/sync?timeout=30000&since="))
        val encodedSince = req.path!!.substringAfter("&since=")
        assertEquals("s1/token+plus", URLDecoder.decode(encodedSince, "UTF-8"))
    }

    @Test
    fun registerLowercasesUsernameAndCompletes401DummyUiaFlow() = runBlocking {
        server.enqueue(
            MockResponse()
                .setResponseCode(401)
                .setBody(
                    """{
                        "flows": [{"stages": ["m.login.dummy"]}],
                        "params": {},
                        "session": "uia_sess_123"
                    }""",
                ),
        )
        server.enqueue(
            MockResponse()
                .setResponseCode(200)
                .setBody(
                    """{
                        "user_id": "@budi_santoso:willow.test",
                        "access_token": "syt_new_token",
                        "device_id": "DEV_02"
                    }""",
                ),
        )

        val registered = MatrixClient.register(
            username = "  @Budi_Santoso:willow.test  ",
            password = "StrongPassword123!",
            homeserverUrl = baseUrl,
            deviceId = "DEV_02",
        )

        assertEquals("@budi_santoso:willow.test", registered.userId)
        assertEquals("DEV_02", registered.deviceId)

        val req1 = server.takeRequest()
        val body1 = JSONObject(req1.body.readUtf8())
        assertEquals("budi_santoso", body1.getString("username"))
        assertEquals("DEV_02", body1.getString("device_id"))
        assertFalse(body1.has("auth"))

        val req2 = server.takeRequest()
        val body2 = JSONObject(req2.body.readUtf8())
        assertEquals("budi_santoso", body2.getString("username"))
        val auth = body2.getJSONObject("auth")
        assertEquals("m.login.dummy", auth.getString("type"))
        assertEquals("uia_sess_123", auth.getString("session"))
    }

    @Test
    fun registerThrowsMatrixExceptionWhen401RequiresUnsupportedUiaFlow() = runBlocking {
        server.enqueue(
            MockResponse()
                .setResponseCode(401)
                .setBody(
                    """{
                        "flows": [{"stages": ["m.login.recaptcha", "m.login.email.identity"]}],
                        "session": "uia_sess_cap",
                        "error": "CAPTCHA required"
                    }""",
                ),
        )

        try {
            MatrixClient.register("Alice", "secret", baseUrl)
            fail("Expected MatrixException for unsupported UIA flow")
        } catch (e: MatrixException) {
            assertEquals(401, e.status)
            assertEquals("M_UIA_REQUIRED", e.errcode)
            assertEquals("uia_sess_cap", e.uiaSession)
            assertEquals(listOf(listOf("m.login.recaptcha", "m.login.email.identity")), e.uiaStages)
            assertEquals("CAPTCHA required", e.message)
        }
    }

    @Test
    fun loginReusesDeviceIdAndLogoutPostsToLogoutEndpoint() = runBlocking {
        server.enqueue(
            MockResponse()
                .setResponseCode(200)
                .setBody(
                    """{
                        "user_id": "@anna:willow.test",
                        "access_token": "syt_relogin_token",
                        "device_id": "DEV_EXISTING_01"
                    }""",
                ),
        )
        server.enqueue(MockResponse().setResponseCode(200).setBody("{}"))

        val relogged = MatrixClient.login(
            username = "anna",
            password = "password",
            homeserverUrl = baseUrl,
            deviceId = "DEV_EXISTING_01",
        )
        assertEquals("DEV_EXISTING_01", relogged.deviceId)

        val loginReq = server.takeRequest()
        val loginBody = JSONObject(loginReq.body.readUtf8())
        assertEquals("DEV_EXISTING_01", loginBody.getString("device_id"))

        MatrixClient.logout(relogged)
        val logoutReq = server.takeRequest()
        assertEquals("POST", logoutReq.method)
        assertEquals("/_matrix/client/v3/logout", logoutReq.path)
        assertEquals("Bearer syt_relogin_token", logoutReq.getHeader("Authorization"))
    }

    @Test
    fun inMemoryMatrixSessionStorePreservesDeviceIdAfterClear() {
        val store = InMemoryMatrixSessionStore()
        assertNull(store.loadSession())
        assertNull(store.getDeviceId())

        store.saveSession(session)
        assertNotNull(store.loadSession())
        assertEquals("DEV_EXISTING_01", store.getDeviceId())

        store.clearSession()
        assertNull(store.loadSession())
        assertEquals("DEV_EXISTING_01", store.getDeviceId())
    }
}

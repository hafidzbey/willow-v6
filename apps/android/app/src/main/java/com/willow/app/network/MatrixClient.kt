package com.willow.app.network

import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.UUID

/**
 * Lightweight Matrix Specification v1.20 Client-Server API adapter for Willow Android.
 * Connects directly to https://web.willowchat.biz.id (Synapse homeserver) without
 * requiring a custom NestJS backend.
 */
object MatrixClient {
    const val DEFAULT_HOMESERVER = "https://web.willowchat.biz.id"
    const val STREAM_APP_ID = "1741762"

    data class MatrixSession(
        val homeserverUrl: String,
        val userId: String,
        val accessToken: String,
        val deviceId: String? = null,
    )

    fun login(
        username: String,
        password: String,
        homeserverUrl: String = DEFAULT_HOMESERVER,
    ): MatrixSession {
        val payload = JSONObject().apply {
            put("type", "m.login.password")
            put("identifier", JSONObject().apply {
                put("type", "m.id.user")
                put("user", username.trim())
            })
            put("password", password)
            put("initial_device_display_name", "Willow v6 Android")
        }
        val res = request(homeserverUrl, "/_matrix/client/v3/login", "POST", payload)
        return MatrixSession(
            homeserverUrl = homeserverUrl,
            userId = res.getString("user_id"),
            accessToken = res.getString("access_token"),
            deviceId = res.optString("device_id", null),
        )
    }

    fun register(
        username: String,
        password: String,
        homeserverUrl: String = DEFAULT_HOMESERVER,
    ): MatrixSession {
        val cleanUser = username.trim().removePrefix("@").substringBefore(":")
        val payload = JSONObject().apply {
            put("username", cleanUser)
            put("password", password)
            put("initial_device_display_name", "Willow v6 Android")
            put("auth", JSONObject().put("type", "m.login.dummy"))
        }
        val res = request(homeserverUrl, "/_matrix/client/v3/register", "POST", payload)
        return MatrixSession(
            homeserverUrl = homeserverUrl,
            userId = res.getString("user_id"),
            accessToken = res.getString("access_token"),
            deviceId = res.optString("device_id", null),
        )
    }

    fun createRoom(
        session: MatrixSession,
        name: String,
        inviteUserIds: List<String>,
    ): String {
        val payload = JSONObject().apply {
            put("name", name)
            put("preset", "trusted_private_chat")
            put("invite", JSONArray(inviteUserIds))
        }
        val res = request(
            session.homeserverUrl,
            "/_matrix/client/v3/createRoom",
            "POST",
            payload,
            session.accessToken,
        )
        return res.getString("room_id")
    }

    fun sendTextMessage(
        session: MatrixSession,
        roomId: String,
        body: String,
    ): String {
        val txnId = UUID.randomUUID().toString()
        val encodedRoom = URLEncoder.encode(roomId, "UTF-8")
        val payload = JSONObject().apply {
            put("msgtype", "m.text")
            put("body", body)
        }
        val res = request(
            session.homeserverUrl,
            "/_matrix/client/v3/rooms/$encodedRoom/send/m.room.message/$txnId",
            "PUT",
            payload,
            session.accessToken,
        )
        return res.getString("event_id")
    }

    fun sync(session: MatrixSession, since: String? = null): JSONObject {
        val query = buildString {
            append("?timeout=0")
            if (!since.isNullOrBlank()) {
                append("&since=").append(URLEncoder.encode(since, "UTF-8"))
            }
        }
        return request(
            session.homeserverUrl,
            "/_matrix/client/v3/sync$query",
            "GET",
            null,
            session.accessToken,
        )
    }

    private fun request(
        baseUrl: String,
        path: String,
        method: String,
        body: JSONObject?,
        token: String? = null,
    ): JSONObject {
        val conn = (URL("${baseUrl.trimEnd('/')}$path").openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 15_000
            readTimeout = 20_000
            setRequestProperty("Content-Type", "application/json")
            if (!token.isNullOrBlank()) {
                setRequestProperty("Authorization", "Bearer $token")
            }
            if (body != null) {
                doOutput = true
                outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            }
        }
        val code = conn.responseCode
        val stream = if (code in 200..299) conn.inputStream else conn.errorStream
        val text = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
        val json = if (text.isNotBlank()) JSONObject(text) else JSONObject()
        if (code !in 200..299) {
            throw IllegalStateException(json.optString("error", "Matrix HTTP $code"))
        }
        return json
    }
}

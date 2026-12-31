package com.willow.app.network

import android.content.Context
import android.content.SharedPreferences
import java.util.UUID

/**
 * Persistence contract for Willow authentication tokens and the stable per-installation UUID.
 *
 * Abstracted behind an interface so unit tests can run on the JVM with [InMemoryAuthTokenStore]
 * without requiring Android Robolectric or SharedPreferences mocks.
 */
interface AuthTokenStore {
    fun getAccessToken(): String?
    fun getRefreshToken(): String?
    fun getAccessTokenExpiresAt(): String?
    fun getRefreshTokenExpiresAt(): String?

    /** Stable UUID v4 generated once per app installation and reused across sessions. */
    fun getInstallationId(): String

    fun saveTokens(tokens: AuthTokens)

    /** Clears active session tokens while preserving the stable [getInstallationId]. */
    fun clearTokens()

    fun hasSession(): Boolean =
        !getAccessToken().isNullOrBlank() && !getRefreshToken().isNullOrBlank()
}

/**
 * SharedPreferences-backed implementation of [AuthTokenStore].
 */
class WillowAuthTokenStore(
    context: Context,
    prefsName: String = DEFAULT_PREFS_NAME,
) : AuthTokenStore {
    private val prefs: SharedPreferences =
        context.applicationContext.getSharedPreferences(prefsName, Context.MODE_PRIVATE)

    @Synchronized
    override fun getAccessToken(): String? = prefs.getString(KEY_ACCESS_TOKEN, null)

    @Synchronized
    override fun getRefreshToken(): String? = prefs.getString(KEY_REFRESH_TOKEN, null)

    @Synchronized
    override fun getAccessTokenExpiresAt(): String? = prefs.getString(KEY_ACCESS_EXPIRES_AT, null)

    @Synchronized
    override fun getRefreshTokenExpiresAt(): String? = prefs.getString(KEY_REFRESH_EXPIRES_AT, null)

    @Synchronized
    override fun getInstallationId(): String {
        val existing = prefs.getString(KEY_INSTALLATION_ID, null)
        if (!existing.isNullOrBlank()) return existing
        val generated = UUID.randomUUID().toString()
        prefs.edit().putString(KEY_INSTALLATION_ID, generated).apply()
        return generated
    }

    @Synchronized
    override fun saveTokens(tokens: AuthTokens) {
        prefs.edit()
            .putString(KEY_ACCESS_TOKEN, tokens.accessToken)
            .putString(KEY_REFRESH_TOKEN, tokens.refreshToken)
            .putString(KEY_ACCESS_EXPIRES_AT, tokens.accessTokenExpiresAt)
            .putString(KEY_REFRESH_EXPIRES_AT, tokens.refreshTokenExpiresAt)
            .apply()
    }

    @Synchronized
    override fun clearTokens() {
        prefs.edit()
            .remove(KEY_ACCESS_TOKEN)
            .remove(KEY_REFRESH_TOKEN)
            .remove(KEY_ACCESS_EXPIRES_AT)
            .remove(KEY_REFRESH_EXPIRES_AT)
            .apply()
    }

    companion object {
        const val DEFAULT_PREFS_NAME = "willow_auth_tokens"
        private const val KEY_ACCESS_TOKEN = "access_token"
        private const val KEY_REFRESH_TOKEN = "refresh_token"
        private const val KEY_ACCESS_EXPIRES_AT = "access_token_expires_at"
        private const val KEY_REFRESH_EXPIRES_AT = "refresh_token_expires_at"
        private const val KEY_INSTALLATION_ID = "installation_id"
    }
}

/**
 * Thread-safe in-memory [AuthTokenStore] for unit tests and ephemeral sessions.
 */
class InMemoryAuthTokenStore(
    initialTokens: AuthTokens? = null,
    private val installationId: String = UUID.randomUUID().toString(),
) : AuthTokenStore {
    private var accessToken: String? = initialTokens?.accessToken
    private var refreshToken: String? = initialTokens?.refreshToken
    private var accessTokenExpiresAt: String? = initialTokens?.accessTokenExpiresAt
    private var refreshTokenExpiresAt: String? = initialTokens?.refreshTokenExpiresAt

    @Synchronized
    override fun getAccessToken(): String? = accessToken

    @Synchronized
    override fun getRefreshToken(): String? = refreshToken

    @Synchronized
    override fun getAccessTokenExpiresAt(): String? = accessTokenExpiresAt

    @Synchronized
    override fun getRefreshTokenExpiresAt(): String? = refreshTokenExpiresAt

    @Synchronized
    override fun getInstallationId(): String = installationId

    @Synchronized
    override fun saveTokens(tokens: AuthTokens) {
        accessToken = tokens.accessToken
        refreshToken = tokens.refreshToken
        accessTokenExpiresAt = tokens.accessTokenExpiresAt
        refreshTokenExpiresAt = tokens.refreshTokenExpiresAt
    }

    @Synchronized
    override fun clearTokens() {
        accessToken = null
        refreshToken = null
        accessTokenExpiresAt = null
        refreshTokenExpiresAt = null
    }
}

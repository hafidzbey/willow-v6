package com.willow.app.network

import android.content.Context
import android.content.SharedPreferences
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Persistence contract for Willow authentication tokens and the stable per-installation UUID.
 *
 * Abstracted behind an interface so unit tests can run on the JVM with [InMemoryAuthTokenStore]
 * without requiring Android Robolectric or Keystore mocks.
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
 * Android Keystore-backed AES-256-GCM encrypted implementation of [AuthTokenStore].
 * Stores access and refresh tokens encrypted at rest with zero external dependencies (minSdk 26).
 */
class WillowAuthTokenStore(
    context: Context,
    prefsName: String = DEFAULT_PREFS_NAME,
    private val keyAlias: String = DEFAULT_KEY_ALIAS,
) : AuthTokenStore {
    private val prefs: SharedPreferences =
        context.applicationContext.getSharedPreferences(prefsName, Context.MODE_PRIVATE)

    @Synchronized
    override fun getAccessToken(): String? = readEncrypted(KEY_ACCESS_TOKEN)

    @Synchronized
    override fun getRefreshToken(): String? = readEncrypted(KEY_REFRESH_TOKEN)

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
            .putString(KEY_ACCESS_TOKEN, encrypt(tokens.accessToken))
            .putString(KEY_REFRESH_TOKEN, encrypt(tokens.refreshToken))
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

    private fun readEncrypted(key: String): String? {
        val encoded = prefs.getString(key, null) ?: return null
        return runCatching { decrypt(encoded) }.getOrNull()
    }

    private fun getOrCreateSecretKey(): SecretKey {
        val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        val existing = keyStore.getKey(keyAlias, null) as? SecretKey
        if (existing != null) return existing

        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
        val spec = KeyGenParameterSpec.Builder(
            keyAlias,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        generator.init(spec)
        return generator.generateKey()
    }

    private fun encrypt(plaintext: String): String {
        val cipher = Cipher.getInstance(AES_GCM_TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateSecretKey())
        val iv = cipher.iv
        val ciphertext = cipher.doFinal(plaintext.toByteArray(Charsets.UTF_8))
        val combined = ByteArray(iv.size + ciphertext.size)
        System.arraycopy(iv, 0, combined, 0, iv.size)
        System.arraycopy(ciphertext, 0, combined, iv.size, ciphertext.size)
        return Base64.encodeToString(combined, Base64.NO_WRAP)
    }

    private fun decrypt(encoded: String): String {
        val combined = Base64.decode(encoded, Base64.NO_WRAP)
        require(combined.size > GCM_IV_LENGTH_BYTES) { "Invalid encrypted token payload" }
        val iv = combined.copyOfRange(0, GCM_IV_LENGTH_BYTES)
        val ciphertext = combined.copyOfRange(GCM_IV_LENGTH_BYTES, combined.size)
        val cipher = Cipher.getInstance(AES_GCM_TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, getOrCreateSecretKey(), GCMParameterSpec(GCM_TAG_LENGTH_BITS, iv))
        return String(cipher.doFinal(ciphertext), Charsets.UTF_8)
    }

    companion object {
        const val DEFAULT_PREFS_NAME = "willow_auth_tokens_enc"
        const val DEFAULT_KEY_ALIAS = "willow_auth_tokens_key_v1"
        private const val ANDROID_KEYSTORE = "AndroidKeyStore"
        private const val AES_GCM_TRANSFORMATION = "AES/GCM/NoPadding"
        private const val GCM_IV_LENGTH_BYTES = 12
        private const val GCM_TAG_LENGTH_BITS = 128
        private const val KEY_ACCESS_TOKEN = "access_token_enc"
        private const val KEY_REFRESH_TOKEN = "refresh_token_enc"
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

package com.willow.app.network

import android.content.Context
import android.content.SharedPreferences
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONObject
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Persistence contract for [MatrixClient.MatrixSession] and its reusable `device_id`.
 *
 * Clearing the session revokes locally stored tokens while keeping `device_id` intact so
 * subsequent logins reuse the same device record on Synapse instead of creating duplicates.
 */
interface MatrixSessionStore {
    fun loadSession(): MatrixClient.MatrixSession?
    fun saveSession(session: MatrixClient.MatrixSession)
    fun getDeviceId(): String?
    fun clearSession()
}

/**
 * Android Keystore-backed AES-256-GCM encrypted store for Matrix session credentials.
 * Uses only platform APIs (available since API 23; app minSdk is 26) with no extra deps.
 */
class EncryptedMatrixSessionStore(
    context: Context,
    prefsName: String = DEFAULT_PREFS_NAME,
    private val keyAlias: String = DEFAULT_KEY_ALIAS,
) : MatrixSessionStore {
    private val prefs: SharedPreferences =
        context.applicationContext.getSharedPreferences(prefsName, Context.MODE_PRIVATE)

    @Synchronized
    override fun loadSession(): MatrixClient.MatrixSession? {
        val encoded = prefs.getString(KEY_ENCRYPTED_SESSION, null) ?: return null
        return runCatching {
            val plaintext = decrypt(encoded)
            val json = JSONObject(plaintext)
            val homeserverUrl = json.optString("homeserverUrl")
            val userId = json.optString("userId")
            val accessToken = json.optString("accessToken")
            val deviceId = json.optString("deviceId").takeIf { it.isNotBlank() }
                ?: prefs.getString(KEY_DEVICE_ID, null)
            if (homeserverUrl.isBlank() || userId.isBlank() || accessToken.isBlank()) {
                null
            } else {
                MatrixClient.MatrixSession(
                    homeserverUrl = homeserverUrl,
                    userId = userId,
                    accessToken = accessToken,
                    deviceId = deviceId,
                )
            }
        }.getOrNull()
    }

    @Synchronized
    override fun saveSession(session: MatrixClient.MatrixSession) {
        val json = JSONObject().apply {
            put("homeserverUrl", session.homeserverUrl)
            put("userId", session.userId)
            put("accessToken", session.accessToken)
            if (!session.deviceId.isNullOrBlank()) {
                put("deviceId", session.deviceId)
            }
        }
        val encrypted = encrypt(json.toString())
        prefs.edit().apply {
            putString(KEY_ENCRYPTED_SESSION, encrypted)
            if (!session.deviceId.isNullOrBlank()) {
                putString(KEY_DEVICE_ID, session.deviceId)
            }
            apply()
        }
    }

    @Synchronized
    override fun getDeviceId(): String? =
        prefs.getString(KEY_DEVICE_ID, null)?.takeIf { it.isNotBlank() }

    @Synchronized
    override fun clearSession() {
        prefs.edit().remove(KEY_ENCRYPTED_SESSION).apply()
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
        require(combined.size > GCM_IV_LENGTH_BYTES) { "Invalid encrypted session payload" }
        val iv = combined.copyOfRange(0, GCM_IV_LENGTH_BYTES)
        val ciphertext = combined.copyOfRange(GCM_IV_LENGTH_BYTES, combined.size)
        val cipher = Cipher.getInstance(AES_GCM_TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, getOrCreateSecretKey(), GCMParameterSpec(GCM_TAG_LENGTH_BITS, iv))
        return String(cipher.doFinal(ciphertext), Charsets.UTF_8)
    }

    companion object {
        const val DEFAULT_PREFS_NAME = "willow_matrix_session_enc"
        const val DEFAULT_KEY_ALIAS = "willow_matrix_session_key_v1"
        private const val ANDROID_KEYSTORE = "AndroidKeyStore"
        private const val AES_GCM_TRANSFORMATION = "AES/GCM/NoPadding"
        private const val GCM_IV_LENGTH_BYTES = 12
        private const val GCM_TAG_LENGTH_BITS = 128
        private const val KEY_ENCRYPTED_SESSION = "encrypted_session"
        private const val KEY_DEVICE_ID = "device_id"
    }
}

/**
 * Thread-safe in-memory [MatrixSessionStore] for JVM unit tests and ephemeral previews.
 */
class InMemoryMatrixSessionStore(
    initialSession: MatrixClient.MatrixSession? = null,
) : MatrixSessionStore {
    private var session: MatrixClient.MatrixSession? = initialSession
    private var deviceId: String? = initialSession?.deviceId

    @Synchronized
    override fun loadSession(): MatrixClient.MatrixSession? = session

    @Synchronized
    override fun saveSession(session: MatrixClient.MatrixSession) {
        this.session = session
        if (!session.deviceId.isNullOrBlank()) {
            this.deviceId = session.deviceId
        }
    }

    @Synchronized
    override fun getDeviceId(): String? = deviceId

    @Synchronized
    override fun clearSession() {
        session = null
    }
}

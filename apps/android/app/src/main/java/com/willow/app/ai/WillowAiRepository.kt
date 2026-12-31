package com.willow.app.ai

import android.graphics.Bitmap
import android.util.Log
import com.google.firebase.Firebase
import com.google.firebase.ai.GenerativeModel
import com.google.firebase.ai.ai
import com.google.firebase.ai.type.Content
import com.google.firebase.ai.type.ImagePart
import com.google.firebase.ai.type.QuotaExceededException
import com.google.firebase.ai.type.RequestTimeoutException
import com.google.firebase.ai.type.ResponseModality
import com.google.firebase.ai.type.ServerException
import com.google.firebase.ai.type.ThinkingLevel
import com.google.firebase.ai.type.content
import com.google.firebase.ai.type.generationConfig
import com.google.firebase.ai.type.thinkingConfig
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withTimeout

private const val TAG = "WillowAiRepo"
private const val PRIMARY_TIMEOUT_MS = 25_000L
private const val FALLBACK_TIMEOUT_MS = 35_000L
private const val IMAGE_TIMEOUT_MS = 60_000L

private val TRANSIENT_HTTP_REGEX = Regex("\\b(?:429|503|504)\\b")
private val NON_TRANSIENT_HTTP_REGEX = Regex("\\b(?:400|401|403)\\b")
private val TRANSIENT_PHRASES = listOf(
    "unavailable",
    "overloaded",
    "high demand",
    "resource exhausted",
    "resource_exhausted",
    "quota",
    "rate limit",
    "too many requests",
    "deadline exceeded",
)

sealed interface AiTextState {
    data object Idle : AiTextState
    data object Loading : AiTextState
    data class Streaming(val text: String) : AiTextState
    data class Success(val text: String) : AiTextState
    data class Error(val message: String) : AiTextState
}

sealed interface AiImageState {
    data object Idle : AiImageState
    data object Loading : AiImageState
    data class Success(val bitmap: Bitmap) : AiImageState
    data class Error(val message: String) : AiImageState
}

/**
 * Routes all generative AI features through Firebase AI Logic (Gemini + App Check).
 * Uses gemini-4-hydrogen (ThinkingLevel.LOW) with automatic failover to
 * gemini-3.5-flash-lite (ThinkingLevel.MINIMAL) on transient errors only.
 */
object WillowAiRepository {
    private fun createTextModel(
        modelName: String,
        level: ThinkingLevel,
        systemInstructionText: String? = null,
    ): GenerativeModel = Firebase.ai.generativeModel(
        modelName = modelName,
        generationConfig = generationConfig {
            thinkingConfig = thinkingConfig {
                thinkingLevel = level
            }
        },
        systemInstruction = systemInstructionText?.let { content("system") { text(it) } },
    )

    private val primaryModel by lazy {
        createTextModel("gemini-4-hydrogen", ThinkingLevel.LOW)
    }

    private val fallbackModel by lazy {
        createTextModel("gemini-3.5-flash-lite", ThinkingLevel.MINIMAL)
    }

    private val imageModel by lazy {
        Firebase.ai.generativeModel(
            modelName = "gemini-nano-banana-2.1",
            generationConfig = generationConfig {
                responseModalities = listOf(ResponseModality.IMAGE)
            },
        )
    }

    private fun isTransientFailure(e: Exception): Boolean {
        if (e is RequestTimeoutException || e is QuotaExceededException) return true
        if (e is ServerException) {
            val msg = e.message.orEmpty().lowercase()
            if ("app check" in msg || NON_TRANSIENT_HTTP_REGEX.containsMatchIn(msg)) return false
            return TRANSIENT_HTTP_REGEX.containsMatchIn(msg) || TRANSIENT_PHRASES.any { it in msg }
        }
        return false
    }

    private suspend fun <T> runWithFallback(
        primary: GenerativeModel = primaryModel,
        fallback: GenerativeModel = fallbackModel,
        block: suspend (GenerativeModel) -> T,
    ): T {
        try {
            return withTimeout(PRIMARY_TIMEOUT_MS) { block(primary) }
        } catch (e: TimeoutCancellationException) {
            currentCoroutineContext().ensureActive()
            Log.w(TAG, "Primary model timed out after ${PRIMARY_TIMEOUT_MS}ms; falling back", e)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            if (!isTransientFailure(e)) throw e
            Log.w(TAG, "Primary model transient failure; falling back", e)
        }
        return withTimeout(FALLBACK_TIMEOUT_MS) { block(fallback) }
    }

    suspend fun streamPrompt(
        prompt: String,
        systemInstruction: String? = null,
        onChunk: (String) -> Unit,
    ): String {
        val primary = if (systemInstruction != null) {
            createTextModel("gemini-4-hydrogen", ThinkingLevel.LOW, systemInstruction)
        } else primaryModel
        val fallback = if (systemInstruction != null) {
            createTextModel("gemini-3.5-flash-lite", ThinkingLevel.MINIMAL, systemInstruction)
        } else fallbackModel

        return runWithFallback(primary, fallback) { model ->
            val buffer = StringBuilder()
            model.generateContentStream(prompt).collect { chunk ->
                val delta = chunk.text
                if (!delta.isNullOrEmpty()) {
                    buffer.append(delta)
                    onChunk(buffer.toString())
                }
            }
            buffer.toString()
        }
    }

    suspend fun streamChatTurn(
        history: List<Content>,
        userMessage: String,
        systemInstruction: String,
        onChunk: (String) -> Unit,
    ): String {
        val primary = createTextModel("gemini-4-hydrogen", ThinkingLevel.LOW, systemInstruction)
        val fallback = createTextModel("gemini-3.5-flash-lite", ThinkingLevel.MINIMAL, systemInstruction)

        return runWithFallback(primary, fallback) { model ->
            val chat = model.startChat(history = history)
            val buffer = StringBuilder()
            chat.sendMessageStream(userMessage).collect { chunk ->
                val delta = chunk.text
                if (!delta.isNullOrEmpty()) {
                    buffer.append(delta)
                    onChunk(buffer.toString())
                }
            }
            buffer.toString()
        }
    }

    suspend fun generateQuickReplies(conversationContext: String): List<String> {
        val prompt = """
            Berikan tepat 3 saran balasan singkat dalam Bahasa Indonesia (maksimal 6 kata per balasan)
            untuk membalas pesan terakhir dalam konteks percakapan berikut.
            Tulis satu balasan per baris tanpa nomor atau tanda kutip.

            Konteks:
            $conversationContext
        """.trimIndent()
        val raw = runWithFallback(fallbackModel, primaryModel) { model ->
            model.generateContent(prompt).text.orEmpty()
        }
        return raw.lines()
            .map { it.trim().removePrefix("-").removePrefix("•").trim() }
            .filter { it.isNotBlank() }
            .take(3)
    }

    suspend fun translateText(text: String, targetLanguage: String = "Bahasa Inggris"): String {
        val prompt = "Terjemahkan teks berikut ke $targetLanguage secara alami tanpa penjelasan tambahan:\n\n$text"
        return runWithFallback(fallbackModel, primaryModel) { model ->
            model.generateContent(prompt).text.orEmpty().trim()
        }
    }

    suspend fun generateImage(prompt: String): Bitmap {
        return withTimeout(IMAGE_TIMEOUT_MS) {
            val response = imageModel.generateContent(prompt)
            val imagePart = response.candidates.firstOrNull()
                ?.content?.parts?.filterIsInstance<ImagePart>()
                ?.firstOrNull()
            imagePart?.image ?: throw IllegalStateException("Model tidak mengembalikan gambar.")
        }
    }
}

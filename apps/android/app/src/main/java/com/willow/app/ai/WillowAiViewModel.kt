package com.willow.app.ai

import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.google.firebase.ai.type.Content
import com.google.firebase.ai.type.content
import com.willow.app.data.SuperAppData
import com.willow.app.model.AiAgentPreset
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

private const val TAG = "WillowAiViewModel"

data class AiChatMessage(
    val id: String,
    val isUser: Boolean,
    val text: String,
    val streaming: Boolean = false,
)

data class WillowAiUiState(
    val activeAgent: AiAgentPreset = SuperAppData.aiAgentPresets.first(),
    val chatMessages: List<AiChatMessage> = listOf(
        AiChatMessage(
            id = "welcome-ai",
            isUser = false,
            text = "Halo! Saya Asisten AI Willow yang ditenagai Gemini melalui Firebase AI Logic. Tanyakan ringkasan, terjemahan, draf balasan, atau ide kerja tim Anda.",
        )
    ),
    val chatBusy: Boolean = false,
    val chatError: String? = null,
    val summaryState: AiTextState = AiTextState.Idle,
    val qaState: AiTextState = AiTextState.Idle,
    val quickReplies: List<String> = emptyList(),
    val quickRepliesLoading: Boolean = false,
    val quickRepliesError: String? = null,
    val imageState: AiImageState = AiImageState.Idle,
)

class WillowAiViewModel : ViewModel() {
    private val _uiState = MutableStateFlow(WillowAiUiState())
    val uiState: StateFlow<WillowAiUiState> = _uiState.asStateFlow()

    private val history = mutableListOf<Content>()

    fun selectAgent(preset: AiAgentPreset) {
        history.clear()
        _uiState.update {
            it.copy(
                activeAgent = preset,
                chatError = null,
                chatMessages = listOf(
                    AiChatMessage(
                        id = "agent-${preset.id}-${System.currentTimeMillis()}",
                        isUser = false,
                        text = "Mode **${preset.name}** aktif (${preset.role}). Silakan kirim pertanyaan atau instruksi Anda.",
                    )
                ),
            )
        }
    }

    fun clearChat() {
        history.clear()
        selectAgent(_uiState.value.activeAgent)
    }

    fun sendChat(userText: String, aiDisabledReason: String?) {
        val trimmed = userText.trim()
        if (trimmed.isEmpty() || _uiState.value.chatBusy) return
        if (aiDisabledReason != null) {
            _uiState.update { it.copy(chatError = aiDisabledReason) }
            return
        }

        val userMsgId = "u-${System.currentTimeMillis()}"
        val botMsgId = "b-${System.currentTimeMillis() + 1}"
        val agent = _uiState.value.activeAgent

        _uiState.update {
            it.copy(
                chatBusy = true,
                chatError = null,
                chatMessages = it.chatMessages +
                    AiChatMessage(userMsgId, true, trimmed) +
                    AiChatMessage(botMsgId, false, "", streaming = true),
            )
        }

        viewModelScope.launch {
            try {
                val reply = WillowAiRepository.streamChatTurn(
                    history = history.toList(),
                    userMessage = trimmed,
                    systemInstruction = agent.systemPrompt,
                    onChunk = { accumulated ->
                        _uiState.update { state ->
                            state.copy(
                                chatMessages = state.chatMessages.map { m ->
                                    if (m.id == botMsgId) m.copy(text = accumulated, streaming = true) else m
                                }
                            )
                        }
                    },
                )
                if (reply.isNotBlank()) {
                    history.add(content("user") { text(trimmed) })
                    history.add(content("model") { text(reply) })
                    _uiState.update { state ->
                        state.copy(
                            chatBusy = false,
                            chatMessages = state.chatMessages.map { m ->
                                if (m.id == botMsgId) m.copy(text = reply, streaming = false) else m
                            },
                        )
                    }
                } else {
                    _uiState.update { state ->
                        state.copy(
                            chatBusy = false,
                            chatError = "Model mengembalikan respons kosong.",
                            chatMessages = state.chatMessages.filterNot { it.id == botMsgId },
                        )
                    }
                }
            } catch (e: TimeoutCancellationException) {
                Log.e(TAG, "AI chat timed out", e)
                _uiState.update { state ->
                    state.copy(
                        chatBusy = false,
                        chatError = "Waktu tunggu habis. Silakan coba lagi.",
                        chatMessages = state.chatMessages.filterNot { it.id == botMsgId },
                    )
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.e(TAG, "AI chat failed", e)
                _uiState.update { state ->
                    state.copy(
                        chatBusy = false,
                        chatError = e.localizedMessage ?: "Gagal menghubungi Gemini AI.",
                        chatMessages = state.chatMessages.filterNot { it.id == botMsgId },
                    )
                }
            }
        }
    }

    fun summarizeConversation(title: String, transcript: String, unreadOnly: Boolean, aiDisabledReason: String?) {
        if (aiDisabledReason != null) {
            _uiState.update { it.copy(summaryState = AiTextState.Error(aiDisabledReason)) }
            return
        }
        val mode = if (unreadOnly) "pesan-pesan terbaru / belum dibaca" else "seluruh percakapan"
        val prompt = """
            Ringkas $mode dari ruang "$title" dalam Bahasa Indonesia yang terstruktur:
            - Poin Utama
            - Keputusan
            - Tugas / Tindak Lanjut
            - Risiko atau Pertanyaan Terbuka
            Hanya gunakan fakta dari transkrip. Jika tidak ada data, tulis "Tidak disebutkan".

            Transkrip:
            $transcript
        """.trimIndent()
        _uiState.update { it.copy(summaryState = AiTextState.Loading) }
        viewModelScope.launch {
            try {
                val result = WillowAiRepository.streamPrompt(
                    prompt = prompt,
                    onChunk = { chunk ->
                        _uiState.update { it.copy(summaryState = AiTextState.Streaming(chunk)) }
                    },
                )
                _uiState.update {
                    it.copy(
                        summaryState = if (result.isNotBlank()) AiTextState.Success(result)
                        else AiTextState.Error("Ringkasan kosong.")
                    )
                }
            } catch (e: TimeoutCancellationException) {
                _uiState.update { it.copy(summaryState = AiTextState.Error("Ringkasan melewati batas waktu. Coba lagi.")) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.e(TAG, "Summarization failed", e)
                _uiState.update { it.copy(summaryState = AiTextState.Error(e.localizedMessage ?: "Gagal meringkas percakapan.")) }
            }
        }
    }

    fun askWorkspaceKnowledge(question: String, contextDocs: String, aiDisabledReason: String?) {
        if (question.isBlank()) return
        if (aiDisabledReason != null) {
            _uiState.update { it.copy(qaState = AiTextState.Error(aiDisabledReason)) }
            return
        }
        val prompt = """
            Jawab pertanyaan berikut dalam Bahasa Indonesia HANYA berdasarkan dokumen & percakapan workspace yang disediakan.
            Jika bukti tidak cukup, jawab dengan jujur bahwa informasi tidak ditemukan.

            Dokumen & Konteks:
            $contextDocs

            Pertanyaan: $question
        """.trimIndent()
        _uiState.update { it.copy(qaState = AiTextState.Loading) }
        viewModelScope.launch {
            try {
                val result = WillowAiRepository.streamPrompt(
                    prompt = prompt,
                    onChunk = { chunk -> _uiState.update { it.copy(qaState = AiTextState.Streaming(chunk)) } },
                )
                _uiState.update {
                    it.copy(qaState = if (result.isNotBlank()) AiTextState.Success(result) else AiTextState.Error("Jawaban kosong."))
                }
            } catch (e: TimeoutCancellationException) {
                _uiState.update { it.copy(qaState = AiTextState.Error("Waktu tunggu habis. Coba lagi.")) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.e(TAG, "Knowledge QA failed", e)
                _uiState.update { it.copy(qaState = AiTextState.Error(e.localizedMessage ?: "Gagal memproses pertanyaan AI.")) }
            }
        }
    }

    fun loadSmartReplies(conversationContext: String, aiDisabledReason: String?) {
        if (aiDisabledReason != null) {
            _uiState.update { it.copy(quickRepliesError = aiDisabledReason) }
            return
        }
        _uiState.update { it.copy(quickRepliesLoading = true, quickRepliesError = null) }
        viewModelScope.launch {
            try {
                val replies = WillowAiRepository.generateQuickReplies(conversationContext)
                _uiState.update { it.copy(quickReplies = replies, quickRepliesLoading = false) }
            } catch (e: TimeoutCancellationException) {
                _uiState.update { it.copy(quickRepliesLoading = false, quickRepliesError = "Smart reply melewati batas waktu.") }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.e(TAG, "Quick replies failed", e)
                _uiState.update { it.copy(quickRepliesLoading = false, quickRepliesError = e.localizedMessage ?: "Gagal membuat saran balasan.") }
            }
        }
    }

    fun clearQuickReplies() {
        _uiState.update { it.copy(quickReplies = emptyList(), quickRepliesError = null) }
    }

    fun translateMessage(
        text: String,
        targetLanguage: String,
        onResult: (String) -> Unit,
        onError: (String) -> Unit,
    ) {
        viewModelScope.launch {
            try {
                val translated = WillowAiRepository.translateText(text, targetLanguage)
                if (translated.isNotBlank()) onResult(translated)
                else onError("Terjemahan kosong.")
            } catch (e: TimeoutCancellationException) {
                onError("Terjemahan melewati batas waktu.")
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.e(TAG, "Translation failed", e)
                onError(e.localizedMessage ?: "Gagal menerjemahkan pesan.")
            }
        }
    }

    fun generateStickerOrAvatar(prompt: String, styleLabel: String) {
        if (prompt.isBlank()) return
        val fullPrompt = "Buat $styleLabel bergaya modern, bersih, berkualitas tinggi untuk aplikasi pesan Willow: $prompt"
        _uiState.update { it.copy(imageState = AiImageState.Loading) }
        viewModelScope.launch {
            try {
                val bitmap = WillowAiRepository.generateImage(fullPrompt)
                _uiState.update { it.copy(imageState = AiImageState.Success(bitmap)) }
            } catch (e: TimeoutCancellationException) {
                _uiState.update { it.copy(imageState = AiImageState.Error("Pembuatan gambar melewati batas waktu 60 detik.")) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.e(TAG, "Image generation failed", e)
                _uiState.update { it.copy(imageState = AiImageState.Error(e.localizedMessage ?: "Gagal membuat gambar AI (pastikan Firebase Blaze aktif).")) }
            }
        }
    }

    fun resetImageState() {
        _uiState.update { it.copy(imageState = AiImageState.Idle) }
    }
}

package com.willow.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.willow.app.ai.AiTextState
import com.willow.app.ai.WillowAiViewModel
import com.willow.app.model.Scenario
import com.willow.app.ui.components.PhaseTag
import com.willow.app.ui.components.SectionTitle
import com.willow.app.ui.components.WillowCard
import com.willow.app.ui.theme.WillowTheme

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun BriefBottomSheet(
    conversationTitle: String,
    transcript: String,
    scenario: Scenario,
    summaryDisabled: Boolean,
    aiDisabledReason: String?,
    aiViewModel: WillowAiViewModel,
    onDismiss: () -> Unit,
    onJumpToMessage: (String) -> Unit,
    onOpenMemory: () -> Unit,
    onFeedback: (String) -> Unit,
) {
    val colors = WillowTheme.colors
    val aiState by aiViewModel.uiState.collectAsStateWithLifecycle()
    var tab by remember { mutableStateOf("gemini") }
    var unreadOnly by remember { mutableStateOf(false) }
    var askedUnanswerable by remember { mutableStateOf<String?>(null) }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = colors.bg,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Top,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Icon(Icons.Outlined.AutoAwesome, contentDescription = null, tint = colors.accent)
                        Text("Ringkasan Willow", style = MaterialTheme.typography.headlineSmall, color = colors.text)
                    }
                    Text(
                        text = "Ringkasan live Gemini AI & sitasi percakapan",
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.muted,
                    )
                }
                TextButton(onClick = onDismiss, modifier = Modifier.heightIn(min = 48.dp)) {
                    Text("Tutup")
                }
            }

            if (summaryDisabled || aiDisabledReason != null) {
                WillowCard(containerColor = colors.amberSoft, borderColor = colors.amberText.copy(alpha = 0.35f)) {
                    Text(
                        text = aiDisabledReason ?: "Fitur ringkasan sedang dinonaktifkan lewat emergency flag.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.amberText,
                    )
                }
            } else {
                SingleChoiceSegmentedButtonRow(modifier = Modifier.fillMaxWidth()) {
                    SegmentedButton(
                        selected = tab == "gemini",
                        onClick = { tab = "gemini" },
                        shape = SegmentedButtonDefaults.itemShape(0, 2),
                    ) { Text("Ringkasan Gemini", maxLines = 1) }
                    SegmentedButton(
                        selected = tab == "citations",
                        onClick = { tab = "citations" },
                        shape = SegmentedButtonDefaults.itemShape(1, 2),
                    ) { Text("Sitasi Terstruktur", maxLines = 1) }
                }

                if (tab == "gemini") {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilterChip(selected = !unreadOnly, onClick = { unreadOnly = false }, label = { Text("Semua Pesan") })
                        FilterChip(selected = unreadOnly, onClick = { unreadOnly = true }, label = { Text("Pesan Terbaru") })
                    }
                    Button(
                        onClick = {
                            aiViewModel.summarizeConversation(conversationTitle, transcript, unreadOnly, aiDisabledReason)
                        },
                        enabled = aiState.summaryState !is AiTextState.Loading && aiState.summaryState !is AiTextState.Streaming,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                    ) {
                        Icon(Icons.Outlined.AutoAwesome, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Buat Ringkasan dengan Gemini AI")
                    }

                    when (val st = aiState.summaryState) {
                        is AiTextState.Idle -> WillowCard {
                            Text("Ketuk tombol di atas untuk menghasilkan ringkasan terbaru dari percakapan ini.", style = MaterialTheme.typography.bodySmall, color = colors.muted)
                        }
                        is AiTextState.Loading -> WillowCard {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                                Text("Sedang meringkas dengan Gemini…", style = MaterialTheme.typography.bodySmall, color = colors.muted)
                            }
                        }
                        is AiTextState.Streaming -> WillowCard(containerColor = colors.accentSoft, borderColor = colors.accent.copy(alpha = 0.3f)) {
                            Text(st.text, style = MaterialTheme.typography.bodyMedium, color = colors.text)
                        }
                        is AiTextState.Success -> WillowCard(containerColor = colors.accentSoft, borderColor = colors.accent.copy(alpha = 0.3f)) {
                            Text(st.text, style = MaterialTheme.typography.bodyMedium, color = colors.text)
                        }
                        is AiTextState.Error -> WillowCard(containerColor = colors.coralSoft, borderColor = colors.coralText.copy(alpha = 0.35f)) {
                            Text(st.message, style = MaterialTheme.typography.bodySmall, color = colors.coralText)
                        }
                    }
                } else {
                    scenario.brief.forEach { section ->
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            SectionTitle(title = section.label, action = section.phaseTag?.let { p -> { PhaseTag(p) } })
                            section.items.forEach { item ->
                                WillowCard(contentPadding = PaddingValues(12.dp)) {
                                    Text(item.text, style = MaterialTheme.typography.bodyMedium, color = colors.text)
                                    Spacer(modifier = Modifier.height(6.dp))
                                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                        item.citations.forEach { citation ->
                                            val attachment = citation.attachmentId?.let { id -> scenario.attachments.firstOrNull { it.id == id } }
                                            AssistChip(
                                                onClick = {
                                                    if (citation.messageId != null) onJumpToMessage(citation.messageId) else onOpenMemory()
                                                },
                                                label = { Text(attachment?.name ?: "Buka pesan", maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.labelSmall) },
                                                leadingIcon = {
                                                    Icon(
                                                        if (attachment != null) Icons.Outlined.Description else Icons.Outlined.AutoAwesome,
                                                        contentDescription = null,
                                                        tint = colors.accent,
                                                        modifier = Modifier.size(14.dp),
                                                    )
                                                },
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                WillowCard {
                    Text("COBA PERTANYAAN TANPA BUKTI", style = MaterialTheme.typography.labelSmall, color = colors.faint)
                    Spacer(modifier = Modifier.height(8.dp))
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        scenario.unanswerable.forEach { q ->
                            SuggestionChip(onClick = { askedUnanswerable = q }, label = { Text(q, style = MaterialTheme.typography.bodySmall) })
                        }
                    }
                    askedUnanswerable?.let {
                        Spacer(modifier = Modifier.height(10.dp))
                        Surface(
                            color = colors.amberSoft,
                            shape = RoundedCornerShape(10.dp),
                            border = BorderStroke(1.dp, colors.amberText.copy(alpha = 0.35f)),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(modifier = Modifier.padding(12.dp)) {
                                Text("Bukti tidak cukup", style = MaterialTheme.typography.titleSmall, color = colors.amberText)
                                Text(
                                    "Saya tidak menemukan itu di percakapan atau dokumen ruangan ini. Daripada menebak, saya menyatakan tidak tahu.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = colors.muted,
                                )
                            }
                        }
                    }
                }

                TextButton(
                    onClick = { onFeedback("Laporan kualitas ringkasan dicatat.") },
                    modifier = Modifier.heightIn(min = 48.dp),
                ) { Text("Laporkan hasil salah") }
            }
        }
    }
}

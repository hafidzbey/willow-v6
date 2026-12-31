package com.willow.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.willow.app.model.*
import com.willow.app.ui.components.*
import com.willow.app.ui.theme.WillowTheme
import com.willow.app.viewmodel.WillowUiState

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun MemoryScreen(
    uiState: WillowUiState,
    onOpenConversation: (String) -> Unit,
) {
    val colors = WillowTheme.colors
    val scenario = uiState.scenario
    val role = uiState.state.role
    val retrievalOff = uiState.state.killSwitches.features.retrieval || uiState.aiDisabledReason != null
    val canSearch = Permissions.can(role, DemoAction.AI_INVOKE) && !retrievalOff

    var query by remember(scenario.id) { mutableStateOf("") }
    var answeredIdx by remember(scenario.id) { mutableStateOf<Int?>(null) }
    var noEvidence by remember(scenario.id) { mutableStateOf(false) }
    var selectedFilter by remember { mutableStateOf<AttachmentKind?>(null) }

    val files = scenario.attachments.filter { selectedFilter == null || it.kind == selectedFilter }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bg),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Column {
                Text("Memori", style = MaterialTheme.typography.headlineMedium, color = colors.text)
                Text(
                    text = "Dokumen dan pengetahuan ${scenario.workspace}",
                    style = MaterialTheme.typography.bodyMedium,
                    color = colors.muted,
                )
            }
        }

        if (!Permissions.can(role, DemoAction.AI_INVOKE)) {
            item {
                WillowCard {
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                        verticalAlignment = Alignment.Top,
                    ) {
                        Icon(Icons.Outlined.Lock, contentDescription = null, tint = colors.faint)
                        Column {
                            Text(
                                text = "Pencarian AI tidak tersedia untuk peran ini",
                                style = MaterialTheme.typography.titleSmall,
                                color = colors.text,
                            )
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(
                                text = "Tamu dapat membaca ruangan tempat mereka diundang, tetapi tidak dapat menjalankan pencarian lintas dokumen organisasi.",
                                style = MaterialTheme.typography.bodySmall,
                                color = colors.muted,
                            )
                        }
                    }
                }
            }
        } else if (retrievalOff) {
            item {
                WillowCard(
                    containerColor = colors.amberSoft,
                    borderColor = colors.amberText.copy(alpha = 0.35f),
                ) {
                    Text(
                        text = uiState.aiDisabledReason ?: "Fitur retrieval sedang dinonaktifkan lewat emergency flag.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.amberText,
                    )
                }
            }
        }

        if (canSearch) {
            item {
                SectionTitle(title = "Tanya Willow", modifier = Modifier.padding(top = 4.dp))
            }
            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    OutlinedTextField(
                        value = query,
                        onValueChange = { query = it },
                        label = { Text("Pertanyaan") },
                        placeholder = { Text("Tanya dokumen atau keputusan…") },
                        singleLine = true,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier
                            .weight(1f)
                            .testTag("memory_query_input"),
                    )
                    Button(
                        onClick = {
                            val trimmed = query.trim().lowercase()
                            val match = scenario.knowledgeAnswers.indexOfFirst {
                                trimmed.isNotEmpty() && it.question.lowercase().contains(trimmed.take(12))
                            }
                            if (match >= 0) {
                                answeredIdx = match
                                noEvidence = false
                            } else {
                                answeredIdx = null
                                noEvidence = true
                            }
                        },
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier
                            .height(54.dp)
                            .testTag("memory_ask_button"),
                    ) {
                        Icon(Icons.Outlined.AutoAwesome, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Tanya")
                    }
                }
            }
            item {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    scenario.knowledgeAnswers.forEachIndexed { idx, ka ->
                        SuggestionChip(
                            onClick = {
                                query = ka.question
                                answeredIdx = idx
                                noEvidence = false
                            },
                            label = {
                                Text(
                                    text = ka.question,
                                    style = MaterialTheme.typography.bodySmall,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            },
                        )
                    }
                    scenario.unanswerable.firstOrNull()?.let { q ->
                        SuggestionChip(
                            onClick = {
                                query = q
                                answeredIdx = null
                                noEvidence = true
                            },
                            label = {
                                Text(
                                    text = q,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = colors.faint,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            },
                        )
                    }
                }
            }

            answeredIdx?.let { idx ->
                val ans = scenario.knowledgeAnswers.getOrNull(idx)
                if (ans != null) {
                    item {
                        WillowCard(
                            containerColor = colors.accentSoft,
                            borderColor = colors.accent.copy(alpha = 0.35f),
                        ) {
                            Text(ans.answer, style = MaterialTheme.typography.bodyLarge, color = colors.text)
                            Spacer(modifier = Modifier.height(10.dp))
                            Text(
                                text = "SUMBER",
                                style = MaterialTheme.typography.labelSmall,
                                color = colors.faint,
                            )
                            Spacer(modifier = Modifier.height(6.dp))
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                ans.citations.forEach { c ->
                                    val attName = c.attachmentId?.let { id ->
                                        scenario.attachments.firstOrNull { it.id == id }?.name
                                    }
                                    val targetConvId = c.messageId?.let { mid ->
                                        scenario.messages.firstOrNull { it.id == mid }?.conversationId
                                    }
                                    AssistChip(
                                        onClick = {
                                            if (targetConvId != null && targetConvId in uiState.visibleConversations.map { it.id }) {
                                                onOpenConversation(targetConvId)
                                            }
                                        },
                                        label = {
                                            Text(
                                                text = attName ?: "Pesan asal",
                                                style = MaterialTheme.typography.labelSmall,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                        },
                                        leadingIcon = {
                                            Icon(
                                                Icons.Outlined.Description,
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

            if (noEvidence) {
                item {
                    WillowCard(
                        containerColor = colors.amberSoft,
                        borderColor = colors.amberText.copy(alpha = 0.35f),
                    ) {
                        Text("Bukti tidak cukup", style = MaterialTheme.typography.titleSmall, color = colors.amberText)
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(
                            text = "Saya tidak menemukan itu di percakapan atau dokumen yang boleh Anda akses. Willow menyatakan tidak tahu daripada mengarang jawaban.",
                            style = MaterialTheme.typography.bodySmall,
                            color = colors.muted,
                        )
                    }
                }
            }
        }

        item {
            SectionTitle(
                title = "Dokumen",
                action = { PhaseTag(2) },
                modifier = Modifier.padding(top = 8.dp),
            )
        }
        item {
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                FilterChip(
                    selected = selectedFilter == null,
                    onClick = { selectedFilter = null },
                    label = { Text("Semua") },
                )
                listOf(AttachmentKind.PDF, AttachmentKind.SHEET, AttachmentKind.VOICE).forEach { kind ->
                    FilterChip(
                        selected = selectedFilter == kind,
                        onClick = { selectedFilter = kind },
                        label = { Text(kind.label) },
                    )
                }
            }
        }

        if (files.isEmpty()) {
            item {
                EmptyStateView(
                    icon = Icons.Outlined.MenuBook,
                    title = "Belum ada dokumen jenis ini.",
                )
            }
        } else {
            items(files, key = { it.id }) { file ->
                WillowCard {
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                        verticalAlignment = Alignment.Top,
                    ) {
                        Box(
                            modifier = Modifier
                                .size(44.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(colors.sunken),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                imageVector = if (file.kind == AttachmentKind.VOICE) Icons.Outlined.Mic else Icons.Outlined.Description,
                                contentDescription = null,
                                tint = colors.muted,
                            )
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Text(file.name, style = MaterialTheme.typography.titleSmall, color = colors.text)
                            Spacer(modifier = Modifier.height(3.dp))
                            Text(
                                text = buildString {
                                    append(file.kind.label)
                                    append(" · ")
                                    append(file.size)
                                    file.pages?.let { append(" · $it halaman") }
                                    file.durationSec?.let { append(" · $it detik") }
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = colors.muted,
                            )
                            file.summary?.let {
                                Spacer(modifier = Modifier.height(6.dp))
                                Text(it, style = MaterialTheme.typography.bodySmall, color = colors.muted)
                            }
                            Spacer(modifier = Modifier.height(8.dp))
                            WillowBadge(
                                text = file.processing.label,
                                tone = when (file.processing) {
                                    AttachmentProcessing.READY -> BadgeTone.LEAF
                                    AttachmentProcessing.FAILED -> BadgeTone.CORAL
                                    else -> BadgeTone.AMBER
                                },
                            )
                        }
                    }
                }
            }
        }

        item {
            Text(
                text = "Pencarian menghormati izin: Anda hanya menemukan dokumen dari ruangan yang boleh Anda akses. Obrolan pribadi tidak pernah masuk ke memori organisasi.",
                style = MaterialTheme.typography.bodySmall,
                color = colors.faint,
            )
        }
    }
}

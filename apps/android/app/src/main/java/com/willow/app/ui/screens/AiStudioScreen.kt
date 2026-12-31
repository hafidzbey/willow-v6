package com.willow.app.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.Send
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.willow.app.R
import com.willow.app.ai.AiImageState
import com.willow.app.ai.WillowAiViewModel
import com.willow.app.data.SuperAppData
import com.willow.app.model.BadgeTone
import com.willow.app.ui.components.WillowBadge
import com.willow.app.ui.components.WillowCard
import com.willow.app.ui.theme.WillowTheme
import com.willow.app.viewmodel.WillowUiState
import kotlinx.coroutines.launch

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AiStudioScreen(
    uiState: WillowUiState,
    aiViewModel: WillowAiViewModel,
    onToggleLocalAiOnly: () -> Unit,
    onToggleMcp: () -> Unit,
    onBack: () -> Unit,
) {
    BackHandler(onBack = onBack)
    val colors = WillowTheme.colors
    val aiState by aiViewModel.uiState.collectAsStateWithLifecycle()
    var tab by remember { mutableStateOf(0) } // 0 = Chat, 1 = Sticker/Image AI, 2 = Agents & MCP
    var input by remember { mutableStateOf("") }
    var imagePrompt by remember { mutableStateOf("") }
    var imageStyle by remember { mutableStateOf("stiker ekspresif") }
    val listState = rememberLazyListState()
    val scope = rememberCoroutineScope()

    LaunchedEffect(aiState.chatMessages.size) {
        if (tab == 0 && aiState.chatMessages.isNotEmpty()) {
            listState.animateScrollToItem(aiState.chatMessages.lastIndex)
        }
    }

    Scaffold(
        containerColor = colors.bg,
        topBar = {
            Column {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 4.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    IconButton(onClick = onBack, modifier = Modifier.testTag("ai_studio_back_button")) {
                        Icon(Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = stringResource(R.string.cd_back), tint = colors.text)
                    }
                    Column(modifier = Modifier.weight(1f)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Icon(Icons.Outlined.AutoAwesome, contentDescription = null, tint = colors.accent, modifier = Modifier.size(18.dp))
                            Text("Willow AI Studio", style = MaterialTheme.typography.titleLarge, color = colors.text)
                        }
                        Text("Ditenagai Gemini via Firebase AI Logic", style = MaterialTheme.typography.bodySmall, color = colors.muted)
                    }
                    if (tab == 0) {
                        IconButton(onClick = aiViewModel::clearChat) {
                            Icon(Icons.Outlined.Refresh, contentDescription = "Mulai ulang obrolan", tint = colors.muted)
                        }
                    }
                }
                SingleChoiceSegmentedButtonRow(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 8.dp),
                ) {
                    listOf("Asisten AI", "Gambar & Stiker", "Agen & MCP").forEachIndexed { idx, label ->
                        SegmentedButton(
                            selected = tab == idx,
                            onClick = { tab = idx },
                            shape = SegmentedButtonDefaults.itemShape(idx, 3),
                        ) {
                            Text(label, maxLines = 1, style = MaterialTheme.typography.labelMedium)
                        }
                    }
                }
                HorizontalDivider(color = colors.border)
            }
        },
        bottomBar = {
            if (tab == 0) {
                Surface(color = colors.bg, tonalElevation = 1.dp, modifier = Modifier.imePadding()) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .navigationBarsPadding()
                            .padding(horizontal = 12.dp, vertical = 8.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            listOf(
                                "Buatkan ringkasan rapat mingguan",
                                "Tulis balasan sopan ke buyer",
                                "Terjemahkan ke Bahasa Inggris: Terima kasih atas penawarannya",
                            ).forEach { prompt ->
                                AssistChip(
                                    onClick = { input = prompt },
                                    label = { Text(prompt, maxLines = 1, style = MaterialTheme.typography.labelSmall) },
                                )
                            }
                        }
                        Surface(
                            shape = RoundedCornerShape(999.dp),
                            color = colors.surface,
                            border = BorderStroke(1.dp, colors.border),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier.padding(start = 16.dp, end = 4.dp, top = 4.dp, bottom = 4.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                androidx.compose.foundation.text.BasicTextField(
                                    value = input,
                                    onValueChange = { input = it },
                                    textStyle = MaterialTheme.typography.bodyLarge.copy(color = colors.text),
                                    cursorBrush = androidx.compose.ui.graphics.SolidColor(colors.accent),
                                    modifier = Modifier
                                        .weight(1f)
                                        .padding(vertical = 10.dp)
                                        .testTag("ai_chat_input"),
                                    decorationBox = { inner ->
                                        Box {
                                            if (input.isEmpty()) Text("Tanya Asisten AI Willow…", style = MaterialTheme.typography.bodyLarge, color = colors.faint)
                                            inner()
                                        }
                                    },
                                )
                                val canSend = input.trim().isNotEmpty() && !aiState.chatBusy
                                IconButton(
                                    enabled = canSend,
                                    onClick = {
                                        aiViewModel.sendChat(input, uiState.aiDisabledReason)
                                        input = ""
                                        scope.launch {
                                            if (aiState.chatMessages.isNotEmpty()) listState.animateScrollToItem(aiState.chatMessages.lastIndex)
                                        }
                                    },
                                    modifier = Modifier.testTag("ai_chat_send_button"),
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(36.dp)
                                            .clip(CircleShape)
                                            .background(if (canSend) colors.accent else colors.accent.copy(alpha = 0.35f)),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Icon(Icons.AutoMirrored.Outlined.Send, contentDescription = "Kirim", tint = Color.White, modifier = Modifier.size(18.dp))
                                    }
                                }
                            }
                        }
                    }
                }
            }
        },
    ) { padding ->
        when (tab) {
            0 -> {
                LazyColumn(
                    state = listState,
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(padding),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    uiState.aiDisabledReason?.let { reason ->
                        item {
                            WillowCard(containerColor = colors.amberSoft, borderColor = colors.amberText.copy(alpha = 0.35f)) {
                                Text(reason, style = MaterialTheme.typography.bodySmall, color = colors.amberText)
                            }
                        }
                    }
                    item {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            SuperAppData.aiAgentPresets.forEach { preset ->
                                FilterChip(
                                    selected = aiState.activeAgent.id == preset.id,
                                    onClick = { aiViewModel.selectAgent(preset) },
                                    label = { Text(preset.name) },
                                )
                            }
                        }
                    }
                    items(aiState.chatMessages, key = { it.id }) { msg ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = if (msg.isUser) Arrangement.End else Arrangement.Start,
                        ) {
                            Surface(
                                shape = RoundedCornerShape(
                                    topStart = 18.dp, topEnd = 18.dp,
                                    bottomStart = if (msg.isUser) 18.dp else 6.dp,
                                    bottomEnd = if (msg.isUser) 6.dp else 18.dp,
                                ),
                                color = if (msg.isUser) colors.accent else colors.surface,
                                border = if (msg.isUser) null else BorderStroke(1.dp, colors.border),
                                modifier = Modifier.widthIn(max = 310.dp),
                            ) {
                                Column(modifier = Modifier.padding(14.dp)) {
                                    if (!msg.isUser) {
                                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                            Icon(Icons.Outlined.AutoAwesome, contentDescription = null, tint = colors.accent, modifier = Modifier.size(13.dp))
                                            Text(aiState.activeAgent.name, style = MaterialTheme.typography.labelSmall, color = colors.accent)
                                        }
                                        Spacer(modifier = Modifier.height(4.dp))
                                    }
                                    if (msg.streaming && msg.text.isEmpty()) {
                                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            CircularProgressIndicator(modifier = Modifier.size(14.dp), strokeWidth = 2.dp)
                                            Text("Menyusun jawaban…", style = MaterialTheme.typography.bodySmall, color = colors.muted)
                                        }
                                    } else {
                                        Text(
                                            text = msg.text,
                                            style = MaterialTheme.typography.bodyMedium,
                                            color = if (msg.isUser) Color.White else colors.text,
                                        )
                                    }
                                }
                            }
                        }
                    }
                    aiState.chatError?.let { err ->
                        item {
                            WillowCard(containerColor = colors.coralSoft, borderColor = colors.coralText.copy(alpha = 0.4f)) {
                                Text(err, style = MaterialTheme.typography.bodySmall, color = colors.coralText)
                            }
                        }
                    }
                }
            }

            1 -> {
                LazyColumn(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(padding),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    item {
                        WillowCard(containerColor = colors.accentSoft, borderColor = colors.accent.copy(alpha = 0.3f)) {
                            Text("Generator Stiker & Avatar AI", style = MaterialTheme.typography.titleMedium, color = colors.text)
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(
                                "Menggunakan model Gemini gambar (gemini-nano-banana-2.1). Memerlukan paket Firebase Blaze aktif untuk kuota produksi.",
                                style = MaterialTheme.typography.bodySmall,
                                color = colors.muted,
                            )
                        }
                    }
                    item {
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            listOf("stiker ekspresif", "avatar profil minimalis", "ilustrasi kartu ucapan").forEach { s ->
                                FilterChip(selected = imageStyle == s, onClick = { imageStyle = s }, label = { Text(s) })
                            }
                        }
                    }
                    item {
                        OutlinedTextField(
                            value = imagePrompt,
                            onValueChange = { imagePrompt = it },
                            label = { Text("Deskripsikan stiker atau gambar") },
                            placeholder = { Text("Misal: cangkir kopi ceria melambaikan tangan") },
                            modifier = Modifier.fillMaxWidth().testTag("ai_image_prompt_input"),
                            shape = RoundedCornerShape(12.dp),
                            minLines = 2,
                        )
                    }
                    item {
                        Button(
                            onClick = { aiViewModel.generateStickerOrAvatar(imagePrompt, imageStyle) },
                            enabled = imagePrompt.isNotBlank() && aiState.imageState !is AiImageState.Loading,
                            modifier = Modifier.fillMaxWidth().height(50.dp).testTag("ai_image_generate_button"),
                            shape = RoundedCornerShape(12.dp),
                        ) {
                            Icon(Icons.Outlined.AutoAwesome, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(modifier = Modifier.width(8.dp))
                            Text("Buat dengan AI")
                        }
                    }
                    item {
                        when (val img = aiState.imageState) {
                            is AiImageState.Idle -> WillowCard {
                                Text("Hasil gambar AI akan tampil di sini.", style = MaterialTheme.typography.bodyMedium, color = colors.muted)
                            }
                            is AiImageState.Loading -> WillowCard {
                                Column(
                                    modifier = Modifier.fillMaxWidth().padding(vertical = 24.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    CircularProgressIndicator()
                                    Text("Sedang merender gambar AI (30–60 detik)…", style = MaterialTheme.typography.bodySmall, color = colors.muted)
                                }
                            }
                            is AiImageState.Success -> WillowCard {
                                Image(
                                    bitmap = img.bitmap.asImageBitmap(),
                                    contentDescription = "Hasil gambar AI",
                                    contentScale = ContentScale.Fit,
                                    modifier = Modifier.fillMaxWidth().heightIn(max = 320.dp).clip(RoundedCornerShape(12.dp)),
                                )
                                Spacer(modifier = Modifier.height(8.dp))
                                Text("Berhasil dibuat dengan Gemini AI.", style = MaterialTheme.typography.bodySmall, color = colors.leafText)
                            }
                            is AiImageState.Error -> WillowCard(containerColor = colors.coralSoft, borderColor = colors.coralText.copy(alpha = 0.4f)) {
                                Text("Gagal membuat gambar", style = MaterialTheme.typography.titleSmall, color = colors.coralText)
                                Spacer(modifier = Modifier.height(4.dp))
                                Text(img.message, style = MaterialTheme.typography.bodySmall, color = colors.muted)
                            }
                        }
                    }
                }
            }

            else -> {
                LazyColumn(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(padding),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    item {
                        WillowCard {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text("Kontrol AI Lokal (Jeda Cloud AI)", style = MaterialTheme.typography.titleSmall, color = colors.text)
                                    Text("Nonaktifkan sementara panggilan Gemini cloud untuk privasi ekstra.", style = MaterialTheme.typography.bodySmall, color = colors.muted)
                                }
                                Switch(checked = uiState.superApp.localAiOnly, onCheckedChange = { onToggleLocalAiOnly() })
                            }
                            HorizontalDivider(modifier = Modifier.padding(vertical = 10.dp), color = colors.border)
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text("Integrasi MCP & Agent-to-Agent", style = MaterialTheme.typography.titleSmall, color = colors.text)
                                    Text("Izinkan agen terhubung ke kalender, tugas, dan webhook sandbox.", style = MaterialTheme.typography.bodySmall, color = colors.muted)
                                }
                                Switch(checked = uiState.superApp.mcpConnected, onCheckedChange = { onToggleMcp() })
                            }
                        }
                    }
                    items(SuperAppData.aiAgentPresets, key = { it.id }) { preset ->
                        WillowCard {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(preset.name, style = MaterialTheme.typography.titleSmall, color = colors.text)
                                    Text(preset.systemPrompt, style = MaterialTheme.typography.bodySmall, color = colors.muted, maxLines = 2)
                                }
                                WillowBadge(preset.role, BadgeTone.IRIS)
                            }
                        }
                    }
                    item {
                        WillowCard(containerColor = colors.sunken) {
                            Text("Alur Otomasi AI & Catatan", style = MaterialTheme.typography.titleSmall, color = colors.text)
                            Spacer(modifier = Modifier.height(6.dp))
                            Text(
                                "• Deteksi tugas & pengingat otomatis dari chat AI Workspace.\n• Ringkasan rapat & notulen terstruktur.\n• Terjemahan multibahasa per pesan.\n• Kloning suara hanya tersedia bila ada persetujuan eksplisit (fitur produksi server).",
                                style = MaterialTheme.typography.bodySmall,
                                color = colors.muted,
                            )
                        }
                    }
                }
            }
        }
    }
}

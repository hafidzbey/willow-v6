package com.willow.app.ui.screens

import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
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
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.willow.app.R
import com.willow.app.ai.WillowAiViewModel
import com.willow.app.model.*
import com.willow.app.ui.components.*
import com.willow.app.ui.theme.WillowTheme
import com.willow.app.viewmodel.WillowUiState
import com.willow.app.viewmodel.WillowViewModel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun ConversationScreen(
    conversationId: String,
    uiState: WillowUiState,
    viewModel: WillowViewModel,
    aiViewModel: WillowAiViewModel,
    onBack: () -> Unit,
    onNavigateToMemory: () -> Unit,
    onOpenCall: (title: String, video: Boolean) -> Unit,
    onOpenAiStudio: () -> Unit,
) {
    BackHandler(onBack = onBack)

    val colors = WillowTheme.colors
    val aiState by aiViewModel.uiState.collectAsStateWithLifecycle()
    val clipboard = LocalClipboardManager.current
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()
    val snackbarHostState = remember { SnackbarHostState() }

    val conversation = uiState.conversation(conversationId)
    var draft by remember(conversationId) { mutableStateOf(uiState.superApp.drafts[conversationId].orEmpty()) }
    var replyTo by remember { mutableStateOf<Message?>(null) }
    var briefOpen by remember { mutableStateOf(false) }
    var highlightedMessageId by remember { mutableStateOf<String?>(null) }
    var searchOpen by remember { mutableStateOf(false) }
    var searchQuery by remember { mutableStateOf("") }
    var attachSheetOpen by remember { mutableStateOf(false) }
    var stickerSheetOpen by remember { mutableStateOf(false) }
    var pollDialogOpen by remember { mutableStateOf(false) }
    var eventDialogOpen by remember { mutableStateOf(false) }
    var timerMenuOpen by remember { mutableStateOf(false) }
    var selectedMsgForActions by remember { mutableStateOf<Message?>(null) }
    var editingMessage by remember { mutableStateOf<Message?>(null) }
    var editDraft by remember { mutableStateOf("") }
    var forwardMessage by remember { mutableStateOf<Message?>(null) }
    var viewOnceNext by remember { mutableStateOf(false) }
    var hdMediaNext by remember { mutableStateOf(false) }
    var voiceSpeed by remember { mutableStateOf("1x") }

    val photoPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) {
            viewModel.sendMessage(
                conversationId = conversationId,
                body = if (viewOnceNext) "Foto sekali lihat" else if (hdMediaNext) "Foto HD terlampir" else "Foto terlampir",
                kind = MessageKind.FILE,
                rich = ExtraRichMessageData(
                    mediaUri = uri.toString(),
                    mediaCaption = draft.takeIf { it.isNotBlank() },
                    hdMedia = hdMediaNext,
                    viewOnce = viewOnceNext,
                ),
            )
            draft = ""
            viewOnceNext = false
            hdMediaNext = false
        }
    }

    LaunchedEffect(draft) {
        viewModel.saveDraft(conversationId, draft)
    }

    if (conversation == null) {
        Box(modifier = Modifier.fillMaxSize().background(colors.bg).padding(20.dp), contentAlignment = Alignment.Center) {
            WillowCard {
                Text("Percakapan ini tidak tersedia untuk Anda.", style = MaterialTheme.typography.bodyLarge)
                Spacer(modifier = Modifier.height(12.dp))
                OutlinedButton(onClick = onBack, modifier = Modifier.heightIn(min = 48.dp)) { Text("Kembali") }
            }
        }
        return
    }

    val allMessages = uiState.messagesFor(conversation.id)
    val isGuest = uiState.state.role == DemoRole.GUEST
    val historyFrom = if (isGuest) conversation.guestHistoryFromSeq ?: Int.MAX_VALUE else 0
    val visibleMessages = allMessages
        .filter { it.seq >= historyFrom }
        .filter {
            val q = searchQuery.trim().lowercase()
            q.isEmpty() || uiState.displayBodyFor(it).lowercase().contains(q)
        }
    val isAiWorkspace = conversation.privacyMode == PrivacyMode.AI_WORKSPACE
    val aiUsable = isAiWorkspace && uiState.aiDisabledReason == null && Permissions.can(uiState.state.role, DemoAction.AI_INVOKE)
    val pinnedId = uiState.superApp.pinnedMessageByChat[conversation.id]
    val pinnedMsg = pinnedId?.let { pid -> allMessages.firstOrNull { it.id == pid } }
    val disappearingTimer = uiState.superApp.disappearingByChat[conversation.id] ?: DisappearingTimer.OFF

    val wallpaperColor = when (uiState.superApp.chatWallpaper) {
        ChatWallpaper.DEFAULT -> colors.bg
        ChatWallpaper.IRIS_MIST -> colors.accentSoft.copy(alpha = 0.45f)
        ChatWallpaper.MINT_LEAF -> colors.leafSoft.copy(alpha = 0.45f)
        ChatWallpaper.SKY_CLOUD -> colors.signalSoft.copy(alpha = 0.45f)
        ChatWallpaper.WARM_SAND -> colors.amberSoft.copy(alpha = 0.45f)
        ChatWallpaper.MIDNIGHT -> colors.sunken
    }

    val transcript = remember(visibleMessages) {
        visibleMessages.takeLast(25).joinToString("\n") { m ->
            val who = uiState.person(m.authorId)?.name ?: m.authorId
            "$who (${m.at}): ${uiState.displayBodyFor(m)}"
        }
    }

    fun jumpToMessage(messageId: String) {
        briefOpen = false
        val idx = visibleMessages.indexOfFirst { it.id == messageId }
        if (idx >= 0) {
            highlightedMessageId = messageId
            scope.launch {
                listState.animateScrollToItem(idx + 1)
                delay(2000)
                if (highlightedMessageId == messageId) highlightedMessageId = null
            }
        }
    }

    Scaffold(
        containerColor = wallpaperColor,
        snackbarHost = { SnackbarHost(snackbarHostState) },
        topBar = {
            Surface(color = colors.bg, tonalElevation = 0.dp) {
                Column {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        IconButton(onClick = onBack, modifier = Modifier.testTag("thread_back_button")) {
                            Icon(Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = stringResource(R.string.cd_back), tint = colors.text)
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                                Text(
                                    text = conversation.title,
                                    style = MaterialTheme.typography.titleMedium,
                                    color = colors.text,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f, fill = false),
                                )
                                Icon(
                                    imageVector = if (isAiWorkspace) Icons.Outlined.AutoAwesome else Icons.Outlined.Lock,
                                    contentDescription = if (isAiWorkspace) stringResource(R.string.cd_ai_workspace) else stringResource(R.string.cd_private_room),
                                    tint = if (isAiWorkspace) colors.accent else colors.faint,
                                    modifier = Modifier.size(14.dp),
                                )
                            }
                            Text(
                                text = buildString {
                                    append("${conversation.memberIds.size} anggota")
                                    if (disappearingTimer != DisappearingTimer.OFF) append(" · ⏱ ${disappearingTimer.label}")
                                    append(" · ${if (conversation.scope == ConversationScope.PERSONAL) "online" else if (isAiWorkspace) "AI aktif" else "Privat"}")
                                },
                                style = MaterialTheme.typography.bodySmall.copy(fontSize = 11.5.sp),
                                color = colors.muted,
                                maxLines = 1,
                            )
                        }
                        IconButton(onClick = { onOpenCall(conversation.title, false) }) {
                            Icon(Icons.Outlined.Call, contentDescription = "Panggilan suara", tint = colors.text, modifier = Modifier.size(20.dp))
                        }
                        IconButton(onClick = { onOpenCall(conversation.title, true) }) {
                            Icon(Icons.Outlined.Videocam, contentDescription = "Panggilan video", tint = colors.text, modifier = Modifier.size(22.dp))
                        }
                        IconButton(onClick = { searchOpen = !searchOpen }) {
                            Icon(Icons.Outlined.Search, contentDescription = "Cari pesan", tint = colors.text, modifier = Modifier.size(20.dp))
                        }
                        Box {
                            IconButton(onClick = { timerMenuOpen = true }) {
                                Icon(Icons.Outlined.MoreVert, contentDescription = "Opsi percakapan", tint = colors.text, modifier = Modifier.size(20.dp))
                            }
                            DropdownMenu(expanded = timerMenuOpen, onDismissRequest = { timerMenuOpen = false }) {
                                if (aiUsable) {
                                    DropdownMenuItem(
                                        text = { Text("Ringkas dengan Gemini AI") },
                                        leadingIcon = { Icon(Icons.Outlined.AutoAwesome, contentDescription = null) },
                                        onClick = { briefOpen = true; timerMenuOpen = false },
                                    )
                                }
                                DisappearingTimer.entries.forEach { t ->
                                    DropdownMenuItem(
                                        text = { Text("Pesan sementara: ${t.label}${if (t == disappearingTimer) " ✓" else ""}") },
                                        onClick = { viewModel.setDisappearingTimer(conversation.id, t); timerMenuOpen = false },
                                    )
                                }
                            }
                        }
                    }

                    if (searchOpen) {
                        OutlinedTextField(
                            value = searchQuery,
                            onValueChange = { searchQuery = it },
                            placeholder = { Text("Cari dalam obrolan ini…") },
                            singleLine = true,
                            trailingIcon = {
                                IconButton(onClick = { searchQuery = ""; searchOpen = false }) {
                                    Icon(Icons.Outlined.Close, contentDescription = "Tutup pencarian")
                                }
                            },
                            shape = RoundedCornerShape(999.dp),
                            modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp),
                        )
                    }

                    pinnedMsg?.let { pm ->
                        Surface(
                            onClick = { jumpToMessage(pm.id) },
                            color = colors.accentSoft,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Icon(Icons.Outlined.PushPin, contentDescription = null, tint = colors.accent, modifier = Modifier.size(16.dp))
                                Text(
                                    text = "Disematkan: ${uiState.displayBodyFor(pm)}",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = colors.text,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f),
                                )
                            }
                        }
                    }
                    HorizontalDivider(color = colors.border)
                }
            }
        },
        bottomBar = {
            Surface(color = colors.bg, tonalElevation = 1.dp, modifier = Modifier.imePadding()) {
                Column(
                    modifier = Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 10.dp, vertical = 6.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    // Mention helper bar when typing '@'
                    if (draft.endsWith("@") || draft.contains(" @")) {
                        Row(
                            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            (listOf("semua") + conversation.memberIds.mapNotNull { uiState.person(it)?.username?.takeIf { u -> u.isNotEmpty() } }).forEach { handle ->
                                AssistChip(
                                    onClick = { draft = draft.dropLastWhile { it != '@' } + "$handle " },
                                    label = { Text("@$handle", style = MaterialTheme.typography.labelSmall) },
                                )
                            }
                        }
                    }

                    // AI Smart Replies (real Gemini AI)
                    if (aiUsable) {
                        Row(
                            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            AssistChip(
                                onClick = { aiViewModel.loadSmartReplies(transcript, uiState.aiDisabledReason) },
                                label = {
                                    Text(
                                        if (aiState.quickRepliesLoading) "Memuat…" else "Smart Reply",
                                        style = MaterialTheme.typography.labelSmall,
                                    )
                                },
                                leadingIcon = { Icon(Icons.Outlined.AutoAwesome, contentDescription = null, modifier = Modifier.size(14.dp), tint = colors.accent) },
                            )
                            aiState.quickReplies.forEach { suggestion ->
                                SuggestionChip(
                                    onClick = {
                                        viewModel.sendMessage(conversation.id, suggestion, replyTo?.id)
                                        aiViewModel.clearQuickReplies()
                                        replyTo = null
                                    },
                                    label = { Text(suggestion, style = MaterialTheme.typography.labelSmall) },
                                )
                            }
                        }
                    }

                    replyTo?.let { replying ->
                        Surface(
                            color = colors.surface,
                            shape = RoundedCornerShape(10.dp),
                            border = BorderStroke(1.dp, colors.border),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                                Text(
                                    text = "Membalas: ${uiState.displayBodyFor(replying)}",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = colors.muted,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f),
                                )
                                TextButton(onClick = { replyTo = null }) { Text("Batal", style = MaterialTheme.typography.labelSmall) }
                            }
                        }
                    }

                    if (viewOnceNext || hdMediaNext) {
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            if (viewOnceNext) WillowBadge("Sekali lihat aktif", BadgeTone.AMBER)
                            if (hdMediaNext) WillowBadge("HD aktif", BadgeTone.SIGNAL)
                        }
                    }

                    Surface(
                        shape = RoundedCornerShape(999.dp),
                        color = colors.surface,
                        border = BorderStroke(1.dp, colors.border),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(start = 4.dp, end = 4.dp, top = 2.dp, bottom = 2.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            IconButton(onClick = { stickerSheetOpen = true }) {
                                Icon(Icons.Outlined.EmojiEmotions, contentDescription = "Stiker & Emoji", tint = colors.muted, modifier = Modifier.size(20.dp))
                            }
                            androidx.compose.foundation.text.BasicTextField(
                                value = draft,
                                onValueChange = { draft = it },
                                textStyle = MaterialTheme.typography.bodyLarge.copy(color = colors.text),
                                cursorBrush = androidx.compose.ui.graphics.SolidColor(colors.accent),
                                modifier = Modifier.weight(1f).padding(vertical = 10.dp).testTag("message_input"),
                                decorationBox = { inner ->
                                    Box {
                                        if (draft.isEmpty()) Text("Tulis pesan…", style = MaterialTheme.typography.bodyLarge, color = colors.faint)
                                        inner()
                                    }
                                },
                            )
                            IconButton(onClick = { attachSheetOpen = true }, modifier = Modifier.testTag("attach_button")) {
                                Icon(Icons.Outlined.AttachFile, contentDescription = stringResource(R.string.cd_attach_file), tint = colors.muted, modifier = Modifier.size(20.dp))
                            }
                            IconButton(
                                onClick = {
                                    viewModel.sendMessage(
                                        conversationId = conversation.id,
                                        body = "Catatan suara (0:14)",
                                        kind = MessageKind.VOICE,
                                        rich = ExtraRichMessageData(
                                            voiceDurationSec = 14,
                                            voiceTranscript = "Baik, saya tindak lanjuti dokumen dan jadwal rapat hari ini.",
                                        ),
                                    )
                                },
                            ) {
                                Icon(Icons.Outlined.Mic, contentDescription = stringResource(R.string.cd_voice_note), tint = colors.muted, modifier = Modifier.size(20.dp))
                            }
                            val canSend = draft.trim().isNotEmpty()
                            IconButton(
                                enabled = canSend,
                                onClick = {
                                    viewModel.sendMessage(
                                        conversation.id,
                                        draft.trim(),
                                        replyTo?.id,
                                        rich = if (viewOnceNext) ExtraRichMessageData(viewOnce = true) else null,
                                    )
                                    draft = ""
                                    replyTo = null
                                    viewOnceNext = false
                                    scope.launch { listState.animateScrollToItem(visibleMessages.size + 1) }
                                },
                                modifier = Modifier.testTag("send_message_button"),
                            ) {
                                Box(
                                    modifier = Modifier.size(36.dp).clip(CircleShape).background(if (canSend) colors.accent else colors.accent.copy(alpha = 0.35f)),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(Icons.AutoMirrored.Outlined.Send, contentDescription = stringResource(R.string.cd_send_message), tint = Color.White, modifier = Modifier.size(18.dp))
                                }
                            }
                        }
                    }
                }
            }
        },
    ) { padding ->
        LazyColumn(
            state = listState,
            modifier = Modifier.fillMaxSize().padding(padding),
            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            item(key = "privacy_banner") {
                WillowCard(
                    containerColor = if (isAiWorkspace) colors.accentSoft else colors.surface,
                    borderColor = if (isAiWorkspace) colors.accent.copy(alpha = 0.3f) else colors.border,
                    contentPadding = PaddingValues(12.dp),
                ) {
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(if (isAiWorkspace) Icons.Outlined.AutoAwesome else Icons.Outlined.Lock, contentDescription = null, tint = if (isAiWorkspace) colors.accent else colors.faint, modifier = Modifier.size(18.dp))
                        Text(
                            text = if (isAiWorkspace) "AI Workspace · Terenkripsi saat dikirim/disimpan (bukan E2EE)." else "Private Room — AI mati & tidak masuk memori organisasi.",
                            style = MaterialTheme.typography.bodySmall,
                            color = colors.muted,
                            modifier = Modifier.weight(1f),
                        )
                        if (aiUsable) {
                            TextButton(onClick = { briefOpen = true }) { Text("Ringkas", style = MaterialTheme.typography.labelSmall) }
                        }
                    }
                }
            }

            itemsIndexed(visibleMessages, key = { _, m -> m.id }) { _, message ->
                val mine = message.authorId == uiState.viewerId
                val author = uiState.person(message.authorId)
                val rich = uiState.richDataFor(message.id)
                val displayBody = uiState.displayBodyFor(message)
                val isStarred = message.id in uiState.superApp.starredMessages
                val isPinned = pinnedId == message.id
                val excluded = message.id in uiState.state.aiExcluded
                val poll = rich.pollId?.let { pid -> uiState.superApp.polls.firstOrNull { it.id == pid } }
                val event = rich.eventId?.let { eid -> uiState.superApp.events.firstOrNull { it.id == eid } }
                val highlightBg by animateColorAsState(if (highlightedMessageId == message.id) colors.accentSoft else Color.Transparent, label = "hl")

                Row(
                    modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(highlightBg).padding(2.dp),
                    horizontalArrangement = if (mine) Arrangement.End else Arrangement.Start,
                    verticalAlignment = Alignment.Top,
                ) {
                    if (!mine) {
                        WillowAvatar(name = author?.name ?: "?", size = 30.dp)
                        Spacer(modifier = Modifier.width(6.dp))
                    }
                    Column(horizontalAlignment = if (mine) Alignment.End else Alignment.Start, modifier = Modifier.widthIn(max = 310.dp)) {
                        if (!mine) {
                            Text(author?.name ?: "?", style = MaterialTheme.typography.labelSmall, color = colors.muted, modifier = Modifier.padding(start = 4.dp, bottom = 2.dp))
                        }

                        Surface(
                            onClick = {
                                if (rich.viewOnce && !rich.viewOnceOpened && !rich.deleted) {
                                    viewModel.markViewOnceOpened(message.id)
                                    scope.launch { snackbarHostState.showSnackbar("Pesan sekali lihat dibuka & ditandai kedaluwarsa.") }
                                } else {
                                    selectedMsgForActions = message
                                }
                            },
                            shape = RoundedCornerShape(
                                topStart = 18.dp, topEnd = 18.dp,
                                bottomStart = if (mine) 18.dp else 6.dp,
                                bottomEnd = if (mine) 6.dp else 18.dp,
                            ),
                            color = if (mine) colors.accent else colors.surface,
                            border = if (mine) null else BorderStroke(1.dp, colors.border),
                        ) {
                            Column(modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                rich.forwardedFrom?.let {
                                    Text("↪ Diteruskan dari $it", style = MaterialTheme.typography.labelSmall.copy(fontStyle = FontStyle.Italic), color = if (mine) Color.White.copy(alpha = 0.85f) else colors.faint)
                                }
                                if (rich.stickerEmoji != null) {
                                    Text(rich.stickerEmoji, fontSize = 48.sp)
                                }
                                if (poll != null) {
                                    Text(poll.question, style = MaterialTheme.typography.titleSmall, color = if (mine) Color.White else colors.text)
                                    val totalVotes = poll.options.sumOf { it.voters.size }.coerceAtLeast(1)
                                    poll.options.forEach { opt ->
                                        val voted = uiState.viewerId in opt.voters
                                        Surface(
                                            onClick = { viewModel.votePoll(poll.id, opt.id) },
                                            shape = RoundedCornerShape(8.dp),
                                            color = if (voted) (if (mine) Color.White.copy(alpha = 0.28f) else colors.accentSoft) else (if (mine) Color.White.copy(alpha = 0.12f) else colors.sunken),
                                            modifier = Modifier.fillMaxWidth(),
                                        ) {
                                            Row(modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                                                Text("${if (voted) "✓ " else ""}${opt.label}", style = MaterialTheme.typography.bodySmall, color = if (mine) Color.White else colors.text)
                                                Text("${(opt.voters.size * 100) / totalVotes}% (${opt.voters.size})", style = MaterialTheme.typography.labelSmall, color = if (mine) Color.White.copy(alpha = 0.9f) else colors.muted)
                                            }
                                        }
                                    }
                                } else if (event != null) {
                                    Text("📅 ${event.title}", style = MaterialTheme.typography.titleSmall, color = if (mine) Color.White else colors.text)
                                    Text("${event.date} · ${event.time}\n${event.location}", style = MaterialTheme.typography.bodySmall, color = if (mine) Color.White.copy(alpha = 0.9f) else colors.muted)
                                    val myRsvp = event.rsvpByUser[uiState.viewerId] ?: RsvpStatus.NONE
                                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                        listOf(RsvpStatus.GOING, RsvpStatus.MAYBE, RsvpStatus.DECLINED).forEach { st ->
                                            FilterChip(
                                                selected = myRsvp == st,
                                                onClick = { viewModel.setEventRsvp(event.id, st) },
                                                label = { Text(st.label, style = MaterialTheme.typography.labelSmall) },
                                            )
                                        }
                                    }
                                } else if (rich.locationLabel != null) {
                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                        Icon(Icons.Outlined.LocationOn, contentDescription = null, tint = if (mine) Color.White else colors.coralText)
                                        Column {
                                            Text(rich.locationLabel, style = MaterialTheme.typography.titleSmall, color = if (mine) Color.White else colors.text)
                                            rich.liveLocationMinutes?.let {
                                                Text("Live sharing aktif · $it menit", style = MaterialTheme.typography.labelSmall, color = if (mine) Color.White.copy(alpha = 0.85f) else colors.leafText)
                                            }
                                        }
                                    }
                                } else if (rich.contactCardName != null) {
                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        Icon(Icons.Outlined.ContactPhone, contentDescription = null, tint = if (mine) Color.White else colors.accent)
                                        Column {
                                            Text(rich.contactCardName, style = MaterialTheme.typography.titleSmall, color = if (mine) Color.White else colors.text)
                                            Text(rich.contactCardPhone.orEmpty(), style = MaterialTheme.typography.bodySmall, color = if (mine) Color.White.copy(alpha = 0.85f) else colors.muted)
                                        }
                                    }
                                } else if (rich.voiceDurationSec != null) {
                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        Icon(Icons.Outlined.PlayCircleOutline, contentDescription = "Putar suara", tint = if (mine) Color.White else colors.accent)
                                        Text("0:${rich.voiceDurationSec.toString().padStart(2, '0')}", style = MaterialTheme.typography.bodyMedium, color = if (mine) Color.White else colors.text)
                                        Surface(
                                            onClick = { voiceSpeed = when (voiceSpeed) { "1x" -> "1.5x"; "1.5x" -> "2x"; else -> "1x" } },
                                            shape = RoundedCornerShape(999.dp),
                                            color = if (mine) Color.White.copy(alpha = 0.2f) else colors.sunken,
                                        ) {
                                            Text(voiceSpeed, modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp), style = MaterialTheme.typography.labelSmall, color = if (mine) Color.White else colors.text)
                                        }
                                    }
                                    rich.voiceTranscript?.let {
                                        Text("Transkrip: $it", style = MaterialTheme.typography.bodySmall.copy(fontStyle = FontStyle.Italic), color = if (mine) Color.White.copy(alpha = 0.88f) else colors.muted)
                                    }
                                } else {
                                    val annotated = buildAnnotatedString {
                                        val regex = Regex("@\\w+")
                                        var idx = 0
                                        for (match in regex.findAll(displayBody)) {
                                            append(displayBody.substring(idx, match.range.first))
                                            withStyle(SpanStyle(fontWeight = FontWeight.SemiBold, color = if (mine) Color.White else colors.accent)) { append(match.value) }
                                            idx = match.range.last + 1
                                        }
                                        append(displayBody.substring(idx))
                                    }
                                    Text(
                                        text = if (rich.viewOnce && !rich.viewOnceOpened) AnnotatedString("① Pesan sekali lihat (ketuk untuk buka)") else annotated,
                                        style = MaterialTheme.typography.bodyLarge.copy(
                                            fontSize = 14.5.sp,
                                            fontStyle = if (rich.deleted || rich.viewOnceOpened) FontStyle.Italic else FontStyle.Normal,
                                        ),
                                        color = if (mine) Color.White else colors.text,
                                    )
                                }
                                rich.translation?.let { tr ->
                                    HorizontalDivider(color = if (mine) Color.White.copy(alpha = 0.25f) else colors.border)
                                    Text("🌐 $tr", style = MaterialTheme.typography.bodySmall, color = if (mine) Color.White.copy(alpha = 0.92f) else colors.accent)
                                }
                            }
                        }

                        if (rich.reactions.isNotEmpty()) {
                            Row(horizontalArrangement = Arrangement.spacedBy(4.dp), modifier = Modifier.padding(top = 2.dp)) {
                                rich.reactions.forEach { (emoji, count) ->
                                    Surface(
                                        onClick = { viewModel.toggleReaction(message.id, emoji) },
                                        shape = RoundedCornerShape(999.dp),
                                        color = colors.surface,
                                        border = BorderStroke(1.dp, if (emoji in rich.myReactions) colors.accent else colors.border),
                                    ) {
                                        Text("$emoji $count", modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp), style = MaterialTheme.typography.labelSmall)
                                    }
                                }
                            }
                        }

                        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(horizontal = 4.dp, vertical = 2.dp)) {
                            Text(message.at, style = MaterialTheme.typography.bodySmall.copy(fontSize = 10.5.sp), color = colors.faint)
                            if (rich.editedBody != null && !rich.deleted) Text("diedit", style = MaterialTheme.typography.bodySmall.copy(fontSize = 10.5.sp), color = colors.faint)
                            if (isStarred) Text("★", style = MaterialTheme.typography.bodySmall.copy(fontSize = 11.sp), color = colors.amberText)
                            if (isPinned) Text("📌", style = MaterialTheme.typography.bodySmall.copy(fontSize = 11.sp), color = colors.accent)
                            if (excluded) Text("AI off", style = MaterialTheme.typography.bodySmall.copy(fontSize = 10.5.sp), color = colors.amberText)
                            if (mine) {
                                val tick = when (message.state) {
                                    MessageState.PENDING -> "⏳"
                                    MessageState.SENT -> "✓"
                                    MessageState.DELIVERED -> "✓✓"
                                    MessageState.READ -> "✓✓ dibaca"
                                    MessageState.FAILED -> "gagal"
                                }
                                Text(
                                    text = tick,
                                    style = MaterialTheme.typography.bodySmall.copy(fontSize = 10.5.sp),
                                    color = if (message.state == MessageState.READ) colors.accent else if (message.state == MessageState.FAILED) colors.coralText else colors.faint,
                                    modifier = if (message.state == MessageState.FAILED) Modifier.clickable { viewModel.retryMessage(message.id) } else Modifier,
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    if (briefOpen) {
        BriefBottomSheet(
            conversationTitle = conversation.title,
            transcript = transcript,
            scenario = uiState.scenario,
            summaryDisabled = uiState.state.killSwitches.features.summary,
            aiDisabledReason = uiState.aiDisabledReason,
            aiViewModel = aiViewModel,
            onDismiss = { briefOpen = false },
            onJumpToMessage = ::jumpToMessage,
            onOpenMemory = { briefOpen = false; onNavigateToMemory() },
            onFeedback = { msg -> scope.launch { snackbarHostState.showSnackbar(msg) } },
        )
    }

    if (attachSheetOpen) {
        AttachmentComposerSheet(
            viewOnce = viewOnceNext,
            hdMedia = hdMediaNext,
            onToggleViewOnce = { viewOnceNext = !viewOnceNext },
            onToggleHdMedia = { hdMediaNext = !hdMediaNext },
            onPickPhoto = { photoPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageAndVideo)) },
            onOpenStickerPicker = { stickerSheetOpen = true },
            onOpenPollCreator = { pollDialogOpen = true },
            onOpenEventCreator = { eventDialogOpen = true },
            onSendLocation = { lbl, live -> viewModel.sendMessage(conversation.id, lbl, rich = ExtraRichMessageData(locationLabel = lbl, liveLocationMinutes = live)) },
            onSendContact = {
                val p = uiState.scenario.people.firstOrNull { it.id != uiState.viewerId }
                if (p != null) viewModel.sendMessage(conversation.id, "Kontak: ${p.name}", rich = ExtraRichMessageData(contactCardName = p.name, contactCardPhone = p.phone))
            },
            onSendDocument = { viewModel.sendMessage(conversation.id, "Lampiran: Proposal_Ringkas.pdf (240 KB)", kind = MessageKind.FILE) },
            onOpenAiStudio = onOpenAiStudio,
            onDismiss = { attachSheetOpen = false },
        )
    }

    if (stickerSheetOpen) {
        StickerGifSheet(
            onSendSticker = { emoji, label -> viewModel.sendMessage(conversation.id, label, rich = ExtraRichMessageData(stickerEmoji = emoji)) },
            onSendGif = { gif -> viewModel.sendMessage(conversation.id, gif) },
            onSendEmoji = { emoji -> draft += emoji },
            onDismiss = { stickerSheetOpen = false },
        )
    }

    if (pollDialogOpen) {
        CreatePollDialog(
            onCreate = { q, opts, multi, anon -> viewModel.createPoll(conversation.id, q, opts, multi, anon); pollDialogOpen = false },
            onDismiss = { pollDialogOpen = false },
        )
    }

    if (eventDialogOpen) {
        CreateEventDialog(
            onCreate = { t, d, tm, loc -> viewModel.createEvent(conversation.id, t, d, tm, loc); eventDialogOpen = false },
            onDismiss = { eventDialogOpen = false },
        )
    }

    selectedMsgForActions?.let { msg ->
        MessageActionsSheet(
            message = msg,
            displayBody = uiState.displayBodyFor(msg),
            isMine = msg.authorId == uiState.viewerId,
            isStarred = msg.id in uiState.superApp.starredMessages,
            isPinned = pinnedId == msg.id,
            isAiWorkspace = isAiWorkspace,
            onReact = { emoji -> viewModel.toggleReaction(msg.id, emoji) },
            onReply = { replyTo = msg },
            onForward = { forwardMessage = msg },
            onCopy = {
                clipboard.setText(AnnotatedString(uiState.displayBodyFor(msg)))
                scope.launch { snackbarHostState.showSnackbar("Pesan disalin.") }
            },
            onStar = { viewModel.toggleStarMessage(msg.id) },
            onPin = { viewModel.togglePinMessage(conversation.id, msg.id) },
            onTranslate = {
                if (uiState.aiDisabledReason != null) {
                    scope.launch { snackbarHostState.showSnackbar(uiState.aiDisabledReason!!) }
                } else {
                    aiViewModel.translateMessage(
                        text = uiState.displayBodyFor(msg),
                        targetLanguage = if (uiState.superApp.language == AppLanguage.ID) "Bahasa Inggris" else "Bahasa Indonesia",
                        onResult = { tr -> viewModel.setMessageTranslation(msg.id, tr) },
                        onError = { err -> scope.launch { snackbarHostState.showSnackbar(err) } },
                    )
                }
            },
            onEdit = { editingMessage = msg; editDraft = uiState.displayBodyFor(msg) },
            onDelete = { viewModel.deleteMessage(msg.id) },
            onToggleAiExclusion = { viewModel.toggleAiExclusion(msg.id) },
            onDismiss = { selectedMsgForActions = null },
        )
    }

    editingMessage?.let { msg ->
        AlertDialog(
            onDismissRequest = { editingMessage = null },
            title = { Text("Edit Pesan") },
            text = { OutlinedTextField(value = editDraft, onValueChange = { editDraft = it }, modifier = Modifier.fillMaxWidth()) },
            confirmButton = {
                Button(onClick = { viewModel.editMessage(msg.id, editDraft); editingMessage = null }) { Text("Simpan") }
            },
            dismissButton = { TextButton(onClick = { editingMessage = null }) { Text("Batal") } },
        )
    }

    forwardMessage?.let { msg ->
        AlertDialog(
            onDismissRequest = { forwardMessage = null },
            title = { Text("Teruskan ke Obrolan") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    uiState.visibleConversations.forEach { target ->
                        Surface(
                            onClick = {
                                viewModel.forwardMessage(target.id, uiState.displayBodyFor(msg), conversation.title)
                                forwardMessage = null
                                scope.launch { snackbarHostState.showSnackbar("Diteruskan ke ${target.title}") }
                            },
                            shape = RoundedCornerShape(10.dp),
                            color = colors.sunken,
                            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                        ) {
                            Box(modifier = Modifier.padding(12.dp), contentAlignment = Alignment.CenterStart) {
                                Text(target.title, style = MaterialTheme.typography.bodyMedium, color = colors.text)
                            }
                        }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { forwardMessage = null }) { Text("Batal") } },
        )
    }
}

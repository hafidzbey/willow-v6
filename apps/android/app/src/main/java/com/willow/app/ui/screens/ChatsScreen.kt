package com.willow.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.willow.app.R
import com.willow.app.model.*
import com.willow.app.ui.components.*
import com.willow.app.ui.theme.WillowTheme
import com.willow.app.viewmodel.WillowUiState

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ChatsScreen(
    uiState: WillowUiState,
    onOpenConversation: (String) -> Unit,
    onOpenMiniApps: () -> Unit,
    onOpenAiStudio: () -> Unit,
    onOpenUpdates: () -> Unit,
    onToggleArchive: (String) -> Unit,
    onToggleLock: (String) -> Unit,
    onToggleFavorite: (String) -> Unit,
    onToggleMute: (String) -> Unit,
    onCreateGroup: (title: String, desc: String, members: List<String>, announceOnly: Boolean, approvalRequired: Boolean) -> Unit,
) {
    val colors = WillowTheme.colors
    val sa = uiState.superApp
    val visibleAll = uiState.visibleConversations
    var query by remember { mutableStateOf("") }
    var filter by remember { mutableStateOf(ChatFilter.ALL) }
    var showCreateGroup by remember { mutableStateOf(false) }
    var showStarred by remember { mutableStateOf(false) }
    var unlockTarget by remember { mutableStateOf<String?>(null) }
    var lockPinInput by remember { mutableStateOf("") }

    val filtered = remember(visibleAll, query, filter, sa.archivedChats, sa.lockedChats, sa.favoriteChats) {
        visibleAll.filter { conv ->
            val archived = conv.id in sa.archivedChats
            val locked = conv.id in sa.lockedChats
            val fav = conv.id in sa.favoriteChats
            val msgs = uiState.messagesFor(conv.id)
            val last = msgs.lastOrNull()
            val unread = if (last != null) (last.seq - conv.lastReadSeq).coerceAtLeast(0) else 0
            val matchesFilter = when (filter) {
                ChatFilter.ALL -> !archived && !locked
                ChatFilter.UNREAD -> !archived && unread > 0
                ChatFilter.FAVORITES -> fav
                ChatFilter.GROUPS -> conv.memberIds.size > 2
                ChatFilter.ARCHIVED -> archived
                ChatFilter.LOCKED -> locked
            }
            val q = query.trim().lowercase()
            val matchesQuery = q.isEmpty() ||
                conv.title.lowercase().contains(q) ||
                msgs.any { uiState.displayBodyFor(it).lowercase().contains(q) }
            matchesFilter && matchesQuery
        }
    }

    val organization = filtered.filter { it.scope == ConversationScope.ORGANIZATION }
    val personal = filtered.filter { it.scope == ConversationScope.PERSONAL }
    val role = uiState.state.role

    Scaffold(
        containerColor = colors.bg,
        floatingActionButton = {
            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(10.dp)) {
                SmallFloatingActionButton(
                    onClick = onOpenAiStudio,
                    containerColor = colors.accentSoft,
                    contentColor = colors.accent,
                    modifier = Modifier.testTag("fab_ai_studio"),
                ) {
                    Icon(Icons.Outlined.AutoAwesome, contentDescription = "Buka Asisten AI")
                }
                FloatingActionButton(
                    onClick = { showCreateGroup = true },
                    containerColor = colors.accent,
                    contentColor = Color.White,
                    modifier = Modifier.testTag("fab_new_group"),
                ) {
                    Icon(Icons.Outlined.GroupAdd, contentDescription = "Buat grup baru")
                }
            }
        },
    ) { innerPadding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .background(colors.bg),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 96.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Obrolan", style = MaterialTheme.typography.headlineMedium, color = colors.text)
                        Text(
                            text = "${visibleAll.size} percakapan · ${sa.starredMessages.size} berbintang",
                            style = MaterialTheme.typography.bodySmall,
                            color = colors.muted,
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        IconButton(onClick = { showStarred = true }, modifier = Modifier.testTag("open_starred_button")) {
                            Icon(Icons.Outlined.StarOutline, contentDescription = "Pesan berbintang", tint = colors.text)
                        }
                        FilledTonalButton(
                            onClick = onOpenMiniApps,
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                            modifier = Modifier.heightIn(min = 48.dp).testTag("open_miniapps_chip"),
                        ) {
                            Icon(Icons.Outlined.Apps, contentDescription = stringResource(R.string.cd_miniapps), modifier = Modifier.size(17.dp))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text("Mini Apps", style = MaterialTheme.typography.labelMedium)
                        }
                    }
                }
            }

            item {
                OutlinedTextField(
                    value = query,
                    onValueChange = { query = it },
                    placeholder = { Text("Cari chat, pesan, grup, atau media…") },
                    leadingIcon = { Icon(Icons.Outlined.Search, contentDescription = null, tint = colors.muted) },
                    trailingIcon = {
                        if (query.isNotEmpty()) {
                            IconButton(onClick = { query = "" }) {
                                Icon(Icons.Outlined.Close, contentDescription = "Hapus pencarian")
                            }
                        }
                    },
                    singleLine = true,
                    shape = RoundedCornerShape(999.dp),
                    modifier = Modifier.fillMaxWidth().testTag("global_search_input"),
                )
            }

            // Stories / Status mini-rail
            item {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    item {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            modifier = Modifier
                                .width(64.dp)
                                .clickable { onOpenUpdates() },
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(54.dp)
                                    .clip(CircleShape)
                                    .background(colors.accentSoft)
                                    .border(2.dp, colors.accent, CircleShape),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(Icons.Outlined.Add, contentDescription = "Tambah status", tint = colors.accent)
                            }
                            Spacer(modifier = Modifier.height(4.dp))
                            Text("Status Saya", style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.sp), maxLines = 1, color = colors.text)
                        }
                    }
                    items(sa.statuses.filter { !it.muted }, key = { it.id }) { st ->
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            modifier = Modifier
                                .width(64.dp)
                                .clickable { onOpenUpdates() },
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(54.dp)
                                    .clip(CircleShape)
                                    .border(2.5.dp, colors.accent, CircleShape)
                                    .padding(3.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                WillowAvatar(name = st.authorName, size = 46.dp)
                            }
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(
                                text = st.authorName.substringBefore(" "),
                                style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.sp),
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                color = colors.muted,
                            )
                        }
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
                    ChatFilter.entries.forEach { f ->
                        FilterChip(
                            selected = filter == f,
                            onClick = { filter = f },
                            label = { Text(f.label) },
                        )
                    }
                }
            }

            uiState.aiDisabledReason?.let { reason ->
                item {
                    WillowCard(containerColor = colors.amberSoft, borderColor = colors.amberText.copy(alpha = 0.35f)) {
                        Text(reason, style = MaterialTheme.typography.bodySmall, color = colors.amberText)
                    }
                }
            }

            if (organization.isNotEmpty()) {
                item { SectionTitle(title = "Workspace & Grup", modifier = Modifier.padding(top = 4.dp)) }
                items(organization, key = { it.id }) { conv ->
                    ConversationRowCard(
                        conversation = conv,
                        uiState = uiState,
                        isFavorite = conv.id in sa.favoriteChats,
                        isArchived = conv.id in sa.archivedChats,
                        isLocked = conv.id in sa.lockedChats,
                        isMuted = conv.id in sa.mutedChats || conv.muted,
                        onOpen = {
                            if (conv.id in sa.lockedChats) unlockTarget = conv.id
                            else onOpenConversation(conv.id)
                        },
                        onToggleArchive = { onToggleArchive(conv.id) },
                        onToggleLock = { onToggleLock(conv.id) },
                        onToggleFavorite = { onToggleFavorite(conv.id) },
                        onToggleMute = { onToggleMute(conv.id) },
                    )
                }
            }

            if (personal.isNotEmpty()) {
                item { SectionTitle(title = "Pribadi", subtitle = "— AI mati", modifier = Modifier.padding(top = 6.dp)) }
                items(personal, key = { it.id }) { conv ->
                    ConversationRowCard(
                        conversation = conv,
                        uiState = uiState,
                        isFavorite = conv.id in sa.favoriteChats,
                        isArchived = conv.id in sa.archivedChats,
                        isLocked = conv.id in sa.lockedChats,
                        isMuted = conv.id in sa.mutedChats || conv.muted,
                        onOpen = {
                            if (conv.id in sa.lockedChats) unlockTarget = conv.id
                            else onOpenConversation(conv.id)
                        },
                        onToggleArchive = { onToggleArchive(conv.id) },
                        onToggleLock = { onToggleLock(conv.id) },
                        onToggleFavorite = { onToggleFavorite(conv.id) },
                        onToggleMute = { onToggleMute(conv.id) },
                    )
                }
            }

            if (filtered.isEmpty()) {
                item {
                    EmptyStateView(
                        icon = Icons.Outlined.ChatBubbleOutline,
                        title = "Tidak ada percakapan",
                        body = if (query.isNotBlank()) "Coba kata kunci lain atau ubah filter." else "Pilih filter lain atau buat grup baru.",
                    )
                }
            }

            if (role == DemoRole.GUEST) {
                item {
                    WillowCard {
                        Text(
                            "Sebagai tamu, Anda hanya melihat ruangan tempat Anda diundang.",
                            style = MaterialTheme.typography.bodySmall,
                            color = colors.muted,
                        )
                    }
                }
            }
        }
    }

    if (showCreateGroup) {
        CreateGroupDialog(
            people = uiState.scenario.people.filter { it.onWillow && it.id != uiState.viewerId },
            onDismiss = { showCreateGroup = false },
            onCreate = { title, desc, members, announce, approval ->
                onCreateGroup(title, desc, members, announce, approval)
                showCreateGroup = false
            },
        )
    }

    if (showStarred) {
        AlertDialog(
            onDismissRequest = { showStarred = false },
            title = { Text("Pesan Berbintang (${sa.starredMessages.size})") },
            text = {
                val starred = uiState.allConversations.flatMap { c ->
                    uiState.messagesFor(c.id).filter { it.id in sa.starredMessages }.map { c.title to it }
                }
                if (starred.isEmpty()) {
                    Text("Belum ada pesan berbintang. Ketuk ikon aksi di dalam obrolan untuk menandai pesan penting.")
                } else {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        starred.take(8).forEach { (title, m) ->
                            Surface(color = colors.sunken, shape = RoundedCornerShape(10.dp), modifier = Modifier.fillMaxWidth()) {
                                Column(modifier = Modifier.padding(10.dp)) {
                                    Text(title, style = MaterialTheme.typography.labelSmall, color = colors.accent)
                                    Text(uiState.displayBodyFor(m), style = MaterialTheme.typography.bodySmall, color = colors.text)
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { showStarred = false }) { Text("Tutup") } },
        )
    }

    unlockTarget?.let { targetId ->
        AlertDialog(
            onDismissRequest = { unlockTarget = null; lockPinInput = "" },
            title = { Text("Buka Obrolan Terkunci") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Obrolan ini dilindungi Kunci Chat / Biometrik.", style = MaterialTheme.typography.bodySmall)
                    OutlinedTextField(
                        value = lockPinInput,
                        onValueChange = { lockPinInput = it.take(6) },
                        label = { Text("PIN demo (bebas 4 digit / kosongkan)") },
                        singleLine = true,
                    )
                }
            },
            confirmButton = {
                Button(onClick = {
                    val id = targetId
                    unlockTarget = null
                    lockPinInput = ""
                    onOpenConversation(id)
                }) { Text("Buka dengan Biometrik") }
            },
            dismissButton = {
                TextButton(onClick = { unlockTarget = null; lockPinInput = "" }) { Text("Batal") }
            },
        )
    }
}

@Composable
private fun ConversationRowCard(
    conversation: Conversation,
    uiState: WillowUiState,
    isFavorite: Boolean,
    isArchived: Boolean,
    isLocked: Boolean,
    isMuted: Boolean,
    onOpen: () -> Unit,
    onToggleArchive: () -> Unit,
    onToggleLock: () -> Unit,
    onToggleFavorite: () -> Unit,
    onToggleMute: () -> Unit,
) {
    val colors = WillowTheme.colors
    val messages = uiState.messagesFor(conversation.id)
    val last = messages.lastOrNull()
    val unread = if (last != null) (last.seq - conversation.lastReadSeq).coerceAtLeast(0) else 0
    val draft = uiState.superApp.drafts[conversation.id]
    var menuOpen by remember { mutableStateOf(false) }

    val preview = when {
        !draft.isNullOrBlank() -> "Draf: $draft"
        last == null -> "Belum ada pesan"
        else -> {
            val author = uiState.person(last.authorId)
            val prefix = if (last.authorId == uiState.viewerId) "Anda: " else "${author?.name?.substringBefore(" ") ?: ""}: "
            prefix + uiState.displayBodyFor(last)
        }
    }

    WillowCard(
        onClick = onOpen,
        contentPadding = PaddingValues(start = 14.dp, end = 4.dp, top = 10.dp, bottom = 10.dp),
        modifier = Modifier.testTag("conversation_row_${conversation.id}"),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            WillowAvatar(name = conversation.title, size = 46.dp, online = conversation.scope == ConversationScope.PERSONAL)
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
                    if (conversation.privacyMode == PrivacyMode.AI_WORKSPACE) {
                        Icon(Icons.Outlined.AutoAwesome, contentDescription = stringResource(R.string.cd_ai_workspace), tint = colors.accent, modifier = Modifier.size(14.dp))
                    } else {
                        Icon(Icons.Outlined.Lock, contentDescription = stringResource(R.string.cd_private_room), tint = colors.faint, modifier = Modifier.size(13.dp))
                    }
                    if (conversation.pinned) Icon(Icons.Outlined.PushPin, contentDescription = "Disematkan", tint = colors.faint, modifier = Modifier.size(13.dp))
                    if (isFavorite) Icon(Icons.Outlined.Star, contentDescription = "Favorit", tint = colors.amberText, modifier = Modifier.size(13.dp))
                    if (isMuted) Icon(Icons.Outlined.NotificationsOff, contentDescription = "Dibisukan", tint = colors.faint, modifier = Modifier.size(13.dp))
                    if (isLocked) Icon(Icons.Outlined.EnhancedEncryption, contentDescription = "Terkunci", tint = colors.accent, modifier = Modifier.size(13.dp))
                }
                Spacer(modifier = Modifier.height(2.dp))
                Text(
                    text = preview,
                    style = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp),
                    color = if (!draft.isNullOrBlank()) colors.coralText else colors.muted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            if (unread > 0) {
                Box(
                    modifier = Modifier
                        .sizeIn(minWidth = 22.dp, minHeight = 22.dp)
                        .clip(CircleShape)
                        .background(if (isMuted) colors.faint else colors.accent)
                        .padding(horizontal = 6.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = unread.toString(),
                        color = Color.White,
                        style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp, fontWeight = FontWeight.Bold),
                    )
                }
            }
            Box {
                IconButton(onClick = { menuOpen = true }) {
                    Icon(Icons.Outlined.MoreVert, contentDescription = "Opsi chat", tint = colors.muted, modifier = Modifier.size(18.dp))
                }
                DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }) {
                    DropdownMenuItem(text = { Text(if (isFavorite) "Hapus dari Favorit" else "Tambah ke Favorit") }, onClick = { onToggleFavorite(); menuOpen = false })
                    DropdownMenuItem(text = { Text(if (isMuted) "Bunyikan Notifikasi" else "Bisukan Notifikasi") }, onClick = { onToggleMute(); menuOpen = false })
                    DropdownMenuItem(text = { Text(if (isArchived) "Batal Arsipkan" else "Arsipkan Obrolan") }, onClick = { onToggleArchive(); menuOpen = false })
                    DropdownMenuItem(text = { Text(if (isLocked) "Buka Kunci Obrolan" else "Kunci Obrolan") }, onClick = { onToggleLock(); menuOpen = false })
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun CreateGroupDialog(
    people: List<Person>,
    onDismiss: () -> Unit,
    onCreate: (String, String, List<String>, Boolean, Boolean) -> Unit,
) {
    var title by remember { mutableStateOf("") }
    var desc by remember { mutableStateOf("") }
    var announceOnly by remember { mutableStateOf(false) }
    var approvalRequired by remember { mutableStateOf(false) }
    val selected = remember { mutableStateListOf<String>() }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Buat Grup Baru") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(value = title, onValueChange = { title = it }, label = { Text("Nama Grup") }, singleLine = true)
                OutlinedTextField(value = desc, onValueChange = { desc = it }, label = { Text("Deskripsi") }, singleLine = true)
                Text("Pilih Anggota:", style = MaterialTheme.typography.labelMedium)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    people.forEach { p ->
                        val active = p.id in selected
                        FilterChip(
                            selected = active,
                            onClick = { if (active) selected.remove(p.id) else selected.add(p.id) },
                            label = { Text(p.name.substringBefore(" ")) },
                        )
                    }
                }
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                    Text("Hanya admin boleh kirim", style = MaterialTheme.typography.bodySmall)
                    Switch(checked = announceOnly, onCheckedChange = { announceOnly = it })
                }
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                    Text("Wajib persetujuan anggota", style = MaterialTheme.typography.bodySmall)
                    Switch(checked = approvalRequired, onCheckedChange = { approvalRequired = it })
                }
            }
        },
        confirmButton = {
            Button(
                enabled = title.isNotBlank(),
                onClick = { onCreate(title, desc, selected.toList(), announceOnly, approvalRequired) },
            ) { Text("Buat Grup") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Batal") } },
    )
}

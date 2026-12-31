package com.willow.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.willow.app.model.*
import com.willow.app.ui.components.SectionTitle
import com.willow.app.ui.components.WillowAvatar
import com.willow.app.ui.components.WillowBadge
import com.willow.app.ui.components.WillowCard
import com.willow.app.ui.theme.*
import com.willow.app.viewmodel.WillowUiState

private val statusGradients = listOf(
    listOf(WillowIris, WillowIrisLight),
    listOf(Color(0xFF0E7490), Color(0xFF22D3EE)),
    listOf(Color(0xFF15803D), Color(0xFF86EFAC)),
    listOf(Color(0xFFB45309), Color(0xFFFBBF24)),
)

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun UpdatesScreen(
    uiState: WillowUiState,
    onAddStatus: (StatusKind, String, Int, PrivacyAudience, String?) -> Unit,
    onReactStatus: (String, String) -> Unit,
    onToggleMuteStatus: (String) -> Unit,
    onToggleFollowChannel: (String) -> Unit,
    onCreateChannel: (name: String, desc: String, category: String, isPublic: Boolean) -> Unit,
    onCreateCommunity: (name: String, desc: String, announcement: String) -> Unit,
    onOpenAiStudio: () -> Unit,
) {
    val colors = WillowTheme.colors
    val sa = uiState.superApp
    var section by remember { mutableStateOf(0) } // 0=Status, 1=Saluran, 2=Komunitas
    var activeStatus by remember { mutableStateOf<StatusUpdate?>(null) }
    var showNewStatus by remember { mutableStateOf(false) }
    var showNewChannel by remember { mutableStateOf(false) }
    var showNewCommunity by remember { mutableStateOf(false) }
    var channelSearch by remember { mutableStateOf("") }

    Column(modifier = Modifier.fillMaxSize().background(colors.bg)) {
        Column(modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Column {
                    Text("Jelajah", style = MaterialTheme.typography.headlineMedium, color = colors.text)
                    Text("Status 24 jam, Saluran & Komunitas", style = MaterialTheme.typography.bodySmall, color = colors.muted)
                }
                FilledTonalButton(
                    onClick = onOpenAiStudio,
                    modifier = Modifier.heightIn(min = 48.dp).testTag("updates_ai_studio_button"),
                ) {
                    Icon(Icons.Outlined.AutoAwesome, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("AI Studio")
                }
            }
            SingleChoiceSegmentedButtonRow(modifier = Modifier.fillMaxWidth()) {
                listOf("Status", "Saluran", "Komunitas").forEachIndexed { idx, lbl ->
                    SegmentedButton(
                        selected = section == idx,
                        onClick = { section = idx },
                        shape = SegmentedButtonDefaults.itemShape(idx, 3),
                    ) { Text(lbl, maxLines = 1) }
                }
            }
        }

        LazyColumn(
            modifier = Modifier.weight(1f),
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            when (section) {
                0 -> {
                    item {
                        WillowCard(onClick = { showNewStatus = true }, containerColor = colors.accentSoft, borderColor = colors.accent.copy(alpha = 0.3f)) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                Box(modifier = Modifier.size(46.dp).clip(CircleShape).background(colors.accent), contentAlignment = Alignment.Center) {
                                    Icon(Icons.Outlined.Add, contentDescription = null, tint = Color.White)
                                }
                                Column(modifier = Modifier.weight(1f)) {
                                    Text("Buat Status Baru", style = MaterialTheme.typography.titleSmall, color = colors.text)
                                    Text("Teks, foto, video, suara, atau musik · kedaluwarsa 24 jam", style = MaterialTheme.typography.bodySmall, color = colors.muted)
                                }
                            }
                        }
                    }
                    item { SectionTitle(title = "Status Terbaru") }
                    items(sa.statuses, key = { it.id }) { st ->
                        WillowCard(onClick = { activeStatus = st }) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                Box(
                                    modifier = Modifier
                                        .size(48.dp)
                                        .clip(CircleShape)
                                        .border(2.5.dp, if (st.muted) colors.border else colors.accent, CircleShape)
                                        .padding(3.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    WillowAvatar(name = st.authorName, size = 40.dp)
                                }
                                Column(modifier = Modifier.weight(1f)) {
                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                        Text(st.authorName, style = MaterialTheme.typography.titleSmall, color = colors.text)
                                        WillowBadge(st.kind.label, BadgeTone.NEUTRAL)
                                    }
                                    Text(st.text, style = MaterialTheme.typography.bodySmall, color = colors.muted, maxLines = 1)
                                    Text("${st.at} · ${st.expiresIn} · ${st.viewers} penonton", style = MaterialTheme.typography.labelSmall, color = colors.faint)
                                }
                                IconButton(onClick = { onToggleMuteStatus(st.id) }) {
                                    Icon(
                                        if (st.muted) Icons.Outlined.NotificationsOff else Icons.Outlined.NotificationsActive,
                                        contentDescription = "Bisukan status",
                                        tint = colors.muted,
                                    )
                                }
                            }
                        }
                    }
                }

                1 -> {
                    item {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                            OutlinedTextField(
                                value = channelSearch,
                                onValueChange = { channelSearch = it },
                                placeholder = { Text("Cari saluran publik…") },
                                leadingIcon = { Icon(Icons.Outlined.Search, contentDescription = null) },
                                singleLine = true,
                                shape = RoundedCornerShape(999.dp),
                                modifier = Modifier.weight(1f),
                            )
                            Button(onClick = { showNewChannel = true }, modifier = Modifier.heightIn(min = 48.dp)) {
                                Text("+ Buat")
                            }
                        }
                    }
                    val channels = sa.channels.filter {
                        channelSearch.isBlank() || it.name.lowercase().contains(channelSearch.lowercase())
                    }
                    items(channels, key = { it.id }) { ch ->
                        WillowCard {
                            Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                WillowAvatar(name = ch.name, size = 44.dp)
                                Column(modifier = Modifier.weight(1f)) {
                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                                        Text(ch.name, style = MaterialTheme.typography.titleSmall, color = colors.text)
                                        if (ch.isVerified) Icon(Icons.Outlined.Verified, contentDescription = "Terverifikasi", tint = colors.signalText, modifier = Modifier.size(16.dp))
                                        WillowBadge(if (ch.isPublic) "Publik" else "Privat", BadgeTone.NEUTRAL)
                                    }
                                    Text(ch.description, style = MaterialTheme.typography.bodySmall, color = colors.muted)
                                    Text("${ch.followers} pengikut · ${ch.category}", style = MaterialTheme.typography.labelSmall, color = colors.faint)
                                }
                                OutlinedButton(onClick = { onToggleFollowChannel(ch.id) }, modifier = Modifier.heightIn(min = 48.dp)) {
                                    Text(if (ch.isFollowing) "Mengikuti" else "Ikuti")
                                }
                            }
                            ch.posts.firstOrNull()?.let { post ->
                                Spacer(modifier = Modifier.height(10.dp))
                                Surface(color = colors.sunken, shape = RoundedCornerShape(10.dp), modifier = Modifier.fillMaxWidth()) {
                                    Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                        Text(post.text, style = MaterialTheme.typography.bodySmall, color = colors.text)
                                        post.pollQuestion?.let { Text("📊 $it", style = MaterialTheme.typography.labelSmall, color = colors.accent) }
                                        post.voiceDurationSec?.let { Text("🎙 Voice update (${it}s)", style = MaterialTheme.typography.labelSmall, color = colors.accent) }
                                        Text("${post.at} · ${post.views} tayangan · ❤ ${post.likes}", style = MaterialTheme.typography.labelSmall, color = colors.faint)
                                    }
                                }
                            }
                        }
                    }
                }

                else -> {
                    item {
                        Button(onClick = { showNewCommunity = true }, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp), shape = RoundedCornerShape(12.dp)) {
                            Icon(Icons.Outlined.Groups, contentDescription = null)
                            Spacer(modifier = Modifier.width(8.dp))
                            Text("Buat Komunitas Baru")
                        }
                    }
                    items(sa.communities, key = { it.id }) { com ->
                        WillowCard {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                Box(
                                    modifier = Modifier.size(46.dp).clip(RoundedCornerShape(12.dp)).background(colors.accentSoft),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(Icons.Outlined.Groups, contentDescription = null, tint = colors.accent)
                                }
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(com.name, style = MaterialTheme.typography.titleMedium, color = colors.text)
                                    Text("${com.memberCount} anggota · Kode: ${com.inviteCode}", style = MaterialTheme.typography.labelSmall, color = colors.faint)
                                }
                            }
                            Spacer(modifier = Modifier.height(6.dp))
                            Text(com.description, style = MaterialTheme.typography.bodySmall, color = colors.muted)
                            Spacer(modifier = Modifier.height(8.dp))
                            Surface(color = colors.leafSoft, shape = RoundedCornerShape(10.dp), modifier = Modifier.fillMaxWidth()) {
                                Text("📢 ${com.announcement}", modifier = Modifier.padding(10.dp), style = MaterialTheme.typography.bodySmall, color = colors.leafText)
                            }
                            Spacer(modifier = Modifier.height(8.dp))
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                com.subgroups.forEach { sg -> WillowBadge(sg, BadgeTone.IRIS) }
                            }
                            com.upcomingEvent?.let {
                                Spacer(modifier = Modifier.height(8.dp))
                                Text("📅 Acara terdekat: $it", style = MaterialTheme.typography.labelSmall, color = colors.muted)
                            }
                        }
                    }
                }
            }
        }
    }

    activeStatus?.let { st ->
        val grad = statusGradients[st.colorIndex % statusGradients.size]
        AlertDialog(
            onDismissRequest = { activeStatus = null },
            containerColor = colors.surface,
            title = {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    WillowAvatar(name = st.authorName, size = 32.dp)
                    Column {
                        Text(st.authorName, style = MaterialTheme.typography.titleSmall)
                        Text("${st.at} · ${st.audience.label}", style = MaterialTheme.typography.labelSmall, color = colors.faint)
                    }
                }
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Box(
                        modifier = Modifier.fillMaxWidth().height(170.dp).clip(RoundedCornerShape(16.dp)).background(Brush.linearGradient(grad)).padding(18.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Text(st.text, color = Color.White, style = MaterialTheme.typography.titleMedium, textAlign = TextAlign.Center)
                            st.musicTitle?.let {
                                Spacer(modifier = Modifier.height(8.dp))
                                Text("♪ $it", color = Color.White.copy(alpha = 0.9f), style = MaterialTheme.typography.labelSmall)
                            }
                            st.linkPreview?.let {
                                Spacer(modifier = Modifier.height(8.dp))
                                Text("🔗 $it", color = Color.White.copy(alpha = 0.9f), style = MaterialTheme.typography.labelSmall)
                            }
                        }
                    }
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly) {
                        listOf("❤️", "🔥", "👏", "😂", "👍").forEach { e ->
                            Surface(onClick = { onReactStatus(st.id, e); activeStatus = null }, shape = CircleShape, color = colors.sunken, modifier = Modifier.minimumInteractiveComponentSize().size(44.dp)) {
                                Box(contentAlignment = Alignment.Center) { Text(e, fontSize = 18.sp) }
                            }
                        }
                    }
                    Text("👁 ${st.viewers} penonton · Reaksi: ${st.reactions.joinToString(" ").ifEmpty { "-" }}", style = MaterialTheme.typography.labelSmall, color = colors.muted)
                }
            },
            confirmButton = { TextButton(onClick = { activeStatus = null }) { Text("Tutup") } },
        )
    }

    if (showNewStatus) {
        var text by remember { mutableStateOf("") }
        var kind by remember { mutableStateOf(StatusKind.TEXT) }
        var colorIdx by remember { mutableStateOf(0) }
        var audience by remember { mutableStateOf(PrivacyAudience.CONTACTS) }
        var music by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showNewStatus = false },
            title = { Text("Posting Status (24 jam)") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        items(StatusKind.entries) { k ->
                            FilterChip(selected = kind == k, onClick = { kind = k }, label = { Text(k.label) })
                        }
                    }
                    OutlinedTextField(value = text, onValueChange = { text = it }, label = { Text("Isi status") }, minLines = 2)
                    if (kind == StatusKind.MUSIC) {
                        OutlinedTextField(value = music, onValueChange = { music = it }, label = { Text("Judul lagu") }, singleLine = true)
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        statusGradients.indices.forEach { idx ->
                            Box(
                                modifier = Modifier
                                    .minimumInteractiveComponentSize()
                                    .size(32.dp)
                                    .clip(CircleShape)
                                    .background(Brush.linearGradient(statusGradients[idx]))
                                    .border(if (colorIdx == idx) 3.dp else 0.dp, colors.text, CircleShape)
                                    .let { m -> m },
                            )
                            TextButton(onClick = { colorIdx = idx }) { Text("${idx + 1}") }
                        }
                    }
                }
            },
            confirmButton = {
                Button(enabled = text.isNotBlank(), onClick = {
                    onAddStatus(kind, text, colorIdx, audience, music.takeIf { it.isNotBlank() })
                    showNewStatus = false
                }) { Text("Terbitkan") }
            },
            dismissButton = { TextButton(onClick = { showNewStatus = false }) { Text("Batal") } },
        )
    }

    if (showNewChannel) {
        var name by remember { mutableStateOf("") }
        var desc by remember { mutableStateOf("") }
        var isPublic by remember { mutableStateOf(true) }
        AlertDialog(
            onDismissRequest = { showNewChannel = false },
            title = { Text("Buat Saluran Baru") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Nama Saluran") }, singleLine = true)
                    OutlinedTextField(value = desc, onValueChange = { desc = it }, label = { Text("Deskripsi") })
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Text("Saluran Publik", style = MaterialTheme.typography.bodySmall)
                        Switch(checked = isPublic, onCheckedChange = { isPublic = it })
                    }
                }
            },
            confirmButton = {
                Button(enabled = name.isNotBlank(), onClick = {
                    onCreateChannel(name, desc, "Umum", isPublic)
                    showNewChannel = false
                }) { Text("Buat") }
            },
            dismissButton = { TextButton(onClick = { showNewChannel = false }) { Text("Batal") } },
        )
    }

    if (showNewCommunity) {
        var name by remember { mutableStateOf("") }
        var desc by remember { mutableStateOf("") }
        var ann by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showNewCommunity = false },
            title = { Text("Buat Komunitas Baru") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Nama Komunitas") }, singleLine = true)
                    OutlinedTextField(value = desc, onValueChange = { desc = it }, label = { Text("Deskripsi") })
                    OutlinedTextField(value = ann, onValueChange = { ann = it }, label = { Text("Pengumuman pertama") })
                }
            },
            confirmButton = {
                Button(enabled = name.isNotBlank(), onClick = {
                    onCreateCommunity(name, desc, ann)
                    showNewCommunity = false
                }) { Text("Buat") }
            },
            dismissButton = { TextButton(onClick = { showNewCommunity = false }) { Text("Batal") } },
        )
    }
}

package com.willow.app.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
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
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.willow.app.model.*
import com.willow.app.ui.components.SectionTitle
import com.willow.app.ui.components.WillowAvatar
import com.willow.app.ui.components.WillowBadge
import com.willow.app.ui.components.WillowCard
import com.willow.app.ui.theme.AlertCoral
import com.willow.app.ui.theme.DeepInk
import com.willow.app.ui.theme.SuccessGreen
import com.willow.app.ui.theme.WillowGreenDark
import com.willow.app.ui.theme.WillowIris
import com.willow.app.ui.theme.WillowTheme
import com.willow.app.ui.theme.WillowWordmarkGreen
import com.willow.app.viewmodel.WillowUiState
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Composable
fun CallsScreen(
    uiState: WillowUiState,
    onStartCall: (title: String, video: Boolean) -> Unit,
    onCreateCallLink: (link: String) -> Unit,
) {
    val colors = WillowTheme.colors
    val clipboard = LocalClipboardManager.current
    val scope = rememberCoroutineScope()
    val snackbar = remember { SnackbarHostState() }

    Scaffold(containerColor = colors.bg, snackbarHost = { SnackbarHost(snackbar) }) { padding ->
        LazyColumn(
            modifier = Modifier.fillMaxSize().padding(padding),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item {
                Column {
                    Text("Panggilan", style = MaterialTheme.typography.headlineMedium, color = colors.text)
                    Text("Suara & Video · Grup · Tautan Panggilan", style = MaterialTheme.typography.bodySmall, color = colors.muted)
                }
            }
            item {
                WillowCard(
                    onClick = {
                        val link = "https://willow.app/call/${(100000..999999).random()}"
                        clipboard.setText(AnnotatedString(link))
                        onCreateCallLink(link)
                        scope.launch { snackbar.showSnackbar("Tautan panggilan dibuat & disalin: $link") }
                    },
                    containerColor = colors.accentSoft,
                    borderColor = colors.accent.copy(alpha = 0.3f),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Box(modifier = Modifier.size(44.dp).clip(CircleShape).background(colors.accent), contentAlignment = Alignment.Center) {
                            Icon(Icons.Outlined.Link, contentDescription = null, tint = Color.White)
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Buat Tautan Panggilan", style = MaterialTheme.typography.titleSmall, color = colors.text)
                            Text("Bagikan agar anggota tim bisa bergabung kapan saja", style = MaterialTheme.typography.bodySmall, color = colors.muted)
                        }
                        Icon(Icons.Outlined.ChevronRight, contentDescription = null, tint = colors.accent)
                    }
                }
            }
            item { SectionTitle(title = "Riwayat Panggilan") }
            items(uiState.superApp.calls, key = { it.id }) { call ->
                WillowCard {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        WillowAvatar(name = call.title, size = 44.dp)
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = call.title,
                                style = MaterialTheme.typography.titleSmall,
                                color = if (call.direction == CallDirection.MISSED) colors.coralText else colors.text,
                            )
                            Text("${call.kind.label} · ${call.direction.label} · ${call.at} · ${call.durationLabel}", style = MaterialTheme.typography.bodySmall, color = colors.muted)
                            call.joinableLink?.let {
                                WillowBadge("Tautan aktif · Gabung", BadgeTone.LEAF, icon = Icons.Outlined.Lock)
                            }
                        }
                        val isVideo = call.kind == CallKind.VIDEO || call.kind == CallKind.GROUP_VIDEO
                        IconButton(onClick = { onStartCall(call.title, isVideo) }) {
                            Icon(if (isVideo) Icons.Outlined.Videocam else Icons.Outlined.Call, contentDescription = "Panggil ulang", tint = colors.accent)
                        }
                    }
                }
            }
            item {
                WillowCard(containerColor = colors.sunken) {
                    Text(
                        "Catatan: Tampilan panggilan aktif berjalan sebagai simulasi antarmuka lokal. Streaming media suara/video produksi memerlukan SFU server (LiveKit).",
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.muted,
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ActiveCallScreen(
    title: String,
    initialVideo: Boolean,
    protectIp: Boolean,
    onEnd: () -> Unit,
) {
    BackHandler(onBack = onEnd)
    var muted by remember { mutableStateOf(false) }
    var videoOn by remember { mutableStateOf(initialVideo) }
    var speaker by remember { mutableStateOf(initialVideo) }
    var bluetooth by remember { mutableStateOf(false) }
    var screenShare by remember { mutableStateOf(false) }
    var frontCam by remember { mutableStateOf(true) }
    var pipMode by remember { mutableStateOf(false) }
    var seconds by remember { mutableStateOf(0) }

    LaunchedEffect(Unit) {
        while (true) {
            delay(1000)
            seconds += 1
        }
    }

    val mm = (seconds / 60).toString().padStart(2, '0')
    val ss = (seconds % 60).toString().padStart(2, '0')

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Brush.verticalGradient(listOf(WillowWordmarkGreen, WillowGreenDark)))
            .windowInsetsPadding(WindowInsets.safeDrawing)
            .padding(24.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().align(Alignment.TopCenter),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            WillowBadge(text = if (protectIp) "Terenkripsi · IP Dilindungi" else "Terenkripsi (UI Demo)", tone = BadgeTone.LEAF, icon = Icons.Outlined.Lock)
            WillowBadge(text = if (screenShare) "Berbagi Layar" else "Kualitas: Baik", tone = BadgeTone.SIGNAL)
        }

        Column(
            modifier = Modifier.align(Alignment.Center),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Box(
                modifier = Modifier.size(if (pipMode) 80.dp else 112.dp).clip(CircleShape).background(WillowIris.copy(alpha = 0.25f)),
                contentAlignment = Alignment.Center,
            ) {
                WillowAvatar(name = title, size = if (pipMode) 64.dp else 94.dp, online = true)
            }
            Text(title, style = MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.SemiBold), color = Color.White)
            Text(
                text = "$mm:$ss · ${if (videoOn) "Video (${if (frontCam) "Depan" else "Belakang"})" else "Suara"}${if (pipMode) " · Mode PiP" else ""}",
                style = MaterialTheme.typography.bodyMedium,
                color = Color.White.copy(alpha = 0.78f),
            )
            Text("Simulasi panggilan (SFU eksternal belum terhubung)", style = MaterialTheme.typography.labelSmall, color = Color.White.copy(alpha = 0.55f))
        }

        Column(
            modifier = Modifier.fillMaxWidth().align(Alignment.BottomCenter),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                CallControlBtn(if (muted) Icons.Outlined.MicOff else Icons.Outlined.Mic, "Mute", muted) { muted = !muted }
                CallControlBtn(if (videoOn) Icons.Outlined.Videocam else Icons.Outlined.VideocamOff, "Kamera", !videoOn) { videoOn = !videoOn }
                CallControlBtn(Icons.Outlined.Cameraswitch, "Balik", false) { frontCam = !frontCam }
                CallControlBtn(Icons.Outlined.VolumeUp, "Speaker", speaker) { speaker = !speaker }
                CallControlBtn(Icons.Outlined.Bluetooth, "BT", bluetooth) { bluetooth = !bluetooth }
                CallControlBtn(Icons.Outlined.ScreenShare, "Layar", screenShare) { screenShare = !screenShare }
                CallControlBtn(Icons.Outlined.PictureInPictureAlt, "PiP", pipMode) { pipMode = !pipMode }
            }
            FloatingActionButton(
                onClick = onEnd,
                containerColor = AlertCoral,
                contentColor = Color.White,
                shape = CircleShape,
                modifier = Modifier.size(64.dp),
            ) {
                Icon(Icons.Outlined.CallEnd, contentDescription = "Akhiri panggilan", modifier = Modifier.size(28.dp))
            }
        }
    }
}

@Composable
private fun CallControlBtn(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    active: Boolean,
    onClick: () -> Unit,
) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Surface(
            onClick = onClick,
            shape = CircleShape,
            color = if (active) SuccessGreen.copy(alpha = 0.9f) else Color.White.copy(alpha = 0.14f),
            modifier = Modifier.size(48.dp),
        ) {
            Box(contentAlignment = Alignment.Center) {
                Icon(icon, contentDescription = label, tint = Color.White, modifier = Modifier.size(22.dp))
            }
        }
        Spacer(modifier = Modifier.height(4.dp))
        Text(label, style = MaterialTheme.typography.labelSmall, color = Color.White.copy(alpha = 0.85f))
    }
}

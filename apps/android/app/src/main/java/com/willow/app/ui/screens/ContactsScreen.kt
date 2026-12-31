package com.willow.app.ui.screens

import android.content.Intent
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.willow.app.model.*
import com.willow.app.ui.components.*
import com.willow.app.ui.theme.WillowTheme
import com.willow.app.viewmodel.WillowUiState
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ContactsScreen(
    uiState: WillowUiState,
    onSetContactConsent: (Boolean) -> Unit,
    onSetDiscoverability: (Discoverability) -> Unit,
) {
    val colors = WillowTheme.colors
    val context = LocalContext.current
    val clipboard = LocalClipboardManager.current
    val scope = rememberCoroutineScope()
    val snackbar = remember { SnackbarHostState() }

    val role = uiState.state.role
    val me = uiState.viewer
    val others = uiState.scenario.people.filter { it.id != uiState.viewerId }
    val onWillow = others.filter { it.onWillow }
    val notYet = others.filter { !it.onWillow }

    var showQr by remember { mutableStateOf(false) }
    var copied by remember { mutableStateOf(false) }

    val invitePath = "willow.app/invite/${me?.username?.ifEmpty { "demo" } ?: "demo"}"
    val inviteUrl = "https://$invitePath"

    fun copyLink() {
        clipboard.setText(AnnotatedString(inviteUrl))
        copied = true
        scope.launch {
            snackbar.showSnackbar("Tautan undangan disalin.")
            delay(2000)
            copied = false
        }
    }

    fun shareLink() {
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, "Gabung dengan saya di Willow: $inviteUrl")
        }
        context.startActivity(Intent.createChooser(intent, "Bagikan tautan undangan"))
    }

    Scaffold(
        containerColor = colors.bg,
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        if (role == DemoRole.GUEST) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding)
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Text("Kontak", style = MaterialTheme.typography.headlineMedium, color = colors.text)
                WillowCard {
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                        verticalAlignment = Alignment.Top,
                    ) {
                        Icon(Icons.Outlined.Lock, contentDescription = null, tint = colors.faint)
                        Column {
                            Text(
                                text = "Direktori tidak tersedia untuk tamu",
                                style = MaterialTheme.typography.titleSmall,
                                color = colors.text,
                            )
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(
                                text = "Sebagai tamu, Anda tidak dapat melihat daftar anggota organisasi. Anda tetap dapat berkomunikasi di ruangan tempat Anda diundang.",
                                style = MaterialTheme.typography.bodySmall,
                                color = colors.muted,
                            )
                        }
                    }
                }
            }
            return@Scaffold
        }

        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item {
                Column {
                    Text("Kontak", style = MaterialTheme.typography.headlineMedium, color = colors.text)
                    Text(
                        text = "${onWillow.size} di Willow · ${notYet.size} belum bergabung",
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.muted,
                    )
                }
            }

            if (!uiState.state.contactConsent) {
                item {
                    WillowCard(
                        containerColor = colors.accentSoft,
                        borderColor = colors.accent.copy(alpha = 0.3f),
                    ) {
                        Text(
                            text = "Sinkronkan kontak untuk menemukan rekan kerja",
                            style = MaterialTheme.typography.titleSmall,
                            color = colors.text,
                        )
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(
                            text = "Buku alamat tetap di ponsel Anda. Yang dikirim hanya sidik digital dari nomor, bukan nomornya sendiri.",
                            style = MaterialTheme.typography.bodySmall,
                            color = colors.muted,
                        )
                        Spacer(modifier = Modifier.height(10.dp))
                        Button(
                            onClick = { onSetContactConsent(true) },
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier
                                .heightIn(min = 48.dp)
                                .testTag("contacts_allow_button"),
                        ) { Text("Izinkan kontak") }
                    }
                }
            }

            item {
                SectionTitle(title = "Di Willow", modifier = Modifier.padding(top = 4.dp))
            }
            items(onWillow, key = { it.id }) { p ->
                WillowCard(contentPadding = PaddingValues(horizontal = 14.dp, vertical = 12.dp)) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        WillowAvatar(name = p.name, size = 44.dp, online = p.online)
                        Column(modifier = Modifier.weight(1f)) {
                            Text(p.name, style = MaterialTheme.typography.titleSmall, color = colors.text)
                            Text(
                                text = "${if (p.username.isNotEmpty()) "@${p.username} · " else ""}${p.title}",
                                style = MaterialTheme.typography.bodySmall,
                                color = colors.muted,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        if (p.role == DemoRole.GUEST) {
                            WillowBadge("tamu", BadgeTone.AMBER)
                        }
                    }
                }
            }

            if (notYet.isNotEmpty()) {
                item {
                    SectionTitle(title = "Belum bergabung", modifier = Modifier.padding(top = 6.dp))
                }
                items(notYet, key = { it.id }) { p ->
                    WillowCard(contentPadding = PaddingValues(horizontal = 14.dp, vertical = 12.dp)) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            WillowAvatar(name = p.name, size = 44.dp)
                            Column(modifier = Modifier.weight(1f)) {
                                Text(p.name, style = MaterialTheme.typography.titleSmall, color = colors.text)
                                Text(p.title, style = MaterialTheme.typography.bodySmall, color = colors.muted)
                            }
                            OutlinedButton(
                                onClick = {
                                    scope.launch {
                                        snackbar.showSnackbar("Undangan untuk ${p.name} disiapkan.")
                                    }
                                    shareLink()
                                },
                                shape = RoundedCornerShape(10.dp),
                                modifier = Modifier.heightIn(min = 48.dp),
                            ) { Text("Undang") }
                        }
                    }
                }
            }

            item {
                SectionTitle(title = "Profil dan undangan Anda", modifier = Modifier.padding(top = 6.dp))
            }
            item {
                WillowCard {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        WillowAvatar(name = me?.name ?: "?", size = 50.dp, online = true)
                        Column(modifier = Modifier.weight(1f)) {
                            Text(me?.name ?: "-", style = MaterialTheme.typography.titleMedium, color = colors.text)
                            Text(
                                text = if (!me?.username.isNullOrEmpty()) "@${me?.username}" else "Belum punya username",
                                style = MaterialTheme.typography.bodySmall,
                                color = colors.muted,
                            )
                            Text(
                                text = me?.phone ?: "",
                                style = MaterialTheme.typography.bodySmall,
                                color = colors.faint,
                            )
                        }
                    }
                    Spacer(modifier = Modifier.height(14.dp))
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        OutlinedButton(
                            onClick = { showQr = !showQr },
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier
                                .heightIn(min = 48.dp)
                                .testTag("toggle_qr_button"),
                        ) {
                            Icon(Icons.Outlined.QrCode2, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text(if (showQr) "Sembunyikan QR" else "Tampilkan QR")
                        }
                        OutlinedButton(
                            onClick = ::copyLink,
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.heightIn(min = 48.dp),
                        ) {
                            Icon(Icons.Outlined.ContentCopy, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text(if (copied) "Tersalin!" else "Salin tautan")
                        }
                        OutlinedButton(
                            onClick = ::shareLink,
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.heightIn(min = 48.dp),
                        ) {
                            Icon(Icons.Outlined.Share, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text("Bagikan")
                        }
                    }

                    if (showQr) {
                        Spacer(modifier = Modifier.height(16.dp))
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(colors.sunken, RoundedCornerShape(12.dp))
                                .padding(20.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                InviteQrCode(value = inviteUrl, label = invitePath, size = 180.dp)
                                Spacer(modifier = Modifier.height(6.dp))
                                Text(
                                    text = "Kode QR ini dapat dipindai untuk terhubung langsung.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = colors.faint,
                                )
                            }
                        }
                    }
                }
            }

            item {
                WillowCard {
                    Text(
                        text = "Siapa yang dapat menemukan Anda lewat nomor telepon",
                        style = MaterialTheme.typography.titleSmall,
                        color = colors.text,
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    Discoverability.entries.forEach { option ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 48.dp)
                                .clickable { onSetDiscoverability(option) },
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            RadioButton(
                                selected = uiState.state.discoverability == option,
                                onClick = { onSetDiscoverability(option) },
                            )
                            Text(option.label, style = MaterialTheme.typography.bodyMedium, color = colors.text)
                        }
                    }
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = "Pengaturan ini ditegakkan di server. Jika Anda memilih “Tidak ada”, nomor Anda tidak akan cocok dengan kontak siapa pun.",
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.faint,
                    )
                }
            }

            if (uiState.state.contactConsent) {
                item {
                    WillowCard {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text("Sinkronisasi kontak aktif", style = MaterialTheme.typography.titleSmall, color = colors.text)
                                Text(
                                    text = "Mencabutnya akan menghapus data pencocokan yang sudah diunggah.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = colors.muted,
                                )
                            }
                            Switch(
                                checked = uiState.state.contactConsent,
                                onCheckedChange = onSetContactConsent,
                            )
                        }
                    }
                }
            }
        }
    }
}

package com.willow.app.ui.screens

import android.content.Intent
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.unit.dp
import com.willow.app.R
import com.willow.app.data.SuperAppData
import com.willow.app.model.*
import com.willow.app.ui.components.InviteQrCode
import com.willow.app.ui.components.SectionTitle
import com.willow.app.ui.components.WillowAvatar
import com.willow.app.ui.components.WillowBadge
import com.willow.app.ui.components.WillowCard
import com.willow.app.ui.theme.WillowTheme
import com.willow.app.viewmodel.WillowUiState
import com.willow.app.viewmodel.WillowViewModel
import kotlinx.coroutines.launch

@Composable
fun ProfileAndAccountsScreen(
    uiState: WillowUiState,
    viewModel: WillowViewModel,
    onBack: () -> Unit,
) {
    BackHandler(onBack = onBack)
    val colors = WillowTheme.colors
    val acc = uiState.activeAccount
    var name by remember(acc.id) { mutableStateOf(acc.displayName) }
    var username by remember(acc.id) { mutableStateOf(acc.username) }
    var bio by remember(acc.id) { mutableStateOf(acc.bio) }
    var phone by remember(acc.id) { mutableStateOf(acc.phone) }
    var showAddAcc by remember { mutableStateOf(false) }
    var showPinDialog by remember { mutableStateOf(false) }
    var pinInput by remember { mutableStateOf(acc.twoStepPin) }
    val snackbar = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()

    val photoPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) {
            viewModel.updateActiveProfile(photoUri = uri.toString())
            scope.launch { snackbar.showSnackbar("Foto profil diperbarui.") }
        }
    }

    Scaffold(
        containerColor = colors.bg,
        snackbarHost = { SnackbarHost(snackbar) },
        topBar = { SimpleSubTopBar("Akun & Multi-Akun", onBack) },
    ) { padding ->
        LazyColumn(modifier = Modifier.fillMaxSize().padding(padding), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item {
                WillowCard {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                        WillowAvatar(name = acc.displayName, size = 60.dp, online = true)
                        Column(modifier = Modifier.weight(1f)) {
                            Text(acc.displayName, style = MaterialTheme.typography.titleLarge, color = colors.text)
                            Text("@${acc.username} · ${acc.phone}", style = MaterialTheme.typography.bodySmall, color = colors.muted)
                            acc.photoUri?.let { Text("Foto profil kustom tersimpan", style = MaterialTheme.typography.labelSmall, color = colors.leafText) }
                        }
                        OutlinedButton(onClick = { photoPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }) {
                            Text("Foto")
                        }
                    }
                    Spacer(modifier = Modifier.height(12.dp))
                    OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Nama Tampilan") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    Spacer(modifier = Modifier.height(8.dp))
                    OutlinedTextField(value = username, onValueChange = { username = it }, label = { Text("Username") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    Spacer(modifier = Modifier.height(8.dp))
                    OutlinedTextField(value = bio, onValueChange = { bio = it }, label = { Text("Bio / Tentang") }, modifier = Modifier.fillMaxWidth())
                    Spacer(modifier = Modifier.height(8.dp))
                    OutlinedTextField(value = phone, onValueChange = { phone = it }, label = { Text("Ganti Nomor Telepon") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    Spacer(modifier = Modifier.height(10.dp))
                    Button(
                        onClick = {
                            viewModel.updateActiveProfile(displayName = name, username = username, bio = bio, phone = phone)
                            scope.launch { snackbar.showSnackbar("Profil disimpan.") }
                        },
                        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                    ) { Text("Simpan Perubahan Profil") }
                }
            }
            item {
                WillowCard {
                    Text("Keamanan Akun", style = MaterialTheme.typography.titleSmall, color = colors.text)
                    Spacer(modifier = Modifier.height(6.dp))
                    Row(modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Verifikasi Dua Langkah (PIN)", style = MaterialTheme.typography.bodyMedium, color = colors.text)
                            Text(if (acc.twoStepEnabled) "Aktif" else "Belum aktif", style = MaterialTheme.typography.bodySmall, color = colors.muted)
                        }
                        Switch(checked = acc.twoStepEnabled, onCheckedChange = { if (it) showPinDialog = true else viewModel.updateActiveProfile(twoStepEnabled = false) })
                    }
                    Row(modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Autentikasi Passkey", style = MaterialTheme.typography.bodyMedium, color = colors.text)
                            Text("Login cepat dengan kunci sandi perangkat", style = MaterialTheme.typography.bodySmall, color = colors.muted)
                        }
                        Switch(checked = acc.passkeyEnabled, onCheckedChange = { viewModel.updateActiveProfile(passkeyEnabled = it) })
                    }
                }
            }
            item {
                SectionTitle(title = "Beralih / Kelola Multi-Akun", action = {
                    TextButton(onClick = { showAddAcc = true }) { Text("+ Tambah Akun") }
                })
            }
            items(uiState.superApp.accounts, key = { it.id }) { a ->
                val isActive = a.id == uiState.superApp.activeAccountId
                WillowCard(
                    onClick = { viewModel.switchAccount(a.id) },
                    containerColor = if (isActive) colors.accentSoft else colors.surface,
                    borderColor = if (isActive) colors.accent.copy(alpha = 0.4f) else colors.border,
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        WillowAvatar(name = a.displayName, size = 40.dp, online = isActive)
                        Column(modifier = Modifier.weight(1f)) {
                            Text(a.displayName, style = MaterialTheme.typography.titleSmall, color = colors.text)
                            Text("${a.phone} · @${a.username}", style = MaterialTheme.typography.bodySmall, color = colors.muted)
                        }
                        if (isActive) WillowBadge("Aktif", BadgeTone.IRIS)
                    }
                }
            }
            item {
                WillowCard {
                    Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                        InviteQrCode(value = "https://willow.app/u/${acc.username}", label = "willow.app/u/${acc.username}", size = 160.dp)
                    }
                }
            }
        }
    }

    if (showPinDialog) {
        AlertDialog(
            onDismissRequest = { showPinDialog = false },
            title = { Text("Atur PIN 2FA (6 Digit)") },
            text = { OutlinedTextField(value = pinInput, onValueChange = { pinInput = it.filter { c -> c.isDigit() }.take(6) }, label = { Text("PIN") }, singleLine = true) },
            confirmButton = {
                Button(enabled = pinInput.length == 6, onClick = {
                    viewModel.updateActiveProfile(twoStepEnabled = true, twoStepPin = pinInput)
                    showPinDialog = false
                }) { Text("Aktifkan") }
            },
            dismissButton = { TextButton(onClick = { showPinDialog = false }) { Text("Batal") } },
        )
    }

    if (showAddAcc) {
        var newName by remember { mutableStateOf("") }
        var newPhone by remember { mutableStateOf("+62812") }
        var newUser by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showAddAcc = false },
            title = { Text("Tambah Akun Willow") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = newName, onValueChange = { newName = it }, label = { Text("Nama") }, singleLine = true)
                    OutlinedTextField(value = newPhone, onValueChange = { newPhone = it }, label = { Text("Nomor HP") }, singleLine = true)
                    OutlinedTextField(value = newUser, onValueChange = { newUser = it }, label = { Text("Username") }, singleLine = true)
                }
            },
            confirmButton = {
                Button(enabled = newName.isNotBlank(), onClick = {
                    viewModel.addAccount(newName, newPhone, newUser.ifBlank { newName.lowercase().replace(" ", "") }, "Anggota Willow")
                    showAddAcc = false
                }) { Text("Simpan") }
            },
            dismissButton = { TextButton(onClick = { showAddAcc = false }) { Text("Batal") } },
        )
    }
}

@Composable
fun LinkedDevicesScreen(
    uiState: WillowUiState,
    onLinkDevice: (String, String) -> Unit,
    onLogoutDevice: (String) -> Unit,
    onBack: () -> Unit,
) {
    BackHandler(onBack = onBack)
    val colors = WillowTheme.colors
    var showQrLogin by remember { mutableStateOf(false) }

    Scaffold(containerColor = colors.bg, topBar = { SimpleSubTopBar("Perangkat Tertaut & Willow Web", onBack) }) { padding ->
        LazyColumn(modifier = Modifier.fillMaxSize().padding(padding), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item {
                WillowCard(containerColor = colors.accentSoft, borderColor = colors.accent.copy(alpha = 0.3f)) {
                    Text("Sinkronisasi Multi-Perangkat", style = MaterialTheme.typography.titleMedium, color = colors.text)
                    Spacer(modifier = Modifier.height(4.dp))
                    Text("Gunakan Willow di Web, Windows, macOS, dan tablet secara independen dengan sesi terkelola.", style = MaterialTheme.typography.bodySmall, color = colors.muted)
                    Spacer(modifier = Modifier.height(10.dp))
                    Button(onClick = { showQrLogin = true }, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                        Icon(Icons.Outlined.QrCodeScanner, contentDescription = null)
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("Tautkan Perangkat (QR Web / Desktop)")
                    }
                }
            }
            items(uiState.superApp.linkedDevices, key = { it.id }) { dev ->
                WillowCard {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Icon(if (dev.platform.contains("Android")) Icons.Outlined.PhoneAndroid else Icons.Outlined.Laptop, contentDescription = null, tint = colors.accent)
                        Column(modifier = Modifier.weight(1f)) {
                            Text(dev.name, style = MaterialTheme.typography.titleSmall, color = colors.text)
                            Text("${dev.platform} · ${dev.lastActive} · ${dev.location}", style = MaterialTheme.typography.bodySmall, color = colors.muted)
                        }
                        if (dev.current) WillowBadge("Aktif", BadgeTone.LEAF)
                        else TextButton(onClick = { onLogoutDevice(dev.id) }, colors = ButtonDefaults.textButtonColors(contentColor = colors.coralText)) {
                            Text("Keluar")
                        }
                    }
                }
            }
        }
    }

    if (showQrLogin) {
        AlertDialog(
            onDismissRequest = { showQrLogin = false },
            title = { Text("Tautkan Willow Web") },
            text = {
                Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    InviteQrCode(value = "https://willow.app/link/${System.currentTimeMillis()}", label = "Sesi Web QR · berlaku 2 menit", size = 160.dp)
                    Text("Pindai kode ini dari web.willow.app (simulasi prototipe).", style = MaterialTheme.typography.bodySmall, color = colors.muted)
                }
            },
            confirmButton = {
                Button(onClick = {
                    onLinkDevice("Willow Web · Edge", "Web Browser")
                    showQrLogin = false
                }) { Text("Simulasikan Tertaut") }
            },
            dismissButton = { TextButton(onClick = { showQrLogin = false }) { Text("Batal") } },
        )
    }
}

@Composable
fun BackupAndStorageScreen(
    uiState: WillowUiState,
    viewModel: WillowViewModel,
    onBack: () -> Unit,
) {
    BackHandler(onBack = onBack)
    val colors = WillowTheme.colors
    val context = LocalContext.current
    val p = uiState.superApp.privacy
    val snackbar = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()

    Scaffold(
        containerColor = colors.bg,
        snackbarHost = { SnackbarHost(snackbar) },
        topBar = { SimpleSubTopBar("Cadangan & Penyimpanan", onBack) },
    ) { padding ->
        LazyColumn(modifier = Modifier.fillMaxSize().padding(padding), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item {
                WillowCard {
                    Text("Cadangan Obrolan", style = MaterialTheme.typography.titleMedium, color = colors.text)
                    Text("Terakhir dicadangkan: ${p.backupLastAt}", style = MaterialTheme.typography.bodySmall, color = colors.muted)
                    Spacer(modifier = Modifier.height(8.dp))
                    Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("Cadangan terenkripsi (E2E lokal)", style = MaterialTheme.typography.bodyMedium, color = colors.text)
                        Switch(checked = p.encryptedBackup, onCheckedChange = { v -> viewModel.updatePrivacy { it.copy(encryptedBackup = v) } })
                    }
                    Spacer(modifier = Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(onClick = {
                            viewModel.runBackupNow()
                            scope.launch { snackbar.showSnackbar("Cadangan lokal berhasil diperbarui.") }
                        }, modifier = Modifier.weight(1f).heightIn(min = 48.dp)) { Text("Cadangkan") }
                        OutlinedButton(onClick = {
                            val json = viewModel.exportBackupJson()
                            val intent = Intent(Intent.ACTION_SEND).apply {
                                type = "text/plain"
                                putExtra(Intent.EXTRA_TEXT, json.take(3500))
                            }
                            context.startActivity(Intent.createChooser(intent, "Ekspor Cadangan Willow"))
                        }, modifier = Modifier.weight(1f).heightIn(min = 48.dp)) { Text("Ekspor JSON") }
                    }
                }
            }
            item {
                WillowCard {
                    Text("Penggunaan Penyimpanan", style = MaterialTheme.typography.titleMedium, color = colors.text)
                    Spacer(modifier = Modifier.height(6.dp))
                    Text("Total terpakai: ${p.storageUsedMb} MB · Duplikat media: ${p.duplicateMediaMb} MB", style = MaterialTheme.typography.bodySmall, color = colors.muted)
                    Spacer(modifier = Modifier.height(8.dp))
                    LinearProgressIndicator(progress = { (p.storageUsedMb / 1024f).coerceIn(0f, 1f) }, modifier = Modifier.fillMaxWidth(), color = colors.accent)
                    Spacer(modifier = Modifier.height(10.dp))
                    Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("Unduh media otomatis hanya Wi-Fi", style = MaterialTheme.typography.bodyMedium, color = colors.text)
                        Switch(checked = p.autoDownloadWifiOnly, onCheckedChange = { v -> viewModel.updatePrivacy { it.copy(autoDownloadWifiOnly = v) } })
                    }
                    Spacer(modifier = Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(
                            enabled = p.duplicateMediaMb > 0,
                            onClick = {
                                viewModel.cleanupDuplicateMedia()
                                scope.launch { snackbar.showSnackbar("Media duplikat dibersihkan.") }
                            },
                            modifier = Modifier.weight(1f).heightIn(min = 48.dp),
                        ) { Text("Bersihkan Duplikat") }
                        OutlinedButton(
                            onClick = {
                                viewModel.clearAllLocalMessages()
                                scope.launch { snackbar.showSnackbar("Pesan lokal tambahan dibersihkan.") }
                            },
                            colors = ButtonDefaults.outlinedButtonColors(contentColor = colors.coralText),
                            modifier = Modifier.weight(1f).heightIn(min = 48.dp),
                        ) { Text("Hapus Chat Lokal") }
                    }
                }
            }
        }
    }
}

@Composable
fun DeveloperAndArchScreen(
    uiState: WillowUiState,
    viewModel: WillowViewModel,
    onBack: () -> Unit,
) {
    BackHandler(onBack = onBack)
    val colors = WillowTheme.colors
    val clipboard = LocalClipboardManager.current
    var webhook by remember(uiState.superApp.webhookUrl) { mutableStateOf(uiState.superApp.webhookUrl) }
    val snackbar = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()

    Scaffold(containerColor = colors.bg, snackbarHost = { SnackbarHost(snackbar) }, topBar = { SimpleSubTopBar("Developer & Arsitektur", onBack) }) { padding ->
        LazyColumn(modifier = Modifier.fillMaxSize().padding(padding), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item {
                WillowCard {
                    Text("API Key & Webhook (Sandbox)", style = MaterialTheme.typography.titleMedium, color = colors.text)
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(uiState.superApp.devApiKey, style = MaterialTheme.typography.bodySmall, color = colors.accent)
                    Spacer(modifier = Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(onClick = {
                            clipboard.setText(AnnotatedString(uiState.superApp.devApiKey))
                            scope.launch { snackbar.showSnackbar("API Key demo disalin.") }
                        }, modifier = Modifier.weight(1f).heightIn(min = 48.dp)) { Text("Salin Key") }
                        Button(onClick = { viewModel.regenerateApiKey() }, modifier = Modifier.weight(1f).heightIn(min = 48.dp)) { Text("Rotasi Key") }
                    }
                    Spacer(modifier = Modifier.height(10.dp))
                    OutlinedTextField(value = webhook, onValueChange = { webhook = it }, label = { Text("Webhook Endpoint URL") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    Spacer(modifier = Modifier.height(6.dp))
                    OutlinedButton(onClick = {
                        viewModel.updateWebhookUrl(webhook)
                        scope.launch { snackbar.showSnackbar("Webhook URL disimpan.") }
                    }, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) { Text("Simpan Webhook") }
                    Spacer(modifier = Modifier.height(6.dp))
                    Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("Protokol Federasi (Self-hosted)", style = MaterialTheme.typography.bodyMedium, color = colors.text)
                        Switch(checked = uiState.superApp.federationEnabled, onCheckedChange = { viewModel.toggleFederation() })
                    }
                }
            }
            item { SectionTitle(title = "Status Infrastruktur & Layanan") }
            items(SuperAppData.architectureServices, key = { it.name }) { spec ->
                WillowCard(contentPadding = PaddingValues(12.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(spec.name, style = MaterialTheme.typography.titleSmall, color = colors.text)
                            Text(spec.detail, style = MaterialTheme.typography.bodySmall, color = colors.muted)
                        }
                        val tone = when (spec.status) {
                            "Aktif", "Android Aktif" -> BadgeTone.LEAF
                            "Sandbox", "Prototipe Lokal" -> BadgeTone.IRIS
                            else -> BadgeTone.NEUTRAL
                        }
                        WillowBadge(spec.status, tone)
                    }
                }
            }
        }
    }
}

@Composable
fun SimpleSubTopBar(title: String, onBack: () -> Unit) {
    val colors = WillowTheme.colors
    Column {
        Row(modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = stringResource(R.string.cd_back), tint = colors.text)
            }
            Text(title, style = MaterialTheme.typography.titleLarge, color = colors.text)
        }
        HorizontalDivider(color = colors.border)
    }
}

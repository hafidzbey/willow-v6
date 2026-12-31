package com.willow.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.willow.app.model.*
import com.willow.app.ui.components.*
import com.willow.app.ui.theme.WillowTheme
import com.willow.app.viewmodel.WillowUiState
import com.willow.app.viewmodel.WillowViewModel
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun SettingsScreen(
    uiState: WillowUiState,
    viewModel: WillowViewModel,
    onSetKillSwitch: (String, Boolean) -> Unit,
    onSetRetention: (String) -> Unit,
    onRequestDataAction: (ConsentKind) -> Unit,
    onResetDemo: () -> Unit,
    onOpenMiniApps: () -> Unit,
    onOpenAiStudio: () -> Unit,
    onOpenProfileAccounts: () -> Unit,
    onOpenLinkedDevices: () -> Unit,
    onOpenBackupStorage: () -> Unit,
    onOpenDeveloperArch: () -> Unit,
) {
    val colors = WillowTheme.colors
    val scenario = uiState.scenario
    val role = uiState.state.role
    val sa = uiState.superApp
    val priv = sa.privacy
    val acc = uiState.activeAccount
    val isAdmin = Permissions.can(role, DemoAction.ORG_MEMBERS_MANAGE)
    val canKill = Permissions.can(role, DemoAction.AI_KILL_SWITCH_TOGGLE)
    val scope = rememberCoroutineScope()
    val snackbar = remember { SnackbarHostState() }

    var showPermEducation by remember { mutableStateOf(false) }
    var showFingerprintDialog by remember { mutableStateOf(false) }
    var showBlockedDialog by remember { mutableStateOf(false) }
    var retentionMenuOpen by remember { mutableStateOf(false) }

    Scaffold(
        containerColor = colors.bg,
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            item {
                Text("Saya & Pengaturan", style = MaterialTheme.typography.headlineMedium, color = colors.text)
            }

            // Active Profile / Multi-Account Card
            item {
                WillowCard(
                    onClick = onOpenProfileAccounts,
                    modifier = Modifier.testTag("settings_profile_card"),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        WillowAvatar(name = acc.displayName, size = 54.dp, online = true)
                        Column(modifier = Modifier.weight(1f)) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Text(acc.displayName, style = MaterialTheme.typography.titleLarge, color = colors.text)
                                if (acc.isVerified) {
                                    Icon(
                                        Icons.Outlined.Verified,
                                        contentDescription = "Terverifikasi",
                                        tint = colors.accent,
                                        modifier = Modifier.size(16.dp),
                                    )
                                }
                            }
                            Text(
                                text = "@${acc.username} · ${acc.phone}",
                                style = MaterialTheme.typography.bodySmall,
                                color = colors.muted,
                            )
                            Text(
                                text = "${sa.accounts.size} akun tertaut · Ketuk untuk kelola profil & 2FA",
                                style = MaterialTheme.typography.labelSmall,
                                color = colors.accent,
                            )
                        }
                        Icon(Icons.Outlined.ChevronRight, contentDescription = null, tint = colors.faint)
                    }
                }
            }

            // Quick Shortcuts
            item {
                WillowCard(contentPadding = PaddingValues(0.dp)) {
                    SettingsShortcutRow(
                        icon = Icons.Outlined.AutoAwesome,
                        title = "Willow AI Studio",
                        subtitle = "Chat Gemini streaming, Stiker AI & agen pintar",
                        badge = "Live",
                        badgeTone = BadgeTone.LEAF,
                        accentTint = true,
                        onClick = onOpenAiStudio,
                        testTag = "settings_ai_studio_row",
                    )
                    HorizontalDivider(color = colors.border)
                    SettingsShortcutRow(
                        icon = Icons.Outlined.Laptop,
                        title = "Perangkat Tertaut & Willow Web",
                        subtitle = "${sa.linkedDevices.size} perangkat terhubung · Login QR",
                        onClick = onOpenLinkedDevices,
                        testTag = "settings_linked_devices_row",
                    )
                    HorizontalDivider(color = colors.border)
                    SettingsShortcutRow(
                        icon = Icons.Outlined.CloudUpload,
                        title = "Cadangan & Penyimpanan",
                        subtitle = "${priv.storageUsedMb} MB terpakai · Terakhir ${priv.backupLastAt}",
                        onClick = onOpenBackupStorage,
                        testTag = "settings_backup_row",
                    )
                    HorizontalDivider(color = colors.border)
                    SettingsShortcutRow(
                        icon = Icons.Outlined.Apps,
                        title = "Aplikasi Mini (Mini Programs)",
                        subtitle = "Katalog sandbox termasuk Kedai Kopi Starfindo",
                        onClick = onOpenMiniApps,
                        testTag = "settings_miniapps_row",
                    )
                    HorizontalDivider(color = colors.border)
                    SettingsShortcutRow(
                        icon = Icons.Outlined.Code,
                        title = "Developer & Status Arsitektur",
                        subtitle = "API key sandbox, webhook, federasi & layanan backend",
                        onClick = onOpenDeveloperArch,
                        testTag = "settings_developer_row",
                    )
                }
            }

            // Appearance & UX
            item { SectionTitle(title = "Tampilan & UX") }
            item {
                WillowCard {
                    Text("Tema Aplikasi", style = MaterialTheme.typography.titleSmall, color = colors.text)
                    Spacer(modifier = Modifier.height(6.dp))
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        AppThemeMode.entries.forEach { mode ->
                            FilterChip(
                                selected = sa.themeMode == mode,
                                onClick = { viewModel.setThemeMode(mode) },
                                label = { Text(mode.label) },
                            )
                        }
                    }

                    Spacer(modifier = Modifier.height(10.dp))
                    Text("Wallpaper Obrolan", style = MaterialTheme.typography.titleSmall, color = colors.text)
                    Spacer(modifier = Modifier.height(6.dp))
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        ChatWallpaper.entries.forEach { wp ->
                            FilterChip(
                                selected = sa.chatWallpaper == wp,
                                onClick = { viewModel.setChatWallpaper(wp) },
                                label = { Text(wp.label) },
                            )
                        }
                    }

                    Spacer(modifier = Modifier.height(10.dp))
                    Text("Ukuran Font", style = MaterialTheme.typography.titleSmall, color = colors.text)
                    Spacer(modifier = Modifier.height(6.dp))
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        FontScaleOption.entries.forEach { fs ->
                            FilterChip(
                                selected = sa.fontScale == fs,
                                onClick = { viewModel.setFontScale(fs) },
                                label = { Text(fs.label) },
                            )
                        }
                    }

                    Spacer(modifier = Modifier.height(10.dp))
                    Text("Bahasa Antarmuka", style = MaterialTheme.typography.titleSmall, color = colors.text)
                    Spacer(modifier = Modifier.height(6.dp))
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        AppLanguage.entries.forEach { lang ->
                            FilterChip(
                                selected = sa.language == lang,
                                onClick = {
                                    viewModel.setLanguage(lang)
                                    scope.launch {
                                        snackbar.showSnackbar("Preferensi bahasa disimpan: ${lang.label}")
                                    }
                                },
                                label = { Text(lang.label) },
                            )
                        }
                    }

                    Spacer(modifier = Modifier.height(6.dp))
                    KillSwitchRow("Umpan balik getar (Haptic)", priv.hapticFeedback) { v ->
                        viewModel.updatePrivacy { it.copy(hapticFeedback = v) }
                    }
                }
            }

            // Privacy & Security
            item { SectionTitle(title = "Privasi & Keamanan") }
            item {
                WillowCard {
                    PrivacyAudienceRow("Terakhir dilihat (Last seen)", priv.lastSeenPrivacy) { a ->
                        viewModel.updatePrivacy { it.copy(lastSeenPrivacy = a) }
                    }
                    PrivacyAudienceRow("Status online", priv.onlinePrivacy) { a ->
                        viewModel.updatePrivacy { it.copy(onlinePrivacy = a) }
                    }
                    PrivacyAudienceRow("Foto profil", priv.photoPrivacy) { a ->
                        viewModel.updatePrivacy { it.copy(photoPrivacy = a) }
                    }
                    PrivacyAudienceRow("Bio / Tentang", priv.aboutPrivacy) { a ->
                        viewModel.updatePrivacy { it.copy(aboutPrivacy = a) }
                    }
                    PrivacyAudienceRow("Status / Stories", priv.statusPrivacy) { a ->
                        viewModel.updatePrivacy { it.copy(statusPrivacy = a) }
                    }
                    PrivacyAudienceRow("Undangan grup", priv.groupInvitePrivacy) { a ->
                        viewModel.updatePrivacy { it.copy(groupInvitePrivacy = a) }
                    }

                    HorizontalDivider(modifier = Modifier.padding(vertical = 8.dp), color = colors.border)

                    KillSwitchRow("Laporan dibaca (Read receipts)", priv.readReceipts) { v ->
                        viewModel.updatePrivacy { it.copy(readReceipts = v) }
                    }
                    KillSwitchRow("Bisukan penelepon tidak dikenal", priv.silenceUnknownCallers) { v ->
                        viewModel.updatePrivacy { it.copy(silenceUnknownCallers = v) }
                    }
                    KillSwitchRow("Lindungi alamat IP saat panggilan", priv.protectCallIp) { v ->
                        viewModel.updatePrivacy { it.copy(protectCallIp = v) }
                    }
                    KillSwitchRow("Privasi pratinjau tautan", priv.linkPreviewPrivacy) { v ->
                        viewModel.updatePrivacy { it.copy(linkPreviewPrivacy = v) }
                    }
                    KillSwitchRow("Proteksi tangkapan layar (FLAG_SECURE)", priv.screenshotProtection) { v ->
                        viewModel.updatePrivacy { it.copy(screenshotProtection = v) }
                    }
                    KillSwitchRow("Kunci biometrik / Sidik jari", priv.biometricLock) { v ->
                        viewModel.updatePrivacy { it.copy(biometricLock = v) }
                    }
                    KillSwitchRow("Blokir pengguna tidak dikenal", priv.blockUnknownUsers) { v ->
                        viewModel.updatePrivacy { it.copy(blockUnknownUsers = v) }
                    }
                    KillSwitchRow("Deteksi spam otomatis", priv.spamDetection) { v ->
                        viewModel.updatePrivacy { it.copy(spamDetection = v) }
                    }
                    KillSwitchRow("Deteksi tautan mencurigakan", priv.suspiciousLinkDetection) { v ->
                        viewModel.updatePrivacy { it.copy(suspiciousLinkDetection = v) }
                    }
                    KillSwitchRow("Privasi obrolan lanjutan", priv.advancedChatPrivacy) { v ->
                        viewModel.updatePrivacy { it.copy(advancedChatPrivacy = v) }
                    }

                    Spacer(modifier = Modifier.height(8.dp))
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        OutlinedButton(
                            onClick = { showFingerprintDialog = true },
                            modifier = Modifier.heightIn(min = 48.dp),
                        ) {
                            Icon(Icons.Outlined.Key, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text("Verifikasi Kunci")
                        }
                        OutlinedButton(
                            onClick = { showBlockedDialog = true },
                            modifier = Modifier.heightIn(min = 48.dp),
                        ) {
                            Icon(Icons.Outlined.Block, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text("Diblokir (${sa.blockedIds.size})")
                        }
                    }
                }
            }

            // Notifications
            item { SectionTitle(title = "Notifikasi") }
            item {
                WillowCard {
                    KillSwitchRow("Suara notifikasi pesan", priv.notifMessageSound) { v ->
                        viewModel.updatePrivacy { it.copy(notifMessageSound = v) }
                    }
                    KillSwitchRow("Getar notifikasi", priv.notifVibrate) { v ->
                        viewModel.updatePrivacy { it.copy(notifVibrate = v) }
                    }
                    KillSwitchRow("Pratinjau isi pesan", priv.notifPreview) { v ->
                        viewModel.updatePrivacy { it.copy(notifPreview = v) }
                    }
                    KillSwitchRow("Hanya beri tahu saat disebut (@mention)", priv.notifMentionsOnly) { v ->
                        viewModel.updatePrivacy { it.copy(notifMentionsOnly = v) }
                    }
                    KillSwitchRow("Ikuti mode Jangan Ganggu (DND)", priv.notifDndRespect) { v ->
                        viewModel.updatePrivacy { it.copy(notifDndRespect = v) }
                    }
                }
            }

            // Role & Permissions Matrix
            item {
                SectionTitle(
                    title = "Peran dan izin",
                    action = {
                        TextButton(
                            onClick = { showPermEducation = true },
                            modifier = Modifier.heightIn(min = 48.dp),
                        ) {
                            Icon(Icons.Outlined.Shield, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(modifier = Modifier.width(4.dp))
                            Text("Pelajari izin", style = MaterialTheme.typography.labelMedium)
                        }
                    },
                )
            }
            item {
                WillowCard(contentPadding = PaddingValues(0.dp)) {
                    Column(modifier = Modifier.horizontalScroll(rememberScrollState())) {
                        Row(
                            modifier = Modifier
                                .background(colors.sunken)
                                .padding(horizontal = 12.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = "KEMAMPUAN",
                                style = MaterialTheme.typography.labelSmall,
                                color = colors.faint,
                                modifier = Modifier.width(190.dp),
                            )
                            DemoRole.entries.forEach { r ->
                                Text(
                                    text = r.shortLabel.uppercase(),
                                    style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.sp),
                                    color = if (r == role) colors.accent else colors.faint,
                                    textAlign = TextAlign.Center,
                                    modifier = Modifier.width(72.dp),
                                )
                            }
                        }
                        Permissions.matrixRows.forEachIndexed { idx, action ->
                            Row(
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 9.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = action.label,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = colors.text,
                                    modifier = Modifier.width(190.dp),
                                )
                                DemoRole.entries.forEach { r ->
                                    val allowed = Permissions.can(r, action)
                                    Box(
                                        modifier = Modifier
                                            .width(72.dp)
                                            .background(if (r == role) colors.accentSoft else colors.surface),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Text(
                                            text = if (allowed) "●" else "○",
                                            color = if (allowed) colors.leafText else colors.border,
                                            fontSize = 14.sp,
                                        )
                                    }
                                }
                            }
                            if (idx < Permissions.matrixRows.lastIndex) {
                                HorizontalDivider(color = colors.border)
                            }
                        }
                    }
                }
            }

            item {
                SectionTitle(title = "Catatan persetujuan", action = { PhaseTag(2) })
            }
            item {
                val records = uiState.state.consentRecords
                if (records.isEmpty()) {
                    EmptyStateView(
                        icon = Icons.Outlined.Shield,
                        title = "Belum ada catatan persetujuan",
                        body = "Setiap kali Anda memberi atau mencabut izin — untuk AI, sinkronisasi kontak, atau lainnya — Willow mencatatnya di sini.",
                    )
                } else {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        records.forEach { rec ->
                            WillowCard(contentPadding = PaddingValues(12.dp)) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    Text(rec.kind.label, style = MaterialTheme.typography.titleSmall, color = colors.text)
                                    val tone = when (rec.kind) {
                                        ConsentKind.AI_PROCESSING -> BadgeTone.IRIS
                                        ConsentKind.CONTACT_SYNC -> BadgeTone.LEAF
                                        ConsentKind.DATA_RETENTION -> BadgeTone.SIGNAL
                                        ConsentKind.DATA_EXPORT -> BadgeTone.AMBER
                                        ConsentKind.ACCOUNT_DELETION -> BadgeTone.CORAL
                                    }
                                    WillowBadge(rec.action.label, tone)
                                }
                                Spacer(modifier = Modifier.height(3.dp))
                                Text(
                                    text = listOfNotNull(
                                        rec.at,
                                        rec.policyVersion?.let { "Kebijakan $it" },
                                        rec.contextLabel,
                                    ).joinToString(" · "),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = colors.muted,
                                )
                                rec.note?.let {
                                    Text(it, style = MaterialTheme.typography.bodySmall, color = colors.faint)
                                }
                            }
                        }
                    }
                }
            }

            item { SectionTitle(title = "Status persetujuan AI") }
            item {
                WillowCard {
                    scenario.conversations.forEachIndexed { idx, conv ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Icon(
                                imageVector = if (conv.privacyMode == PrivacyMode.AI_WORKSPACE) Icons.Outlined.AutoAwesome else Icons.Outlined.Lock,
                                contentDescription = null,
                                tint = if (conv.privacyMode == PrivacyMode.AI_WORKSPACE) colors.accent else colors.faint,
                                modifier = Modifier.size(18.dp),
                            )
                            Text(conv.title, style = MaterialTheme.typography.bodyMedium, color = colors.text, modifier = Modifier.weight(1f))
                            WillowBadge(
                                text = when {
                                    conv.privacyMode == PrivacyMode.AI_WORKSPACE -> "AI Workspace"
                                    conv.scope == ConversationScope.PERSONAL -> "Pribadi — AI mati"
                                    else -> "Private Room"
                                },
                                tone = if (conv.privacyMode == PrivacyMode.AI_WORKSPACE) BadgeTone.IRIS else BadgeTone.NEUTRAL,
                            )
                        }
                        if (idx < scenario.conversations.lastIndex) HorizontalDivider(color = colors.border)
                    }
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(
                        text = "Kebijakan versi ${WillowViewModel.POLICY_VERSION}. Willow tidak pernah mengklaim end-to-end encryption untuk ruangan yang diproses AI. Sinkronisasi kontak: ${if (uiState.state.contactConsent) "aktif" else "tidak aktif"}.",
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.muted,
                    )
                }
            }

            item { SectionTitle(title = "Emergency AI kill switch", action = { PhaseTag(1) }) }
            item {
                if (!canKill) {
                    WillowCard {
                        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.Top) {
                            Icon(Icons.Outlined.Lock, contentDescription = null, tint = colors.faint)
                            Column {
                                Text("Tidak tersedia untuk peran ini", style = MaterialTheme.typography.titleSmall, color = colors.text)
                                Text(
                                    text = "Hanya Pemilik Organisasi, Admin Organisasi, dan Admin Workspace yang dapat mematikan pemrosesan AI.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = colors.muted,
                                )
                            }
                        }
                    }
                } else {
                    val ks = uiState.state.killSwitches
                    WillowCard {
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.Top) {
                            Icon(Icons.Outlined.WarningAmber, contentDescription = null, tint = colors.amberText, modifier = Modifier.size(18.dp))
                            Text(
                                text = buildAnnotatedString {
                                    append("Mematikan AI menghentikan pemrosesan baru. Pesan dan hasil AI yang sudah ada ")
                                    withStyle(SpanStyle(fontWeight = FontWeight.SemiBold, color = colors.text)) {
                                        append("tidak dihapus")
                                    }
                                    append(". Setiap perubahan tercatat di audit log dan catatan persetujuan.")
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = colors.muted,
                            )
                        }
                        Spacer(modifier = Modifier.height(10.dp))
                        KillSwitchRow("Seluruh pemrosesan AI (global)", ks.globalAi) { onSetKillSwitch("globalAi", it) }
                        KillSwitchRow("AI untuk ${scenario.organization}", ks.organizationAi) { onSetKillSwitch("organizationAi", it) }
                        KillSwitchRow("AI untuk ${scenario.workspace}", ks.workspaceAi) { onSetKillSwitch("workspaceAi", it) }

                        Spacer(modifier = Modifier.height(8.dp))
                        SectionTitle(title = "Per fitur")
                        KillSwitchRow("Ringkasan", ks.features.summary) { onSetKillSwitch("features.summary", it) }
                        KillSwitchRow("Ekstraksi tugas & keputusan", ks.features.extraction) { onSetKillSwitch("features.extraction", it) }
                        KillSwitchRow("Pencarian dan tanya jawab", ks.features.retrieval) { onSetKillSwitch("features.retrieval", it) }
                        KillSwitchRow("Transkripsi suara", ks.features.transcription) { onSetKillSwitch("features.transcription", it) }

                        Spacer(modifier = Modifier.height(8.dp))
                        SectionTitle(title = "Per penyedia")
                        KillSwitchRow("Penyedia utama", ks.providers.primary) { onSetKillSwitch("providers.primary", it) }
                        KillSwitchRow("Penyedia cadangan", ks.providers.fallback) { onSetKillSwitch("providers.fallback", it) }
                    }
                }
            }

            if (isAdmin) {
                item { SectionTitle(title = "Anggota dan tamu") }
                item {
                    WillowCard {
                        val members = scenario.people.filter { it.onWillow }
                        members.forEachIndexed { idx, p ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                WillowAvatar(name = p.name, size = 34.dp, online = p.online)
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(p.name, style = MaterialTheme.typography.titleSmall, color = colors.text)
                                    Text(p.title, style = MaterialTheme.typography.bodySmall, color = colors.muted)
                                }
                                WillowBadge(
                                    text = p.role.shortLabel,
                                    tone = if (p.role == DemoRole.GUEST) BadgeTone.AMBER else BadgeTone.NEUTRAL,
                                )
                            }
                            if (idx < members.lastIndex) HorizontalDivider(color = colors.border)
                        }
                    }
                }

                item { SectionTitle(title = "Retensi dan data", action = { PhaseTag(2) }) }
                item {
                    val retentionLabels = mapOf("90" to "90 hari", "365" to "1 tahun", "1095" to "3 tahun", "0" to "Selamanya")
                    WillowCard {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text("Simpan pesan selama", style = MaterialTheme.typography.bodyMedium, color = colors.text)
                            Box {
                                OutlinedButton(
                                    onClick = { retentionMenuOpen = true },
                                    modifier = Modifier.heightIn(min = 48.dp),
                                ) {
                                    Text(retentionLabels[uiState.state.retentionDays] ?: "1 tahun")
                                    Icon(Icons.Outlined.ArrowDropDown, contentDescription = null)
                                }
                                DropdownMenu(expanded = retentionMenuOpen, onDismissRequest = { retentionMenuOpen = false }) {
                                    retentionLabels.forEach { (days, label) ->
                                        DropdownMenuItem(
                                            text = { Text(label) },
                                            onClick = {
                                                onSetRetention(days)
                                                retentionMenuOpen = false
                                            },
                                        )
                                    }
                                }
                            }
                        }
                        Spacer(modifier = Modifier.height(10.dp))
                        FlowRow(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            OutlinedButton(
                                onClick = { onRequestDataAction(ConsentKind.DATA_EXPORT) },
                                modifier = Modifier.heightIn(min = 48.dp),
                            ) { Text("Minta ekspor data") }
                            OutlinedButton(
                                onClick = { onRequestDataAction(ConsentKind.ACCOUNT_DELETION) },
                                colors = ButtonDefaults.outlinedButtonColors(contentColor = colors.coralText),
                                modifier = Modifier.heightIn(min = 48.dp),
                            ) { Text("Minta penghapusan akun") }
                        }
                        uiState.state.requestedAction?.let { req ->
                            Spacer(modifier = Modifier.height(8.dp))
                            Text(
                                text = if (req == "data_export") {
                                    "Permintaan ekspor dicatat di catatan persetujuan. Di produksi, tautan unduhan dikirim setelah diverifikasi."
                                } else {
                                    "Permintaan penghapusan dicatat di catatan persetujuan. Kepemilikan organisasi harus dialihkan lebih dulu."
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = colors.muted,
                            )
                        }
                    }
                }

                item { SectionTitle(title = "Audit log") }
                item {
                    WillowCard {
                        scenario.audit.forEachIndexed { idx, entry ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = 8.dp),
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                Text(entry.at, style = MaterialTheme.typography.bodySmall, color = colors.faint, modifier = Modifier.width(64.dp))
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(entry.action, style = MaterialTheme.typography.titleSmall, color = colors.text)
                                    Text(
                                        text = "${uiState.person(entry.actorId)?.name ?: entry.actorId} — ${entry.detail}",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = colors.muted,
                                    )
                                }
                            }
                            if (idx < scenario.audit.lastIndex) HorizontalDivider(color = colors.border)
                        }
                    }
                }
            } else {
                item {
                    WillowCard {
                        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.Top) {
                            Icon(Icons.Outlined.Shield, contentDescription = null, tint = colors.faint)
                            Column {
                                Text("Panel administrasi tidak tersedia", style = MaterialTheme.typography.titleSmall, color = colors.text)
                                Text(
                                    text = "Kelola anggota, retensi, dan audit log hanya untuk Pemilik dan Admin Organisasi. Ganti peran di kontrol prototipe untuk melihatnya.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = colors.muted,
                                )
                            }
                        }
                    }
                }
            }

            item { SectionTitle(title = "Keamanan & Demo") }
            item {
                WillowCard {
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        OutlinedButton(
                            onClick = { scope.launch { snackbar.showSnackbar("Laporan anggota dicatat di sandbox.") } },
                            modifier = Modifier.heightIn(min = 48.dp),
                        ) { Text("Laporkan anggota") }
                        OutlinedButton(
                            onClick = { showBlockedDialog = true },
                            modifier = Modifier.heightIn(min = 48.dp),
                        ) { Text("Kelola blokir") }
                        TextButton(
                            onClick = {
                                onResetDemo()
                                scope.launch { snackbar.showSnackbar("State demo telah direset.") }
                            },
                            colors = ButtonDefaults.textButtonColors(contentColor = colors.coralText),
                            modifier = Modifier
                                .heightIn(min = 48.dp)
                                .testTag("reset_demo_button"),
                        ) { Text("Reset demo") }
                    }
                }
            }
        }
    }

    if (showPermEducation) {
        PermissionEducationSheet(
            userRole = role,
            onDismiss = { showPermEducation = false },
        )
    }

    if (showFingerprintDialog) {
        AlertDialog(
            onDismissRequest = { showFingerprintDialog = false },
            title = { Text("Verifikasi Kunci Keamanan") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = "Sidik jari sesi lokal untuk akun ${acc.displayName}. Di produksi, verifikasi ini terikat ke protokol Signal/MLS.",
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.muted,
                    )
                    Surface(
                        color = colors.sunken,
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(
                            text = "48219 73041 11852 66402\n90315 24788 55120 38491\n71204 88392 40176 52930",
                            style = MaterialTheme.typography.bodyMedium.copy(fontFamily = FontFamily.Monospace),
                            color = colors.text,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.padding(12.dp),
                        )
                    }
                    Text(
                        text = "Catatan jujur: ruangan AI Workspace diproses di server Gemini (Firebase AI Logic) dan bukan end-to-end encrypted.",
                        style = MaterialTheme.typography.labelSmall,
                        color = colors.faint,
                    )
                }
            },
            confirmButton = {
                TextButton(onClick = { showFingerprintDialog = false }) { Text("Tutup") }
            },
        )
    }

    if (showBlockedDialog) {
        val blocked = sa.blockedIds.toList()
        AlertDialog(
            onDismissRequest = { showBlockedDialog = false },
            title = { Text("Daftar Pengguna Diblokir") },
            text = {
                if (blocked.isEmpty()) {
                    Text("Belum ada pengguna yang diblokir.", style = MaterialTheme.typography.bodySmall, color = colors.muted)
                } else {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        blocked.forEach { bid ->
                            val label = uiState.person(bid)?.name
                                ?: sa.customContacts.firstOrNull { it.id == bid }?.name
                                ?: bid
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(label, style = MaterialTheme.typography.bodyMedium, color = colors.text)
                                TextButton(onClick = { viewModel.toggleBlockUser(bid) }) {
                                    Text("Buka")
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { showBlockedDialog = false }) { Text("Tutup") }
            },
        )
    }
}

@Composable
private fun SettingsShortcutRow(
    icon: ImageVector,
    title: String,
    subtitle: String,
    badge: String? = null,
    badgeTone: BadgeTone = BadgeTone.IRIS,
    accentTint: Boolean = false,
    testTag: String,
    onClick: () -> Unit,
) {
    val colors = WillowTheme.colors
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .background(if (accentTint) colors.accentSoft else colors.surface)
            .padding(horizontal = 14.dp, vertical = 12.dp)
            .heightIn(min = 48.dp)
            .testTag(testTag),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(icon, contentDescription = null, tint = colors.accent, modifier = Modifier.size(22.dp))
        Column(modifier = Modifier.weight(1f)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(title, style = MaterialTheme.typography.titleSmall, color = colors.text)
                if (badge != null) {
                    WillowBadge(badge, badgeTone)
                }
            }
            Text(subtitle, style = MaterialTheme.typography.bodySmall, color = colors.muted)
        }
        Icon(Icons.Outlined.ChevronRight, contentDescription = null, tint = if (accentTint) colors.accent else colors.faint)
    }
}

@Composable
private fun PrivacyAudienceRow(
    label: String,
    current: PrivacyAudience,
    onSelect: (PrivacyAudience) -> Unit,
) {
    val colors = WillowTheme.colors
    var expanded by remember { mutableStateOf(false) }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .padding(vertical = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.bodyMedium,
            color = colors.text,
            modifier = Modifier
                .weight(1f)
                .padding(end = 8.dp),
        )
        Box {
            TextButton(
                onClick = { expanded = true },
                modifier = Modifier.heightIn(min = 48.dp),
            ) {
                Text(current.label, style = MaterialTheme.typography.labelMedium, color = colors.accent)
                Icon(Icons.Outlined.ArrowDropDown, contentDescription = null, tint = colors.accent)
            }
            DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
                PrivacyAudience.entries.forEach { aud ->
                    DropdownMenuItem(
                        text = { Text(aud.label) },
                        onClick = {
                            onSelect(aud)
                            expanded = false
                        },
                    )
                }
            }
        }
    }
}

@Composable
private fun KillSwitchRow(
    label: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
) {
    val colors = WillowTheme.colors
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .padding(vertical = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.bodyMedium,
            color = colors.text,
            modifier = Modifier
                .weight(1f)
                .padding(end = 12.dp),
        )
        Switch(checked = checked, onCheckedChange = onCheckedChange)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PermissionEducationSheet(
    userRole: DemoRole,
    onDismiss: () -> Unit,
) {
    val colors = WillowTheme.colors
    var compareRole by remember { mutableStateOf(userRole) }
    var expandedAction by remember { mutableStateOf<DemoAction?>(null) }
    var roleMenuOpen by remember { mutableStateOf(false) }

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
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Top,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Icon(Icons.Outlined.Shield, contentDescription = null, tint = colors.accent)
                        Text("Memahami izin", style = MaterialTheme.typography.headlineSmall, color = colors.text)
                    }
                    Text(
                        text = "Setiap kemampuan di Willow dikaitkan ke peran tertentu.",
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.muted,
                    )
                }
                TextButton(onClick = onDismiss, modifier = Modifier.heightIn(min = 48.dp)) {
                    Text("Tutup")
                }
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text("Bandingkan:", style = MaterialTheme.typography.bodySmall, color = colors.muted)
                Box {
                    OutlinedButton(onClick = { roleMenuOpen = true }, modifier = Modifier.heightIn(min = 48.dp)) {
                        Text(compareRole.label)
                        Icon(Icons.Outlined.ArrowDropDown, contentDescription = null)
                    }
                    DropdownMenu(expanded = roleMenuOpen, onDismissRequest = { roleMenuOpen = false }) {
                        DemoRole.entries.forEach { r ->
                            DropdownMenuItem(
                                text = { Text(r.label) },
                                onClick = {
                                    compareRole = r
                                    roleMenuOpen = false
                                },
                            )
                        }
                    }
                }
            }

            Permissions.explanations.forEach { expl ->
                val allowed = Permissions.can(compareRole, expl.action)
                val active = expandedAction == expl.action
                WillowCard(
                    onClick = { expandedAction = if (active) null else expl.action },
                    containerColor = if (active) colors.accentSoft else colors.surface,
                    borderColor = if (active) colors.accent.copy(alpha = 0.4f) else colors.border,
                    contentPadding = PaddingValues(12.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = expl.summary,
                                style = MaterialTheme.typography.titleSmall,
                                color = if (allowed) colors.text else colors.faint,
                            )
                            if (active) {
                                Spacer(modifier = Modifier.height(6.dp))
                                Text(expl.why, style = MaterialTheme.typography.bodySmall, color = colors.muted)
                                Spacer(modifier = Modifier.height(6.dp))
                                Text(
                                    text = "Contoh: ${expl.example}",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = colors.accent,
                                )
                            }
                        }
                        WillowBadge(
                            text = if (allowed) "Boleh" else "Tidak",
                            tone = if (allowed) BadgeTone.LEAF else BadgeTone.NEUTRAL,
                        )
                    }
                }
            }

            val allowedCount = Permissions.explanations.count { Permissions.can(compareRole, it.action) }
            val myCount = Permissions.explanations.count { Permissions.can(userRole, it.action) }
            WillowCard(containerColor = colors.sunken, contentPadding = PaddingValues(12.dp)) {
                Text(
                    text = "Peran ${compareRole.label} memiliki $allowedCount dari ${Permissions.explanations.size} kemampuan. Peran Anda (${userRole.label}) memiliki $myCount kemampuan.",
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.muted,
                )
            }
        }
    }
}

package com.willow.app.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.willow.app.R
import com.willow.app.model.BadgeTone
import com.willow.app.model.NotificationItem
import com.willow.app.model.NotificationKind
import com.willow.app.ui.components.*
import com.willow.app.ui.theme.AlertCoral
import com.willow.app.ui.theme.WillowTheme
import com.willow.app.viewmodel.WillowUiState

@Composable
fun NotificationsScreen(
    uiState: WillowUiState,
    onBack: () -> Unit,
    onMarkRead: (String) -> Unit,
    onOpenChat: (String) -> Unit,
    onOpenTasks: () -> Unit,
) {
    BackHandler(onBack = onBack)

    val colors = WillowTheme.colors
    val unread = uiState.notifications.filter { !it.read }
    val read = uiState.notifications.filter { it.read }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bg),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 4.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onBack) {
                Icon(
                    Icons.AutoMirrored.Outlined.ArrowBack,
                    contentDescription = stringResource(R.string.cd_back),
                    tint = colors.text,
                )
            }
            Column {
                Text("Notifikasi", style = MaterialTheme.typography.titleLarge, color = colors.text)
                Text("${unread.size} belum dibaca", style = MaterialTheme.typography.bodySmall, color = colors.muted)
            }
        }
        HorizontalDivider(color = colors.border)

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            if (uiState.notifications.isEmpty()) {
                item {
                    EmptyStateView(icon = Icons.Outlined.Notifications, title = "Belum ada notifikasi.")
                }
            }

            if (unread.isNotEmpty()) {
                item { SectionTitle(title = "Perlu perhatian") }
                items(unread, key = { it.id }) { n ->
                    NotificationRowCard(n) {
                        onMarkRead(n.id)
                        when {
                            n.targetChatId != null -> onOpenChat(n.targetChatId)
                            n.targetTab == "tasks" -> onOpenTasks()
                        }
                    }
                }
            }

            if (read.isNotEmpty()) {
                item { SectionTitle(title = "Sudah dibaca", modifier = Modifier.padding(top = 8.dp)) }
                items(read, key = { it.id }) { n ->
                    NotificationRowCard(n) {
                        onMarkRead(n.id)
                        when {
                            n.targetChatId != null -> onOpenChat(n.targetChatId)
                            n.targetTab == "tasks" -> onOpenTasks()
                        }
                    }
                }
            }

            item {
                Text(
                    text = "Willow menang dengan mengurangi beban koordinasi, bukan dengan memperbanyak notifikasi. Default hanya pesan langsung, sebutan, tugas yang diterima, dan pengingat eksplisit.",
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.faint,
                    modifier = Modifier.padding(top = 6.dp),
                )
            }
        }
    }
}

@Composable
private fun NotificationRowCard(
    item: NotificationItem,
    onClick: () -> Unit,
) {
    val colors = WillowTheme.colors
    val icon = when (item.kind) {
        NotificationKind.MENTION -> Icons.Outlined.AutoAwesome
        NotificationKind.TASK -> Icons.Outlined.TaskAlt
        NotificationKind.REMINDER -> Icons.Outlined.Notifications
        NotificationKind.APPROVAL -> Icons.Outlined.Check
        NotificationKind.SECURITY -> Icons.Outlined.Shield
        NotificationKind.ORG -> Icons.Outlined.Info
    }

    WillowCard(
        onClick = onClick,
        modifier = Modifier.alpha(if (item.read) 0.72f else 1f),
    ) {
        Row(
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.Top,
        ) {
            Box(
                modifier = Modifier
                    .size(38.dp)
                    .clip(CircleShape)
                    .background(colors.sunken),
                contentAlignment = Alignment.Center,
            ) {
                Icon(icon, contentDescription = null, tint = colors.muted, modifier = Modifier.size(18.dp))
            }
            Column(modifier = Modifier.weight(1f)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(
                        text = item.title,
                        style = MaterialTheme.typography.titleSmall,
                        color = colors.text,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    WillowBadge(
                        text = item.kind.label,
                        tone = if (item.kind == NotificationKind.APPROVAL) BadgeTone.AMBER else BadgeTone.NEUTRAL,
                    )
                    if (!item.read) {
                        Box(
                            modifier = Modifier
                                .size(7.dp)
                                .clip(CircleShape)
                                .background(AlertCoral),
                        )
                    }
                }
                Spacer(modifier = Modifier.height(3.dp))
                Text(item.body, style = MaterialTheme.typography.bodySmall, color = colors.muted)
                Spacer(modifier = Modifier.height(4.dp))
                Text(item.at, style = MaterialTheme.typography.bodySmall, color = colors.faint)
            }
        }
    }
}

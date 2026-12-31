package com.willow.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.willow.app.model.*
import com.willow.app.ui.theme.WillowTheme
import com.willow.app.viewmodel.WillowUiState

enum class WorkspaceSubTab(val label: String) {
    TASKS("Tugas"),
    MEMORY("Memori AI"),
    CONTACTS("Kontak"),
    PAYMENTS("Bayar"),
}

@Composable
fun WorkspaceHubScreen(
    uiState: WillowUiState,
    initialSubTab: WorkspaceSubTab = WorkspaceSubTab.TASKS,
    onOpenConversation: (String) -> Unit,
    onSetTaskStatus: (String, TaskStatus) -> Unit,
    onConfirmTaskProposal: (String) -> Unit,
    onAddProposedTask: (String, String, String) -> Unit,
    onReassignTask: (String, String?) -> Unit,
    onDecideApproval: (String, ApprovalStatus, String?) -> Unit,
    onConfirmDecision: (String) -> Unit,
    onSetContactConsent: (Boolean) -> Unit,
    onSetDiscoverability: (Discoverability) -> Unit,
    onRecordPayment: (String, String, Long, Boolean, String) -> Unit,
) {
    val colors = WillowTheme.colors
    var subTab by remember(initialSubTab) { mutableStateOf(initialSubTab) }

    Column(modifier = Modifier.fillMaxSize().background(colors.bg)) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            WorkspaceSubTab.entries.forEach { t ->
                FilterChip(
                    selected = subTab == t,
                    onClick = { subTab = t },
                    label = { Text(t.label) },
                )
            }
        }
        HorizontalDivider(color = colors.border)

        Box(modifier = Modifier.weight(1f)) {
            when (subTab) {
                WorkspaceSubTab.TASKS -> TasksScreen(
                    uiState, onSetTaskStatus, onConfirmTaskProposal,
                    onAddProposedTask, onReassignTask, onDecideApproval, onConfirmDecision,
                )
                WorkspaceSubTab.MEMORY -> MemoryScreen(uiState, onOpenConversation)
                WorkspaceSubTab.CONTACTS -> ContactsScreen(uiState, onSetContactConsent, onSetDiscoverability)
                WorkspaceSubTab.PAYMENTS -> PaymentsScreen(uiState, onRecordPayment)
            }
        }
    }
}

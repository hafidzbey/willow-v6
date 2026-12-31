package com.willow.app.ui.screens

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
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
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.willow.app.model.*
import com.willow.app.ui.components.*
import com.willow.app.ui.theme.WillowTheme
import com.willow.app.viewmodel.WillowUiState

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun TasksScreen(
    uiState: WillowUiState,
    onSetTaskStatus: (String, TaskStatus) -> Unit,
    onConfirmTaskProposal: (String) -> Unit,
    onAddProposedTask: (title: String, assigneeId: String, dueAt: String) -> Unit,
    onReassignTask: (String, String?) -> Unit,
    onDecideApproval: (String, ApprovalStatus, String?) -> Unit,
    onConfirmDecision: (String) -> Unit,
) {
    val colors = WillowTheme.colors
    val scenario = uiState.scenario
    val role = uiState.state.role
    val tasks = uiState.tasks
    val mineCount = tasks.count { it.assigneeId == uiState.viewerId && it.status != TaskStatus.DONE }
    val pendingApprovals = uiState.approvals.filter {
        it.status == ApprovalStatus.PENDING && it.approverId == uiState.viewerId
    }

    var expandedTaskId by remember { mutableStateOf<String?>(null) }
    var showProposalSheet by remember { mutableStateOf(false) }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bg),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Column {
                Text("Tugas", style = MaterialTheme.typography.headlineMedium, color = colors.text)
                Text(
                    text = "$mineCount untuk Anda · ${tasks.count { it.status == TaskStatus.BLOCKED }} terhambat",
                    style = MaterialTheme.typography.bodyMedium,
                    color = colors.muted,
                )
            }
        }

        if (Permissions.can(role, DemoAction.TASK_CREATE) && !uiState.state.killSwitches.features.extraction) {
            item {
                WillowCard(
                    containerColor = colors.accentSoft,
                    borderColor = colors.accent.copy(alpha = 0.3f),
                ) {
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalAlignment = Alignment.Top,
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.AutoAwesome,
                            contentDescription = null,
                            tint = colors.accent,
                            modifier = Modifier
                                .padding(top = 2.dp)
                                .size(20.dp),
                        )
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Willow menemukan calon tugas",
                                style = MaterialTheme.typography.titleSmall,
                                color = colors.text,
                            )
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(
                                text = scenario.taskProposalQuote,
                                style = MaterialTheme.typography.bodySmall,
                                color = colors.muted,
                            )
                            Spacer(modifier = Modifier.height(10.dp))
                            Button(
                                onClick = { showProposalSheet = true },
                                shape = RoundedCornerShape(10.dp),
                                modifier = Modifier
                                    .heightIn(min = 48.dp)
                                    .testTag("review_task_proposal_button"),
                            ) {
                                Text("Tinjau usulan")
                            }
                        }
                    }
                }
            }
        }

        if (pendingApprovals.isNotEmpty()) {
            item {
                SectionTitle(
                    title = "Perlu persetujuan Anda",
                    action = { PhaseTag(2) },
                    modifier = Modifier.padding(top = 4.dp),
                )
            }
            items(pendingApprovals, key = { it.id }) { approval ->
                WillowCard {
                    Text(approval.title, style = MaterialTheme.typography.titleMedium, color = colors.text)
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(approval.detail, style = MaterialTheme.typography.bodyMedium, color = colors.muted)
                    approval.amount?.let {
                        Spacer(modifier = Modifier.height(8.dp))
                        WillowBadge(text = it, tone = BadgeTone.AMBER)
                    }
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        text = "Diminta oleh ${uiState.person(approval.requestedById)?.name ?: approval.requestedById}",
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.faint,
                    )
                    Spacer(modifier = Modifier.height(12.dp))
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Button(
                            onClick = { onDecideApproval(approval.id, ApprovalStatus.APPROVED, null) },
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.heightIn(min = 48.dp),
                        ) { Text("Setujui") }
                        OutlinedButton(
                            onClick = {
                                onDecideApproval(
                                    approval.id,
                                    ApprovalStatus.REVISION_REQUESTED,
                                    "Perlu perhitungan ulang margin.",
                                )
                            },
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.heightIn(min = 48.dp),
                        ) { Text("Minta revisi") }
                        OutlinedButton(
                            onClick = { onDecideApproval(approval.id, ApprovalStatus.REJECTED, null) },
                            shape = RoundedCornerShape(10.dp),
                            colors = ButtonDefaults.outlinedButtonColors(contentColor = colors.coralText),
                            border = BorderStroke(1.dp, colors.coralText.copy(alpha = 0.45f)),
                            modifier = Modifier.heightIn(min = 48.dp),
                        ) { Text("Tolak") }
                    }
                }
            }
        }

        item {
            SectionTitle(title = "Semua tugas", modifier = Modifier.padding(top = 6.dp))
        }

        if (tasks.isEmpty()) {
            item {
                EmptyStateView(
                    icon = Icons.Outlined.TaskAlt,
                    title = "Belum ada tindakan terbuka.",
                    body = "Willow akan mencatatnya begitu muncul.",
                )
            }
        } else {
            items(tasks, key = { it.id }) { task ->
                val isOpen = expandedTaskId == task.id
                val assignee = uiState.person(task.assigneeId)
                val tone = when (task.status) {
                    TaskStatus.DONE -> BadgeTone.LEAF
                    TaskStatus.BLOCKED -> BadgeTone.CORAL
                    TaskStatus.PROPOSED, TaskStatus.IN_PROGRESS -> BadgeTone.IRIS
                    else -> BadgeTone.NEUTRAL
                }
                var picMenuOpen by remember { mutableStateOf(false) }

                WillowCard(
                    onClick = { expandedTaskId = if (isOpen) null else task.id },
                    modifier = Modifier.testTag("task_card_${task.id}"),
                ) {
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Text(
                            text = task.title,
                            style = MaterialTheme.typography.titleMedium,
                            color = colors.text,
                        )
                    }
                    Spacer(modifier = Modifier.height(6.dp))
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        WillowBadge(text = task.status.label, tone = tone)
                        if (task.aiProposed) {
                            WillowBadge(
                                text = "dari Willow",
                                tone = BadgeTone.IRIS,
                                icon = Icons.Outlined.AutoAwesome,
                            )
                        }
                        if (task.priority == TaskPriority.HIGH) {
                            WillowBadge(text = "prioritas tinggi", tone = BadgeTone.AMBER)
                        }
                    }
                    Spacer(modifier = Modifier.height(8.dp))
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        if (assignee != null) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                WillowAvatar(name = assignee.name, size = 20.dp)
                                Text(assignee.name, style = MaterialTheme.typography.bodySmall, color = colors.muted)
                            }
                        } else {
                            Text("Belum ada PIC", style = MaterialTheme.typography.bodySmall, color = colors.faint)
                        }
                        task.dueAt?.let { due ->
                            Text("· $due", style = MaterialTheme.typography.bodySmall, color = colors.faint)
                        }
                    }

                    AnimatedVisibility(visible = isOpen) {
                        Column(modifier = Modifier.padding(top = 12.dp)) {
                            HorizontalDivider(color = colors.border)
                            Spacer(modifier = Modifier.height(10.dp))
                            SectionTitle(title = "Riwayat")
                            Spacer(modifier = Modifier.height(6.dp))
                            task.events.forEach { ev ->
                                Row(
                                    modifier = Modifier.padding(vertical = 2.dp),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    Text(
                                        text = ev.at,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = colors.faint,
                                    )
                                    Text(
                                        text = "${uiState.person(ev.actorId)?.name?.substringBefore(" ") ?: ev.actorId} — ${ev.text}",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = colors.muted,
                                    )
                                }
                            }
                            Spacer(modifier = Modifier.height(12.dp))
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                if (task.status != TaskStatus.DONE) {
                                    Button(
                                        onClick = { onSetTaskStatus(task.id, TaskStatus.DONE) },
                                        shape = RoundedCornerShape(10.dp),
                                        modifier = Modifier.heightIn(min = 48.dp),
                                    ) {
                                        Icon(Icons.Outlined.Check, contentDescription = null, modifier = Modifier.size(16.dp))
                                        Spacer(modifier = Modifier.width(4.dp))
                                        Text("Selesai")
                                    }
                                } else {
                                    OutlinedButton(
                                        onClick = { onSetTaskStatus(task.id, TaskStatus.IN_PROGRESS) },
                                        shape = RoundedCornerShape(10.dp),
                                        modifier = Modifier.heightIn(min = 48.dp),
                                    ) { Text("Buka kembali") }
                                }
                                if (task.status == TaskStatus.PROPOSED) {
                                    OutlinedButton(
                                        onClick = { onConfirmTaskProposal(task.id) },
                                        shape = RoundedCornerShape(10.dp),
                                        modifier = Modifier.heightIn(min = 48.dp),
                                    ) { Text("Terima") }
                                }
                                if (Permissions.can(role, DemoAction.TASK_ASSIGN)) {
                                    Box {
                                        OutlinedButton(
                                            onClick = { picMenuOpen = true },
                                            shape = RoundedCornerShape(10.dp),
                                            modifier = Modifier.heightIn(min = 48.dp),
                                        ) {
                                            Text("Ganti PIC")
                                            Icon(Icons.Outlined.ArrowDropDown, contentDescription = null)
                                        }
                                        DropdownMenu(
                                            expanded = picMenuOpen,
                                            onDismissRequest = { picMenuOpen = false },
                                        ) {
                                            DropdownMenuItem(
                                                text = { Text("Tanpa PIC") },
                                                onClick = {
                                                    onReassignTask(task.id, null)
                                                    picMenuOpen = false
                                                },
                                            )
                                            scenario.people.filter { it.onWillow }.forEach { p ->
                                                DropdownMenuItem(
                                                    text = { Text(p.name) },
                                                    onClick = {
                                                        onReassignTask(task.id, p.id)
                                                        picMenuOpen = false
                                                    },
                                                )
                                            }
                                        }
                                    }
                                }
                                TextButton(
                                    onClick = { onSetTaskStatus(task.id, TaskStatus.BLOCKED) },
                                    modifier = Modifier.heightIn(min = 48.dp),
                                ) { Text("Minta perubahan") }
                            }
                        }
                    }
                }
            }
        }

        item {
            SectionTitle(title = "Pengingat", modifier = Modifier.padding(top = 10.dp))
        }
        items(scenario.reminders, key = { it.id }) { rem ->
            WillowCard(contentPadding = PaddingValues(horizontal = 14.dp, vertical = 12.dp)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(rem.body, style = MaterialTheme.typography.titleSmall, color = colors.text)
                        val targetLabel = when (rem.targetKind) {
                            ReminderTargetKind.SELF -> "Pribadi"
                            ReminderTargetKind.GROUP -> "Seluruh grup"
                            ReminderTargetKind.PERSON -> "Untuk ${uiState.person(rem.targetId)?.name ?: rem.targetId}"
                        }
                        Text(
                            text = "$targetLabel · ${rem.remindAt}",
                            style = MaterialTheme.typography.bodySmall,
                            color = colors.muted,
                        )
                    }
                    WillowBadge(
                        text = rem.status.label,
                        tone = if (rem.status == ReminderStatus.SENT) BadgeTone.LEAF else BadgeTone.NEUTRAL,
                    )
                }
            }
        }
        item {
            Text(
                text = "Jam tenang dihormati, kuota anti-spam berlaku, dan setiap pengiriman tercatat di audit.",
                style = MaterialTheme.typography.bodySmall,
                color = colors.faint,
            )
        }

        item {
            SectionTitle(
                title = "Keputusan",
                action = { PhaseTag(2) },
                modifier = Modifier.padding(top = 10.dp),
            )
        }
        items(scenario.decisions, key = { it.id }) { dec ->
            val confirmed = dec.status == DecisionStatus.CONFIRMED || dec.id in uiState.state.decisionConfirmed
            WillowCard {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    WillowBadge(
                        text = when {
                            dec.status == DecisionStatus.SUPERSEDED -> "digantikan"
                            confirmed -> "dikonfirmasi"
                            else -> "diusulkan"
                        },
                        tone = when {
                            dec.status == DecisionStatus.SUPERSEDED -> BadgeTone.NEUTRAL
                            confirmed -> BadgeTone.LEAF
                            else -> BadgeTone.IRIS
                        },
                    )
                    if (dec.supersededById != null) {
                        Text(
                            text = "→ lihat keputusan pengganti",
                            style = MaterialTheme.typography.bodySmall,
                            color = colors.faint,
                        )
                    }
                }
                Spacer(modifier = Modifier.height(8.dp))
                Text(
                    text = dec.statement,
                    style = MaterialTheme.typography.bodyMedium.copy(
                        textDecoration = if (dec.status == DecisionStatus.SUPERSEDED) TextDecoration.LineThrough else TextDecoration.None,
                    ),
                    color = if (dec.status == DecisionStatus.SUPERSEDED) colors.faint else colors.text,
                )
                dec.rationale?.let {
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(it, style = MaterialTheme.typography.bodySmall, color = colors.muted)
                }
                dec.confirmedById?.let { by ->
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        text = "Dikonfirmasi oleh ${uiState.person(by)?.name ?: by}",
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.faint,
                    )
                }
                if (!confirmed && dec.status == DecisionStatus.PROPOSED && Permissions.can(role, DemoAction.DECISION_CONFIRM)) {
                    Spacer(modifier = Modifier.height(10.dp))
                    Button(
                        onClick = { onConfirmDecision(dec.id) },
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.heightIn(min = 48.dp),
                    ) {
                        Text("Konfirmasi keputusan")
                    }
                }
            }
        }
    }

    if (showProposalSheet) {
        ModalBottomSheet(
            onDismissRequest = { showProposalSheet = false },
            containerColor = colors.bg,
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp)
                    .padding(bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(Icons.Outlined.AutoAwesome, contentDescription = null, tint = colors.accent)
                    Text("Buat tugas ini?", style = MaterialTheme.typography.headlineSmall, color = colors.text)
                }
                Text(
                    text = "Willow mengusulkan. Tidak ada tugas yang dibuat tanpa konfirmasi Anda.",
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.muted,
                )
                WillowCard(containerColor = colors.sunken) {
                    Text(
                        text = "Judul: ${scenario.taskProposalTitle}",
                        style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Medium),
                        color = colors.text,
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = "PIC: ${uiState.person(scenario.taskProposalAssigneeId)?.name ?: scenario.taskProposalAssigneeId}",
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.muted,
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = "Tenggat: ${scenario.taskProposalDue}",
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.muted,
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = "Sumber: pesan di ${scenario.workspace}",
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.faint,
                    )
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Button(
                        onClick = {
                            onAddProposedTask(
                                scenario.taskProposalTitle,
                                scenario.taskProposalAssigneeId,
                                scenario.taskProposalDue,
                            )
                            showProposalSheet = false
                        },
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier
                            .weight(1f)
                            .heightIn(min = 48.dp)
                            .testTag("confirm_proposed_task_button"),
                    ) {
                        Text("Buat tugas")
                    }
                    OutlinedButton(
                        onClick = { showProposalSheet = false },
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier
                            .weight(1f)
                            .heightIn(min = 48.dp),
                    ) {
                        Text("Abaikan")
                    }
                }
            }
        }
    }
}

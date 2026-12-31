package com.willow.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.willow.app.R
import com.willow.app.ai.WillowAiViewModel
import com.willow.app.data.ScenarioData
import com.willow.app.model.BadgeTone
import com.willow.app.model.CallKind
import com.willow.app.model.DemoRole
import com.willow.app.model.ScenarioId
import com.willow.app.ui.components.DemoBanner
import com.willow.app.ui.components.WillowBadge
import com.willow.app.ui.components.WillowMark
import com.willow.app.ui.screens.*
import com.willow.app.ui.theme.AlertCoral
import com.willow.app.ui.theme.WillowTheme
import com.willow.app.viewmodel.WillowUiState
import com.willow.app.viewmodel.WillowViewModel

private enum class RootMode { WELCOME, ONBOARDING, APP }

private enum class AppTab(
    val label: String,
    val selectedIcon: ImageVector,
    val unselectedIcon: ImageVector,
) {
    CHATS("Obrolan", Icons.Filled.ChatBubble, Icons.Outlined.ChatBubbleOutline),
    UPDATES("Jelajah", Icons.Filled.Explore, Icons.Outlined.Explore),
    CALLS("Panggilan", Icons.Filled.Call, Icons.Outlined.Call),
    WORKSPACE("Ruang", Icons.Filled.Workspaces, Icons.Outlined.Workspaces),
    SETTINGS("Saya", Icons.Filled.Person, Icons.Outlined.Person),
}

private sealed interface OverlayRoute {
    data class Conversation(val id: String) : OverlayRoute
    data object AiStudio : OverlayRoute
    data class ActiveCall(val title: String, val video: Boolean) : OverlayRoute
    data object Notifications : OverlayRoute
    data object MiniApps : OverlayRoute
    data object CoffeeDemo : OverlayRoute
    data object ProfileAccounts : OverlayRoute
    data object LinkedDevices : OverlayRoute
    data object BackupStorage : OverlayRoute
    data object DeveloperArch : OverlayRoute
}

@Composable
fun WillowAppShell(
    viewModel: WillowViewModel,
    aiViewModel: WillowAiViewModel,
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    var rootMode by remember { mutableStateOf(RootMode.WELCOME) }
    var currentTab by remember { mutableStateOf(AppTab.CHATS) }
    var workspaceSubTab by remember { mutableStateOf(WorkspaceSubTab.TASKS) }
    var overlayStack by remember { mutableStateOf<List<OverlayRoute>>(emptyList()) }

    fun pushOverlay(route: OverlayRoute) {
        overlayStack = overlayStack + route
    }

    fun popOverlay() {
        if (overlayStack.isNotEmpty()) {
            overlayStack = overlayStack.dropLast(1)
        }
    }

    fun startCall(title: String, video: Boolean) {
        val kind = if (video) CallKind.VIDEO else CallKind.VOICE
        viewModel.logCall(title, kind)
        pushOverlay(OverlayRoute.ActiveCall(title, video))
    }

    when (rootMode) {
        RootMode.WELCOME -> WelcomeScreen(
            selectedScenario = uiState.state.scenarioId,
            onSelectScenario = viewModel::setScenario,
            onStartOnboarding = { rootMode = RootMode.ONBOARDING },
            onEnterDemo = { rootMode = RootMode.APP },
            onboarded = uiState.state.onboarded,
        )

        RootMode.ONBOARDING -> OnboardingScreen(
            scenario = uiState.scenario,
            onContactConsent = viewModel::setContactConsent,
            onComplete = { name, bio ->
                viewModel.completeOnboarding(name, bio)
                rootMode = RootMode.APP
            },
            onBackToWelcome = { rootMode = RootMode.WELCOME },
        )

        RootMode.APP -> {
            val topOverlay = overlayStack.lastOrNull()
            if (topOverlay != null) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(WillowTheme.colors.bg)
                        .let { mod ->
                            if (topOverlay is OverlayRoute.ActiveCall) mod
                            else mod.windowInsetsPadding(WindowInsets.statusBars)
                        },
                ) {
                    when (topOverlay) {
                        is OverlayRoute.Conversation -> ConversationScreen(
                            conversationId = topOverlay.id,
                            uiState = uiState,
                            viewModel = viewModel,
                            aiViewModel = aiViewModel,
                            onBack = ::popOverlay,
                            onNavigateToMemory = {
                                overlayStack = emptyList()
                                workspaceSubTab = WorkspaceSubTab.MEMORY
                                currentTab = AppTab.WORKSPACE
                            },
                            onOpenCall = ::startCall,
                            onOpenAiStudio = { pushOverlay(OverlayRoute.AiStudio) },
                        )

                        OverlayRoute.AiStudio -> AiStudioScreen(
                            uiState = uiState,
                            aiViewModel = aiViewModel,
                            onToggleLocalAiOnly = viewModel::toggleLocalAiOnly,
                            onToggleMcp = viewModel::toggleMcp,
                            onBack = ::popOverlay,
                        )

                        is OverlayRoute.ActiveCall -> ActiveCallScreen(
                            title = topOverlay.title,
                            initialVideo = topOverlay.video,
                            protectIp = uiState.superApp.privacy.protectCallIp,
                            onEnd = ::popOverlay,
                        )

                        OverlayRoute.Notifications -> NotificationsScreen(
                            uiState = uiState,
                            onBack = ::popOverlay,
                            onMarkRead = viewModel::markNotificationRead,
                            onOpenChat = { chatId ->
                                overlayStack = listOf(OverlayRoute.Conversation(chatId))
                            },
                            onOpenTasks = {
                                overlayStack = emptyList()
                                workspaceSubTab = WorkspaceSubTab.TASKS
                                currentTab = AppTab.WORKSPACE
                            },
                        )

                        OverlayRoute.MiniApps -> MiniAppsScreen(
                            onBack = ::popOverlay,
                            onOpenCoffeeDemo = { pushOverlay(OverlayRoute.CoffeeDemo) },
                        )

                        OverlayRoute.CoffeeDemo -> CoffeeMiniAppScreen(
                            viewerName = uiState.activeAccount.displayName,
                            viewerPhone = uiState.activeAccount.phone,
                            onBack = ::popOverlay,
                        )

                        OverlayRoute.ProfileAccounts -> ProfileAndAccountsScreen(
                            uiState = uiState,
                            viewModel = viewModel,
                            onBack = ::popOverlay,
                        )

                        OverlayRoute.LinkedDevices -> LinkedDevicesScreen(
                            uiState = uiState,
                            onLinkDevice = viewModel::linkNewDevice,
                            onLogoutDevice = viewModel::logoutDevice,
                            onBack = ::popOverlay,
                        )

                        OverlayRoute.BackupStorage -> BackupAndStorageScreen(
                            uiState = uiState,
                            viewModel = viewModel,
                            onBack = ::popOverlay,
                        )

                        OverlayRoute.DeveloperArch -> DeveloperAndArchScreen(
                            uiState = uiState,
                            viewModel = viewModel,
                            onBack = ::popOverlay,
                        )
                    }
                }
            } else {
                MainTabScaffold(
                    uiState = uiState,
                    viewModel = viewModel,
                    currentTab = currentTab,
                    workspaceSubTab = workspaceSubTab,
                    onSelectTab = { currentTab = it },
                    onSelectScenario = viewModel::setScenario,
                    onSelectRole = viewModel::setRole,
                    onToggleOffline = viewModel::toggleOffline,
                    onOpenNotifications = { pushOverlay(OverlayRoute.Notifications) },
                    onOpenConversation = { id -> pushOverlay(OverlayRoute.Conversation(id)) },
                    onOpenMiniApps = { pushOverlay(OverlayRoute.MiniApps) },
                    onOpenAiStudio = { pushOverlay(OverlayRoute.AiStudio) },
                    onOpenProfileAccounts = { pushOverlay(OverlayRoute.ProfileAccounts) },
                    onOpenLinkedDevices = { pushOverlay(OverlayRoute.LinkedDevices) },
                    onOpenBackupStorage = { pushOverlay(OverlayRoute.BackupStorage) },
                    onOpenDeveloperArch = { pushOverlay(OverlayRoute.DeveloperArch) },
                    onStartCall = ::startCall,
                    onResetDemo = {
                        viewModel.resetDemo()
                        workspaceSubTab = WorkspaceSubTab.TASKS
                        currentTab = AppTab.CHATS
                    },
                )
            }
        }
    }
}

@Composable
private fun MainTabScaffold(
    uiState: WillowUiState,
    viewModel: WillowViewModel,
    currentTab: AppTab,
    workspaceSubTab: WorkspaceSubTab,
    onSelectTab: (AppTab) -> Unit,
    onSelectScenario: (ScenarioId) -> Unit,
    onSelectRole: (DemoRole) -> Unit,
    onToggleOffline: () -> Unit,
    onOpenNotifications: () -> Unit,
    onOpenConversation: (String) -> Unit,
    onOpenMiniApps: () -> Unit,
    onOpenAiStudio: () -> Unit,
    onOpenProfileAccounts: () -> Unit,
    onOpenLinkedDevices: () -> Unit,
    onOpenBackupStorage: () -> Unit,
    onOpenDeveloperArch: () -> Unit,
    onStartCall: (String, Boolean) -> Unit,
    onResetDemo: () -> Unit,
) {
    val colors = WillowTheme.colors

    BoxWithConstraints(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bg),
    ) {
        val useRail = maxWidth >= 600.dp

        Column(
            modifier = Modifier
                .fillMaxSize()
                .windowInsetsPadding(WindowInsets.statusBars),
        ) {
            DemoBanner()
            PrototypeControlsBar(
                scenarioId = uiState.state.scenarioId,
                role = uiState.state.role,
                offline = uiState.state.offline,
                onSelectScenario = onSelectScenario,
                onSelectRole = onSelectRole,
                onToggleOffline = onToggleOffline,
            )
            AppTopHeader(
                uiState = uiState,
                onOpenNotifications = onOpenNotifications,
                onOpenAiStudio = onOpenAiStudio,
            )
            HorizontalDivider(color = colors.border)

            if (useRail) {
                Row(
                    modifier = Modifier
                        .weight(1f)
                        .navigationBarsPadding(),
                ) {
                    NavigationRail(containerColor = colors.surface) {
                        Spacer(modifier = Modifier.height(12.dp))
                        AppTab.entries.forEach { tab ->
                            val selected = currentTab == tab
                            NavigationRailItem(
                                selected = selected,
                                onClick = { onSelectTab(tab) },
                                icon = {
                                    Icon(
                                        imageVector = if (selected) tab.selectedIcon else tab.unselectedIcon,
                                        contentDescription = tab.label,
                                    )
                                },
                                label = { Text(tab.label, maxLines = 1) },
                                colors = NavigationRailItemDefaults.colors(
                                    selectedIconColor = colors.accent,
                                    selectedTextColor = colors.accent,
                                    indicatorColor = colors.accentSoft,
                                ),
                            )
                        }
                    }
                    VerticalDivider(color = colors.border)
                    Box(modifier = Modifier.weight(1f)) {
                        ActiveTabContent(
                            currentTab = currentTab,
                            workspaceSubTab = workspaceSubTab,
                            uiState = uiState,
                            viewModel = viewModel,
                            onSelectTab = onSelectTab,
                            onOpenConversation = onOpenConversation,
                            onOpenMiniApps = onOpenMiniApps,
                            onOpenAiStudio = onOpenAiStudio,
                            onOpenProfileAccounts = onOpenProfileAccounts,
                            onOpenLinkedDevices = onOpenLinkedDevices,
                            onOpenBackupStorage = onOpenBackupStorage,
                            onOpenDeveloperArch = onOpenDeveloperArch,
                            onStartCall = onStartCall,
                            onResetDemo = onResetDemo,
                        )
                    }
                }
            } else {
                Box(modifier = Modifier.weight(1f)) {
                    ActiveTabContent(
                        currentTab = currentTab,
                        workspaceSubTab = workspaceSubTab,
                        uiState = uiState,
                        viewModel = viewModel,
                        onSelectTab = onSelectTab,
                        onOpenConversation = onOpenConversation,
                        onOpenMiniApps = onOpenMiniApps,
                        onOpenAiStudio = onOpenAiStudio,
                        onOpenProfileAccounts = onOpenProfileAccounts,
                        onOpenLinkedDevices = onOpenLinkedDevices,
                        onOpenBackupStorage = onOpenBackupStorage,
                        onOpenDeveloperArch = onOpenDeveloperArch,
                        onStartCall = onStartCall,
                        onResetDemo = onResetDemo,
                    )
                }
                HorizontalDivider(color = colors.border)
                NavigationBar(
                    containerColor = colors.bg,
                    tonalElevation = 0.dp,
                    windowInsets = WindowInsets.navigationBars,
                ) {
                    AppTab.entries.forEach { tab ->
                        val selected = currentTab == tab
                        NavigationBarItem(
                            selected = selected,
                            onClick = { onSelectTab(tab) },
                            icon = {
                                Icon(
                                    imageVector = if (selected) tab.selectedIcon else tab.unselectedIcon,
                                    contentDescription = tab.label,
                                )
                            },
                            label = {
                                Text(
                                    text = tab.label,
                                    maxLines = 1,
                                    style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp),
                                )
                            },
                            colors = NavigationBarItemDefaults.colors(
                                selectedIconColor = colors.accent,
                                selectedTextColor = colors.accent,
                                indicatorColor = colors.accentSoft,
                                unselectedIconColor = colors.muted,
                                unselectedTextColor = colors.muted,
                            ),
                            modifier = Modifier.testTag("nav_tab_${tab.name.lowercase()}"),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun ActiveTabContent(
    currentTab: AppTab,
    workspaceSubTab: WorkspaceSubTab,
    uiState: WillowUiState,
    viewModel: WillowViewModel,
    onSelectTab: (AppTab) -> Unit,
    onOpenConversation: (String) -> Unit,
    onOpenMiniApps: () -> Unit,
    onOpenAiStudio: () -> Unit,
    onOpenProfileAccounts: () -> Unit,
    onOpenLinkedDevices: () -> Unit,
    onOpenBackupStorage: () -> Unit,
    onOpenDeveloperArch: () -> Unit,
    onStartCall: (String, Boolean) -> Unit,
    onResetDemo: () -> Unit,
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .widthIn(max = 840.dp),
    ) {
        when (currentTab) {
            AppTab.CHATS -> ChatsScreen(
                uiState = uiState,
                onOpenConversation = onOpenConversation,
                onOpenMiniApps = onOpenMiniApps,
                onOpenAiStudio = onOpenAiStudio,
                onOpenUpdates = { onSelectTab(AppTab.UPDATES) },
                onToggleArchive = viewModel::toggleChatArchive,
                onToggleLock = viewModel::toggleChatLock,
                onToggleFavorite = viewModel::toggleChatFavorite,
                onToggleMute = viewModel::toggleChatMute,
                onCreateGroup = viewModel::createGroupChat,
            )

            AppTab.UPDATES -> UpdatesScreen(
                uiState = uiState,
                onAddStatus = viewModel::addStatus,
                onReactStatus = viewModel::reactStatus,
                onToggleMuteStatus = viewModel::toggleMuteStatus,
                onToggleFollowChannel = viewModel::toggleFollowChannel,
                onCreateChannel = viewModel::createChannel,
                onCreateCommunity = viewModel::createCommunity,
                onOpenAiStudio = onOpenAiStudio,
            )

            AppTab.CALLS -> CallsScreen(
                uiState = uiState,
                onStartCall = onStartCall,
                onCreateCallLink = { link ->
                    viewModel.logCall("Tautan Panggilan", CallKind.GROUP_VOICE, link)
                },
            )

            AppTab.WORKSPACE -> WorkspaceHubScreen(
                uiState = uiState,
                initialSubTab = workspaceSubTab,
                onOpenConversation = onOpenConversation,
                onSetTaskStatus = viewModel::setTaskStatus,
                onConfirmTaskProposal = viewModel::confirmTaskProposal,
                onAddProposedTask = viewModel::addProposedTask,
                onReassignTask = viewModel::reassignTask,
                onDecideApproval = viewModel::decideApproval,
                onConfirmDecision = viewModel::confirmDecision,
                onSetContactConsent = viewModel::setContactConsent,
                onSetDiscoverability = viewModel::setDiscoverability,
                onRecordPayment = viewModel::recordPayment,
            )

            AppTab.SETTINGS -> SettingsScreen(
                uiState = uiState,
                viewModel = viewModel,
                onSetKillSwitch = viewModel::setKillSwitch,
                onSetRetention = viewModel::setRetention,
                onRequestDataAction = viewModel::requestDataAction,
                onResetDemo = onResetDemo,
                onOpenMiniApps = onOpenMiniApps,
                onOpenAiStudio = onOpenAiStudio,
                onOpenProfileAccounts = onOpenProfileAccounts,
                onOpenLinkedDevices = onOpenLinkedDevices,
                onOpenBackupStorage = onOpenBackupStorage,
                onOpenDeveloperArch = onOpenDeveloperArch,
            )
        }
    }
}

@Composable
private fun PrototypeControlsBar(
    scenarioId: ScenarioId,
    role: DemoRole,
    offline: Boolean,
    onSelectScenario: (ScenarioId) -> Unit,
    onSelectRole: (DemoRole) -> Unit,
    onToggleOffline: () -> Unit,
) {
    val colors = WillowTheme.colors
    var scenarioMenu by remember { mutableStateOf(false) }
    var roleMenu by remember { mutableStateOf(false) }

    Surface(color = colors.sunken) {
        Column {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 10.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Box {
                    Surface(
                        onClick = { scenarioMenu = true },
                        shape = RoundedCornerShape(8.dp),
                        color = colors.surface,
                        border = androidx.compose.foundation.BorderStroke(1.dp, colors.border),
                        modifier = Modifier
                            .minimumInteractiveComponentSize()
                            .testTag("scenario_switcher_button"),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = ScenarioData.get(scenarioId).organization,
                                style = MaterialTheme.typography.labelMedium,
                                color = colors.text,
                                maxLines = 1,
                            )
                            Icon(Icons.Outlined.ArrowDropDown, contentDescription = null, modifier = Modifier.size(16.dp), tint = colors.muted)
                        }
                    }
                    DropdownMenu(expanded = scenarioMenu, onDismissRequest = { scenarioMenu = false }) {
                        ScenarioData.allScenarios.forEach { sc ->
                            DropdownMenuItem(
                                text = { Text(sc.organization) },
                                onClick = {
                                    onSelectScenario(sc.id)
                                    scenarioMenu = false
                                },
                            )
                        }
                    }
                }

                Box {
                    Surface(
                        onClick = { roleMenu = true },
                        shape = RoundedCornerShape(8.dp),
                        color = colors.surface,
                        border = androidx.compose.foundation.BorderStroke(1.dp, colors.border),
                        modifier = Modifier
                            .minimumInteractiveComponentSize()
                            .testTag("role_switcher_button"),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = role.shortLabel,
                                style = MaterialTheme.typography.labelMedium,
                                color = colors.text,
                                maxLines = 1,
                            )
                            Icon(Icons.Outlined.ArrowDropDown, contentDescription = null, modifier = Modifier.size(16.dp), tint = colors.muted)
                        }
                    }
                    DropdownMenu(expanded = roleMenu, onDismissRequest = { roleMenu = false }) {
                        DemoRole.entries.forEach { r ->
                            DropdownMenuItem(
                                text = { Text(r.label) },
                                onClick = {
                                    onSelectRole(r)
                                    roleMenu = false
                                },
                            )
                        }
                    }
                }

                Spacer(modifier = Modifier.weight(1f))

                Surface(
                    onClick = onToggleOffline,
                    shape = RoundedCornerShape(999.dp),
                    color = if (offline) colors.amberSoft else colors.surface,
                    border = androidx.compose.foundation.BorderStroke(
                        1.dp,
                        if (offline) colors.amberText.copy(alpha = 0.5f) else colors.border,
                    ),
                    modifier = Modifier
                        .minimumInteractiveComponentSize()
                        .testTag("offline_toggle_button"),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 9.dp, vertical = 5.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Icon(
                            imageVector = if (offline) Icons.Outlined.CloudOff else Icons.Outlined.Wifi,
                            contentDescription = stringResource(R.string.cd_offline_toggle),
                            tint = if (offline) colors.amberText else colors.muted,
                            modifier = Modifier.size(14.dp),
                        )
                        Text(
                            text = if (offline) "Offline" else "Online",
                            style = MaterialTheme.typography.labelSmall,
                            color = if (offline) colors.amberText else colors.muted,
                        )
                    }
                }
            }
            HorizontalDivider(color = colors.border)
        }
    }
}

@Composable
private fun AppTopHeader(
    uiState: WillowUiState,
    onOpenNotifications: () -> Unit,
    onOpenAiStudio: () -> Unit,
) {
    val colors = WillowTheme.colors
    val unread = uiState.unreadNotificationCount

    Surface(color = colors.bg) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = 16.dp, end = 6.dp, top = 8.dp, bottom = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            WillowMark(size = 22.dp)
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = uiState.scenario.organization,
                    style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                    color = colors.text,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = uiState.scenario.workspace,
                    style = MaterialTheme.typography.bodySmall.copy(fontSize = 11.5.sp),
                    color = colors.muted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            WillowBadge(text = uiState.state.role.shortLabel, tone = BadgeTone.IRIS)
            IconButton(
                onClick = onOpenAiStudio,
                modifier = Modifier.testTag("header_ai_studio_button"),
            ) {
                Icon(
                    imageVector = Icons.Outlined.AutoAwesome,
                    contentDescription = "Buka AI Studio",
                    tint = colors.accent,
                    modifier = Modifier.size(22.dp),
                )
            }
            IconButton(
                onClick = onOpenNotifications,
                modifier = Modifier.testTag("notifications_button"),
            ) {
                Box {
                    Icon(
                        imageVector = Icons.Outlined.Notifications,
                        contentDescription = stringResource(R.string.cd_notifications),
                        tint = colors.text,
                        modifier = Modifier.size(22.dp),
                    )
                    if (unread > 0) {
                        Box(
                            modifier = Modifier
                                .align(Alignment.TopEnd)
                                .offset(x = 2.dp, y = (-2).dp)
                                .size(9.dp)
                                .clip(CircleShape)
                                .background(AlertCoral),
                        )
                    }
                }
            }
        }
    }
}

package com.willow.app.viewmodel

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.willow.app.BuildConfig
import com.willow.app.data.PersistedDemoState
import com.willow.app.data.ScenarioData
import com.willow.app.data.SuperAppState
import com.willow.app.data.SuperAppStore
import com.willow.app.data.WillowStore
import com.willow.app.model.*
import com.willow.app.network.AuthResultDto
import com.willow.app.network.ConversationSummaryDto
import com.willow.app.network.CurrentUserDto
import com.willow.app.network.OtpRequestResponse
import com.willow.app.network.RealtimeConnectionState
import com.willow.app.network.RemoteNotificationDto
import com.willow.app.network.WillowApiClient
import com.willow.app.network.WillowAuthTokenStore
import com.willow.app.network.WillowRealtimeClient
import com.willow.app.network.WillowRealtimeEvent
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

data class RemoteBackendState(
    val liveModeEnabled: Boolean = false,
    val apiBaseUrl: String = BuildConfig.WILLOW_API_BASE_URL,
    val wsUrl: String = BuildConfig.WILLOW_WS_URL,
    val authenticated: Boolean = false,
    val currentUser: CurrentUserDto? = null,
    val realtimeState: RealtimeConnectionState = RealtimeConnectionState.DISCONNECTED,
    val syncing: Boolean = false,
    val lastSyncError: String? = null,
    val remoteConversations: List<ConversationSummaryDto> = emptyList(),
    val remoteNotifications: List<RemoteNotificationDto> = emptyList(),
    val lastRealtimeEvent: WillowRealtimeEvent? = null,
)

data class WillowUiState(
    val state: PersistedDemoState = PersistedDemoState(),
    val superApp: SuperAppState = SuperAppState(),
    val remote: RemoteBackendState = RemoteBackendState(),
) {
    val scenario: Scenario get() = ScenarioData.get(state.scenarioId)
    val viewerId: String get() = Permissions.roleToPersonId(state.scenarioId, state.role)
    val viewer: Person? get() = scenario.people.firstOrNull { it.id == viewerId }

    val activeAccount: AccountProfile
        get() = superApp.accounts.firstOrNull { it.id == superApp.activeAccountId }
            ?: superApp.accounts.first()

    val aiDisabledReason: String?
        get() {
            val k = state.killSwitches
            return when {
                superApp.localAiOnly -> "Mode AI lokal aktif. Pemrosesan AI cloud dijeda sesuai kontrol privasi Anda."
                k.globalAi -> "Pemrosesan AI dimatikan secara global oleh administrator platform."
                k.organizationAi -> "AI dimatikan untuk organisasi ini."
                k.workspaceAi -> "AI dimatikan untuk workspace ini."
                k.providers.primary && k.providers.fallback -> "Semua penyedia AI dinonaktifkan."
                else -> null
            }
        }

    val allConversations: List<Conversation>
        get() {
            val customConvs = superApp.customGroups.map { g ->
                Conversation(
                    id = g.id,
                    title = g.title,
                    scope = ConversationScope.ORGANIZATION,
                    privacyMode = if (g.announceOnly) PrivacyMode.PRIVATE_ROOM else PrivacyMode.AI_WORKSPACE,
                    memberIds = g.memberIds,
                    lastReadSeq = 0,
                    muted = g.id in superApp.mutedChats,
                )
            }
            return scenario.conversations + customConvs
        }

    val visibleConversations: List<Conversation>
        get() = allConversations.filter { viewerId in it.memberIds || superApp.customGroups.any { g -> g.id == it.id } }

    val tasks: List<TaskItem>
        get() = (scenario.tasks + state.extraTasks).map { task ->
            val ov = state.taskOverrides[task.id]
            if (ov != null) task.copy(status = ov.status ?: task.status, assigneeId = ov.assigneeId ?: task.assigneeId) else task
        }

    val approvals: List<ApprovalRequest>
        get() = scenario.approvals.map { req ->
            val ov = state.approvalOverrides[req.id]
            if (ov != null) req.copy(status = ov.status, note = ov.note ?: req.note) else req
        }

    val notifications: List<NotificationItem>
        get() = scenario.notifications.map { n ->
            n.copy(read = n.read || n.id in state.readNotifications)
        }

    val unreadNotificationCount: Int get() = notifications.count { !it.read }

    fun messagesFor(conversationId: String): List<Message> =
        (scenario.messages.filter { it.conversationId == conversationId } +
            state.extraMessages.filter { it.conversationId == conversationId })
            .sortedBy { it.seq }

    fun richDataFor(messageId: String): ExtraRichMessageData =
        superApp.messageRich[messageId] ?: ExtraRichMessageData()

    fun displayBodyFor(message: Message): String {
        val rich = richDataFor(message.id)
        return when {
            rich.deleted -> "Pesan ini telah dihapus"
            rich.viewOnce && rich.viewOnceOpened -> "Media sekali lihat telah dibuka"
            rich.editedBody != null -> rich.editedBody
            else -> message.body
        }
    }

    fun person(id: String?): Person? = id?.let { target -> scenario.people.firstOrNull { it.id == target } }

    fun conversation(id: String): Conversation? = allConversations.firstOrNull { it.id == id }
}

class WillowViewModel(application: Application) : AndroidViewModel(application) {
    private val store = WillowStore(application)
    private val superStore = SuperAppStore(application)
    private val tokenStore = WillowAuthTokenStore(application)
    private val _uiState = MutableStateFlow(
        WillowUiState(
            state = store.load(),
            superApp = superStore.load(),
            remote = RemoteBackendState(authenticated = tokenStore.hasSession()),
        )
    )
    val uiState: StateFlow<WillowUiState> = _uiState.asStateFlow()

    val apiClient: WillowApiClient by lazy {
        WillowApiClient(
            baseUrl = _uiState.value.remote.apiBaseUrl,
            tokenStore = tokenStore,
            onSessionExpired = { handleRemoteSessionRevoked("Session expired") },
        )
    }

    val realtimeClient: WillowRealtimeClient by lazy {
        WillowRealtimeClient(
            wsUrl = _uiState.value.remote.wsUrl,
            tokenProvider = { tokenStore.getAccessToken() },
            scope = viewModelScope,
            onSessionRevoked = { reason -> handleRemoteSessionRevoked(reason) },
        )
    }

    private var realtimeObserverJob: Job? = null

    private fun update(transform: (PersistedDemoState) -> PersistedDemoState) {
        val next = transform(_uiState.value.state)
        store.save(next)
        _uiState.update { it.copy(state = next) }
    }

    private fun updateSuper(transform: (SuperAppState) -> SuperAppState) {
        val next = transform(_uiState.value.superApp)
        superStore.save(next)
        _uiState.update { it.copy(superApp = next) }
    }

    private fun updateRemote(transform: (RemoteBackendState) -> RemoteBackendState) {
        _uiState.update { it.copy(remote = transform(it.remote)) }
    }

    private fun nowFormatted(pattern: String = "dd MMM yyyy, HH:mm"): String =
        SimpleDateFormat(pattern, Locale.forLanguageTag("id-ID")).format(Date())

    private fun nowClock(): String = SimpleDateFormat("HH:mm", Locale.forLanguageTag("id-ID")).format(Date())
    private fun nowDay(): String = SimpleDateFormat("d MMM", Locale.forLanguageTag("id-ID")).format(Date())
    private fun newId(prefix: String): String = "$prefix-${System.currentTimeMillis()}-${(100..999).random()}"

    // --- Core scenario & onboarding ---
    fun setScenario(id: ScenarioId) {
        update { it.copy(scenarioId = id, role = DemoRole.ORG_OWNER) }
    }

    fun setRole(role: DemoRole) = update { it.copy(role = role) }

    fun completeOnboarding(name: String, bio: String, phone: String = "+6281234567890", username: String = "") {
        update { it.copy(onboarded = true, profileName = name, profileBio = bio) }
        updateSuper { s ->
            val updated = s.accounts.mapIndexed { idx, acc ->
                if (idx == 0) acc.copy(
                    displayName = name.ifBlank { acc.displayName },
                    bio = bio.ifBlank { acc.bio },
                    phone = phone.ifBlank { acc.phone },
                    username = username.ifBlank { acc.username },
                ) else acc
            }
            s.copy(accounts = updated)
        }
    }

    // --- Account management ---
    fun switchAccount(accountId: String) {
        updateSuper { it.copy(activeAccountId = accountId) }
        val targetScenario = if (accountId == "acc-secondary") ScenarioId.ASKI else ScenarioId.STARFINDO
        setScenario(targetScenario)
    }

    fun addAccount(displayName: String, phone: String, username: String, bio: String) {
        val acc = AccountProfile(newId("acc"), displayName.trim(), username.trim(), phone.trim(), bio.trim())
        updateSuper { it.copy(accounts = it.accounts + acc, activeAccountId = acc.id) }
    }

    fun updateActiveProfile(
        displayName: String? = null,
        username: String? = null,
        bio: String? = null,
        phone: String? = null,
        photoUri: String? = null,
        twoStepEnabled: Boolean? = null,
        twoStepPin: String? = null,
        passkeyEnabled: Boolean? = null,
    ) {
        updateSuper { s ->
            s.copy(accounts = s.accounts.map { a ->
                if (a.id == s.activeAccountId) a.copy(
                    displayName = displayName ?: a.displayName,
                    username = username ?: a.username,
                    bio = bio ?: a.bio,
                    phone = phone ?: a.phone,
                    photoUri = photoUri ?: a.photoUri,
                    twoStepEnabled = twoStepEnabled ?: a.twoStepEnabled,
                    twoStepPin = twoStepPin ?: a.twoStepPin,
                    passkeyEnabled = passkeyEnabled ?: a.passkeyEnabled,
                ) else a
            })
        }
    }

    // --- Consent, privacy & kill switches ---
    fun setContactConsent(granted: Boolean) {
        val record = ConsentRecord(
            newId("consent"), ConsentKind.CONTACT_SYNC,
            if (granted) ConsentAction.GRANTED else ConsentAction.REVOKED,
            nowFormatted(), policyVersion = POLICY_VERSION,
        )
        update { it.copy(contactConsent = granted, consentRecords = listOf(record) + it.consentRecords) }
    }

    fun setDiscoverability(value: Discoverability) = update { it.copy(discoverability = value) }

    fun setRetention(days: String) {
        val label = if (days == "0") "Retensi selamanya" else "Retensi $days hari"
        val record = ConsentRecord(newId("consent"), ConsentKind.DATA_RETENTION, ConsentAction.GRANTED, nowFormatted(), label, POLICY_VERSION)
        update { it.copy(retentionDays = days, consentRecords = listOf(record) + it.consentRecords) }
    }

    fun requestDataAction(kind: ConsentKind) {
        val label = if (kind == ConsentKind.DATA_EXPORT) "Ekspor data" else "Penghapusan akun"
        val key = if (kind == ConsentKind.DATA_EXPORT) "data_export" else "account_deletion"
        val record = ConsentRecord(newId("consent"), kind, ConsentAction.REQUESTED, nowFormatted(), label)
        update { it.copy(requestedAction = key, consentRecords = listOf(record) + it.consentRecords) }
    }

    fun toggleOffline() {
        update { current ->
            val goingOffline = !current.offline
            val flushed = if (!goingOffline) {
                current.extraMessages.map { m -> if (m.state == MessageState.PENDING) m.copy(state = MessageState.SENT) else m }
            } else current.extraMessages
            current.copy(offline = goingOffline, extraMessages = flushed)
        }
    }

    // --- Messaging ---
    fun sendMessage(
        conversationId: String,
        body: String,
        replyToId: String? = null,
        kind: MessageKind = MessageKind.TEXT,
        rich: ExtraRichMessageData? = null,
    ) {
        val trimmed = body.trim()
        if (trimmed.isEmpty() && rich == null) return
        val timer = _uiState.value.superApp.disappearingByChat[conversationId] ?: DisappearingTimer.OFF
        val finalRich = (rich ?: ExtraRichMessageData()).let {
            if (timer != DisappearingTimer.OFF && it.expiresLabel == null) it.copy(expiresLabel = timer.label) else it
        }
        val msgId = newId("local")
        update { current ->
            val scenario = ScenarioData.get(current.scenarioId)
            val maxScripted = scenario.messages.filter { it.conversationId == conversationId }.maxOfOrNull { it.seq } ?: 0
            val maxExtra = current.extraMessages.filter { it.conversationId == conversationId }.maxOfOrNull { it.seq } ?: 0
            val seq = maxOf(maxScripted, maxExtra) + 1
            val message = Message(
                id = msgId,
                conversationId = conversationId,
                seq = seq,
                authorId = Permissions.roleToPersonId(current.scenarioId, current.role),
                at = nowClock(),
                kind = kind,
                body = trimmed,
                state = if (current.offline) MessageState.PENDING else MessageState.SENT,
                replyToId = replyToId,
            )
            current.copy(extraMessages = current.extraMessages + message)
        }
        updateSuper { s ->
            val nextDrafts = s.drafts - conversationId
            val nextRich = if (finalRich != ExtraRichMessageData()) s.messageRich + (msgId to finalRich) else s.messageRich
            s.copy(drafts = nextDrafts, messageRich = nextRich)
        }
    }

    fun saveDraft(conversationId: String, text: String) {
        updateSuper { s ->
            val next = if (text.isBlank()) s.drafts - conversationId else s.drafts + (conversationId to text)
            s.copy(drafts = next)
        }
    }

    fun retryMessage(id: String) {
        update { current ->
            current.copy(extraMessages = current.extraMessages.map { m ->
                if (m.id == id) m.copy(state = if (current.offline) MessageState.PENDING else MessageState.SENT) else m
            })
        }
    }

    fun editMessage(messageId: String, newBody: String) {
        updateSuper { s ->
            val prev = s.messageRich[messageId] ?: ExtraRichMessageData()
            s.copy(messageRich = s.messageRich + (messageId to prev.copy(editedBody = newBody.trim())))
        }
    }

    fun deleteMessage(messageId: String) {
        updateSuper { s ->
            val prev = s.messageRich[messageId] ?: ExtraRichMessageData()
            s.copy(messageRich = s.messageRich + (messageId to prev.copy(deleted = true)))
        }
    }

    fun toggleReaction(messageId: String, emoji: String) {
        updateSuper { s ->
            val prev = s.messageRich[messageId] ?: ExtraRichMessageData()
            val mine = prev.myReactions
            val counts = prev.reactions.toMutableMap()
            val nextMine = if (emoji in mine) {
                counts[emoji] = ((counts[emoji] ?: 1) - 1).coerceAtLeast(0)
                if (counts[emoji] == 0) counts.remove(emoji)
                mine - emoji
            } else {
                counts[emoji] = (counts[emoji] ?: 0) + 1
                mine + emoji
            }
            s.copy(messageRich = s.messageRich + (messageId to prev.copy(reactions = counts, myReactions = nextMine)))
        }
    }

    fun toggleStarMessage(messageId: String) {
        updateSuper { s ->
            val next = if (messageId in s.starredMessages) s.starredMessages - messageId else s.starredMessages + messageId
            s.copy(starredMessages = next)
        }
    }

    fun togglePinMessage(conversationId: String, messageId: String) {
        updateSuper { s ->
            val next = if (s.pinnedMessageByChat[conversationId] == messageId) s.pinnedMessageByChat - conversationId
            else s.pinnedMessageByChat + (conversationId to messageId)
            s.copy(pinnedMessageByChat = next)
        }
    }

    fun markViewOnceOpened(messageId: String) {
        updateSuper { s ->
            val prev = s.messageRich[messageId] ?: ExtraRichMessageData()
            s.copy(messageRich = s.messageRich + (messageId to prev.copy(viewOnceOpened = true)))
        }
    }

    fun setMessageTranslation(messageId: String, translatedText: String) {
        updateSuper { s ->
            val prev = s.messageRich[messageId] ?: ExtraRichMessageData()
            s.copy(messageRich = s.messageRich + (messageId to prev.copy(translation = translatedText)))
        }
    }

    fun forwardMessage(targetConversationId: String, body: String, fromTitle: String) {
        sendMessage(targetConversationId, body, rich = ExtraRichMessageData(forwardedFrom = fromTitle))
    }

    fun toggleChatArchive(conversationId: String) {
        updateSuper { s ->
            val next = if (conversationId in s.archivedChats) s.archivedChats - conversationId else s.archivedChats + conversationId
            s.copy(archivedChats = next)
        }
    }

    fun toggleChatLock(conversationId: String) {
        updateSuper { s ->
            val next = if (conversationId in s.lockedChats) s.lockedChats - conversationId else s.lockedChats + conversationId
            s.copy(lockedChats = next)
        }
    }

    fun toggleChatFavorite(conversationId: String) {
        updateSuper { s ->
            val next = if (conversationId in s.favoriteChats) s.favoriteChats - conversationId else s.favoriteChats + conversationId
            s.copy(favoriteChats = next)
        }
    }

    fun toggleChatMute(conversationId: String) {
        updateSuper { s ->
            val next = if (conversationId in s.mutedChats) s.mutedChats - conversationId else s.mutedChats + conversationId
            s.copy(mutedChats = next)
        }
    }

    fun setDisappearingTimer(conversationId: String, timer: DisappearingTimer) {
        updateSuper { s -> s.copy(disappearingByChat = s.disappearingByChat + (conversationId to timer)) }
    }

    fun createPoll(conversationId: String, question: String, options: List<String>, allowMultiple: Boolean, anonymous: Boolean) {
        val pollId = newId("poll")
        val poll = PollItem(
            id = pollId,
            conversationId = conversationId,
            question = question.trim(),
            allowMultiple = allowMultiple,
            anonymous = anonymous,
            options = options.filter { it.isNotBlank() }.mapIndexed { i, lbl -> PollOption("o$i", lbl.trim()) },
            createdBy = _uiState.value.viewerId,
            createdAt = nowClock(),
        )
        updateSuper { it.copy(polls = it.polls + poll) }
        sendMessage(conversationId, "Poling: ${poll.question}", rich = ExtraRichMessageData(pollId = pollId))
    }

    fun votePoll(pollId: String, optionId: String) {
        val uid = _uiState.value.viewerId
        updateSuper { s ->
            s.copy(polls = s.polls.map { p ->
                if (p.id != pollId) p else p.copy(options = p.options.map { o ->
                    val hasVoted = uid in o.voters
                    when {
                        o.id == optionId -> o.copy(voters = if (hasVoted) o.voters - uid else o.voters + uid)
                        !p.allowMultiple -> o.copy(voters = o.voters - uid)
                        else -> o
                    }
                })
            })
        }
    }

    fun createEvent(conversationId: String, title: String, date: String, time: String, location: String) {
        val eventId = newId("evt")
        val event = EventItem(
            id = eventId,
            conversationId = conversationId,
            title = title.trim(),
            date = date.trim(),
            time = time.trim(),
            location = location.trim(),
            createdBy = _uiState.value.viewerId,
        )
        updateSuper { it.copy(events = it.events + event) }
        sendMessage(conversationId, "Acara: ${event.title}", rich = ExtraRichMessageData(eventId = eventId))
    }

    fun setEventRsvp(eventId: String, status: RsvpStatus) {
        val uid = _uiState.value.viewerId
        updateSuper { s ->
            s.copy(events = s.events.map { e ->
                if (e.id == eventId) e.copy(rsvpByUser = e.rsvpByUser + (uid to status)) else e
            })
        }
    }

    fun createGroupChat(title: String, description: String, memberIds: List<String>, announceOnly: Boolean, approvalRequired: Boolean) {
        val groupId = newId("grp")
        val grp = CustomGroupChat(
            id = groupId,
            title = title.trim(),
            description = description.trim(),
            memberIds = (memberIds + _uiState.value.viewerId).distinct(),
            adminIds = listOf(_uiState.value.viewerId),
            announceOnly = announceOnly,
            inviteCode = "WLW-${(1000..9999).random()}",
            memberApprovalRequired = approvalRequired,
            createdAt = nowDay(),
        )
        updateSuper { it.copy(customGroups = listOf(grp) + it.customGroups) }
        sendMessage(groupId, "Grup \"${grp.title}\" berhasil dibuat.", kind = MessageKind.SYSTEM)
    }

    fun toggleAiExclusion(messageId: String) {
        update { current ->
            val next = if (messageId in current.aiExcluded) current.aiExcluded - messageId else current.aiExcluded + messageId
            current.copy(aiExcluded = next)
        }
    }

    // --- Status / Channels / Communities ---
    fun addStatus(kind: StatusKind, text: String, colorIndex: Int, audience: PrivacyAudience, musicTitle: String? = null) {
        val st = StatusUpdate(
            id = newId("status"),
            authorName = _uiState.value.activeAccount.displayName,
            authorId = _uiState.value.viewerId,
            kind = kind,
            text = text.trim(),
            colorIndex = colorIndex,
            at = "Baru saja",
            viewers = 1,
            audience = audience,
            musicTitle = musicTitle,
        )
        updateSuper { it.copy(statuses = listOf(st) + it.statuses) }
    }

    fun reactStatus(statusId: String, emoji: String) {
        updateSuper { s ->
            s.copy(statuses = s.statuses.map { st ->
                if (st.id == statusId) st.copy(reactions = (st.reactions + emoji).takeLast(6)) else st
            })
        }
    }

    fun toggleMuteStatus(statusId: String) {
        updateSuper { s -> s.copy(statuses = s.statuses.map { if (it.id == statusId) it.copy(muted = !it.muted) else it }) }
    }

    fun toggleFollowChannel(channelId: String) {
        updateSuper { s ->
            s.copy(channels = s.channels.map { c ->
                if (c.id == channelId) c.copy(
                    isFollowing = !c.isFollowing,
                    followers = if (c.isFollowing) (c.followers - 1).coerceAtLeast(0) else c.followers + 1,
                ) else c
            })
        }
    }

    fun createChannel(name: String, description: String, category: String, isPublic: Boolean) {
        val ch = ChannelItem(
            id = newId("ch"),
            name = name.trim(),
            description = description.trim(),
            category = category,
            followers = 1,
            isPublic = isPublic,
            isFollowing = true,
            inviteCode = "WLW-CH-${(100..999).random()}",
            posts = listOf(ChannelPost(newId("cp"), "Selamat datang di saluran ${name.trim()}!", "Baru saja", 1, 1)),
        )
        updateSuper { it.copy(channels = listOf(ch) + it.channels) }
    }

    fun createCommunity(name: String, description: String, announcement: String) {
        val com = CommunityItem(
            id = newId("com"),
            name = name.trim(),
            description = description.trim(),
            memberCount = 1,
            subgroups = listOf("Pengumuman", "Diskusi Umum"),
            announcement = announcement.ifBlank { "Selamat datang di komunitas ${name.trim()}." },
            inviteCode = "WLW-COM-${(100..999).random()}",
        )
        updateSuper { it.copy(communities = listOf(com) + it.communities) }
    }

    // --- Calls ---
    fun logCall(title: String, kind: CallKind, link: String? = null) {
        val rec = CallRecord(newId("call"), title, kind, CallDirection.OUTGOING, "Baru saja", "Terhubung", joinableLink = link)
        updateSuper { it.copy(calls = listOf(rec) + it.calls) }
    }

    // --- Contacts ---
    fun addCustomContact(name: String, phone: String, nickname: String, username: String) {
        val c = CustomContact(newId("ct"), name.trim(), nickname.trim(), phone.trim(), username.trim())
        updateSuper { it.copy(customContacts = listOf(c) + it.customContacts) }
    }

    fun toggleBlockUser(id: String) {
        updateSuper { s ->
            val next = if (id in s.blockedIds) s.blockedIds - id else s.blockedIds + id
            s.copy(blockedIds = next)
        }
    }

    fun toggleFavoriteContact(id: String) {
        updateSuper { s ->
            s.copy(customContacts = s.customContacts.map { if (it.id == id) it.copy(favorite = !it.favorite) else it })
        }
    }

    fun deleteCustomContact(id: String) {
        updateSuper { s -> s.copy(customContacts = s.customContacts.filterNot { it.id == id }) }
    }

    // --- Payments ---
    fun recordPayment(title: String, counterparty: String, amountIdr: Long, incoming: Boolean, method: String) {
        val tx = PaymentTransaction(
            newId("tx"), title, counterparty, amountIdr, incoming, method,
            "Baru saja", "Berhasil", "WLP-${(100000..999999).random()}",
        )
        updateSuper { s ->
            val nextBal = if (incoming) s.walletBalanceIdr + amountIdr else (s.walletBalanceIdr - amountIdr).coerceAtLeast(0L)
            s.copy(walletBalanceIdr = nextBal, transactions = listOf(tx) + s.transactions)
        }
    }

    // --- Linked Devices / Web ---
    fun linkNewDevice(label: String, platform: String) {
        val d = LinkedDevice(newId("dev"), label, platform, "Aktif sekarang", "Jakarta, ID")
        updateSuper { it.copy(linkedDevices = it.linkedDevices + d) }
    }

    fun logoutDevice(deviceId: String) {
        updateSuper { s -> s.copy(linkedDevices = s.linkedDevices.filterNot { it.id == deviceId && !it.current }) }
    }

    // --- UX, Privacy, Storage & Developer ---
    fun setThemeMode(mode: AppThemeMode) = updateSuper { it.copy(themeMode = mode) }
    fun setChatWallpaper(wallpaper: ChatWallpaper) = updateSuper { it.copy(chatWallpaper = wallpaper) }
    fun setFontScale(scale: FontScaleOption) = updateSuper { it.copy(fontScale = scale) }
    fun setLanguage(lang: AppLanguage) = updateSuper { it.copy(language = lang) }
    fun updatePrivacy(transform: (PrivacySecurityConfig) -> PrivacySecurityConfig) = updateSuper { it.copy(privacy = transform(it.privacy)) }
    fun runBackupNow() = updateSuper { it.copy(privacy = it.privacy.copy(backupLastAt = "Baru saja · ${nowClock()}")) }
    fun cleanupDuplicateMedia() = updateSuper { s ->
        val freed = s.privacy.duplicateMediaMb
        s.copy(privacy = s.privacy.copy(storageUsedMb = (s.privacy.storageUsedMb - freed).coerceAtLeast(80), duplicateMediaMb = 0))
    }
    fun clearAllLocalMessages() = update { it.copy(extraMessages = emptyList()) }
    fun exportBackupJson(): String = superStore.exportSummaryJson(_uiState.value.superApp)
    fun regenerateApiKey() = updateSuper { it.copy(devApiKey = "wlw_demo_${System.currentTimeMillis().toString(16)}") }
    fun updateWebhookUrl(url: String) = updateSuper { it.copy(webhookUrl = url.trim()) }
    fun toggleMcp() = updateSuper { it.copy(mcpConnected = !it.mcpConnected) }
    fun toggleFederation() = updateSuper { it.copy(federationEnabled = !it.federationEnabled) }
    fun toggleLocalAiOnly() = updateSuper { it.copy(localAiOnly = !it.localAiOnly) }

    // --- Tasks, Approvals, Decisions, Kill Switches ---
    fun confirmTaskProposal(id: String) = setTaskStatus(id, TaskStatus.ACCEPTED)

    fun addProposedTask(title: String, assigneeId: String, dueAt: String) {
        update { current ->
            val actor = Permissions.roleToPersonId(current.scenarioId, current.role)
            val newTask = TaskItem(
                newId("task"), title, status = TaskStatus.ACCEPTED, priority = TaskPriority.HIGH,
                assigneeId = assigneeId, dueAt = dueAt, aiProposed = true,
                createdById = actor, createdAt = nowDay(),
                events = listOf(TaskEvent(nowDay(), actor, "Dikonfirmasi dari usulan Willow")),
            )
            current.copy(extraTasks = listOf(newTask) + current.extraTasks)
        }
    }

    fun setTaskStatus(id: String, status: TaskStatus) {
        update { current ->
            val prev = current.taskOverrides[id] ?: TaskOverride()
            current.copy(taskOverrides = current.taskOverrides + (id to prev.copy(status = status)))
        }
    }

    fun reassignTask(id: String, assigneeId: String?) {
        update { current ->
            val prev = current.taskOverrides[id] ?: TaskOverride()
            current.copy(taskOverrides = current.taskOverrides + (id to prev.copy(assigneeId = assigneeId)))
        }
    }

    fun decideApproval(id: String, status: ApprovalStatus, note: String? = null) {
        update { current -> current.copy(approvalOverrides = current.approvalOverrides + (id to ApprovalOverride(status, note))) }
    }

    fun confirmDecision(id: String) = update { current -> current.copy(decisionConfirmed = current.decisionConfirmed + id) }

    fun setKillSwitch(path: String, value: Boolean) {
        update { current ->
            val scenario = ScenarioData.get(current.scenarioId)
            val k = current.killSwitches
            val nextKs = when (path) {
                "globalAi" -> k.copy(globalAi = value)
                "organizationAi" -> k.copy(organizationAi = value)
                "workspaceAi" -> k.copy(workspaceAi = value)
                "features.summary" -> k.copy(features = k.features.copy(summary = value))
                "features.extraction" -> k.copy(features = k.features.copy(extraction = value))
                "features.retrieval" -> k.copy(features = k.features.copy(retrieval = value))
                "features.transcription" -> k.copy(features = k.features.copy(transcription = value))
                "providers.primary" -> k.copy(providers = k.providers.copy(primary = value))
                "providers.fallback" -> k.copy(providers = k.providers.copy(fallback = value))
                else -> k
            }
            val contextLabel = when (path) {
                "globalAi" -> "Global AI"
                "organizationAi" -> scenario.organization
                "workspaceAi" -> scenario.workspace
                else -> null
            }
            val record = ConsentRecord(
                newId("consent"), ConsentKind.AI_PROCESSING,
                if (value) ConsentAction.REVOKED else ConsentAction.GRANTED,
                nowFormatted(), contextLabel, POLICY_VERSION,
                "Kill switch $path ${if (value) "diaktifkan" else "dinonaktifkan"}",
            )
            current.copy(killSwitches = nextKs, consentRecords = listOf(record) + current.consentRecords)
        }
    }

    fun markNotificationRead(id: String) = update { current -> current.copy(readNotifications = current.readNotifications + id) }

    // --- Optional Live-Backend Remote Sync Bridge ---

    fun setLiveBackendMode(enabled: Boolean) {
        updateRemote { it.copy(liveModeEnabled = enabled, lastSyncError = null) }
        if (enabled) {
            if (tokenStore.hasSession()) {
                syncRemoteBackend()
            }
        } else {
            stopRealtimeBridge()
        }
    }

    fun requestRemoteOtp(
        phone: String,
        country: String = "ID",
        onResult: (Result<OtpRequestResponse>) -> Unit = {},
    ) {
        viewModelScope.launch {
            updateRemote { it.copy(syncing = true, lastSyncError = null) }
            val result = runCatching { apiClient.requestOtp(phone = phone, country = country) }
            updateRemote {
                it.copy(
                    syncing = false,
                    lastSyncError = result.exceptionOrNull()?.message,
                )
            }
            onResult(result)
        }
    }

    fun verifyRemoteOtp(
        otpToken: String,
        code: String,
        onResult: (Result<AuthResultDto>) -> Unit = {},
    ) {
        viewModelScope.launch {
            updateRemote { it.copy(syncing = true, lastSyncError = null) }
            val result = runCatching { apiClient.verifyOtp(otpToken = otpToken, code = code) }
            result.onSuccess {
                updateRemote {
                    it.copy(
                        liveModeEnabled = true,
                        authenticated = true,
                        syncing = false,
                        lastSyncError = null,
                    )
                }
                syncRemoteBackend()
            }.onFailure { err ->
                updateRemote { it.copy(syncing = false, lastSyncError = err.message) }
            }
            onResult(result)
        }
    }

    fun syncRemoteBackend() {
        if (!tokenStore.hasSession()) {
            updateRemote { it.copy(authenticated = false, lastSyncError = "Belum masuk ke sesi Willow.") }
            return
        }
        viewModelScope.launch {
            updateRemote { it.copy(syncing = true, lastSyncError = null) }
            runCatching {
                val me = apiClient.getMe()
                val conversations = apiClient.listConversations()
                val notifications = apiClient.listNotifications()
                Triple(me, conversations, notifications)
            }.onSuccess { (me, conversations, notifications) ->
                updateRemote {
                    it.copy(
                        authenticated = true,
                        currentUser = me,
                        remoteConversations = conversations,
                        remoteNotifications = notifications,
                        syncing = false,
                        lastSyncError = null,
                    )
                }
                startRealtimeBridge(conversations.map { it.id })
            }.onFailure { err ->
                updateRemote { it.copy(syncing = false, lastSyncError = err.message) }
            }
        }
    }

    fun sendRemoteMessage(conversationId: String, body: String, replyToId: String? = null) {
        val trimmed = body.trim()
        if (trimmed.isEmpty()) return
        if (!_uiState.value.remote.liveModeEnabled || !tokenStore.hasSession()) {
            sendMessage(conversationId, trimmed, replyToId = replyToId)
            return
        }
        viewModelScope.launch {
            runCatching {
                apiClient.sendMessage(
                    conversationId = conversationId,
                    body = trimmed,
                    replyToId = replyToId,
                )
            }.onSuccess {
                syncRemoteBackend()
            }.onFailure { err ->
                updateRemote { it.copy(lastSyncError = err.message) }
            }
        }
    }

    fun markAllRemoteNotificationsRead() {
        if (!_uiState.value.remote.liveModeEnabled || !tokenStore.hasSession()) return
        viewModelScope.launch {
            runCatching { apiClient.markAllNotificationsRead() }
                .onSuccess {
                    updateRemote { state ->
                        state.copy(
                            remoteNotifications = state.remoteNotifications.map { it.copy(read = true) },
                            lastSyncError = null,
                        )
                    }
                }
                .onFailure { err ->
                    updateRemote { it.copy(lastSyncError = err.message) }
                }
        }
    }

    fun logoutRemoteSession() {
        viewModelScope.launch {
            stopRealtimeBridge()
            runCatching { apiClient.logout() }
            updateRemote {
                it.copy(
                    liveModeEnabled = false,
                    authenticated = false,
                    currentUser = null,
                    realtimeState = RealtimeConnectionState.DISCONNECTED,
                    remoteConversations = emptyList(),
                    remoteNotifications = emptyList(),
                    lastRealtimeEvent = null,
                    lastSyncError = null,
                )
            }
        }
    }

    private fun startRealtimeBridge(conversationIds: List<String>) {
        if (realtimeObserverJob == null) {
            realtimeObserverJob = viewModelScope.launch {
                launch {
                    realtimeClient.connectionState.collect { connState ->
                        updateRemote { it.copy(realtimeState = connState) }
                    }
                }
                launch {
                    realtimeClient.events.collect { event ->
                        updateRemote { it.copy(lastRealtimeEvent = event) }
                        if (event is WillowRealtimeEvent.MessageCreated ||
                            event is WillowRealtimeEvent.MessageUpdated ||
                            event is WillowRealtimeEvent.MessageDeleted
                        ) {
                            refreshRemoteConversationsQuietly()
                        }
                    }
                }
            }
        }
        conversationIds.forEach { realtimeClient.subscribe(it) }
        realtimeClient.connect()
    }

    private fun stopRealtimeBridge() {
        realtimeClient.disconnect()
        realtimeObserverJob?.cancel()
        realtimeObserverJob = null
        updateRemote { it.copy(realtimeState = RealtimeConnectionState.DISCONNECTED) }
    }

    private fun refreshRemoteConversationsQuietly() {
        if (!_uiState.value.remote.liveModeEnabled || !tokenStore.hasSession()) return
        viewModelScope.launch {
            runCatching { apiClient.listConversations() }
                .onSuccess { conversations ->
                    updateRemote { it.copy(remoteConversations = conversations) }
                }
        }
    }

    private fun handleRemoteSessionRevoked(reason: String) {
        tokenStore.clearTokens()
        updateRemote {
            it.copy(
                authenticated = false,
                realtimeState = RealtimeConnectionState.SESSION_REVOKED,
                lastSyncError = reason,
            )
        }
    }

    fun resetDemo() {
        store.clear()
        superStore.clear()
        _uiState.update {
            WillowUiState(
                state = PersistedDemoState(),
                superApp = SuperAppState(),
                remote = it.remote,
            )
        }
    }

    override fun onCleared() {
        super.onCleared()
        realtimeObserverJob?.cancel()
        if (_uiState.value.remote.liveModeEnabled || _uiState.value.remote.realtimeState != RealtimeConnectionState.DISCONNECTED) {
            realtimeClient.disconnect()
        }
    }

    companion object {
        const val POLICY_VERSION = "2026-08-28.1"

        fun previewE164(input: String): String? {
            val digits = input.replace(Regex("[\\s\\-().]"), "")
            if (!Regex("^\\+?\\d+$").matches(digits)) return null
            val bare = digits.removePrefix("+")
            if (bare.startsWith("620")) return null
            if (bare.startsWith("62")) return "+$bare"
            if (bare.startsWith("0")) return "+62${bare.drop(1)}"
            if (bare.startsWith("8")) return "+62$bare"
            return null
        }
    }
}

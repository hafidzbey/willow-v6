package com.willow.app.data

import android.content.Context
import com.willow.app.model.*
import org.json.JSONArray
import org.json.JSONObject

data class SuperAppState(
    val themeMode: AppThemeMode = AppThemeMode.SYSTEM,
    val chatWallpaper: ChatWallpaper = ChatWallpaper.DEFAULT,
    val fontScale: FontScaleOption = FontScaleOption.NORMAL,
    val language: AppLanguage = AppLanguage.ID,
    val accounts: List<AccountProfile> = SuperAppData.defaultAccounts,
    val activeAccountId: String = "acc-primary",
    val drafts: Map<String, String> = emptyMap(),
    val pinnedMessageByChat: Map<String, String> = emptyMap(),
    val starredMessages: Set<String> = emptySet(),
    val archivedChats: Set<String> = emptySet(),
    val lockedChats: Set<String> = emptySet(),
    val favoriteChats: Set<String> = emptySet(),
    val mutedChats: Set<String> = emptySet(),
    val disappearingByChat: Map<String, DisappearingTimer> = emptyMap(),
    val messageRich: Map<String, ExtraRichMessageData> = emptyMap(),
    val customGroups: List<CustomGroupChat> = emptyList(),
    val polls: List<PollItem> = emptyList(),
    val events: List<EventItem> = emptyList(),
    val statuses: List<StatusUpdate> = SuperAppData.defaultStatuses,
    val channels: List<ChannelItem> = SuperAppData.defaultChannels,
    val communities: List<CommunityItem> = SuperAppData.defaultCommunities,
    val calls: List<CallRecord> = SuperAppData.defaultCalls,
    val linkedDevices: List<LinkedDevice> = SuperAppData.defaultLinkedDevices,
    val transactions: List<PaymentTransaction> = SuperAppData.defaultTransactions,
    val walletBalanceIdr: Long = 2_450_000L,
    val customContacts: List<CustomContact> = emptyList(),
    val blockedIds: Set<String> = emptySet(),
    val privacy: PrivacySecurityConfig = PrivacySecurityConfig(),
    val devApiKey: String = "wlw_demo_live_98f2a4c71d",
    val webhookUrl: String = "https://example.com/webhooks/willow",
    val customChatFolders: List<String> = listOf("Kerja", "Investor", "Ekspor"),
    val mcpConnected: Boolean = true,
    val federationEnabled: Boolean = false,
    val localAiOnly: Boolean = false,
)

class SuperAppStore(context: Context) {
    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun load(): SuperAppState {
        val raw = prefs.getString(STATE_KEY, null) ?: return SuperAppState()
        return runCatching { decode(JSONObject(raw)) }.getOrElse { SuperAppState() }
    }

    fun save(state: SuperAppState) {
        prefs.edit().putString(STATE_KEY, encode(state).toString()).apply()
    }

    fun clear() {
        prefs.edit().remove(STATE_KEY).apply()
    }

    fun exportSummaryJson(state: SuperAppState): String = encode(state).toString(2)

    private fun encode(s: SuperAppState): JSONObject = JSONObject().apply {
        put("themeMode", s.themeMode.name)
        put("chatWallpaper", s.chatWallpaper.name)
        put("fontScale", s.fontScale.name)
        put("language", s.language.name)
        put("activeAccountId", s.activeAccountId)
        put("walletBalanceIdr", s.walletBalanceIdr)
        put("devApiKey", s.devApiKey)
        put("webhookUrl", s.webhookUrl)
        put("mcpConnected", s.mcpConnected)
        put("federationEnabled", s.federationEnabled)
        put("localAiOnly", s.localAiOnly)
        put("drafts", JSONObject(s.drafts))
        put("pinnedMessageByChat", JSONObject(s.pinnedMessageByChat))
        put("starredMessages", JSONArray(s.starredMessages.toList()))
        put("archivedChats", JSONArray(s.archivedChats.toList()))
        put("lockedChats", JSONArray(s.lockedChats.toList()))
        put("favoriteChats", JSONArray(s.favoriteChats.toList()))
        put("mutedChats", JSONArray(s.mutedChats.toList()))
        put("blockedIds", JSONArray(s.blockedIds.toList()))
        put("disappearingByChat", JSONObject().apply {
            s.disappearingByChat.forEach { (k, v) -> put(k, v.name) }
        })
        put("accounts", JSONArray().apply {
            s.accounts.forEach { a ->
                put(JSONObject().apply {
                    put("id", a.id)
                    put("displayName", a.displayName)
                    put("username", a.username)
                    put("phone", a.phone)
                    put("bio", a.bio)
                    put("photoUri", a.photoUri ?: JSONObject.NULL)
                    put("twoStepEnabled", a.twoStepEnabled)
                    put("twoStepPin", a.twoStepPin)
                    put("passkeyEnabled", a.passkeyEnabled)
                    put("isVerified", a.isVerified)
                })
            }
        })
        put("messageRich", JSONObject().apply {
            s.messageRich.forEach { (id, r) ->
                put(id, JSONObject().apply {
                    put("editedBody", r.editedBody ?: JSONObject.NULL)
                    put("deleted", r.deleted)
                    put("forwardedFrom", r.forwardedFrom ?: JSONObject.NULL)
                    put("reactions", JSONObject(r.reactions))
                    put("myReactions", JSONArray(r.myReactions.toList()))
                    put("viewOnce", r.viewOnce)
                    put("viewOnceOpened", r.viewOnceOpened)
                    put("stickerEmoji", r.stickerEmoji ?: JSONObject.NULL)
                    put("locationLabel", r.locationLabel ?: JSONObject.NULL)
                    put("liveLocationMinutes", r.liveLocationMinutes ?: JSONObject.NULL)
                    put("contactCardName", r.contactCardName ?: JSONObject.NULL)
                    put("contactCardPhone", r.contactCardPhone ?: JSONObject.NULL)
                    put("mediaUri", r.mediaUri ?: JSONObject.NULL)
                    put("mediaCaption", r.mediaCaption ?: JSONObject.NULL)
                    put("hdMedia", r.hdMedia)
                    put("voiceDurationSec", r.voiceDurationSec ?: JSONObject.NULL)
                    put("voiceTranscript", r.voiceTranscript ?: JSONObject.NULL)
                    put("pollId", r.pollId ?: JSONObject.NULL)
                    put("eventId", r.eventId ?: JSONObject.NULL)
                    put("translation", r.translation ?: JSONObject.NULL)
                    put("expiresLabel", r.expiresLabel ?: JSONObject.NULL)
                })
            }
        })
        put("customGroups", JSONArray().apply {
            s.customGroups.forEach { g ->
                put(JSONObject().apply {
                    put("id", g.id)
                    put("title", g.title)
                    put("description", g.description)
                    put("memberIds", JSONArray(g.memberIds))
                    put("adminIds", JSONArray(g.adminIds))
                    put("communityId", g.communityId ?: JSONObject.NULL)
                    put("announceOnly", g.announceOnly)
                    put("inviteCode", g.inviteCode)
                    put("memberApprovalRequired", g.memberApprovalRequired)
                    put("createdAt", g.createdAt)
                })
            }
        })
        put("polls", JSONArray().apply {
            s.polls.forEach { p ->
                put(JSONObject().apply {
                    put("id", p.id)
                    put("conversationId", p.conversationId)
                    put("question", p.question)
                    put("allowMultiple", p.allowMultiple)
                    put("anonymous", p.anonymous)
                    put("createdBy", p.createdBy)
                    put("createdAt", p.createdAt)
                    put("options", JSONArray().apply {
                        p.options.forEach { o ->
                            put(JSONObject().apply {
                                put("id", o.id)
                                put("label", o.label)
                                put("voters", JSONArray(o.voters))
                            })
                        }
                    })
                })
            }
        })
        put("events", JSONArray().apply {
            s.events.forEach { e ->
                put(JSONObject().apply {
                    put("id", e.id)
                    put("conversationId", e.conversationId)
                    put("title", e.title)
                    put("date", e.date)
                    put("time", e.time)
                    put("location", e.location)
                    put("reminderEnabled", e.reminderEnabled)
                    put("cancelled", e.cancelled)
                    put("createdBy", e.createdBy)
                    put("rsvp", JSONObject().apply {
                        e.rsvpByUser.forEach { (k, v) -> put(k, v.name) }
                    })
                })
            }
        })
        put("privacy", JSONObject().apply {
            val p = s.privacy
            put("lastSeenPrivacy", p.lastSeenPrivacy.name)
            put("onlinePrivacy", p.onlinePrivacy.name)
            put("photoPrivacy", p.photoPrivacy.name)
            put("aboutPrivacy", p.aboutPrivacy.name)
            put("statusPrivacy", p.statusPrivacy.name)
            put("groupInvitePrivacy", p.groupInvitePrivacy.name)
            put("readReceipts", p.readReceipts)
            put("silenceUnknownCallers", p.silenceUnknownCallers)
            put("protectCallIp", p.protectCallIp)
            put("linkPreviewPrivacy", p.linkPreviewPrivacy)
            put("screenshotProtection", p.screenshotProtection)
            put("biometricLock", p.biometricLock)
            put("blockUnknownUsers", p.blockUnknownUsers)
            put("spamDetection", p.spamDetection)
            put("suspiciousLinkDetection", p.suspiciousLinkDetection)
            put("advancedChatPrivacy", p.advancedChatPrivacy)
            put("encryptedBackup", p.encryptedBackup)
            put("autoBackupFrequency", p.autoBackupFrequency.name)
            put("autoDownloadWifiOnly", p.autoDownloadWifiOnly)
            put("hapticFeedback", p.hapticFeedback)
            put("notifMessageSound", p.notifMessageSound)
            put("notifVibrate", p.notifVibrate)
            put("notifPreview", p.notifPreview)
            put("notifMentionsOnly", p.notifMentionsOnly)
            put("notifDndRespect", p.notifDndRespect)
            put("backupLastAt", p.backupLastAt)
            put("storageUsedMb", p.storageUsedMb)
            put("duplicateMediaMb", p.duplicateMediaMb)
        })
    }

    private fun decode(j: JSONObject): SuperAppState {
        val base = SuperAppState()
        val accounts = j.optJSONArray("accounts")?.let { arr ->
            buildList {
                for (i in 0 until arr.length()) {
                    val o = arr.getJSONObject(i)
                    add(
                        AccountProfile(
                            id = o.getString("id"),
                            displayName = o.optString("displayName"),
                            username = o.optString("username"),
                            phone = o.optString("phone"),
                            bio = o.optString("bio"),
                            photoUri = o.optNullStr("photoUri"),
                            twoStepEnabled = o.optBoolean("twoStepEnabled"),
                            twoStepPin = o.optString("twoStepPin"),
                            passkeyEnabled = o.optBoolean("passkeyEnabled"),
                            isVerified = o.optBoolean("isVerified", true),
                        )
                    )
                }
            }
        }?.takeIf { it.isNotEmpty() } ?: base.accounts

        val richMap = mutableMapOf<String, ExtraRichMessageData>()
        j.optJSONObject("messageRich")?.let { obj ->
            obj.keys().forEach { id ->
                val o = obj.getJSONObject(id)
                val rx = mutableMapOf<String, Int>()
                o.optJSONObject("reactions")?.let { rObj ->
                    rObj.keys().forEach { emoji -> rx[emoji] = rObj.optInt(emoji) }
                }
                richMap[id] = ExtraRichMessageData(
                    editedBody = o.optNullStr("editedBody"),
                    deleted = o.optBoolean("deleted"),
                    forwardedFrom = o.optNullStr("forwardedFrom"),
                    reactions = rx,
                    myReactions = o.optJSONArray("myReactions").toStrSet(),
                    viewOnce = o.optBoolean("viewOnce"),
                    viewOnceOpened = o.optBoolean("viewOnceOpened"),
                    stickerEmoji = o.optNullStr("stickerEmoji"),
                    locationLabel = o.optNullStr("locationLabel"),
                    liveLocationMinutes = if (o.isNull("liveLocationMinutes") || !o.has("liveLocationMinutes")) null else o.optInt("liveLocationMinutes"),
                    contactCardName = o.optNullStr("contactCardName"),
                    contactCardPhone = o.optNullStr("contactCardPhone"),
                    mediaUri = o.optNullStr("mediaUri"),
                    mediaCaption = o.optNullStr("mediaCaption"),
                    hdMedia = o.optBoolean("hdMedia"),
                    voiceDurationSec = if (o.isNull("voiceDurationSec") || !o.has("voiceDurationSec")) null else o.optInt("voiceDurationSec"),
                    voiceTranscript = o.optNullStr("voiceTranscript"),
                    pollId = o.optNullStr("pollId"),
                    eventId = o.optNullStr("eventId"),
                    translation = o.optNullStr("translation"),
                    expiresLabel = o.optNullStr("expiresLabel"),
                )
            }
        }

        val groups = j.optJSONArray("customGroups")?.let { arr ->
            buildList {
                for (i in 0 until arr.length()) {
                    val o = arr.getJSONObject(i)
                    add(
                        CustomGroupChat(
                            id = o.getString("id"),
                            title = o.optString("title"),
                            description = o.optString("description"),
                            memberIds = o.optJSONArray("memberIds").toStrList(),
                            adminIds = o.optJSONArray("adminIds").toStrList(),
                            communityId = o.optNullStr("communityId"),
                            announceOnly = o.optBoolean("announceOnly"),
                            inviteCode = o.optString("inviteCode", "WLW-GRP-2026"),
                            memberApprovalRequired = o.optBoolean("memberApprovalRequired"),
                            createdAt = o.optString("createdAt", "Hari ini"),
                        )
                    )
                }
            }
        } ?: emptyList()

        val polls = j.optJSONArray("polls")?.let { arr ->
            buildList {
                for (i in 0 until arr.length()) {
                    val o = arr.getJSONObject(i)
                    val opts = o.optJSONArray("options")?.let { oArr ->
                        buildList {
                            for (k in 0 until oArr.length()) {
                                val oo = oArr.getJSONObject(k)
                                add(PollOption(oo.getString("id"), oo.optString("label"), oo.optJSONArray("voters").toStrList()))
                            }
                        }
                    } ?: emptyList()
                    add(
                        PollItem(
                            id = o.getString("id"),
                            conversationId = o.optString("conversationId"),
                            question = o.optString("question"),
                            allowMultiple = o.optBoolean("allowMultiple"),
                            anonymous = o.optBoolean("anonymous"),
                            options = opts,
                            createdBy = o.optString("createdBy"),
                            createdAt = o.optString("createdAt"),
                        )
                    )
                }
            }
        } ?: emptyList()

        val events = j.optJSONArray("events")?.let { arr ->
            buildList {
                for (i in 0 until arr.length()) {
                    val o = arr.getJSONObject(i)
                    val rsvp = mutableMapOf<String, RsvpStatus>()
                    o.optJSONObject("rsvp")?.let { ro ->
                        ro.keys().forEach { uid ->
                            rsvp[uid] = RsvpStatus.entries.firstOrNull { it.name == ro.optString(uid) } ?: RsvpStatus.NONE
                        }
                    }
                    add(
                        EventItem(
                            id = o.getString("id"),
                            conversationId = o.optString("conversationId"),
                            title = o.optString("title"),
                            date = o.optString("date"),
                            time = o.optString("time"),
                            location = o.optString("location"),
                            rsvpByUser = rsvp,
                            reminderEnabled = o.optBoolean("reminderEnabled", true),
                            cancelled = o.optBoolean("cancelled"),
                            createdBy = o.optString("createdBy"),
                        )
                    )
                }
            }
        } ?: emptyList()

        val p = j.optJSONObject("privacy")
        val privacy = if (p == null) base.privacy else PrivacySecurityConfig(
            lastSeenPrivacy = PrivacyAudience.entries.firstOrNull { it.name == p.optString("lastSeenPrivacy") } ?: PrivacyAudience.CONTACTS,
            onlinePrivacy = PrivacyAudience.entries.firstOrNull { it.name == p.optString("onlinePrivacy") } ?: PrivacyAudience.EVERYONE,
            photoPrivacy = PrivacyAudience.entries.firstOrNull { it.name == p.optString("photoPrivacy") } ?: PrivacyAudience.EVERYONE,
            aboutPrivacy = PrivacyAudience.entries.firstOrNull { it.name == p.optString("aboutPrivacy") } ?: PrivacyAudience.CONTACTS,
            statusPrivacy = PrivacyAudience.entries.firstOrNull { it.name == p.optString("statusPrivacy") } ?: PrivacyAudience.CONTACTS,
            groupInvitePrivacy = PrivacyAudience.entries.firstOrNull { it.name == p.optString("groupInvitePrivacy") } ?: PrivacyAudience.CONTACTS,
            readReceipts = p.optBoolean("readReceipts", true),
            silenceUnknownCallers = p.optBoolean("silenceUnknownCallers", true),
            protectCallIp = p.optBoolean("protectCallIp", true),
            linkPreviewPrivacy = p.optBoolean("linkPreviewPrivacy", true),
            screenshotProtection = p.optBoolean("screenshotProtection", false),
            biometricLock = p.optBoolean("biometricLock", false),
            blockUnknownUsers = p.optBoolean("blockUnknownUsers", false),
            spamDetection = p.optBoolean("spamDetection", true),
            suspiciousLinkDetection = p.optBoolean("suspiciousLinkDetection", true),
            advancedChatPrivacy = p.optBoolean("advancedChatPrivacy", true),
            encryptedBackup = p.optBoolean("encryptedBackup", true),
            autoBackupFrequency = BackupFrequency.entries.firstOrNull { it.name == p.optString("autoBackupFrequency") } ?: BackupFrequency.DAILY,
            autoDownloadWifiOnly = p.optBoolean("autoDownloadWifiOnly", true),
            hapticFeedback = p.optBoolean("hapticFeedback", true),
            notifMessageSound = p.optBoolean("notifMessageSound", true),
            notifVibrate = p.optBoolean("notifVibrate", true),
            notifPreview = p.optBoolean("notifPreview", true),
            notifMentionsOnly = p.optBoolean("notifMentionsOnly", false),
            notifDndRespect = p.optBoolean("notifDndRespect", true),
            backupLastAt = p.optString("backupLastAt", "Hari ini, 06:00"),
            storageUsedMb = p.optInt("storageUsedMb", 412),
            duplicateMediaMb = p.optInt("duplicateMediaMb", 48),
        )

        val drafts = mutableMapOf<String, String>()
        j.optJSONObject("drafts")?.let { o -> o.keys().forEach { k -> drafts[k] = o.optString(k) } }
        val pinned = mutableMapOf<String, String>()
        j.optJSONObject("pinnedMessageByChat")?.let { o -> o.keys().forEach { k -> pinned[k] = o.optString(k) } }
        val dis = mutableMapOf<String, DisappearingTimer>()
        j.optJSONObject("disappearingByChat")?.let { o ->
            o.keys().forEach { k ->
                dis[k] = DisappearingTimer.entries.firstOrNull { it.name == o.optString(k) } ?: DisappearingTimer.OFF
            }
        }

        return base.copy(
            themeMode = AppThemeMode.entries.firstOrNull { it.name == j.optString("themeMode") } ?: AppThemeMode.SYSTEM,
            chatWallpaper = ChatWallpaper.entries.firstOrNull { it.name == j.optString("chatWallpaper") } ?: ChatWallpaper.DEFAULT,
            fontScale = FontScaleOption.entries.firstOrNull { it.name == j.optString("fontScale") } ?: FontScaleOption.NORMAL,
            language = AppLanguage.entries.firstOrNull { it.name == j.optString("language") } ?: AppLanguage.ID,
            accounts = accounts,
            activeAccountId = j.optString("activeAccountId", base.activeAccountId),
            drafts = drafts,
            pinnedMessageByChat = pinned,
            starredMessages = j.optJSONArray("starredMessages").toStrSet(),
            archivedChats = j.optJSONArray("archivedChats").toStrSet(),
            lockedChats = j.optJSONArray("lockedChats").toStrSet(),
            favoriteChats = j.optJSONArray("favoriteChats").toStrSet(),
            mutedChats = j.optJSONArray("mutedChats").toStrSet(),
            blockedIds = j.optJSONArray("blockedIds").toStrSet(),
            disappearingByChat = dis,
            messageRich = richMap,
            customGroups = groups,
            polls = polls,
            events = events,
            privacy = privacy,
            walletBalanceIdr = j.optLong("walletBalanceIdr", base.walletBalanceIdr),
            devApiKey = j.optString("devApiKey", base.devApiKey),
            webhookUrl = j.optString("webhookUrl", base.webhookUrl),
            mcpConnected = j.optBoolean("mcpConnected", true),
            federationEnabled = j.optBoolean("federationEnabled", false),
            localAiOnly = j.optBoolean("localAiOnly", false),
        )
    }

    private fun JSONObject.optNullStr(key: String): String? =
        if (isNull(key) || !has(key)) null else optString(key).takeIf { it.isNotEmpty() }

    private fun JSONArray?.toStrSet(): Set<String> = toStrList().toSet()

    private fun JSONArray?.toStrList(): List<String> {
        if (this == null) return emptyList()
        return buildList { for (i in 0 until length()) add(getString(i)) }
    }

    companion object {
        private const val PREFS_NAME = "willow_superapp_prefs"
        private const val STATE_KEY = "willow_superapp_v1"
    }
}

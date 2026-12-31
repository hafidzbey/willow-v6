package com.willow.app.data

import android.content.Context
import android.content.SharedPreferences
import com.willow.app.model.*
import org.json.JSONArray
import org.json.JSONObject

data class PersistedDemoState(
    val scenarioId: ScenarioId = ScenarioId.STARFINDO,
    val role: DemoRole = DemoRole.ORG_OWNER,
    val onboarded: Boolean = false,
    val offline: Boolean = false,
    val contactConsent: Boolean = false,
    val discoverability: Discoverability = Discoverability.CONTACTS,
    val retentionDays: String = "365",
    val killSwitches: KillSwitches = KillSwitches(),
    val consentRecords: List<ConsentRecord> = emptyList(),
    val extraMessages: List<Message> = emptyList(),
    val extraTasks: List<TaskItem> = emptyList(),
    val taskOverrides: Map<String, TaskOverride> = emptyMap(),
    val approvalOverrides: Map<String, ApprovalOverride> = emptyMap(),
    val decisionConfirmed: Set<String> = emptySet(),
    val readNotifications: Set<String> = emptySet(),
    val aiExcluded: Set<String> = emptySet(),
    val profileName: String = "",
    val profileBio: String = "",
    val requestedAction: String? = null,
)

class WillowStore(context: Context) {
    private val prefs: SharedPreferences =
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun load(): PersistedDemoState {
        val raw = prefs.getString(STATE_KEY, null) ?: return PersistedDemoState()
        return runCatching { decode(JSONObject(raw)) }.getOrElse { PersistedDemoState() }
    }

    fun save(state: PersistedDemoState) {
        prefs.edit().putString(STATE_KEY, encode(state).toString()).apply()
    }

    fun clear() {
        prefs.edit().remove(STATE_KEY).apply()
    }

    private fun encode(s: PersistedDemoState): JSONObject = JSONObject().apply {
        put("scenarioId", s.scenarioId.key)
        put("role", s.role.key)
        put("onboarded", s.onboarded)
        put("offline", s.offline)
        put("contactConsent", s.contactConsent)
        put("discoverability", s.discoverability.key)
        put("retentionDays", s.retentionDays)
        put("profileName", s.profileName)
        put("profileBio", s.profileBio)
        put("requestedAction", s.requestedAction ?: JSONObject.NULL)
        put("killSwitches", JSONObject().apply {
            put("globalAi", s.killSwitches.globalAi)
            put("organizationAi", s.killSwitches.organizationAi)
            put("workspaceAi", s.killSwitches.workspaceAi)
            put("features", JSONObject().apply {
                put("summary", s.killSwitches.features.summary)
                put("extraction", s.killSwitches.features.extraction)
                put("retrieval", s.killSwitches.features.retrieval)
                put("transcription", s.killSwitches.features.transcription)
            })
            put("providers", JSONObject().apply {
                put("primary", s.killSwitches.providers.primary)
                put("fallback", s.killSwitches.providers.fallback)
            })
        })
        put("consentRecords", JSONArray().apply {
            s.consentRecords.forEach { r ->
                put(JSONObject().apply {
                    put("id", r.id)
                    put("kind", r.kind.name)
                    put("action", r.action.name)
                    put("at", r.at)
                    put("contextLabel", r.contextLabel ?: JSONObject.NULL)
                    put("policyVersion", r.policyVersion ?: JSONObject.NULL)
                    put("note", r.note ?: JSONObject.NULL)
                })
            }
        })
        put("extraMessages", JSONArray().apply {
            s.extraMessages.forEach { m ->
                put(JSONObject().apply {
                    put("id", m.id)
                    put("conversationId", m.conversationId)
                    put("seq", m.seq)
                    put("authorId", m.authorId)
                    put("at", m.at)
                    put("kind", m.kind.name)
                    put("body", m.body)
                    put("state", m.state.name)
                    put("replyToId", m.replyToId ?: JSONObject.NULL)
                })
            }
        })
        put("extraTasks", JSONArray().apply {
            s.extraTasks.forEach { t ->
                put(JSONObject().apply {
                    put("id", t.id)
                    put("title", t.title)
                    put("status", t.status.name)
                    put("priority", t.priority.name)
                    put("assigneeId", t.assigneeId ?: JSONObject.NULL)
                    put("dueAt", t.dueAt ?: JSONObject.NULL)
                    put("aiProposed", t.aiProposed)
                    put("createdById", t.createdById)
                    put("createdAt", t.createdAt)
                    put("events", JSONArray().apply {
                        t.events.forEach { e ->
                            put(JSONObject().apply {
                                put("at", e.at)
                                put("actorId", e.actorId)
                                put("text", e.text)
                            })
                        }
                    })
                })
            }
        })
        put("taskOverrides", JSONObject().apply {
            s.taskOverrides.forEach { (id, ov) ->
                put(id, JSONObject().apply {
                    put("status", ov.status?.name ?: JSONObject.NULL)
                    put("assigneeId", ov.assigneeId ?: JSONObject.NULL)
                })
            }
        })
        put("approvalOverrides", JSONObject().apply {
            s.approvalOverrides.forEach { (id, ov) ->
                put(id, JSONObject().apply {
                    put("status", ov.status.name)
                    put("note", ov.note ?: JSONObject.NULL)
                })
            }
        })
        put("decisionConfirmed", JSONArray(s.decisionConfirmed.toList()))
        put("readNotifications", JSONArray(s.readNotifications.toList()))
        put("aiExcluded", JSONArray(s.aiExcluded.toList()))
    }

    private fun decode(j: JSONObject): PersistedDemoState {
        val ksObj = j.optJSONObject("killSwitches")
        val featObj = ksObj?.optJSONObject("features")
        val provObj = ksObj?.optJSONObject("providers")
        val killSwitches = KillSwitches(
            globalAi = ksObj?.optBoolean("globalAi") ?: false,
            organizationAi = ksObj?.optBoolean("organizationAi") ?: false,
            workspaceAi = ksObj?.optBoolean("workspaceAi") ?: false,
            features = FeatureKillSwitches(
                summary = featObj?.optBoolean("summary") ?: false,
                extraction = featObj?.optBoolean("extraction") ?: false,
                retrieval = featObj?.optBoolean("retrieval") ?: false,
                transcription = featObj?.optBoolean("transcription") ?: false,
            ),
            providers = ProviderKillSwitches(
                primary = provObj?.optBoolean("primary") ?: false,
                fallback = provObj?.optBoolean("fallback") ?: false,
            ),
        )

        val consentRecords = mutableListOf<ConsentRecord>()
        j.optJSONArray("consentRecords")?.let { arr ->
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                consentRecords.add(
                    ConsentRecord(
                        id = o.getString("id"),
                        kind = ConsentKind.fromName(o.optString("kind")),
                        action = ConsentAction.fromName(o.optString("action")),
                        at = o.optString("at"),
                        contextLabel = o.optNullableString("contextLabel"),
                        policyVersion = o.optNullableString("policyVersion"),
                        note = o.optNullableString("note"),
                    )
                )
            }
        }

        val extraMessages = mutableListOf<Message>()
        j.optJSONArray("extraMessages")?.let { arr ->
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                extraMessages.add(
                    Message(
                        id = o.getString("id"),
                        conversationId = o.getString("conversationId"),
                        seq = o.getInt("seq"),
                        authorId = o.getString("authorId"),
                        at = o.getString("at"),
                        kind = MessageKind.entries.firstOrNull { it.name == o.optString("kind") } ?: MessageKind.TEXT,
                        body = o.getString("body"),
                        state = MessageState.entries.firstOrNull { it.name == o.optString("state") } ?: MessageState.SENT,
                        replyToId = o.optNullableString("replyToId"),
                    )
                )
            }
        }

        val extraTasks = mutableListOf<TaskItem>()
        j.optJSONArray("extraTasks")?.let { arr ->
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                val events = mutableListOf<TaskEvent>()
                o.optJSONArray("events")?.let { eArr ->
                    for (k in 0 until eArr.length()) {
                        val eo = eArr.getJSONObject(k)
                        events.add(TaskEvent(eo.optString("at"), eo.optString("actorId"), eo.optString("text")))
                    }
                }
                extraTasks.add(
                    TaskItem(
                        id = o.getString("id"),
                        title = o.getString("title"),
                        status = TaskStatus.fromName(o.optString("status")),
                        priority = TaskPriority.entries.firstOrNull { it.name == o.optString("priority") } ?: TaskPriority.NORMAL,
                        assigneeId = o.optNullableString("assigneeId"),
                        dueAt = o.optNullableString("dueAt"),
                        aiProposed = o.optBoolean("aiProposed"),
                        createdById = o.optString("createdById"),
                        createdAt = o.optString("createdAt"),
                        events = events,
                    )
                )
            }
        }

        val taskOverrides = mutableMapOf<String, TaskOverride>()
        j.optJSONObject("taskOverrides")?.let { obj ->
            obj.keys().forEach { key ->
                val o = obj.getJSONObject(key)
                taskOverrides[key] = TaskOverride(
                    status = o.optNullableString("status")?.let { TaskStatus.fromName(it) },
                    assigneeId = o.optNullableString("assigneeId"),
                )
            }
        }

        val approvalOverrides = mutableMapOf<String, ApprovalOverride>()
        j.optJSONObject("approvalOverrides")?.let { obj ->
            obj.keys().forEach { key ->
                val o = obj.getJSONObject(key)
                approvalOverrides[key] = ApprovalOverride(
                    status = ApprovalStatus.fromName(o.optString("status")),
                    note = o.optNullableString("note"),
                )
            }
        }

        return PersistedDemoState(
            scenarioId = ScenarioId.fromKey(j.optString("scenarioId")),
            role = DemoRole.fromKey(j.optString("role")),
            onboarded = j.optBoolean("onboarded"),
            offline = j.optBoolean("offline"),
            contactConsent = j.optBoolean("contactConsent"),
            discoverability = Discoverability.fromKey(j.optString("discoverability")),
            retentionDays = j.optString("retentionDays", "365"),
            killSwitches = killSwitches,
            consentRecords = consentRecords,
            extraMessages = extraMessages,
            extraTasks = extraTasks,
            taskOverrides = taskOverrides,
            approvalOverrides = approvalOverrides,
            decisionConfirmed = j.optJSONArray("decisionConfirmed").toStringSet(),
            readNotifications = j.optJSONArray("readNotifications").toStringSet(),
            aiExcluded = j.optJSONArray("aiExcluded").toStringSet(),
            profileName = j.optString("profileName", ""),
            profileBio = j.optString("profileBio", ""),
            requestedAction = j.optNullableString("requestedAction"),
        )
    }

    private fun JSONObject.optNullableString(key: String): String? =
        if (isNull(key) || !has(key)) null else optString(key).takeIf { it.isNotEmpty() }

    private fun JSONArray?.toStringSet(): Set<String> {
        if (this == null) return emptySet()
        return buildSet {
            for (i in 0 until length()) {
                add(getString(i))
            }
        }
    }

    companion object {
        private const val PREFS_NAME = "willow_demo_prefs"
        private const val STATE_KEY = "willow_demo_v1"
    }
}

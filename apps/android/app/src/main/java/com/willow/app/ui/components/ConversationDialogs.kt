package com.willow.app.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.willow.app.data.SuperAppData
import com.willow.app.model.*
import com.willow.app.ui.theme.WillowTheme

@OptIn(ExperimentalLayoutApi::class, ExperimentalMaterial3Api::class)
@Composable
fun AttachmentComposerSheet(
    viewOnce: Boolean,
    hdMedia: Boolean,
    onToggleViewOnce: () -> Unit,
    onToggleHdMedia: () -> Unit,
    onPickPhoto: () -> Unit,
    onOpenStickerPicker: () -> Unit,
    onOpenPollCreator: () -> Unit,
    onOpenEventCreator: () -> Unit,
    onSendLocation: (label: String, liveMinutes: Int?) -> Unit,
    onSendContact: () -> Unit,
    onSendDocument: () -> Unit,
    onOpenAiStudio: () -> Unit,
    onDismiss: () -> Unit,
) {
    val colors = WillowTheme.colors
    ModalBottomSheet(onDismissRequest = onDismiss, containerColor = colors.bg) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp).padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text("Lampirkan & Kirim", style = MaterialTheme.typography.titleLarge, color = colors.text)

            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(selected = hdMedia, onClick = onToggleHdMedia, label = { Text("Kualitas HD") })
                FilterChip(selected = viewOnce, onClick = onToggleViewOnce, label = { Text("Sekali Lihat") })
            }

            val items = listOf(
                Triple(Icons.Outlined.PhotoLibrary, "Foto & Video") { onPickPhoto(); onDismiss() },
                Triple(Icons.Outlined.Description, "Dokumen") { onSendDocument(); onDismiss() },
                Triple(Icons.Outlined.EmojiEmotions, "Stiker / GIF") { onDismiss(); onOpenStickerPicker() },
                Triple(Icons.Outlined.Poll, "Poling") { onDismiss(); onOpenPollCreator() },
                Triple(Icons.Outlined.Event, "Acara") { onDismiss(); onOpenEventCreator() },
                Triple(Icons.Outlined.LocationOn, "Lokasi Saat Ini") { onSendLocation("Menara Starfindo, Jakarta", null); onDismiss() },
                Triple(Icons.Outlined.MyLocation, "Live Location") { onSendLocation("Live Location · Jakarta Selatan", 60); onDismiss() },
                Triple(Icons.Outlined.ContactPhone, "Kontak") { onSendContact(); onDismiss() },
                Triple(Icons.Outlined.AutoAwesome, "Stiker AI") { onDismiss(); onOpenAiStudio() },
            )
            FlowRow(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
                maxItemsInEachRow = 3,
            ) {
                items.forEach { (icon, label, action) ->
                    Surface(
                        onClick = action,
                        shape = RoundedCornerShape(14.dp),
                        color = colors.surface,
                        border = BorderStroke(1.dp, colors.border),
                        modifier = Modifier.weight(1f).heightIn(min = 74.dp),
                    ) {
                        Column(
                            modifier = Modifier.padding(10.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.Center,
                        ) {
                            Icon(icon, contentDescription = label, tint = colors.accent, modifier = Modifier.size(22.dp))
                            Spacer(modifier = Modifier.height(6.dp))
                            Text(label, style = MaterialTheme.typography.labelSmall, color = colors.text, maxLines = 1)
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class, ExperimentalMaterial3Api::class)
@Composable
fun StickerGifSheet(
    onSendSticker: (emoji: String, label: String) -> Unit,
    onSendGif: (label: String) -> Unit,
    onSendEmoji: (emoji: String) -> Unit,
    onDismiss: () -> Unit,
) {
    val colors = WillowTheme.colors
    var tab by remember { mutableStateOf(0) }
    ModalBottomSheet(onDismissRequest = onDismiss, containerColor = colors.bg) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp).padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            SingleChoiceSegmentedButtonRow(modifier = Modifier.fillMaxWidth()) {
                listOf("Stiker", "GIF", "Emoji").forEachIndexed { i, t ->
                    SegmentedButton(selected = tab == i, onClick = { tab = i }, shape = SegmentedButtonDefaults.itemShape(i, 3)) {
                        Text(t)
                    }
                }
            }
            when (tab) {
                0 -> FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    SuperAppData.defaultStickers.forEach { (emoji, label) ->
                        Surface(
                            onClick = { onSendSticker(emoji, label); onDismiss() },
                            shape = RoundedCornerShape(14.dp),
                            color = colors.sunken,
                            modifier = Modifier.size(width = 96.dp, height = 84.dp),
                        ) {
                            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                                Text(emoji, fontSize = 30.sp)
                                Text(label, style = MaterialTheme.typography.labelSmall, color = colors.muted)
                            }
                        }
                    }
                }
                1 -> Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    SuperAppData.defaultGifs.forEach { gif ->
                        Surface(
                            onClick = { onSendGif(gif); onDismiss() },
                            shape = RoundedCornerShape(12.dp),
                            color = colors.accentSoft,
                            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                        ) {
                            Row(modifier = Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Outlined.GifBox, contentDescription = null, tint = colors.accent)
                                Spacer(modifier = Modifier.width(10.dp))
                                Text(gif, style = MaterialTheme.typography.bodyMedium, color = colors.text)
                            }
                        }
                    }
                }
                else -> FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    SuperAppData.defaultEmojis.forEach { emoji ->
                        Surface(
                            onClick = { onSendEmoji(emoji); onDismiss() },
                            shape = RoundedCornerShape(12.dp),
                            color = colors.sunken,
                            modifier = Modifier.minimumInteractiveComponentSize().size(48.dp),
                        ) {
                            Box(contentAlignment = Alignment.Center) { Text(emoji, fontSize = 24.sp) }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun CreatePollDialog(
    onCreate: (question: String, options: List<String>, multi: Boolean, anon: Boolean) -> Unit,
    onDismiss: () -> Unit,
) {
    var question by remember { mutableStateOf("") }
    var opt1 by remember { mutableStateOf("") }
    var opt2 by remember { mutableStateOf("") }
    var opt3 by remember { mutableStateOf("") }
    var multi by remember { mutableStateOf(false) }
    var anon by remember { mutableStateOf(false) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Buat Poling") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(value = question, onValueChange = { question = it }, label = { Text("Pertanyaan") }, singleLine = true)
                OutlinedTextField(value = opt1, onValueChange = { opt1 = it }, label = { Text("Pilihan 1") }, singleLine = true)
                OutlinedTextField(value = opt2, onValueChange = { opt2 = it }, label = { Text("Pilihan 2") }, singleLine = true)
                OutlinedTextField(value = opt3, onValueChange = { opt3 = it }, label = { Text("Pilihan 3 (opsional)") }, singleLine = true)
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Text("Izinkan pilihan ganda", style = MaterialTheme.typography.bodySmall)
                    Switch(checked = multi, onCheckedChange = { multi = it })
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Text("Poling anonim", style = MaterialTheme.typography.bodySmall)
                    Switch(checked = anon, onCheckedChange = { anon = it })
                }
            }
        },
        confirmButton = {
            Button(
                enabled = question.isNotBlank() && opt1.isNotBlank() && opt2.isNotBlank(),
                onClick = { onCreate(question, listOf(opt1, opt2, opt3), multi, anon) },
            ) { Text("Kirim Poling") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Batal") } },
    )
}

@Composable
fun CreateEventDialog(
    onCreate: (title: String, date: String, time: String, location: String) -> Unit,
    onDismiss: () -> Unit,
) {
    var title by remember { mutableStateOf("") }
    var date by remember { mutableStateOf("20 Jan 2027") }
    var time by remember { mutableStateOf("10:00 WIB") }
    var location by remember { mutableStateOf("Ruang Rapat Utama / Link Meet") }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Buat Acara Grup") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(value = title, onValueChange = { title = it }, label = { Text("Judul Acara") }, singleLine = true)
                OutlinedTextField(value = date, onValueChange = { date = it }, label = { Text("Tanggal") }, singleLine = true)
                OutlinedTextField(value = time, onValueChange = { time = it }, label = { Text("Waktu") }, singleLine = true)
                OutlinedTextField(value = location, onValueChange = { location = it }, label = { Text("Lokasi") }, singleLine = true)
            }
        },
        confirmButton = {
            Button(enabled = title.isNotBlank(), onClick = { onCreate(title, date, time, location) }) { Text("Buat Acara") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Batal") } },
    )
}

@Composable
fun MessageActionsSheet(
    message: Message,
    displayBody: String,
    isMine: Boolean,
    isStarred: Boolean,
    isPinned: Boolean,
    isAiWorkspace: Boolean,
    onReact: (String) -> Unit,
    onReply: () -> Unit,
    onForward: () -> Unit,
    onCopy: () -> Unit,
    onStar: () -> Unit,
    onPin: () -> Unit,
    onTranslate: () -> Unit,
    onEdit: () -> Unit,
    onDelete: () -> Unit,
    onToggleAiExclusion: () -> Unit,
    onDismiss: () -> Unit,
) {
    val colors = WillowTheme.colors
    @OptIn(ExperimentalMaterial3Api::class)
    ModalBottomSheet(onDismissRequest = onDismiss, containerColor = colors.bg) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp).padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly) {
                listOf("❤️", "👍", "😂", "😮", "😢", "🙏").forEach { emoji ->
                    Surface(
                        onClick = { onReact(emoji); onDismiss() },
                        shape = RoundedCornerShape(999.dp),
                        color = colors.sunken,
                        modifier = Modifier.minimumInteractiveComponentSize().size(44.dp),
                    ) {
                        Box(contentAlignment = Alignment.Center) { Text(emoji, fontSize = 20.sp) }
                    }
                }
            }
            Text(displayBody, style = MaterialTheme.typography.bodySmall, color = colors.muted, maxLines = 2)
            HorizontalDivider(color = colors.border)
            val actions = buildList {
                add(Triple(Icons.Outlined.Reply, "Balas", onReply))
                add(Triple(Icons.Outlined.Forward, "Teruskan", onForward))
                add(Triple(Icons.Outlined.ContentCopy, "Salin teks", onCopy))
                add(Triple(if (isStarred) Icons.Outlined.Star else Icons.Outlined.StarOutline, if (isStarred) "Hapus bintang" else "Beri bintang", onStar))
                add(Triple(Icons.Outlined.PushPin, if (isPinned) "Lepas sematan" else "Sematkan pesan", onPin))
                add(Triple(Icons.Outlined.Translate, "Terjemahkan dengan AI", onTranslate))
                if (isMine) add(Triple(Icons.Outlined.Edit, "Edit pesan", onEdit))
                if (isMine) add(Triple(Icons.Outlined.Delete, "Hapus pesan", onDelete))
                if (isAiWorkspace) add(Triple(Icons.Outlined.VisibilityOff, "Ubah pengecualian AI", onToggleAiExclusion))
            }
            actions.forEach { (icon, label, cb) ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .clickable { cb(); onDismiss() }
                        .padding(horizontal = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Icon(icon, contentDescription = null, tint = if (label.contains("Hapus pesan")) colors.coralText else colors.text, modifier = Modifier.size(20.dp))
                    Text(label, style = MaterialTheme.typography.bodyMedium, color = if (label.contains("Hapus pesan")) colors.coralText else colors.text)
                }
            }
        }
    }
}

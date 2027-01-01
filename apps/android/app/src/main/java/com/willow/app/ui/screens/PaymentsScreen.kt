package com.willow.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.willow.app.model.BadgeTone
import com.willow.app.ui.components.InviteQrCode
import com.willow.app.ui.components.SectionTitle
import com.willow.app.ui.components.WillowBadge
import com.willow.app.ui.components.WillowCard
import com.willow.app.ui.theme.WillowGreenDark
import com.willow.app.ui.theme.WillowIris
import com.willow.app.ui.theme.WillowTheme
import com.willow.app.viewmodel.WillowUiState
import java.text.NumberFormat
import java.util.Locale

@Composable
fun PaymentsScreen(
    uiState: WillowUiState,
    onRecordPayment: (title: String, counterparty: String, amountIdr: Long, incoming: Boolean, method: String) -> Unit,
) {
    val colors = WillowTheme.colors
    val idr = remember { NumberFormat.getCurrencyInstance(Locale.forLanguageTag("id-ID")).apply { maximumFractionDigits = 0 } }
    var dialogMode by remember { mutableStateOf<String?>(null) } // send, request, topup, qris

    LazyColumn(
        modifier = Modifier.fillMaxSize().background(colors.bg),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(18.dp))
                    .background(Brush.linearGradient(listOf(WillowIris, WillowGreenDark)))
                    .padding(18.dp),
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Text("WillowPay (Sandbox)", style = MaterialTheme.typography.labelMedium, color = Color.White.copy(alpha = 0.85f))
                        WillowBadge("Regional · Demo", BadgeTone.LEAF)
                    }
                    Text(
                        text = idr.format(uiState.superApp.walletBalanceIdr),
                        style = MaterialTheme.typography.headlineMedium.copy(fontWeight = FontWeight.Bold),
                        color = Color.White,
                    )
                    Text("Rekening terhubung: BCA •••• 4821", style = MaterialTheme.typography.bodySmall, color = Color.White.copy(alpha = 0.85f))
                }
            }
        }

        item {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(
                    Triple("send", Icons.Outlined.Send, "Kirim"),
                    Triple("request", Icons.Outlined.RequestQuote, "Minta"),
                    Triple("qris", Icons.Outlined.QrCode2, "QRIS"),
                    Triple("topup", Icons.Outlined.AddCard, "Top Up"),
                ).forEach { (key, icon, lbl) ->
                    WillowCard(
                        onClick = { dialogMode = key },
                        contentPadding = PaddingValues(vertical = 12.dp, horizontal = 6.dp),
                        modifier = Modifier.weight(1f),
                    ) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.fillMaxWidth()) {
                            Icon(icon, contentDescription = lbl, tint = colors.accent, modifier = Modifier.size(22.dp))
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(lbl, style = MaterialTheme.typography.labelSmall, color = colors.text)
                        }
                    }
                }
            }
        }

        item { SectionTitle(title = "Riwayat Transaksi") }
        items(uiState.superApp.transactions, key = { it.id }) { tx ->
            WillowCard(contentPadding = PaddingValues(14.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Icon(
                        if (tx.incoming) Icons.Outlined.ArrowDownward else Icons.Outlined.ArrowUpward,
                        contentDescription = null,
                        tint = if (tx.incoming) colors.leafText else colors.coralText,
                    )
                    Column(modifier = Modifier.weight(1f)) {
                        Text(tx.title, style = MaterialTheme.typography.titleSmall, color = colors.text)
                        Text("${tx.counterparty} · ${tx.method} · ${tx.at}", style = MaterialTheme.typography.bodySmall, color = colors.muted)
                        Text("Ref: ${tx.refCode}", style = MaterialTheme.typography.labelSmall, color = colors.faint)
                    }
                    Text(
                        text = "${if (tx.incoming) "+" else "-"}${idr.format(tx.amountIdr)}",
                        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                        color = if (tx.incoming) colors.leafText else colors.text,
                    )
                }
            }
        }
    }

    dialogMode?.let { mode ->
        var amount by remember { mutableStateOf("50000") }
        var target by remember { mutableStateOf(if (mode == "topup") "BCA Virtual Account" else "Fajar Nugroho") }
        var note by remember { mutableStateOf(when (mode) { "send" -> "Transfer Willow"; "request" -> "Permintaan Pembayaran"; "qris" -> "Pembayaran QRIS"; else -> "Top Up Saldo" }) }

        AlertDialog(
            onDismissRequest = { dialogMode = null },
            title = {
                Text(when (mode) { "send" -> "Kirim Uang (Demo)"; "request" -> "Minta Pembayaran (Demo)"; "qris" -> "QRIS Pembayaran"; else -> "Top Up Saldo (Demo)" })
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    if (mode == "qris") {
                        InviteQrCode(value = "qris://willow.app/pay/${uiState.activeAccount.username}", label = "Willow QRIS · ${uiState.activeAccount.displayName}", size = 160.dp)
                    }
                    OutlinedTextField(value = target, onValueChange = { target = it }, label = { Text("Pihak / Sumber") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(
                        value = amount,
                        onValueChange = { amount = it.filter { c -> c.isDigit() } },
                        label = { Text("Nominal (Rp)") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(value = note, onValueChange = { note = it }, label = { Text("Catatan") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    Text("Simulasi sandbox — tidak memproses dana sungguhan.", style = MaterialTheme.typography.labelSmall, color = colors.faint)
                }
            },
            confirmButton = {
                Button(onClick = {
                    val amt = amount.toLongOrNull()?.takeIf { it > 0 } ?: 50_000L
                    val incoming = mode == "topup" || mode == "request"
                    onRecordPayment(note.ifBlank { "Transaksi Willow" }, target, amt, incoming, if (mode == "qris") "QRIS" else "WillowPay")
                    dialogMode = null
                }) { Text("Konfirmasi") }
            },
            dismissButton = { TextButton(onClick = { dialogMode = null }) { Text("Tutup") } },
        )
    }
}

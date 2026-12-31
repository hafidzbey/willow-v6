package com.willow.app.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.willow.app.R
import com.willow.app.data.ScenarioData
import com.willow.app.model.BadgeTone
import com.willow.app.model.MiniAppItem
import com.willow.app.ui.components.WillowBadge
import com.willow.app.ui.components.WillowCard
import com.willow.app.ui.theme.WillowIris
import com.willow.app.ui.theme.WillowIrisLight
import com.willow.app.ui.theme.WillowTheme
import kotlinx.coroutines.launch
import java.text.NumberFormat
import java.util.Locale

@Composable
fun MiniAppsScreen(
    onBack: () -> Unit,
    onOpenCoffeeDemo: () -> Unit,
) {
    BackHandler(onBack = onBack)

    val colors = WillowTheme.colors
    val scope = rememberCoroutineScope()
    val snackbar = remember { SnackbarHostState() }

    Scaffold(
        containerColor = colors.bg,
        snackbarHost = { SnackbarHost(snackbar) },
        topBar = {
            Column {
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
                    Text(
                        text = "Aplikasi Mini (Mini Programs)",
                        style = MaterialTheme.typography.titleLarge,
                        color = colors.text,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                HorizontalDivider(color = colors.border)
            }
        },
    ) { padding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item {
                WillowCard(
                    containerColor = colors.accentSoft,
                    borderColor = colors.accent.copy(alpha = 0.3f),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(46.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(colors.accent),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(Icons.Outlined.RocketLaunch, contentDescription = null, tint = Color.White)
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Ekosistem Mini Program", style = MaterialTheme.typography.titleMedium, color = colors.text)
                            Spacer(modifier = Modifier.height(2.dp))
                            Text(
                                text = "Aplikasi instan tanpa perlu install Play Store, terisolasi aman dalam sandbox.",
                                style = MaterialTheme.typography.bodySmall,
                                color = colors.muted,
                            )
                        }
                    }
                }
            }

            item {
                Text(
                    text = "Aplikasi Tersedia (${ScenarioData.miniApps.size})",
                    style = MaterialTheme.typography.titleSmall,
                    color = colors.faint,
                    modifier = Modifier.padding(top = 4.dp),
                )
            }

            items(ScenarioData.miniApps, key = { it.id }) { app ->
                MiniAppCard(
                    app = app,
                    onOpen = {
                        if (app.isCoffeeDemo) {
                            onOpenCoffeeDemo()
                        } else {
                            scope.launch {
                                snackbar.showSnackbar("${app.name} (v${app.version}) belum tersedia di mode offline.")
                            }
                        }
                    },
                )
            }
        }
    }
}

@Composable
private fun MiniAppCard(
    app: MiniAppItem,
    onOpen: () -> Unit,
) {
    val colors = WillowTheme.colors
    val icon = when (app.id) {
        "id.willow.miniapp.coffee" -> Icons.Outlined.Coffee
        "app-absensi" -> Icons.Outlined.AccessTime
        "app-katering" -> Icons.Outlined.Restaurant
        "app-tiket" -> Icons.Outlined.MeetingRoom
        else -> Icons.Outlined.Calculate
    }

    WillowCard(contentPadding = PaddingValues(14.dp)) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(48.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(colors.accent.copy(alpha = 0.12f)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(icon, contentDescription = null, tint = colors.accent, modifier = Modifier.size(26.dp))
            }
            Column(modifier = Modifier.weight(1f)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(
                        text = app.name,
                        style = MaterialTheme.typography.titleSmall,
                        color = colors.text,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    WillowBadge(app.category, BadgeTone.NEUTRAL)
                }
                Spacer(modifier = Modifier.height(2.dp))
                Text(
                    text = app.description,
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.muted,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = "Oleh ${app.developer} · v${app.version}",
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.faint,
                )
            }
            Button(
                onClick = onOpen,
                shape = RoundedCornerShape(10.dp),
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp),
                modifier = Modifier
                    .heightIn(min = 48.dp)
                    .testTag("open_miniapp_${app.id}"),
            ) {
                Text("Buka", style = MaterialTheme.typography.labelMedium)
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun CoffeeMiniAppScreen(
    viewerName: String,
    viewerPhone: String,
    onBack: () -> Unit,
) {
    BackHandler(onBack = onBack)

    val colors = WillowTheme.colors
    val scope = rememberCoroutineScope()
    val snackbar = remember { SnackbarHostState() }
    val cart = remember { mutableStateMapOf<String, Int>() }
    var showCheckoutDialog by remember { mutableStateOf(false) }

    val idr = remember { NumberFormat.getCurrencyInstance(Locale.forLanguageTag("id-ID")).apply { maximumFractionDigits = 0 } }
    val totalCount = cart.values.sum()
    val totalPrice = ScenarioData.coffeeMenu.sumOf { (cart[it.id] ?: 0) * it.priceIdr }

    Scaffold(
        containerColor = colors.bg,
        snackbarHost = { SnackbarHost(snackbar) },
        topBar = {
            Column {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 4.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = stringResource(R.string.cd_back), tint = colors.text)
                    }
                    Text(
                        text = "Kedai Kopi Starfindo",
                        style = MaterialTheme.typography.titleLarge,
                        color = colors.text,
                        modifier = Modifier.weight(1f),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    WillowBadge(viewerName.substringBefore(" "), BadgeTone.NEUTRAL, icon = Icons.Outlined.Person)
                    Spacer(modifier = Modifier.width(10.dp))
                }
                HorizontalDivider(color = colors.border)
            }
        },
        bottomBar = {
            Surface(color = colors.surface, tonalElevation = 2.dp) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .navigationBarsPadding()
                        .padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column {
                        Text(
                            text = "Total Pesanan ($totalCount)",
                            style = MaterialTheme.typography.bodySmall,
                            color = colors.muted,
                        )
                        Text(
                            text = idr.format(totalPrice),
                            style = MaterialTheme.typography.titleLarge,
                            color = colors.accent,
                        )
                    }
                    Button(
                        onClick = {
                            if (totalCount == 0) {
                                scope.launch { snackbar.showSnackbar("Tambahkan menu terlebih dahulu.") }
                            } else {
                                showCheckoutDialog = true
                            }
                        },
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier
                            .heightIn(min = 48.dp)
                            .testTag("coffee_checkout_button"),
                    ) {
                        Text("Bayar (QRIS)")
                    }
                }
            }
        },
    ) { padding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            item {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(16.dp))
                        .background(Brush.linearGradient(listOf(WillowIris, WillowIrisLight)))
                        .padding(18.dp),
                ) {
                    Column {
                        Text(
                            text = "Promo Kopi Nusantara",
                            style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Bold),
                            color = Color.White,
                        )
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(
                            text = "Diskon 20% khusus pembayaran via Willow QRIS",
                            style = MaterialTheme.typography.bodyMedium,
                            color = Color.White.copy(alpha = 0.92f),
                        )
                    }
                }
            }

            item {
                WillowCard {
                    Text("Menu Rekomendasi", style = MaterialTheme.typography.titleMedium, color = colors.text)
                    Spacer(modifier = Modifier.height(8.dp))
                    ScenarioData.coffeeMenu.forEachIndexed { idx, item ->
                        val qty = cart[item.id] ?: 0
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(item.name, style = MaterialTheme.typography.titleSmall, color = colors.text)
                                Text(
                                    text = idr.format(item.priceIdr),
                                    style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Bold),
                                    color = colors.accent,
                                )
                            }
                            if (qty == 0) {
                                Button(
                                    onClick = { cart[item.id] = 1 },
                                    shape = RoundedCornerShape(10.dp),
                                    modifier = Modifier.heightIn(min = 48.dp),
                                ) { Text("+ Tambah") }
                            } else {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    IconButton(onClick = { if (qty > 1) cart[item.id] = qty - 1 else cart.remove(item.id) }) {
                                        Icon(Icons.Outlined.Remove, contentDescription = "Kurangi")
                                    }
                                    Text(qty.toString(), style = MaterialTheme.typography.titleSmall)
                                    IconButton(onClick = { cart[item.id] = qty + 1 }) {
                                        Icon(Icons.Outlined.Add, contentDescription = "Tambah")
                                    }
                                }
                            }
                        }
                        if (idx < ScenarioData.coffeeMenu.lastIndex) HorizontalDivider(color = colors.border)
                    }
                }
            }

            item {
                WillowCard {
                    Text("Kemampuan Native (Willow SDK)", style = MaterialTheme.typography.titleMedium, color = colors.text)
                    Spacer(modifier = Modifier.height(10.dp))
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        OutlinedButton(
                            onClick = { scope.launch { snackbar.showSnackbar("Pemindai QR meja disimulasikan (Meja #07).") } },
                            modifier = Modifier.heightIn(min = 48.dp),
                        ) { Text("Scan Barcode Meja") }
                        OutlinedButton(
                            onClick = { scope.launch { snackbar.showSnackbar("Kartu menu siap dibagikan ke chat.") } },
                            modifier = Modifier.heightIn(min = 48.dp),
                        ) { Text("Bagikan ke Chat") }
                        OutlinedButton(
                            onClick = { scope.launch { snackbar.showSnackbar("No HP terhubung: $viewerPhone") } },
                            modifier = Modifier.heightIn(min = 48.dp),
                        ) { Text("Hubungkan No HP") }
                        TextButton(
                            onClick = onBack,
                            modifier = Modifier.heightIn(min = 48.dp),
                        ) { Text("Tutup Mini App") }
                    }
                }
            }
        }
    }

    if (showCheckoutDialog) {
        AlertDialog(
            onDismissRequest = { showCheckoutDialog = false },
            title = { Text("Pembayaran QRIS (Simulasi)") },
            text = {
                Text("Total pesanan Anda ${idr.format(totalPrice)} ($totalCount item).\n\nTODO: Integrasi pembayaran Willow QRIS produksi tidak diaktifkan pada prototipe ini.")
            },
            confirmButton = {
                Button(
                    onClick = {
                        cart.clear()
                        showCheckoutDialog = false
                        scope.launch { snackbar.showSnackbar("Pesanan simulasi berhasil dicatat.") }
                    }
                ) { Text("Selesai") }
            },
            dismissButton = {
                TextButton(onClick = { showCheckoutDialog = false }) { Text("Batal") }
            },
        )
    }
}

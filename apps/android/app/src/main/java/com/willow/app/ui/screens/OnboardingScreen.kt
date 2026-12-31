package com.willow.app.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Group
import androidx.compose.material.icons.outlined.QrCode2
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.willow.app.model.BadgeTone
import com.willow.app.model.Scenario
import com.willow.app.ui.components.DemoBanner
import com.willow.app.ui.components.WillowBadge
import com.willow.app.ui.components.WillowCard
import com.willow.app.ui.components.WillowWordmark
import com.willow.app.ui.theme.WillowTheme
import com.willow.app.viewmodel.WillowViewModel

private enum class OnboardingStep { PHONE, OTP, CONTACTS, PROFILE, JOIN }
private const val DEMO_OTP = "424242"

@Composable
fun OnboardingScreen(
    scenario: Scenario,
    onContactConsent: (Boolean) -> Unit,
    onComplete: (name: String, bio: String) -> Unit,
    onBackToWelcome: () -> Unit,
) {
    val colors = WillowTheme.colors
    var step by remember { mutableStateOf(OnboardingStep.PHONE) }
    var phone by remember { mutableStateOf("0812 3456 7890") }
    var code by remember { mutableStateOf("") }
    var name by remember { mutableStateOf("") }
    var bio by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }

    val canonical = remember(phone) { WillowViewModel.previewE164(phone) }

    BackHandler {
        error = null
        when (step) {
            OnboardingStep.PHONE -> onBackToWelcome()
            OnboardingStep.OTP -> step = OnboardingStep.PHONE
            OnboardingStep.CONTACTS -> step = OnboardingStep.OTP
            OnboardingStep.PROFILE -> step = OnboardingStep.CONTACTS
            OnboardingStep.JOIN -> step = OnboardingStep.PROFILE
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bg)
            .windowInsetsPadding(WindowInsets.safeDrawing),
    ) {
        DemoBanner()

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .widthIn(max = 460.dp)
                .align(Alignment.CenterHorizontally)
                .padding(horizontal = 20.dp, vertical = 28.dp),
            verticalArrangement = Arrangement.spacedBy(18.dp),
        ) {
            WillowWordmark(markHeight = 28.dp)

            LinearProgressIndicator(
                progress = { (step.ordinal + 1) / OnboardingStep.entries.size.toFloat() },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(4.dp)
                    .clip(RoundedCornerShape(999.dp)),
                color = colors.accent,
                trackColor = colors.sunken,
            )

            when (step) {
                OnboardingStep.PHONE -> {
                    Text(
                        text = "Berapa nomor kamu?",
                        style = MaterialTheme.typography.headlineMedium,
                        color = colors.text,
                    )
                    Text(
                        text = "Kami kirim kode lewat SMS untuk memastikan ini kamu.",
                        style = MaterialTheme.typography.bodyLarge,
                        color = colors.muted,
                    )

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalAlignment = Alignment.Top,
                    ) {
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = colors.surface,
                            border = androidx.compose.foundation.BorderStroke(1.dp, colors.border),
                            modifier = Modifier.height(56.dp),
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Text(text = "ID", style = MaterialTheme.typography.labelLarge, color = colors.muted)
                                Text(text = "+62", style = MaterialTheme.typography.titleMedium, color = colors.text)
                            }
                        }

                        OutlinedTextField(
                            value = phone,
                            onValueChange = { phone = it; error = null },
                            label = { Text("Nomor telepon") },
                            singleLine = true,
                            isError = error != null,
                            supportingText = {
                                Text(
                                    text = error ?: canonical?.let { "Tersimpan sebagai $it" } ?: "Boleh diawali 08…"
                                )
                            },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier
                                .weight(1f)
                                .testTag("phone_input"),
                        )
                    }

                    Button(
                        onClick = {
                            if (canonical == null) {
                                val bare = phone.replace(Regex("[\\s\\-().]"), "").removePrefix("+")
                                error = if (bare.startsWith("620")) {
                                    "Hapus angka 0 setelah kode negara. Tulis 62812…, bukan 620812…"
                                } else {
                                    "Nomor itu sepertinya keliru. Periksa lagi digitnya."
                                }
                            } else {
                                error = null
                                step = OnboardingStep.OTP
                            }
                        },
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(50.dp)
                            .testTag("phone_continue_button"),
                    ) {
                        Text("Lanjut")
                    }

                    WillowCard {
                        Text(
                            text = "Coba juga 0812-3456-7890, 81234567890, atau 6281234567890 — semuanya menjadi satu nomor yang sama. 620812… sengaja ditolak.",
                            style = MaterialTheme.typography.bodySmall,
                            color = colors.muted,
                        )
                    }
                }

                OnboardingStep.OTP -> {
                    Text(
                        text = "Masukkan kode",
                        style = MaterialTheme.typography.headlineMedium,
                        color = colors.text,
                    )
                    Text(
                        text = "Dikirim ke ${canonical ?: phone}",
                        style = MaterialTheme.typography.bodyLarge,
                        color = colors.muted,
                    )

                    OutlinedTextField(
                        value = code,
                        onValueChange = { input ->
                            code = input.filter { it.isDigit() }.take(6)
                            error = null
                        },
                        label = { Text("Kode OTP") },
                        placeholder = { Text("000000") },
                        singleLine = true,
                        isError = error != null,
                        supportingText = error?.let { msg -> { Text(msg) } },
                        textStyle = MaterialTheme.typography.headlineSmall.copy(letterSpacing = 6.sp),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("otp_input"),
                    )

                    WillowCard(
                        containerColor = colors.sunken,
                        borderColor = colors.border,
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text(
                                text = "Simulasi. Kode demo:",
                                style = MaterialTheme.typography.bodyMedium,
                                color = colors.muted,
                            )
                            Text(
                                text = DEMO_OTP,
                                style = MaterialTheme.typography.titleMedium,
                                color = colors.accent,
                                modifier = Modifier
                                    .minimumInteractiveComponentSize()
                                    .clip(RoundedCornerShape(8.dp))
                                    .clickable { code = DEMO_OTP; error = null }
                                    .padding(horizontal = 8.dp, vertical = 4.dp)
                                    .testTag("fill_demo_otp_button"),
                            )
                        }
                    }

                    Button(
                        onClick = {
                            if (code != DEMO_OTP) {
                                error = "Kode tidak cocok. Untuk demo, gunakan $DEMO_OTP."
                            } else {
                                error = null
                                step = OnboardingStep.CONTACTS
                            }
                        },
                        enabled = code.length == 6,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(50.dp)
                            .testTag("otp_verify_button"),
                    ) {
                        Text("Verifikasi")
                    }

                    TextButton(
                        onClick = { step = OnboardingStep.PHONE; error = null },
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp),
                    ) {
                        Text("Ganti nomor")
                    }
                }

                OnboardingStep.CONTACTS -> {
                    Icon(
                        imageVector = Icons.Outlined.Group,
                        contentDescription = null,
                        tint = colors.accent,
                        modifier = Modifier.size(34.dp),
                    )
                    Text(
                        text = "Temukan orang yang sudah kamu kenal",
                        style = MaterialTheme.typography.headlineMedium,
                        color = colors.text,
                    )
                    Text(
                        text = "Willow mengecek kontak mana yang sudah di sini. Buku alamat kamu tetap di ponselmu — yang dikirim hanya sidik digital, bukan nomornya.",
                        style = MaterialTheme.typography.bodyLarge,
                        color = colors.muted,
                    )

                    WillowCard {
                        Text(
                            text = "Kamu bisa mencabut izin ini kapan saja, dan data pencocokan yang sudah diunggah akan dihapus.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = colors.muted,
                        )
                    }

                    Button(
                        onClick = {
                            onContactConsent(true)
                            step = OnboardingStep.PROFILE
                        },
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(50.dp)
                            .testTag("grant_contacts_button"),
                    ) {
                        Text("Izinkan kontak")
                    }

                    TextButton(
                        onClick = {
                            onContactConsent(false)
                            step = OnboardingStep.PROFILE
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp),
                    ) {
                        Text("Nanti saja")
                    }
                }

                OnboardingStep.PROFILE -> {
                    Text(
                        text = "Mau dipanggil apa?",
                        style = MaterialTheme.typography.headlineMedium,
                        color = colors.text,
                    )
                    Text(
                        text = canonical ?: phone,
                        style = MaterialTheme.typography.bodyLarge,
                        color = colors.muted,
                    )

                    OutlinedTextField(
                        value = name,
                        onValueChange = { name = it },
                        label = { Text("Nama") },
                        placeholder = { Text("Nama kamu") },
                        singleLine = true,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("profile_name_input"),
                    )

                    OutlinedTextField(
                        value = bio,
                        onValueChange = { bio = it },
                        label = { Text("Bio") },
                        placeholder = { Text("Sampaikan yang penting.") },
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth(),
                    )

                    Button(
                        onClick = { step = OnboardingStep.JOIN },
                        enabled = name.trim().isNotEmpty(),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(50.dp)
                            .testTag("profile_continue_button"),
                    ) {
                        Text("Lanjut")
                    }
                }

                OnboardingStep.JOIN -> {
                    Text(
                        text = "Gabung ke organisasi",
                        style = MaterialTheme.typography.headlineMedium,
                        color = colors.text,
                    )
                    Text(
                        text = "Kamu diundang ke ${scenario.organization}.",
                        style = MaterialTheme.typography.bodyLarge,
                        color = colors.muted,
                    )

                    WillowCard {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(14.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(56.dp)
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(colors.sunken),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.QrCode2,
                                    contentDescription = null,
                                    tint = colors.muted,
                                    modifier = Modifier.size(28.dp),
                                )
                            }
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = scenario.organization,
                                    style = MaterialTheme.typography.titleMedium,
                                    color = colors.text,
                                )
                                Text(
                                    text = scenario.workspace,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = colors.muted,
                                )
                                Spacer(modifier = Modifier.height(4.dp))
                                Text(
                                    text = "Kode undangan: WLW-2026-DEMO",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = colors.faint,
                                )
                            }
                        }
                    }

                    WillowCard(
                        containerColor = colors.accentSoft,
                        borderColor = colors.accent.copy(alpha = 0.3f),
                    ) {
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                            verticalAlignment = Alignment.Top,
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Shield,
                                contentDescription = null,
                                tint = colors.accent,
                                modifier = Modifier
                                    .padding(top = 2.dp)
                                    .size(22.dp),
                            )
                            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text(
                                    text = "Workspace ini memakai AI",
                                    style = MaterialTheme.typography.titleSmall,
                                    color = colors.text,
                                )
                                Text(
                                    text = buildAnnotatedString {
                                        append("Willow membaca percakapan di workspace ini untuk membuat ringkasan, mendeteksi tugas, dan menjawab pertanyaan. Terenkripsi saat dikirim dan saat disimpan — ")
                                        withStyle(SpanStyle(fontWeight = FontWeight.SemiBold, color = colors.text)) {
                                            append("bukan end-to-end encrypted")
                                        }
                                        append(". Obrolan pribadi tidak diproses AI.")
                                    },
                                    style = MaterialTheme.typography.bodySmall,
                                    color = colors.muted,
                                )
                                WillowBadge(
                                    text = "Kebijakan versi ${WillowViewModel.POLICY_VERSION}",
                                    tone = BadgeTone.IRIS,
                                )
                            }
                        }
                    }

                    Button(
                        onClick = { onComplete(name.trim(), bio.trim()) },
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(50.dp)
                            .testTag("join_agree_button"),
                    ) {
                        Text("Gabung dan setujui")
                    }
                }
            }
        }
    }
}

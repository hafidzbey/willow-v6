package com.willow.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.willow.app.data.ScenarioData
import com.willow.app.model.ScenarioId
import com.willow.app.ui.components.*
import com.willow.app.ui.theme.WillowTheme

@Composable
fun WelcomeScreen(
    selectedScenario: ScenarioId,
    onSelectScenario: (ScenarioId) -> Unit,
    onStartOnboarding: () -> Unit,
    onEnterDemo: () -> Unit,
    onboarded: Boolean,
) {
    val colors = WillowTheme.colors

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bg)
            .windowInsetsPadding(WindowInsets.safeDrawing),
    ) {
        ConnectionFlow(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .height(120.dp),
        )

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState()),
        ) {
            DemoBanner()

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .widthIn(max = 580.dp)
                    .align(Alignment.CenterHorizontally)
                    .padding(horizontal = 20.dp, vertical = 28.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                WillowWordmark(markHeight = 32.dp)

                Text(
                    text = buildAnnotatedString {
                        append("The World, In ")
                        withStyle(SpanStyle(color = colors.accent, fontWeight = FontWeight.Medium)) {
                            append("Sync.")
                        }
                    },
                    style = MaterialTheme.typography.bodyLarge,
                    color = colors.muted,
                )

                Spacer(modifier = Modifier.height(6.dp))

                Text(
                    text = "Percakapan kerja jadi keputusan, tugas, dan ingatan bersama.",
                    style = MaterialTheme.typography.displaySmall.copy(
                        fontSize = 28.sp,
                        lineHeight = 35.sp,
                    ),
                    color = colors.text,
                )

                Text(
                    text = "Prototipe ini menjalankan alur kerja lengkap dua tim pilot. Pilih skenario, lalu masuk sebagai peran mana pun untuk melihat batas akses yang berbeda.",
                    style = MaterialTheme.typography.bodyLarge,
                    color = colors.muted,
                )

                Spacer(modifier = Modifier.height(4.dp))

                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    ScenarioData.allScenarios.forEach { scenario ->
                        val active = scenario.id == selectedScenario
                        WillowCard(
                            onClick = { onSelectScenario(scenario.id) },
                            containerColor = if (active) colors.accentSoft else colors.surface,
                            borderColor = if (active) colors.accent else colors.border,
                            modifier = Modifier.testTag("scenario_card_${scenario.id.key}"),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.Top,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = scenario.organization,
                                        style = MaterialTheme.typography.titleMedium.copy(fontSize = 16.sp),
                                        color = colors.text,
                                    )
                                    Spacer(modifier = Modifier.height(2.dp))
                                    Text(
                                        text = scenario.workspace,
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = colors.muted,
                                    )
                                }
                                Spacer(modifier = Modifier.width(8.dp))
                                WillowBadge(text = scenario.badgeLabel, tone = scenario.badgeTone)
                            }
                            Spacer(modifier = Modifier.height(10.dp))
                            Text(
                                text = scenario.tagline,
                                style = MaterialTheme.typography.bodySmall,
                                color = colors.faint,
                            )
                        }
                    }
                }

                Spacer(modifier = Modifier.height(8.dp))

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Button(
                        onClick = onStartOnboarding,
                        shape = RoundedCornerShape(12.dp),
                        contentPadding = PaddingValues(vertical = 14.dp),
                        modifier = Modifier
                            .weight(1f)
                            .heightIn(min = 48.dp)
                            .testTag("start_onboarding_button"),
                    ) {
                        Text("Mulai dari awal", style = MaterialTheme.typography.labelLarge)
                    }
                    OutlinedButton(
                        onClick = onEnterDemo,
                        shape = RoundedCornerShape(12.dp),
                        contentPadding = PaddingValues(vertical = 14.dp),
                        modifier = Modifier
                            .weight(1f)
                            .heightIn(min = 48.dp)
                            .testTag("enter_demo_button"),
                    ) {
                        Text(
                            text = if (onboarded) "Lanjutkan demo" else "Masuk ke Demo",
                            style = MaterialTheme.typography.labelLarge,
                        )
                    }
                }

                WillowCard(containerColor = colors.surface.copy(alpha = 0.92f)) {
                    Text(
                        text = buildAnnotatedString {
                            withStyle(SpanStyle(fontWeight = FontWeight.SemiBold, color = colors.text)) {
                                append("Tanpa OTP sungguhan. ")
                            }
                            append("Tombol “Masuk ke Demo” tidak memakai autentikasi produksi dan tidak berbagi kode dengan aplikasi asli. Alur OTP di layar berikutnya hanya simulasi.")
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.muted,
                    )
                }

                Spacer(modifier = Modifier.height(36.dp))
            }
        }
    }
}

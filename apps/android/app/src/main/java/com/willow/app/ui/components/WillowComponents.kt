package com.willow.app.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.willow.app.R
import com.willow.app.model.BadgeTone
import com.willow.app.ui.theme.WillowIris
import com.willow.app.ui.theme.WillowIrisLight
import com.willow.app.ui.theme.WillowTheme
import kotlin.math.abs

@Composable
fun WillowMark(
    size: Dp = 32.dp,
    onDark: Boolean = false,
    modifier: Modifier = Modifier,
) {
    val cd = stringResource(R.string.cd_willow_logo)
    val irisStart = Color(0xFFB7AEFF)
    val irisMid = WillowIris
    val irisEnd = Color(0xFFD8D3FF)
    val whiteStroke = Color(0xFFFAFAF8)

    Canvas(
        modifier = modifier
            .size(width = size * 1.45f, height = size)
            .semantics { contentDescription = cd }
    ) {
        val sx = this.size.width / 152f
        val sy = this.size.height / 96f
        val path = Path().apply {
            moveTo(20f * sx, 20f * sy)
            lineTo(48f * sx, 76f * sy)
            lineTo(76f * sx, 20f * sy)
            lineTo(104f * sx, 76f * sy)
            lineTo(132f * sx, 20f * sy)
        }
        val stroke = Stroke(
            width = 20f * ((sx + sy) / 2f),
            cap = StrokeCap.Round,
            join = StrokeJoin.Round,
        )
        if (onDark) {
            drawPath(path, color = whiteStroke, style = stroke)
        } else {
            drawPath(
                path = path,
                brush = Brush.linearGradient(
                    colors = listOf(irisStart, irisMid, WillowIrisLight, irisEnd),
                    start = Offset(18f * sx, 18f * sy),
                    end = Offset(134f * sx, 78f * sy),
                ),
                style = stroke,
            )
        }
    }
}

@Composable
fun WillowWordmark(
    markHeight: Dp = 28.dp,
    onDark: Boolean = false,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier,
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        WillowMark(size = markHeight, onDark = onDark)
        Text(
            text = "willow",
            style = MaterialTheme.typography.headlineMedium.copy(
                fontSize = (markHeight.value * 0.9f).sp,
                fontWeight = FontWeight.SemiBold,
                letterSpacing = (-0.8).sp,
            ),
            color = if (onDark) Color(0xFFFAFAF8) else WillowTheme.colors.text,
        )
    }
}

@Composable
fun ConnectionFlow(modifier: Modifier = Modifier) {
    val accent = WillowTheme.colors.accent
    Canvas(modifier = modifier) {
        val w = size.width
        val h = size.height
        val wave1 = Path().apply {
            moveTo(0f, h * 0.72f)
            cubicTo(w * 0.25f, h * 0.2f, w * 0.5f, h * 0.95f, w, h * 0.35f)
        }
        val wave2 = Path().apply {
            moveTo(0f, h * 0.85f)
            cubicTo(w * 0.3f, h * 0.5f, w * 0.65f, h * 0.15f, w, h * 0.65f)
        }
        drawPath(
            wave1,
            color = accent.copy(alpha = 0.16f),
            style = Stroke(width = 3.dp.toPx(), cap = StrokeCap.Round),
        )
        drawPath(
            wave2,
            color = accent.copy(alpha = 0.1f),
            style = Stroke(width = 2.dp.toPx(), cap = StrokeCap.Round),
        )
    }
}

@Composable
fun DemoBanner(modifier: Modifier = Modifier) {
    val colors = WillowTheme.colors
    Surface(
        color = colors.accentSoft,
        modifier = modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.Center,
        ) {
            Icon(
                imageVector = Icons.Outlined.Info,
                contentDescription = null,
                tint = colors.accent,
                modifier = Modifier.size(14.dp),
            )
            Spacer(modifier = Modifier.width(6.dp))
            Text(
                text = stringResource(R.string.demo_banner_label),
                style = MaterialTheme.typography.labelMedium.copy(fontSize = 11.5.sp),
                color = colors.accent,
            )
        }
    }
}

@Composable
fun WillowCard(
    modifier: Modifier = Modifier,
    containerColor: Color = WillowTheme.colors.surface,
    borderColor: Color = WillowTheme.colors.border,
    contentPadding: PaddingValues = PaddingValues(16.dp),
    onClick: (() -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    val shape = RoundedCornerShape(16.dp)
    if (onClick != null) {
        Surface(
            onClick = onClick,
            modifier = modifier.fillMaxWidth(),
            shape = shape,
            color = containerColor,
            border = BorderStroke(1.dp, borderColor),
        ) {
            Column(modifier = Modifier.padding(contentPadding), content = content)
        }
    } else {
        Surface(
            modifier = modifier.fillMaxWidth(),
            shape = shape,
            color = containerColor,
            border = BorderStroke(1.dp, borderColor),
        ) {
            Column(modifier = Modifier.padding(contentPadding), content = content)
        }
    }
}

@Composable
fun WillowBadge(
    text: String,
    tone: BadgeTone = BadgeTone.NEUTRAL,
    icon: ImageVector? = null,
    modifier: Modifier = Modifier,
) {
    val colors = WillowTheme.colors
    val (bg, fg) = when (tone) {
        BadgeTone.NEUTRAL -> colors.sunken to colors.muted
        BadgeTone.IRIS -> colors.accentSoft to colors.accent
        BadgeTone.LEAF -> colors.leafSoft to colors.leafText
        BadgeTone.AMBER -> colors.amberSoft to colors.amberText
        BadgeTone.CORAL -> colors.coralSoft to colors.coralText
        BadgeTone.SIGNAL -> colors.signalSoft to colors.signalText
    }

    Row(
        modifier = modifier
            .clip(RoundedCornerShape(999.dp))
            .background(bg)
            .padding(horizontal = 8.dp, vertical = 3.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        if (icon != null) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = fg,
                modifier = Modifier.size(11.dp),
            )
        }
        Text(
            text = text,
            style = MaterialTheme.typography.labelSmall.copy(
                fontSize = 10.5.sp,
                letterSpacing = 0.1.sp,
                fontWeight = FontWeight.SemiBold,
            ),
            color = fg,
            maxLines = 1,
        )
    }
}

@Composable
fun PhaseTag(phase: Int, modifier: Modifier = Modifier) {
    WillowBadge(
        text = "Phase $phase",
        tone = if (phase == 1) BadgeTone.LEAF else BadgeTone.SIGNAL,
        modifier = modifier,
    )
}

@Composable
fun SectionTitle(
    title: String,
    modifier: Modifier = Modifier,
    subtitle: String? = null,
    action: (@Composable () -> Unit)? = null,
) {
    val colors = WillowTheme.colors
    Row(
        modifier = modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier.weight(1f),
        ) {
            Text(
                text = title.uppercase(),
                style = MaterialTheme.typography.labelSmall.copy(
                    letterSpacing = 0.8.sp,
                    fontSize = 11.5.sp,
                ),
                color = colors.faint,
            )
            if (subtitle != null) {
                Text(
                    text = subtitle,
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.faint,
                    maxLines = 1,
                )
            }
        }
        if (action != null) {
            action()
        }
    }
}

private val avatarPalette = listOf(
    Color(0xFF6257FF),
    Color(0xFF2084B2),
    Color(0xFF2D8A56),
    Color(0xFFD97706),
    Color(0xFF9333EA),
    Color(0xFFE11D48),
)

@Composable
fun WillowAvatar(
    name: String,
    size: Dp = 42.dp,
    online: Boolean = false,
    modifier: Modifier = Modifier,
) {
    val parts = name.trim().split(Regex("\\s+")).filter { it.isNotEmpty() }
    val initials = when {
        parts.size >= 2 -> "${parts[0].first()}${parts[1].first()}".uppercase()
        parts.isNotEmpty() -> parts[0].take(2).uppercase()
        else -> "?"
    }
    val bgColor = avatarPalette[abs(name.hashCode()) % avatarPalette.size]
    val colors = WillowTheme.colors

    Box(modifier = modifier.size(size)) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .clip(CircleShape)
                .background(bgColor.copy(alpha = 0.16f)),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = initials,
                color = bgColor,
                fontWeight = FontWeight.SemiBold,
                fontSize = (size.value * 0.36f).sp,
            )
        }
        if (online) {
            Box(
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .size((size.value * 0.28f).coerceIn(9f, 14f).dp)
                    .clip(CircleShape)
                    .background(colors.onlineDot)
                    .border(2.dp, colors.surface, CircleShape),
            )
        }
    }
}

@Composable
fun EmptyStateView(
    icon: ImageVector,
    title: String,
    body: String? = null,
    modifier: Modifier = Modifier,
) {
    val colors = WillowTheme.colors
    WillowCard(
        modifier = modifier,
        contentPadding = PaddingValues(horizontal = 24.dp, vertical = 36.dp),
    ) {
        Column(
            modifier = Modifier.fillMaxWidth(),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(56.dp)
                    .clip(CircleShape)
                    .background(colors.sunken),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = colors.muted,
                    modifier = Modifier.size(28.dp),
                )
            }
            Spacer(modifier = Modifier.height(4.dp))
            Text(
                text = title,
                style = MaterialTheme.typography.titleMedium,
                color = colors.text,
                textAlign = TextAlign.Center,
            )
            if (body != null) {
                Text(
                    text = body,
                    style = MaterialTheme.typography.bodyMedium,
                    color = colors.muted,
                    textAlign = TextAlign.Center,
                )
            }
        }
    }
}

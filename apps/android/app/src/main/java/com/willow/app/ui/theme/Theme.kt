package com.willow.app.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.willow.app.R

val WillowIris = Color(0xFF00C853)
val WillowGreenDark = Color(0xFF0B7A3E)
val WillowWordmarkGreen = Color(0xFF084C28)
val WillowIrisLight = Color(0xFF2EE678)
val WillowIrisSoftLight = Color(0xFFE8FBEF)
val WillowIrisSoftDark = Color(0xFF0E2B1A)
val DeepInk = Color(0xFF111318)
val WillowWhite = Color(0xFFFAFAF8)
val Cloud = Color(0xFFF1F2F4)
val NewLeaf = Color(0xFFBDF564)
val LeafInk = Color(0xFF2D6A1E)
val LeafSoftLight = Color(0xFFEBF9DF)
val LeafSoftDark = Color(0xFF1A2A14)
val SignalBlue = Color(0xFF4BB8FF)
val SignalSoftLight = Color(0xFFE6F4FF)
val SignalSoftDark = Color(0xFF132433)
val AlertCoral = Color(0xFFFF665F)
val CoralSoftLight = Color(0xFFFFECEB)
val CoralSoftDark = Color(0xFF331817)
val Amber = Color(0xFFFFB020)
val AmberTextLight = Color(0xFF9A6B00)
val AmberSoftLight = Color(0xFFFFF4DC)
val AmberSoftDark = Color(0xFF2D2310)
val SuccessGreen = Color(0xFF00C853)

@Immutable
data class WillowExtendedColors(
    val bg: Color,
    val surface: Color,
    val sunken: Color,
    val border: Color,
    val text: Color,
    val muted: Color,
    val faint: Color,
    val accent: Color,
    val accentSoft: Color,
    val leafSoft: Color,
    val leafText: Color,
    val amberSoft: Color,
    val amberText: Color,
    val coralSoft: Color,
    val coralText: Color,
    val signalSoft: Color,
    val signalText: Color,
    val onlineDot: Color,
)

private val LightExtendedColors = WillowExtendedColors(
    bg = WillowWhite,
    surface = Color(0xFFFFFFFF),
    sunken = Cloud,
    border = Color(0xFFE4E5E9),
    text = DeepInk,
    muted = Color(0xFF5B606B),
    faint = Color(0xFF868B95),
    accent = WillowIris,
    accentSoft = WillowIrisSoftLight,
    leafSoft = LeafSoftLight,
    leafText = LeafInk,
    amberSoft = AmberSoftLight,
    amberText = AmberTextLight,
    coralSoft = CoralSoftLight,
    coralText = Color(0xFFC5322B),
    signalSoft = SignalSoftLight,
    signalText = Color(0xFF0A6FB3),
    onlineDot = SuccessGreen,
)

private val DarkExtendedColors = WillowExtendedColors(
    bg = Color(0xFF0E1014),
    surface = Color(0xFF181A20),
    sunken = Color(0xFF14161C),
    border = Color(0xFF262932),
    text = Color(0xFFF5F5F3),
    muted = Color(0xFF969AA4),
    faint = Color(0xFF6E737E),
    accent = WillowIrisLight,
    accentSoft = WillowIrisSoftDark,
    leafSoft = LeafSoftDark,
    leafText = NewLeaf,
    amberSoft = AmberSoftDark,
    amberText = Amber,
    coralSoft = CoralSoftDark,
    coralText = AlertCoral,
    signalSoft = SignalSoftDark,
    signalText = SignalBlue,
    onlineDot = SuccessGreen,
)

val LocalWillowColors = staticCompositionLocalOf { LightExtendedColors }

private val LightColorScheme = lightColorScheme(
    primary = WillowIris,
    onPrimary = Color.White,
    primaryContainer = WillowIrisSoftLight,
    onPrimaryContainer = WillowGreenDark,
    secondary = SignalBlue,
    onSecondary = DeepInk,
    tertiary = NewLeaf,
    onTertiary = DeepInk,
    background = WillowWhite,
    onBackground = DeepInk,
    surface = Color.White,
    onSurface = DeepInk,
    surfaceVariant = Cloud,
    onSurfaceVariant = Color(0xFF5B606B),
    outline = Color(0xFFE4E5E9),
    outlineVariant = Color(0xFFD5D7DD),
    error = AlertCoral,
    onError = Color.White,
    errorContainer = CoralSoftLight,
    onErrorContainer = Color(0xFFC5322B),
)

private val DarkColorScheme = darkColorScheme(
    primary = WillowIrisLight,
    onPrimary = Color(0xFF0E1014),
    primaryContainer = WillowIrisSoftDark,
    onPrimaryContainer = Color(0xFFB7F7CE),
    secondary = SignalBlue,
    onSecondary = DeepInk,
    tertiary = NewLeaf,
    onTertiary = DeepInk,
    background = Color(0xFF0E1014),
    onBackground = Color(0xFFF5F5F3),
    surface = Color(0xFF181A20),
    onSurface = Color(0xFFF5F5F3),
    surfaceVariant = Color(0xFF14161C),
    onSurfaceVariant = Color(0xFF969AA4),
    outline = Color(0xFF262932),
    outlineVariant = Color(0xFF333742),
    error = AlertCoral,
    onError = Color.White,
    errorContainer = CoralSoftDark,
    onErrorContainer = AlertCoral,
)

val InterFontFamily = FontFamily(
    Font(R.font.inter, FontWeight.Light),
    Font(R.font.inter, FontWeight.Normal),
    Font(R.font.inter, FontWeight.Medium),
    Font(R.font.inter, FontWeight.SemiBold),
    Font(R.font.inter, FontWeight.Bold),
)

val WillowTypography = Typography(
    displaySmall = TextStyle(
        fontFamily = InterFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 30.sp,
        lineHeight = 36.sp,
        letterSpacing = (-0.6).sp,
    ),
    headlineMedium = TextStyle(
        fontFamily = InterFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 24.sp,
        lineHeight = 30.sp,
        letterSpacing = (-0.4).sp,
    ),
    headlineSmall = TextStyle(
        fontFamily = InterFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 20.sp,
        lineHeight = 26.sp,
        letterSpacing = (-0.3).sp,
    ),
    titleLarge = TextStyle(
        fontFamily = InterFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 18.sp,
        lineHeight = 24.sp,
        letterSpacing = (-0.25).sp,
    ),
    titleMedium = TextStyle(
        fontFamily = InterFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 15.sp,
        lineHeight = 21.sp,
        letterSpacing = (-0.15).sp,
    ),
    titleSmall = TextStyle(
        fontFamily = InterFontFamily,
        fontWeight = FontWeight.Medium,
        fontSize = 14.sp,
        lineHeight = 20.sp,
        letterSpacing = (-0.1).sp,
    ),
    bodyLarge = TextStyle(
        fontFamily = InterFontFamily,
        fontWeight = FontWeight.Normal,
        fontSize = 15.sp,
        lineHeight = 22.sp,
        letterSpacing = (-0.1).sp,
    ),
    bodyMedium = TextStyle(
        fontFamily = InterFontFamily,
        fontWeight = FontWeight.Normal,
        fontSize = 14.sp,
        lineHeight = 20.sp,
        letterSpacing = (-0.08).sp,
    ),
    bodySmall = TextStyle(
        fontFamily = InterFontFamily,
        fontWeight = FontWeight.Normal,
        fontSize = 12.5.sp,
        lineHeight = 18.sp,
    ),
    labelLarge = TextStyle(
        fontFamily = InterFontFamily,
        fontWeight = FontWeight.Medium,
        fontSize = 14.sp,
        lineHeight = 18.sp,
    ),
    labelMedium = TextStyle(
        fontFamily = InterFontFamily,
        fontWeight = FontWeight.Medium,
        fontSize = 12.sp,
        lineHeight = 16.sp,
    ),
    labelSmall = TextStyle(
        fontFamily = InterFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 11.sp,
        lineHeight = 14.sp,
        letterSpacing = 0.5.sp,
    ),
)

val WillowShapes = Shapes(
    small = RoundedCornerShape(8.dp),
    medium = RoundedCornerShape(12.dp),
    large = RoundedCornerShape(16.dp),
    extraLarge = RoundedCornerShape(24.dp),
)

object WillowTheme {
    val colors: WillowExtendedColors
        @Composable
        @ReadOnlyComposable
        get() = LocalWillowColors.current
}

@Composable
fun WillowAppTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit,
) {
    val extendedColors = if (darkTheme) DarkExtendedColors else LightExtendedColors
    val colorScheme = if (darkTheme) DarkColorScheme else LightColorScheme

    CompositionLocalProvider(LocalWillowColors provides extendedColors) {
        MaterialTheme(
            colorScheme = colorScheme,
            typography = WillowTypography,
            shapes = WillowShapes,
            content = content,
        )
    }
}

package com.willow.app

import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Density
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.willow.app.ai.WillowAiViewModel
import com.willow.app.ai.configureAppCheck
import com.willow.app.model.AppThemeMode
import com.willow.app.ui.WillowAppShell
import com.willow.app.ui.theme.WillowAppTheme
import com.willow.app.viewmodel.WillowViewModel

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // STEP 1: Configure Firebase App Check with launch intent before UI, ViewModels, or Firebase calls
        configureAppCheck(this, intent)

        enableEdgeToEdge()
        setContent {
            val vm: WillowViewModel = viewModel()
            val aiVm: WillowAiViewModel = viewModel()
            val uiState by vm.uiState.collectAsStateWithLifecycle()

            val darkTheme = when (uiState.superApp.themeMode) {
                AppThemeMode.SYSTEM -> isSystemInDarkTheme()
                AppThemeMode.LIGHT -> false
                AppThemeMode.DARK -> true
            }

            val secureScreen = uiState.superApp.privacy.screenshotProtection
            LaunchedEffect(secureScreen) {
                if (secureScreen) {
                    window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
                } else {
                    window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
                }
            }

            val baseDensity = LocalDensity.current
            val fontScale = uiState.superApp.fontScale.scale
            CompositionLocalProvider(
                LocalDensity provides Density(baseDensity.density, baseDensity.fontScale * fontScale)
            ) {
                WillowAppTheme(darkTheme = darkTheme) {
                    WillowAppShell(viewModel = vm, aiViewModel = aiVm)
                }
            }
        }
    }
}

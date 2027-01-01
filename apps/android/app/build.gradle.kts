plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
}

if (file("google-services.json").exists()) {
    apply(plugin = "com.google.gms.google-services")
}

val willowApiBaseUrlProp = providers.gradleProperty("willow.apiBaseUrl").orNull
val willowWsUrlProp = providers.gradleProperty("willow.wsUrl").orNull
val willowUseLocalApi = providers.gradleProperty("willow.useLocalApi").orNull.toBoolean()

val defaultWillowApiBaseUrl = willowApiBaseUrlProp ?: "https://web.willowchat.biz.id/_matrix/client/v3"
val defaultWillowWsUrl = willowWsUrlProp ?: "wss://web.willowchat.biz.id"
val debugWillowApiBaseUrl = willowApiBaseUrlProp
    ?: if (willowUseLocalApi) "http://10.0.2.2:8008/_matrix/client/v3" else defaultWillowApiBaseUrl
val debugWillowWsUrl = willowWsUrlProp
    ?: if (willowUseLocalApi) "ws://10.0.2.2:8008" else defaultWillowWsUrl

fun String.asBuildConfigString(): String = "\"${replace("\\", "\\\\").replace("\"", "\\\"")}\""

android {
    namespace = "com.willow.app"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.willow.app.v6"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "6.0.0"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"

        buildConfigField("String", "WILLOW_API_BASE_URL", defaultWillowApiBaseUrl.asBuildConfigString())
        buildConfigField("String", "WILLOW_WS_URL", defaultWillowWsUrl.asBuildConfigString())
        buildConfigField("String", "STREAM_APP_ID", "\"1741762\"")
    }

    val customDebugKeystore = file("${rootDir}/debug.keystore")
    if (customDebugKeystore.exists()) {
        signingConfigs {
            getByName("debug") {
                storeFile = customDebugKeystore
                storePassword = "android"
                keyAlias = "androiddebugkey"
                keyPassword = "android"
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("debug")
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
        debug {
            signingConfig = signingConfigs.getByName("debug")
            buildConfigField("String", "WILLOW_API_BASE_URL", debugWillowApiBaseUrl.asBuildConfigString())
            buildConfigField("String", "WILLOW_WS_URL", debugWillowWsUrl.asBuildConfigString())
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    testOptions {
        unitTests.isReturnDefaultValues = true
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.activity.compose)
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.compose.material.icons.extended)
    implementation(libs.androidx.navigation.compose)
    implementation(platform(libs.firebase.bom))
    implementation(libs.firebase.ai)
    implementation(libs.firebase.appcheck.recaptcha)
    implementation(libs.firebase.appcheck.debug)
    implementation(libs.okhttp)

    testImplementation(libs.junit)
    testImplementation(libs.okhttp.mockwebserver)
    testImplementation(libs.kotlinx.coroutines.test)
    testImplementation(libs.org.json)
}

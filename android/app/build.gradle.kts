import java.util.Properties

plugins { id("com.android.application") }

fun properties(path: String) = Properties().apply {
    rootProject.file(path).takeIf { it.exists() }?.inputStream()?.use(::load)
}

val versi = properties("versi.properties")
// Kunci tanda tangan tidak pernah ada di repo. Lokasinya lewat FOCUS_LEDGER_KUNCI atau android/keystore.properties.
val kunciPath = System.getenv("FOCUS_LEDGER_KUNCI") ?: "keystore.properties"
val kunci = properties(kunciPath)

android {
    namespace = "app.focusledger.mobile"
    compileSdk = 36

    defaultConfig {
        applicationId = "app.focusledger.mobile"
        minSdk = 24
        targetSdk = 36
        versionCode = versi.getProperty("versiKode").toInt()
        versionName = versi.getProperty("versiNama")
    }

    signingConfigs {
        if (!kunci.isEmpty) create("release") {
            storeFile = rootProject.file(kunciPath).resolveSibling(kunci.getProperty("storeFile"))
            storePassword = kunci.getProperty("storePassword")
            keyAlias = kunci.getProperty("keyAlias")
            keyPassword = kunci.getProperty("storePassword")
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs.findByName("release")
        }
    }
}

dependencies { implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.8.0") }
